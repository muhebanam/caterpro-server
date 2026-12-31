import { MongoMemoryServer } from "mongodb-memory-server";

const port = Number(process.env.MEMORY_DB_PORT ?? 27018);
const mongod = await MongoMemoryServer.create({
  instance: { port, dbName: "caterpro" },
});

console.log(`MEMORY_MONGO_URI=${mongod.getUri("caterpro")}`);
console.log("Local in-memory MongoDB is running. Press Ctrl+C to stop.");

const shutdown = async () => {
  await mongod.stop();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

setInterval(() => {}, 1 << 30);
