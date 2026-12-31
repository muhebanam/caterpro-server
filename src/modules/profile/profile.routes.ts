import { Router } from "express";
import { UserModel, toPublicUser } from "../../models/user.model.js";
import { ManagerApplicationModel } from "../../models/manager-application.model.js";
import { authenticate, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import { managerApplicationSchema, profileUpdateSchema } from "../../validation/schemas.js";

export const profileRouter = Router();

profileRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const doc = await UserModel.findById(user.id).lean();
    if (!doc) throw new ApiError(404, "Profile not found");

    const application = await ManagerApplicationModel.findOne({ userId: user.id })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: { ...toPublicUser(doc), latestApplication: application ?? null },
    });
  }),
);

profileRouter.patch(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const payload = profileUpdateSchema.parse(req.body);

    const businessFields = ["businessName", "businessDescription", "businessLogo"] as const;
    const update: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(payload)) {
      if (value === undefined) continue;
      if ((businessFields as readonly string[]).includes(key) && user.role === "customer") {
        throw new ApiError(403, "Business information is available for catering managers only");
      }
      update[key] = value;
    }

    if (!Object.keys(update).length) {
      throw new ApiError(400, "Nothing to update");
    }

    update.updatedAt = new Date();
    const doc = await UserModel.findByIdAndUpdate(user.id, { $set: update }, { new: true }).lean();
    if (!doc) throw new ApiError(404, "Profile not found");

    res.json({ success: true, message: "Profile updated", data: toPublicUser(doc) });
  }),
);

profileRouter.post(
  "/manager-application",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    if (user.role === "admin") throw new ApiError(400, "Admins already manage the platform");
    if (user.role === "manager") throw new ApiError(400, "You are already a catering manager");

    const payload = managerApplicationSchema.parse(req.body);

    const pending = await ManagerApplicationModel.findOne({ userId: user.id, status: "pending" });
    if (pending) {
      throw new ApiError(409, "You already have a pending partner application");
    }

    const application = await ManagerApplicationModel.create({
      ...payload,
      userId: user.id,
      applicantName: user.name,
      email: user.email,
    });

    await UserModel.updateOne({ _id: user.id }, { $set: { managerStatus: "pending" } });

    res.status(201).json({
      success: true,
      message: "Application submitted. Our team will review it shortly.",
      data: application,
    });
  }),
);

profileRouter.get(
  "/manager-application",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const application = await ManagerApplicationModel.findOne({ userId: user.id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, data: application ?? null });
  }),
);
