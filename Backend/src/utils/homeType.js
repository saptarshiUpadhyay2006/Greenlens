// One canonical spelling per housing type, used for storage and for the ML service.
const MAP = {
  apartment: "Apartment", flat: "Apartment", bungalow: "Bungalow", villa: "Villa",
  "independent house": "Independent House", independenthouse: "Independent House",
  farmhouse: "Farmhouse", "farm house": "Farmhouse", house: "House", other: "Other",
};
export const HOME_TYPES = [...new Set(Object.values(MAP))];

export function normalizeHomeType(value) {
  if (value == null) return null;
  const key = String(value).trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  return MAP[key] ?? MAP[key.replace(/ /g, "")] ?? null;
}
