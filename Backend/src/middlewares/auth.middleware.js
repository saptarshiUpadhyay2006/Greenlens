import { Clerk } from "@clerk/clerk-sdk-node";
import { ApiError } from "../utils/apiError.js";

let clerk;
/** Default verifier: validates a Clerk session JWT. Built lazily so importing this file needs no env. */
export const clerkVerify = async (token) => {
  clerk ||= Clerk({ secretKey: process.env.CLERK_SECRET_KEY });
  return clerk.verifyToken(token);
};

/** The verifier is injectable so tests can exercise the full HTTP stack without Clerk. */
export const makeAuthMiddleware = (verify = clerkVerify) => async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return next(new ApiError(401, "Unauthorized: No token provided"));
  try {
    const claims = await verify(header.slice(7));
    if (!claims?.sub) throw new Error("token has no subject");
    req.auth = { userId: claims.sub };
    next();
  } catch (error) {
    console.error("Auth error:", error.message);
    next(new ApiError(401, "Unauthorized: Invalid token"));
  }
};

export const authMiddleware = makeAuthMiddleware();
