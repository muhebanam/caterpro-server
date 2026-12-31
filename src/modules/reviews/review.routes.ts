import { Router } from "express";
import mongoose from "mongoose";
import { BookingModel } from "../../models/booking.model.js";
import { PackageModel } from "../../models/package.model.js";
import { ReviewModel } from "../../models/review.model.js";
import { UserModel } from "../../models/user.model.js";
import { authenticate, requireRole, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import { buildPaginationMeta, parsePagination } from "../../utils/http.js";
import { reviewSchema } from "../../validation/schemas.js";

export const reviewRouter = Router();

async function refreshPackageRating(packageId: mongoose.Types.ObjectId) {
  const stats = await ReviewModel.aggregate([
    { $match: { packageId, isVisible: true } },
    { $group: { _id: "$packageId", average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);

  const row = stats[0];
  await PackageModel.updateOne(
    { _id: packageId },
    {
      $set: {
        ratingAverage: row ? Math.round(row.average * 10) / 10 : 0,
        ratingCount: row ? row.count : 0,
      },
    },
  );
}

reviewRouter.post(
  "/",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const payload = reviewSchema.parse(req.body);

    const booking = await BookingModel.findById(payload.bookingId);
    if (!booking) throw new ApiError(404, "Booking not found");
    if (booking.customerId !== user.id) {
      throw new ApiError(403, "You can only review your own booking");
    }
    if (booking.status !== "completed") {
      throw new ApiError(400, "You can review a service once it is completed");
    }
    if (booking.paymentStatus !== "paid") {
      throw new ApiError(400, "Please complete the payment before leaving a review");
    }

    const existing = await ReviewModel.findOne({ bookingId: booking._id });
    if (existing) throw new ApiError(409, "You have already reviewed this booking");

    const profile = await UserModel.findById(user.id).lean();

    const review = await ReviewModel.create({
      bookingId: booking._id,
      packageId: booking.packageId,
      managerId: booking.managerId,
      customerId: user.id,
      customerName: user.name,
      customerImage: profile?.image ?? "",
      rating: payload.rating,
      comment: payload.comment ?? "",
    });

    await refreshPackageRating(booking.packageId);

    res.status(201).json({
      success: true,
      message: "Thanks for sharing your experience",
      data: review,
    });
  }),
);

reviewRouter.get(
  "/package/:packageId",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const filter = { packageId: req.params.packageId, isVisible: true };

    const [reviews, total] = await Promise.all([
      ReviewModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      ReviewModel.countDocuments(filter),
    ]);

    res.json({ success: true, data: reviews, meta: buildPaginationMeta(total, page, limit) });
  }),
);

reviewRouter.get(
  "/featured",
  asyncHandler(async (_req, res) => {
    const reviews = await ReviewModel.find({ isVisible: true, rating: { $gte: 4 } })
      .sort({ createdAt: -1 })
      .limit(6)
      .lean();
    res.json({ success: true, data: reviews });
  }),
);

reviewRouter.get(
  "/mine",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const reviews = await ReviewModel.find({ customerId: user.id }).sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: reviews });
  }),
);

reviewRouter.get(
  "/manager",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const filter = user.role === "manager" ? { managerId: user.id } : {};
    const reviews = await ReviewModel.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ success: true, data: reviews });
  }),
);
