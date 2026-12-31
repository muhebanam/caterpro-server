import { createApp } from "./app.js";
import { connectMongo, disconnectMongo } from "./config/db.js";
import { env, mockPaymentAllowed, paymentMode, serverUrl } from "./config/env.js";

async function bootstrap() {
  const { client, db } = await connectMongo(env.MONGODB_URI);
  const app = await createApp(db, client, serverUrl);

  const server = app.listen(env.PORT, () => {
    console.log(`🚀 CaterPro API listening on ${serverUrl}`);
    console.log(`   health:  ${serverUrl}/api/health`);
    console.log(`   client:  ${env.CLIENT_URL}`);
    console.log(`   payment: ${paymentMode}${paymentMode === "mock" ? ` (allowed: ${mockPaymentAllowed})` : ""}`);
    console.log(`   ai:      ${env.GEMINI_API_KEY ? env.GEMINI_MODEL : "rules-based fallback"}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received — shutting down gracefully`);
    server.close(async () => {
      await disconnectMongo();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

bootstrap().catch((error) => {
  console.error("❌ Failed to start CaterPro API:", error);
  process.exit(1);
});
