import { Router } from "express";
import mongoose from "mongoose";
import { mockPaymentAllowed, paymentMode } from "../../config/env.js";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  const states: Record<number, string> = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
    99: "uninitialized",
  };

  res.json({
    success: true,
    data: {
      status: "ok",
      service: "CaterPro API",
      db: states[mongoose.connection.readyState] ?? "unknown",
      paymentMode: paymentMode === "mock" && !mockPaymentAllowed ? "unconfigured" : paymentMode,
      uptime: Math.round(process.uptime()),
      time: new Date().toISOString(),
    },
  });
});
