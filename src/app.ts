import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { toNodeHandler } from "better-auth/node";
import type { Db, MongoClient } from "mongodb";
import { env } from "./config/env.js";
import { createAuth } from "./auth/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { categoryRouter } from "./modules/categories/category.routes.js";
import { packageRouter } from "./modules/packages/package.routes.js";
import { bookingRouter } from "./modules/bookings/booking.routes.js";
import { paymentRouter } from "./modules/payments/payment.routes.js";
import { reviewRouter } from "./modules/reviews/review.routes.js";
import { profileRouter } from "./modules/profile/profile.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { statsRouter } from "./modules/stats/stats.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { mediaRouter } from "./modules/media/media.routes.js";

export async function createApp(db: Db, client: MongoClient, authUrl: string) {
  const auth = createAuth(db, client);

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.locals.authUrl = authUrl;

  const allowedOrigins = env.CLIENT_URL.split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ""))) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    }),
  );

  app.all("/api/auth/*", toNodeHandler(auth));


  app.use(express.json({ limit: "4mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));
  app.use(cookieParser());

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "CaterPro API is running",
      docs: "/api/health",
    });
  });

  app.use("/api/health", healthRouter);
  app.use("/api/categories", categoryRouter);
  app.use("/api/packages", packageRouter);
  app.use("/api/bookings", bookingRouter);
  app.use("/api/payments", paymentRouter);
  app.use("/api/reviews", reviewRouter);
  app.use("/api/profile", profileRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/stats", statsRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/media", mediaRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
