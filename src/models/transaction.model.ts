import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const TRANSACTION_STATUSES = ["pending", "paid", "failed", "refunded"] as const;

const transactionSchema = new Schema(
  {
    transactionId: { type: String, required: true, unique: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    bookingCode: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, default: "" },
    managerId: { type: String, required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    provider: { type: String, enum: ["sslcommerz", "mock"], default: "sslcommerz" },
    providerTransactionId: { type: String, default: "" },
    method: { type: String, default: "" },
    status: {
      type: String,
      enum: TRANSACTION_STATUSES,
      default: "pending",
      index: true,
    },
    gatewayUrl: { type: String, default: "" },
    failureReason: { type: String, default: "" },
    paidAt: { type: Date },
    rawResponse: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

transactionSchema.index({ status: 1, createdAt: -1 });

export type TransactionDocument = InferSchemaType<typeof transactionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const TransactionModel =
  (mongoose.models.Transaction as mongoose.Model<TransactionDocument>) ??
  mongoose.model<TransactionDocument>("Transaction", transactionSchema);
