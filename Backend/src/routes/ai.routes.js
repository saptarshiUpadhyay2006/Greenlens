import { Router } from "express";
import { aiStatus, getAiRecommendations, postChat } from "../controllers/ai.controller.js";

export default function aiRoutes({ auth, limits }) {
  const router = Router();
  router.use(auth, limits.general);
  router.get("/status", aiStatus);
  router.get("/recommendations", limits.ai, getAiRecommendations);
  router.post("/chat", limits.ai, postChat);
  return router;
}
