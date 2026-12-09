import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { Address, User } from "../models/models.js";
import { normalizeHomeType } from "../utils/homeType.js";
import { toNumber, toText } from "../utils/validate.js";

const opt = (v, name, o = {}) => toText(v, name, { required: false, ...o });

export const updateUserProfile = asyncHandler(async (req, res) => {
  const user = await User.findOne({ clerkId: req.auth.userId });
  if (!user) throw new ApiError(404, "User not found");
  const b = req.body ?? {};

  const address = Object.fromEntries(Object.entries({
    address: opt(b.address, "Address", { max: 200 }), city: opt(b.city, "City", { max: 80 }),
    state: opt(b.state, "State", { max: 80 }), pinCode: opt(b.pinCode, "PIN code", { max: 12 }),
    nationality: opt(b.nationality, "Nationality", { max: 60 }), tenure: opt(b.tenure, "Tenure", { max: 10 }),
    floorNo: opt(b.floorNo, "Floor", { max: 10 }),
    carpetArea: toNumber(b.carpetArea, "Carpet area", { required: false, min: 20, max: 100000 }),
    storey: toNumber(b.storey, "Storey", { required: false, min: 0, max: 200, integer: true }),
    homeType: b.homeType ? normalizeHomeType(b.homeType) ?? (() => { throw new ApiError(400, "Unknown housing type."); })() : null,
  }).filter(([, v]) => v !== null && v !== undefined));
  const updated = await Address.findOneAndUpdate({ _id: user.addressId }, { $set: address }, { new: true, upsert: true, runValidators: true });

  const $set = { addressId: updated._id };
  for (const [k, v] of Object.entries({ fullName: opt(b.fullName, "Name", { max: 80 }), ph1: opt(b.ph1, "Phone", { max: 20 }),
    ph2: opt(b.ph2, "Phone", { max: 20 }), gender: opt(b.gender, "Gender", { max: 10 }), dob: opt(b.dob, "Date of birth", { max: 10 }) })) {
    if (v) $set[k] = v;
  }
  const saved = await User.findByIdAndUpdate(user._id, { $set }, { new: true, runValidators: true });
  return res.status(200).json(new ApiResponse(200, { fullName: saved.fullName, address: updated }, "Profile updated successfully"));
});
