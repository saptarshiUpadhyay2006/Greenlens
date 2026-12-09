import { Router } from "express";
import {
  listElectricity, scanBill, submitElectricity, validateElectricity,
} from "../controllers/electricity.controller.js";
import { logSolarGeneration } from "../controllers/solar.controller.js";
import { logTrip } from "../controllers/trip.controller.js";
import { logGreenPurchase } from "../controllers/purchase.controller.js";
import { logPlanting } from "../controllers/plantation.controller.js";
import { billUpload, imageUpload, proofUpload } from "../middlewares/upload.middleware.js";

export default function submitRoutes({ auth, limits }) {
  const router = Router();
  router.use(auth, limits.general);

  router.get("/electricity", listElectricity);
  router.post("/electricity/scan", limits.scan, billUpload.single("bill"), scanBill);
  router.post("/electricity/validate", limits.write, validateElectricity);
  router.post("/electricity", limits.write, submitElectricity);

  router.post("/solar", limits.proof, proofUpload.single("solarBillProof"), logSolarGeneration);
  router.post("/plantation", limits.proof, imageUpload.single("plantImage"), logPlanting);
  router.post("/transport", limits.write, logTrip);
  router.post("/purchase", limits.write, logGreenPurchase);
  return router;
}
