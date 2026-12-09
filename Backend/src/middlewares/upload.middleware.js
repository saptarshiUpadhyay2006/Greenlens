import multer from "multer";
import { ApiError } from "../utils/apiError.js";

const MAX_BYTES = 8 * 1024 * 1024;
const make = (types) =>
  multer({
    storage: multer.memoryStorage(), // never touches local disk, so nothing is left in a public folder
    limits: { fileSize: MAX_BYTES, files: 1, fields: 30 },
    fileFilter: (req, file, cb) =>
      types.includes(file.mimetype) ? cb(null, true) : cb(new ApiError(415, "Unsupported file type.")),
  });

export const billUpload = make(["application/pdf", "image/jpeg", "image/png"]);
export const imageUpload = make(["image/jpeg", "image/png", "image/webp"]);
export const proofUpload = make(["application/pdf", "image/jpeg", "image/png"]);
