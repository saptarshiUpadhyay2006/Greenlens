import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const make = (limit, windowMs = 15 * 60 * 1000) =>
  rateLimit({
    windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator: (req) => req.auth?.userId || ipKeyGenerator(req.ip),
    message: { success: false, statusCode: 429, message: "Too many requests. Please slow down.", errors: [] },
  });

export const limits = (enabled = true) => {
  const pass = (req, res, next) => next();
  return enabled
    ? { general: make(300), scan: make(20), write: make(60), ai: make(30), proof: make(15) }
    : { general: pass, scan: pass, write: pass, ai: pass, proof: pass };
};
