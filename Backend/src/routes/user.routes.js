import { Router } from "express";
import { getUserDashboard, syncUser, redeemTokens, listRedemptions } from "../controllers/user.controller.js";
import { updateUserProfile } from "../controllers/profile.controller.js";

export default function userRoutes({ auth, limits }) {
  const router = Router();
  router.use(auth, limits.general);
  router.get("/dashboard", getUserDashboard);
  router.post("/sync", syncUser);
  router.patch("/profile", limits.write, updateUserProfile);
  router.get("/redemptions", listRedemptions);
  router.post("/redeem", limits.write, redeemTokens);
  return router;
}
