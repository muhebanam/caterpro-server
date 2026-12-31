import { Router } from "express";
import { CategoryModel } from "../../models/category.model.js";
import { PackageModel } from "../../models/package.model.js";
import { authenticate, requireRole } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import { categorySchema, categoryUpdateSchema } from "../../validation/schemas.js";
import { slugify } from "../../utils/http.js";

export const categoryRouter = Router();

categoryRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === "true";
    const filter: Record<string, unknown> = includeInactive ? {} : { isActive: true };

    const categories = await CategoryModel.find(filter).sort({ order: 1, name: 1 }).lean();
    const counts = await PackageModel.aggregate([
      { $match: { isPublished: true, isDeleted: false } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((row) => [String(row._id), row.count as number]));

    res.json({
      success: true,
      data: categories.map((category) => ({
        ...category,
        id: category._id.toString(),
        packageCount: countMap.get(category._id.toString()) ?? 0,
      })),
    });
  }),
);

categoryRouter.get(
  "/:slug",
  asyncHandler(async (req, res) => {
    const category = await CategoryModel.findOne({ slug: req.params.slug, isActive: true }).lean();
    if (!category) throw new ApiError(404, "Catering category not found");
    res.json({ success: true, data: { ...category, id: category._id.toString() } });
  }),
);

categoryRouter.post(
  "/",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const payload = categorySchema.parse(req.body);
    const slug = slugify(payload.name);
    const exists = await CategoryModel.findOne({ slug });
    if (exists) throw new ApiError(409, "A category with this name already exists");

    const category = await CategoryModel.create({ ...payload, slug });
    res.status(201).json({
      success: true,
      message: "Category created successfully",
      data: { ...category.toObject(), id: category._id.toString() },
    });
  }),
);

categoryRouter.patch(
  "/:id",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const payload = categoryUpdateSchema.parse(req.body);
    const update: Record<string, unknown> = { ...payload };
    if (payload.name) update.slug = slugify(payload.name);

    const category = await CategoryModel.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!category) throw new ApiError(404, "Category not found");

    await PackageModel.updateMany(
      { categoryId: category._id },
      { categoryName: category.name, categorySlug: category.slug },
    );

    res.json({
      success: true,
      message: "Category updated",
      data: { ...category.toObject(), id: category._id.toString() },
    });
  }),
);

categoryRouter.delete(
  "/:id",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const inUse = await PackageModel.countDocuments({ categoryId: req.params.id, isDeleted: false });
    if (inUse > 0) {
      throw new ApiError(
        409,
        `This category is used by ${inUse} package(s). Move or remove those packages first.`,
      );
    }
    const category = await CategoryModel.findByIdAndDelete(req.params.id);
    if (!category) throw new ApiError(404, "Category not found");
    res.json({ success: true, message: "Category deleted" });
  }),
);
