import express from "express";
import cors from "cors";
import helmet from "helmet";
import multer from "multer";
import { allowedOrigins } from "./config/env.js";
import { makeAuthMiddleware } from "./middlewares/auth.middleware.js";
import { limits as makeLimits } from "./middlewares/rateLimit.middleware.js";
import userRoutes from "./routes/user.routes.js";
import submitRoutes from "./routes/submit.routes.js";
import aiRoutes from "./routes/ai.routes.js";
import { ApiError } from "./utils/apiError.js";

/**
 * Builds the Express app. `verifyToken` and `rateLimits` are injectable so the whole HTTP stack
 * can be tested without Clerk; production uses the defaults.
 */
export function createApp({ verifyToken, rateLimits = true } = {}) {
  const app = express();
  app.set("trust proxy", 1); // behind Render's proxy, so rate limits see the real client IP

  app.disable("x-powered-by");
  // JSON API only, so a locked-down CSP is safe; helmet also sets nosniff, HSTS, frame and referrer rules.
  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "cross-origin" }, // the Vercel frontend reads these responses
  }));

  const origins = allowedOrigins();
  app.use(cors({
    origin: (origin, cb) => (!origin || origins.includes(origin) ? cb(null, true) : cb(null, false)),
    credentials: true,
  }));
  app.use(express.json({ limit: "32kb" }));
  app.use(express.urlencoded({ extended: true, limit: "32kb" }));

  const deps = { auth: makeAuthMiddleware(verifyToken), limits: makeLimits(rateLimits) };
  app.use("/api/v1/users", userRoutes(deps));
  app.use("/api/v1/form", submitRoutes(deps));
  app.use("/api/v1/ai", aiRoutes(deps));

  app.get("/", (req, res) => res.send("GreenLens backend running successfully!"));
  app.get("/health", (req, res) => res.json({ status: "ok" }));
  app.use((req, res, next) => next(new ApiError(404, "Route not found")));

  // One error shape for everything: { success:false, statusCode, message, errors }
  app.use((err, req, res, next) => {
    let status = err.statusCode || 500;
    let message = err.message || "Internal Server Error";
    if (err instanceof multer.MulterError) {
      status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      message = err.code === "LIMIT_FILE_SIZE" ? "The file is too large (limit 8 MB)." : "Invalid file upload.";
    } else if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
      status = 400; message = "Malformed JSON body.";
    } else if (err.type === "entity.too.large") {
      status = 413; message = "Request body is too large.";
    } else if (err.name === "ValidationError") {
      status = 400; message = Object.values(err.errors || {}).map((e) => e.message).join("; ") || "Invalid data.";
    } else if (err.name === "CastError") {
      status = 400; message = "Invalid identifier.";
    } else if (!err.statusCode) {
      console.error("Unhandled error:", err);
      status = 500; message = "Internal Server Error"; // do not leak internals
    }
    res.status(status).json({ success: false, statusCode: status, message, errors: err.errors || [] });
  });
  return app;
}
