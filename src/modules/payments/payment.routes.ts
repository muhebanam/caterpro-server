import { Router } from "express";
import { BookingModel } from "../../models/booking.model.js";
import { TransactionModel } from "../../models/transaction.model.js";
import { authenticate, requireRole, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import {
  buildPaginationMeta,
  generateTransactionId,
  parsePagination,
} from "../../utils/http.js";
import { env, isProduction, mockPaymentAllowed, paymentMode, serverUrl } from "../../config/env.js";
import { createSslcommerzSession, validateSslcommerzPayment } from "./sslcommerz.js";

export const paymentRouter = Router();

async function markPaid(
  transactionId: string,
  providerTransactionId: string,
  method: string,
  raw: unknown,
) {
  const existing = await TransactionModel.findOne({ transactionId });
  if (!existing) {
    throw new ApiError(404, "Transaction not found");
  }
  if (existing.status === "paid") return existing;
  if (existing.status !== "pending") {
    throw new ApiError(409, "This transaction can no longer be completed");
  }

  const booking = await BookingModel.findById(existing.bookingId);
  if (!booking) throw new ApiError(404, "Booking linked to this transaction was not found");

  if (booking.status !== "completed") {
    throw new ApiError(400, "Payment is only allowed after the event is completed");
  }
  if (booking.paymentStatus === "paid") {
    throw new ApiError(409, "This booking is already paid");
  }

  const updatedBooking = await BookingModel.findOneAndUpdate(
    { _id: booking._id, status: "completed", paymentStatus: { $ne: "paid" } },
    { $set: { paymentStatus: "paid" } },
    { new: true },
  );
  if (!updatedBooking) {
    throw new ApiError(409, "This booking can no longer be marked paid");
  }

  const transaction = await TransactionModel.findOneAndUpdate(
    { _id: existing._id, status: "pending" },
    {
      $set: {
        status: "paid",
        paidAt: new Date(),
        providerTransactionId,
        method,
        rawResponse: raw,
      },
    },
    { new: true },
  );

  if (!transaction) {
    const latest = await TransactionModel.findById(existing._id);
    if (latest?.status === "paid") return latest;
    await BookingModel.updateOne(
      { _id: booking._id, paymentStatus: "paid" },
      { $set: { paymentStatus: booking.paymentStatus } },
    );
    throw new ApiError(409, "This transaction can no longer be completed");
  }

  await TransactionModel.updateMany(
    { bookingId: booking._id, _id: { $ne: transaction._id }, status: "pending" },
    { $set: { status: "failed", failureReason: "Superseded by a successful payment" } },
  );

  return transaction;
}

async function markFailed(transactionId: string, reason: string, raw?: unknown) {
  await TransactionModel.updateOne(
    { transactionId, status: "pending" },
    { $set: { status: "failed", failureReason: reason, rawResponse: raw } },
  );
}

paymentRouter.post(
  "/initiate",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { bookingId } = req.body as { bookingId?: string };
    if (!bookingId) throw new ApiError(400, "bookingId is required");
    if (paymentMode === "mock" && !mockPaymentAllowed) {
      throw new ApiError(
        503,
        "Online payment is not configured yet. Please contact support or try again later.",
      );
    }

    const booking = await BookingModel.findById(bookingId);
    if (!booking) throw new ApiError(404, "Booking not found");
    if (booking.customerId !== user.id) {
      throw new ApiError(403, "You can only pay for your own booking");
    }
    if (booking.status !== "completed") {
      throw new ApiError(400, "Payment becomes available once the event is marked completed");
    }
    if (booking.paymentStatus === "paid") {
      throw new ApiError(409, "This booking has already been paid");
    }

    const paid = await TransactionModel.findOne({ bookingId: booking._id, status: "paid" });
    if (paid) throw new ApiError(409, "This booking already has a successful payment");

    const existingPending = await TransactionModel.findOne({
      bookingId: booking._id,
      status: "pending",
      createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) },
    });

    if (existingPending?.gatewayUrl) {
      res.json({
        success: true,
        data: {
          transactionId: existingPending.transactionId,
          gatewayUrl: existingPending.gatewayUrl,
          amount: existingPending.amount,
          mode: existingPending.provider,
        },
      });
      return;
    }

    const transactionId = generateTransactionId();
    const transaction = await TransactionModel.create({
      transactionId,
      bookingId: booking._id,
      bookingCode: booking.code,
      customerId: user.id,
      customerName: user.name,
      managerId: booking.managerId,
      amount: booking.totalAmount,
      provider: paymentMode === "mock" ? "mock" : "sslcommerz",
      status: "pending",
    });

    let gatewayUrl: string;

    if (paymentMode === "mock") {
      gatewayUrl = `${env.CLIENT_URL}/payment/gateway/${transactionId}`;
    } else {
      const result = await createSslcommerzSession({
        transactionId,
        amount: booking.totalAmount,
        customerName: user.name,
        customerEmail: user.email,
        customerPhone: booking.customerPhone,
        customerAddress: booking.eventLocation,
        productName: `${booking.packageSnapshot?.name ?? "Catering package"} (${booking.code})`,
        successUrl: `${serverUrl}/api/payments/sslcommerz/success`,
        failUrl: `${serverUrl}/api/payments/sslcommerz/fail`,
        cancelUrl: `${serverUrl}/api/payments/sslcommerz/cancel`,
        ipnUrl: `${serverUrl}/api/payments/sslcommerz/ipn`,
      });
      gatewayUrl = result.gatewayUrl;
      transaction.rawResponse = result.raw;
    }

    transaction.gatewayUrl = gatewayUrl;
    await transaction.save();

    res.status(201).json({
      success: true,
      data: {
        transactionId,
        gatewayUrl,
        amount: transaction.amount,
        mode: transaction.provider,
      },
    });
  }),
);

