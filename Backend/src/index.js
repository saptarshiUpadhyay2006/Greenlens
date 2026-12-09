import "dotenv/config"; // must be the first import: later modules read process.env
import connectDB from "./db/index.js";
import { createApp } from "./app.js";
import { assertEnv } from "./config/env.js";

assertEnv();
const app = createApp();
const port = process.env.PORT || 8000;

connectDB()
  .then(() => app.listen(port, () => console.log(`Server running at port ${port}`)))
  .catch((err) => console.error("Startup failed", err));
