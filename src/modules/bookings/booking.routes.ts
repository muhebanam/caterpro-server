import { Router } from "express";
import mongoose from "mongoose";
import { BookingModel } from "../../models/booking.model.js";
import { PackageModel } from "../../models/package.model.js";
import { authenticate, requireRole, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import {
  buildPaginationMeta,
  escapeRegex,
  generateBookingCode,
  parsePagination,
  roundMoney,
} from "../../utils/http.js";
import { bookingCreateSchema, bookingStatusSchema, cancelBookingSchema } from "../../validation/schemas.js";
import { canTransition, serializeBooking } from "./booking.service.js";

export const bookingRouter = Router();

async function findBookingForUser(id: string, userId: string, role: string) {
  const booking = await BookingModel.findById(id);
  if (!booking) throw new ApiError(404, "Booking not found");
  if (role !== "admin" && booking.customerId !== userId && booking.managerId !== userId) {
    throw new ApiError(403, "You do not have access to this booking");
  }
  return booking;
}

bookingRouter.post(
  "/",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const payload = bookingCreateSchema.parse(req.body);

    const packageDoc = await PackageModel.findOne({
      _id: payload.packageId,
      isPublished: true,
      isDeleted: false,
    }).lean();
    if (!packageDoc) throw new ApiError(404, "This catering package is not available");

    if (payload.guestCount < packageDoc.minGuests) {
      throw new ApiError(
        400,
        `This package requires a minimum of ${packageDoc.minGuests} guests`,
      );
    }
    if (packageDoc.maxGuests && payload.guestCount > packageDoc.maxGuests) {
      throw new ApiError(400, `This package supports up to ${packageDoc.maxGuests} guests`);
    }

    const totalAmount = roundMoney(packageDoc.pricePerPerson * payload.guestCount);

    const booking = await BookingModel.create({
      code: generateBookingCode(),
      customerId: user.id,
      customerName: user.name,
      customerEmail: user.email,
      customerPhone: payload.customerPhone,
      managerId: packageDoc.managerId,
      packageId: packageDoc._id,
      packageSnapshot: {
        name: packageDoc.name,
        image: packageDoc.image,
        pricePerPerson: packageDoc.pricePerPerson,
        categoryName: packageDoc.categoryName,
        minGuests: packageDoc.minGuests,
        menuItems: packageDoc.menuItems.map((item) => ({
          name: item.name,
          description: item.description,
          category: item.category,
          image: item.image,
        })),
        managerBusinessName: packageDoc.managerBusinessName,
      },
      eventType: payload.eventType,
      eventDate: payload.eventDate,
      eventLocation: payload.eventLocation,
      guestCount: payload.guestCount,
      specialInstructions: payload.specialInstructions ?? "",
      totalAmount,
      status: "pending",
      paymentStatus: "unpaid",
      statusHistory: [{ status: "pending", at: new Date(), by: user.id, note: "Booking request submitted" }],
    });

    res.status(201).json({
      success: true,
      message: "Booking request submitted. The catering manager will review it shortly.",
      data: serializeBooking(booking.toObject()),
    });
  }),
);

bookingRouter.get(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query = req.query as Record<string, string | undefined>;

    const filter: Record<string, unknown> = {};
    if (user.role === "customer") filter.customerId = user.id;
    if (user.role === "manager") filter.managerId = user.id;

    if (query.status) filter.status = query.status;
    if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
    if (query.q) {
      filter.$or = [
        { customerName: { $regex: escapeRegex(query.q), $options: "i" } },
        { code: { $regex: escapeRegex(query.q), $options: "i" } },
      ];
    }
    if (query.managerId && user.role === "admin") filter.managerId = query.managerId;
    if (query.eventDateFrom || query.eventDateTo) {
      const range: Record<string, Date> = {};
      if (query.eventDateFrom) range.$gte = new Date(query.eventDateFrom);
      if (query.eventDateTo) range.$lte = new Date(query.eventDateTo);
      filter.eventDate = range;
    }

    const [bookings, total] = await Promise.all([
      BookingModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      BookingModel.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: bookings.map((booking) => serializeBooking(booking as Record<string, unknown>)),
      meta: buildPaginationMeta(total, page, limit),
    });
  }),
);

bookingRouter.get(
  "/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, "Invalid booking id");
    const booking = await findBookingForUser(req.params.id, user.id, user.role);
    res.json({ success: true, data: serializeBooking(booking.toObject()) });
  }),
);

bookingRouter.patch(
  "/:id/cancel",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const payload = cancelBookingSchema.parse(req.body ?? {});
    const booking = await findBookingForUser(req.params.id, user.id, user.role);

    if (booking.customerId !== user.id) {
      throw new ApiError(403, "You can only cancel your own booking");
    }
    if (booking.status !== "pending") {
      throw new ApiError(400, "Only pending booking requests can be cancelled");
    }

    booking.status = "cancelled";
    booking.statusHistory.push({
      status: "cancelled",
      at: new Date(),
      by: user.id,
      note: payload.reason || "Cancelled by customer",
    });
    await booking.save();

    res.json({ success: true, message: "Booking request cancelled", data: serializeBooking(booking.toObject()) });
  }),
);

bookingRouter.patch(
  "/:id/status",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const payload = bookingStatusSchema.parse(req.body);
    const booking = await findBookingForUser(req.params.id, user.id, user.role);

    if (!canTransition(booking.status, payload.status)) {
      throw new ApiError(
        400,
        `Cannot move a booking from "${booking.status}" to "${payload.status}"`,
      );
    }

    if (user.role === "manager") {
      const allowedForManager = ["confirmed", "rejected", "preparation", "in_progress", "completed"];
      if (!allowedForManager.includes(payload.status)) {
        throw new ApiError(403, "This status change requires an administrator");
      }
    }

    booking.status = payload.status;
    if (payload.status === "confirmed") booking.acceptedAt = new Date();
    if (payload.status === "rejected") booking.rejectionReason = payload.note || "";
    if (payload.status === "completed") {
      booking.completedAt = new Date();
      if (booking.paymentStatus === "unpaid") booking.paymentStatus = "awaiting_payment";
    }
    booking.statusHistory.push({
      status: payload.status,
      at: new Date(),
      by: user.id,
      note: payload.note || "",
    });
    await booking.save();

    res.json({
      success: true,
      message: `Booking moved to "${payload.status}"`,
      data: serializeBooking(booking.toObject()),
    });
  }),
);

bookingRouter.get(
  "/:id/timeline",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const booking = await findBookingForUser(req.params.id, user.id, user.role);
    res.json({ success: true, data: booking.statusHistory });
  }),
);
