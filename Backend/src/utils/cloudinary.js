import { v2 as cloudinary } from "cloudinary";
import { ApiError } from "./apiError.js";

let configured = false;
async function defaultUploader(buffer, { folder = "greenlens" } = {}) {
  if (!configured) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
    configured = true;
  }
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ resource_type: "auto", folder }, (err, result) => (err ? reject(err) : resolve(result)))
      .end(buffer);
  });
}

let uploader = defaultUploader;
/** Tests inject a fake uploader; production uses Cloudinary. */
export const setUploader = (fn) => { uploader = fn || defaultUploader; };

/** Upload an in-memory file. Nothing is written to local disk. Returns the https URL. */
export async function uploadBuffer(buffer, opts) {
  try {
    const result = await uploader(buffer, opts);
    if (!result?.secure_url) throw new Error("no url returned");
    return result.secure_url;
  } catch (err) {
    console.error("Upload failed:", err.message);
    throw new ApiError(502, "Could not store the uploaded file. Please try again.");
  }
}
