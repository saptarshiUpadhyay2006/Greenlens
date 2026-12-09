// Server-side price list. The client sends a product id and quantity, never an amount.
// Keep in sync with frontend-temp/src/app/data/product.js (ids and prices).
export const CATALOG = {
  1: { name: "Bamboo Toothbrush", price: 1000 }, 2: { name: "Reusable Metal Bottle", price: 4000 },
  3: { name: "Organic Cotton Tote Bag", price: 2000 }, 4: { name: "Solar Lantern", price: 8000 },
  5: { name: "Plantable Seed Notebook", price: 2500 }, 6: { name: "Eco Soap Bar", price: 3000 },
  7: { name: "Bamboo Cutlery Set", price: 1500 }, 8: { name: "Beeswax Food Wraps", price: 800 },
  9: { name: "Compost Bin", price: 5000 }, 10: { name: "Reusable Coffee Cup", price: 1000 },
  11: { name: "Solar Phone Charger", price: 10000 }, 12: { name: "Recycled Paper Journal", price: 5000 },
  13: { name: "Amazon Rainforest Oak Conservation", price: 150 }, 14: { name: "Atlantic Ocean Plastic Cleanup", price: 80 },
  15: { name: "Renewable Wind Farm Expansion", price: 200 }, 16: { name: "Solar Irrigation Pump Support", price: 350 },
  17: { name: "Urban Rooftop Canopy Initiative", price: 120 },
};
export const MAX_QUANTITY = 10;
