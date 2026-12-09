// Fail fast at startup instead of failing on the first user request.
const REQUIRED = ["MONGODB_URI", "CLERK_SECRET_KEY", "ML_API_URL"];
const RECOMMENDED = {
  ML_INTERNAL_TOKEN: "service-to-service auth for the ML service (it refuses internal calls without it)",
  CORS_ORIGIN: "comma-separated list of allowed frontend origins",
  CLOUDINARY_CLOUD_NAME: "needed for solar/plantation proof uploads",
};

export function assertEnv(env = process.env, log = console) {
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  for (const [k, why] of Object.entries(RECOMMENDED)) {
    if (!env[k]) log.warn(`[config] ${k} is not set: ${why}`);
  }
  if (!env.ANTHROPIC_API_KEY && !env.GEMINI_API_KEY) {
    log.warn("[config] neither ANTHROPIC_API_KEY nor GEMINI_API_KEY is set: AI features are off (rule-based tips only, no assistant, no proof checks)");
  }
}

export function allowedOrigins(env = process.env) {
  return (env.CORS_ORIGIN || "http://localhost:3000").split(",").map((s) => s.trim()).filter(Boolean);
}