paymentRouter.post(
  "/mock/:transactionId/pay",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    if (paymentMode !== "mock" || !mockPaymentAllowed) {
      throw new ApiError(403, "Simulated payments are disabled");
    }
    const user = requireUser(req);
    const transaction = await TransactionModel.findOne({
      transactionId: req.params.transactionId,
    });
    if (!transaction) throw new ApiError(404, "Transaction not found");
    if (transaction.customerId !== user.id) throw new ApiError(403, "This transaction is not yours");

    await markPaid(transaction.transactionId, `MOCK-${Date.now()}`, "Simulated card", {
      simulated: true,
      paidAt: new Date().toISOString(),
    });

    res.json({ success: true, message: "Payment completed (simulated gateway)" });
  }),
);

paymentRouter.post(
  "/mock/:transactionId/fail",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    if (paymentMode !== "mock" || !mockPaymentAllowed) {
      throw new ApiError(403, "Simulated payments are disabled");
    }
    const user = requireUser(req);
    const transaction = await TransactionModel.findOne({
      transactionId: req.params.transactionId,
    });
    if (!transaction) throw new ApiError(404, "Transaction not found");
    if (transaction.customerId !== user.id) throw new ApiError(403, "This transaction is not yours");

    await markFailed(transaction.transactionId, "Simulated failure", { simulated: true });
    res.json({ success: true, message: "Payment marked as failed (simulated gateway)" });
  }),
);

paymentRouter.post(
  "/sslcommerz/success",
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, string>;
    const transactionId = body.tran_id || body.value_a;

    try {
      if (!transactionId || !body.val_id) throw new Error("Missing payment reference");
      const validation = await validateSslcommerzPayment(body.val_id);
      const transaction = await TransactionModel.findOne({ transactionId });
      if (!transaction) throw new Error("Unknown transaction");

      const validStatus = ["VALID", "VALIDATED"].includes(validation.status);
      const amountMatches =
        Math.abs(Number(validation.amount) - transaction.amount) < 0.01 &&
        validation.tran_id === transaction.transactionId;

      if (!validStatus || !amountMatches) {
        throw new Error("Payment validation failed");
      }

      await markPaid(
        transaction.transactionId,
        validation.bank_tran_id || body.bank_tran_id || "",
        validation.card_type || body.card_type || "Online payment",
        validation,
      );

      res.redirect(`${env.CLIENT_URL}/payment/success?txn=${transaction.transactionId}`);
    } catch (error) {
      console.error("SSLCommerz success handler failed:", error);
      await markFailed(String(transactionId ?? ""), "Validation failed");
      res.redirect(`${env.CLIENT_URL}/payment/failed?txn=${transactionId ?? ""}`);
    }
  }),
);

paymentRouter.post(
  "/sslcommerz/fail",
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, string>;
    await markFailed(body.tran_id ?? "", body.error ?? "Payment failed at gateway", body);
    res.redirect(`${env.CLIENT_URL}/payment/failed?txn=${body.tran_id ?? ""}`);
  }),
);

paymentRouter.post(
  "/sslcommerz/cancel",
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, string>;
    await markFailed(body.tran_id ?? "", "Customer cancelled the payment", body);
    res.redirect(`${env.CLIENT_URL}/payment/failed?txn=${body.tran_id ?? ""}&cancelled=true`);
  }),
);

paymentRouter.post(
  "/sslcommerz/ipn",
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, string>;
    try {
      if (!body.tran_id || !body.val_id) throw new Error("Incomplete IPN payload");
      const validation = await validateSslcommerzPayment(body.val_id);
      if (!["VALID", "VALIDATED"].includes(validation.status)) {
        throw new Error("Invalid IPN validation status");
      }
      await markPaid(
        body.tran_id,
        validation.bank_tran_id || "",
        validation.card_type || "Online payment",
        validation,
      );
    } catch (error) {
      console.error("SSLCommerz IPN failed:", error);
    }
    res.json({ received: true });
  }),
);

paymentRouter.get(
  "/mine",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const filter: Record<string, unknown> = { customerId: user.id };
    if (req.query.status) filter.status = req.query.status;

    const [transactions, total] = await Promise.all([
      TransactionModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      TransactionModel.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: transactions,
      meta: buildPaginationMeta(total, page, limit),
    });
  }),
);

paymentRouter.get(
  "/manager",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const filter: Record<string, unknown> = user.role === "manager" ? { managerId: user.id } : {};
    if (req.query.status) filter.status = req.query.status;

    const [transactions, total] = await Promise.all([
      TransactionModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      TransactionModel.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: transactions,
      meta: buildPaginationMeta(total, page, limit),
    });
  }),
);

paymentRouter.get(
  "/:transactionId",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const transaction = await TransactionModel.findOne({ transactionId: req.params.transactionId }).lean();
    if (!transaction) throw new ApiError(404, "Transaction not found");
    if (
      user.role !== "admin" &&
      transaction.customerId !== user.id &&
      transaction.managerId !== user.id
    ) {
      throw new ApiError(403, "You do not have access to this transaction");
    }
    res.json({ success: true, data: transaction });
  }),
);

if (isProduction) {
  console.log(`💳 Payment mode: ${paymentMode} (mock allowed: ${mockPaymentAllowed})`);
}
