import { connectMongo, disconnectMongo } from "../config/db.js";
import { env } from "../config/env.js";
import { seed } from "./seed.js";

const { client, db } = await connectMongo(env.MONGODB_URI);

try {
  await seed(db, client);
} catch (error) {
  console.error("❌ Seed failed:", error);
  process.exitCode = 1;
} finally {
  await disconnectMongo();
}
