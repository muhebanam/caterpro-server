import { Router } from "express";
import mongoose from "mongoose";
import { CategoryModel } from "../../models/category.model.js";
import { PackageModel } from "../../models/package.model.js";
import { BookingModel } from "../../models/booking.model.js";
import { authenticate, optionalAuth, requireRole, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import {
  buildPaginationMeta,
  escapeRegex,
  parsePagination,
  slugify,
} from "../../utils/http.js";
import { packageCreateSchema, packageUpdateSchema } from "../../validation/schemas.js";

export const packageRouter = Router();

const SORT_OPTIONS: Record<string, Record<string, 1 | -1>> = {
  price_asc: { pricePerPerson: 1 },
  price_desc: { pricePerPerson: -1 },
  newest: { createdAt: -1 },
  rating: { ratingAverage: -1, ratingCount: -1 },
  name: { name: 1 },
};

function serializePackage(doc: Record<string, unknown>) {
  return {
    ...doc,
    id: String((doc._id as mongoose.Types.ObjectId).toString()),
    _id: undefined,
    menuItems: ((doc.menuItems as Array<Record<string, unknown>>) ?? []).map((item) => ({
      ...item,
      id: String(item._id ?? ""),
      _id: undefined,
    })),
  };
}

async function resolveCategory(categoryId: string) {
  const category = await CategoryModel.findById(categoryId);
  if (!category) throw new ApiError(400, "Selected catering category does not exist");
  return category;
}

packageRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query = req.query as Record<string, string | undefined>;

    const filter: Record<string, unknown> = { isPublished: true, isDeleted: false };

    if (query.q) {
      filter.name = { $regex: escapeRegex(query.q), $options: "i" };
    }
    if (query.category) {
      filter.categorySlug = query.category;
    }
    if (query.minPrice || query.maxPrice) {
      const price: Record<string, number> = {};
      const min = Number(query.minPrice);
      const max = Number(query.maxPrice);
      if (Number.isFinite(min) && min > 0) price.$gte = min;
      if (Number.isFinite(max) && max > 0) price.$lte = max;
      if (Object.keys(price).length) filter.pricePerPerson = price;
    }
    if (query.featured === "true") filter.isFeatured = true;
    if (query.managerId) filter.managerId = query.managerId;

    const sort = SORT_OPTIONS[query.sort ?? ""] ?? SORT_OPTIONS.newest;

    const [packages, total] = await Promise.all([
      PackageModel.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      PackageModel.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: packages.map((item) => serializePackage(item as Record<string, unknown>)),
      meta: buildPaginationMeta(total, page, limit),
    });
  }),
);

packageRouter.get(
  "/mine",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const filter: Record<string, unknown> = { isDeleted: false };
    if (user.role === "manager") filter.managerId = user.id;

    const packages = await PackageModel.find(filter).sort({ createdAt: -1 }).lean();
    res.json({
      success: true,
      data: packages.map((item) => serializePackage(item as Record<string, unknown>)),
    });
  }),
);

packageRouter.get(
  "/:identifier",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { identifier } = req.params;
    const filter = mongoose.isValidObjectId(identifier)
      ? { _id: identifier, isDeleted: false }
      : { slug: identifier, isDeleted: false };

    const packageDoc = await PackageModel.findOne(filter).lean();
    if (!packageDoc || (!packageDoc.isPublished && !req.user)) {
      throw new ApiError(404, "Catering package not found");
    }

    const related = await PackageModel.find({
      categoryId: packageDoc.categoryId,
      _id: { $ne: packageDoc._id },
      isPublished: true,
      isDeleted: false,
    })
      .limit(3)
      .lean();

    res.json({
      success: true,
      data: {
        ...serializePackage(packageDoc as Record<string, unknown>),
        relatedPackages: related.map((item) => serializePackage(item as Record<string, unknown>)),
      },
    });
  }),
);

packageRouter.post(
  "/",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const payload = packageCreateSchema.parse(req.body);
    const category = await resolveCategory(payload.categoryId);

    let slug = slugify(payload.name);
    if (await PackageModel.exists({ slug })) {
      slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const packageDoc = await PackageModel.create({
      ...payload,
      slug,
      categorySlug: category.slug,
      categoryName: category.name,
      managerId: user.id,
      managerName: user.name,
      managerBusinessName: user.role === "admin" ? "CaterPro Signature" : user.name,
    });

    res.status(201).json({
      success: true,
      message: "Catering package created successfully",
      data: serializePackage(packageDoc.toObject() as Record<string, unknown>),
    });
  }),
);

packageRouter.patch(
  "/:id",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const payload = packageUpdateSchema.parse(req.body);

    const packageDoc = await PackageModel.findOne({ _id: req.params.id, isDeleted: false });
    if (!packageDoc) throw new ApiError(404, "Catering package not found");
    if (user.role === "manager" && packageDoc.managerId !== user.id) {
      throw new ApiError(403, "You can only edit your own catering packages");
    }

    if (payload.categoryId) {
      const category = await resolveCategory(payload.categoryId);
      payload.categoryId = category._id.toString() as unknown as typeof payload.categoryId;
      packageDoc.categorySlug = category.slug;
      packageDoc.categoryName = category.name;
    }

    Object.assign(packageDoc, payload);
    await packageDoc.save();

    res.json({
      success: true,
      message: "Package updated",
      data: serializePackage(packageDoc.toObject() as Record<string, unknown>),
    });
  }),
);

packageRouter.delete(
  "/:id",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const packageDoc = await PackageModel.findOne({ _id: req.params.id, isDeleted: false });
    if (!packageDoc) throw new ApiError(404, "Catering package not found");
    if (user.role === "manager" && packageDoc.managerId !== user.id) {
      throw new ApiError(403, "You can only delete your own catering packages");
    }

    const activeBookings = await BookingModel.countDocuments({
      packageId: packageDoc._id,
      status: { $in: ["pending", "confirmed", "preparation", "in_progress"] },
    });
    if (activeBookings > 0) {
      throw new ApiError(
        409,
        "This package has active bookings. Wait for them to finish before removing it.",
      );
    }

    packageDoc.isDeleted = true;
    packageDoc.isPublished = false;
    await packageDoc.save();

    res.json({ success: true, message: "Package removed from the platform" });
  }),
);
