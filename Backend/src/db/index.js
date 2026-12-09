import mongoose from "mongoose";
import { DB_NAME } from "../constants.js";

const hasDbName = (uri) => /^mongodb(?:\+srv)?:\/\/[^/]+\/[^/?]+/.test(uri);

const connectDB = async () => {
  try {
    const uri = process.env.MONGODB_URI;
    // Use the database named in the URI; only fall back to DB_NAME when there is none.
    const conn = await mongoose.connect(uri, hasDbName(uri) ? {} : { dbName: DB_NAME });
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.error("MongoDB connection error:", error.message);
    process.exit(1);
  }
};

export default connectDB;
