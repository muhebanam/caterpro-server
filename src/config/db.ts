import mongoose from "mongoose";
import { MongoClient, type Db } from "mongodb";

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;

function resolveDbName(uri: string): string {
  try {
    const normalized = uri.replace("mongodb+srv://", "https://").replace("mongodb://", "http://");
    const pathname = new URL(normalized).pathname.replace(/^\//, "");
    return pathname || "caterpro";
  } catch {
    return "caterpro";
  }
}

export async function connectMongo(uri: string): Promise<{ client: MongoClient; db: Db }> {
  if (mongoClient && mongoDb) {
    return { client: mongoClient, db: mongoDb };
  }

  const dbName = resolveDbName(uri);

  mongoClient = new MongoClient(uri);
  await mongoClient.connect();
  mongoDb = mongoClient.db(dbName);

  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  console.log(`✅ MongoDB connected (db: ${mongoDb.databaseName})`);

  return { client: mongoClient, db: mongoDb };
}

export function getMongoDb(): Db {
  if (!mongoDb) {
    throw new Error("Database not connected. Call connectMongo() first.");
  }
  return mongoDb;
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
  if (mongoClient) {
    await mongoClient.close();
  }
  mongoClient = null;
  mongoDb = null;
}
