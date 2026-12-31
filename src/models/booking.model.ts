import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "preparation",
  "in_progress",
  "completed",
  "rejected",
  "cancelled",
] as const;

export const PAYMENT_STATUSES = ["unpaid", "awaiting_payment", "paid", "refunded"] as const;

const menuSnapshotSchema = new Schema(
  {
    name: String,
    description: String,
    category: String,
    image: String,
  },
  { _id: false },
);

const statusHistorySchema = new Schema(
  {
    status: { type: String, required: true },
    at: { type: Date, default: Date.now },
    by: { type: String, default: "system" },
    note: { type: String, default: "" },
  },
  { _id: false },
);

const bookingSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, default: "" },
    customerPhone: { type: String, default: "" },
    managerId: { type: String, required: true, index: true },
    packageId: { type: Schema.Types.ObjectId, ref: "Package", required: true },
    packageSnapshot: {
      name: { type: String, required: true },
      image: { type: String, default: "" },
      pricePerPerson: { type: Number, required: true },
      categoryName: { type: String, default: "" },
      minGuests: { type: Number, default: 0 },
      menuItems: { type: [menuSnapshotSchema], default: [] },
      managerBusinessName: { type: String, default: "" },
    },
    eventType: { type: String, required: true },
    eventDate: { type: Date, required: true },
    eventLocation: { type: String, required: true },
    guestCount: { type: Number, required: true, min: 1 },
    specialInstructions: { type: String, default: "" },
    totalAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      default: "pending",
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "unpaid",
      index: true,
    },
    acceptedAt: { type: Date },
    completedAt: { type: Date },
    rejectionReason: { type: String, default: "" },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  { timestamps: true },
);

bookingSchema.index({ customerId: 1, createdAt: -1 });
bookingSchema.index({ managerId: 1, status: 1 });
bookingSchema.index({ eventDate: 1 });

export type BookingDocument = InferSchemaType<typeof bookingSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const BookingModel =
  (mongoose.models.Booking as mongoose.Model<BookingDocument>) ??
  mongoose.model<BookingDocument>("Booking", bookingSchema);
