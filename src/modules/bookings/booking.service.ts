import type { BookingDocument } from "../../models/booking.model.js";

export const STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ["confirmed", "rejected"],
  confirmed: ["preparation"],
  preparation: ["in_progress"],
  in_progress: ["completed"],
  completed: [],
  rejected: [],
  cancelled: [],
};

export const STATUS_LABELS: Record<string, string> = {
  pending: "Pending review",
  confirmed: "Confirmed",
  preparation: "Preparation",
  in_progress: "In progress",
  completed: "Completed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export function canTransition(from: string, to: string): boolean {
  return (STATUS_TRANSITIONS[from] ?? []).includes(to);
}

export function serializeBooking(booking: BookingDocument | Record<string, unknown>) {
  const doc = booking as Record<string, unknown>;
  const id = doc._id ? String(doc._id) : String(doc.id ?? "");
  return {
    ...doc,
    _id: undefined,
    id,
    packageId: doc.packageId ? String(doc.packageId) : "",
    package: doc.packageSnapshot,
    statusLabel: STATUS_LABELS[String(doc.status)] ?? String(doc.status),
    canPay:
      doc.status === "completed" &&
      doc.paymentStatus !== "paid" &&
      doc.paymentStatus !== "refunded",
  };
}
