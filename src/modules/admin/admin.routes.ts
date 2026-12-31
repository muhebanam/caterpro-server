import { Router } from "express";
import { UserModel, toPublicUser } from "../../models/user.model.js";
import { PackageModel } from "../../models/package.model.js";
import { BookingModel } from "../../models/booking.model.js";
import { TransactionModel } from "../../models/transaction.model.js";
import { ManagerApplicationModel } from "../../models/manager-application.model.js";
import { authenticate, requireRole, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import { buildPaginationMeta, escapeRegex, parsePagination } from "../../utils/http.js";
import { adminUserUpdateSchema } from "../../validation/schemas.js";

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole("admin"));

adminRouter.get(
  "/users",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query = req.query as Record<string, string | undefined>;
    const filter: Record<string, unknown> = {};

    if (query.role && ["customer", "manager", "admin"].includes(query.role)) {
      filter.role = query.role;
    }
    if (query.q) {
      filter.$or = [
        { name: { $regex: escapeRegex(query.q), $options: "i" } },
        { email: { $regex: escapeRegex(query.q), $options: "i" } },
      ];
    }

    const [users, total] = await Promise.all([
      UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      UserModel.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: users.map((user) => toPublicUser(user)),
      meta: buildPaginationMeta(total, page, limit),
    });
  }),
);

adminRouter.get(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.params.id).lean();
    if (!user) throw new ApiError(404, "User not found");

    const [packages, bookings] = await Promise.all([
      PackageModel.countDocuments({ managerId: req.params.id, isDeleted: false }),
      BookingModel.countDocuments({ $or: [{ customerId: req.params.id }, { managerId: req.params.id }] }),
    ]);

    res.json({ success: true, data: { ...toPublicUser(user), packageCount: packages, bookingCount: bookings } });
  }),
);

adminRouter.patch(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const admin = requireUser(req);
    const payload = adminUserUpdateSchema.parse(req.body);

    if (req.params.id === admin.id) {
      throw new ApiError(400, "You cannot change your own role or status");
    }

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (payload.role) {
      update.role = payload.role;
      update.managerStatus =
        payload.role === "manager" ? "approved" : payload.role === "admin" ? "none" : "none";
    }
    if (typeof payload.active === "boolean") update.active = payload.active;

    const user = await UserModel.findByIdAndUpdate(req.params.id, { $set: update }, { new: true }).lean();
    if (!user) throw new ApiError(404, "User not found");

    if (payload.role === "manager") {
      await ManagerApplicationModel.updateMany(
        { userId: req.params.id, status: "pending" },
        { $set: { status: "approved", reviewedAt: new Date(), reviewNote: payload.note ?? "Approved by admin" } },
      );
    }

    res.json({ success: true, message: "User updated", data: toPublicUser(user) });
  }),
);

adminRouter.get(
  "/managers",
  asyncHandler(async (_req, res) => {
    const managers = await UserModel.find({ role: "manager" }).sort({ createdAt: -1 }).lean();
    const ids = managers.map((manager) => manager._id.toString());

    const [packageCounts, bookingCounts, revenue] = await Promise.all([
      PackageModel.aggregate([
        { $match: { managerId: { $in: ids }, isDeleted: false } },
        { $group: { _id: "$managerId", count: { $sum: 1 } } },
      ]),
      BookingModel.aggregate([
        { $match: { managerId: { $in: ids } } },
        {
          $group: {
            _id: "$managerId",
            bookings: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          },
        },
      ]),
      TransactionModel.aggregate([
        { $match: { managerId: { $in: ids }, status: "paid" } },
        { $group: { _id: "$managerId", total: { $sum: "$amount" } } },
      ]),
    ]);

    const packageMap = new Map(packageCounts.map((row) => [row._id, row.count]));
    const bookingMap = new Map(bookingCounts.map((row) => [row._id, row]));
    const revenueMap = new Map(revenue.map((row) => [row._id, row.total]));

    res.json({
      success: true,
      data: managers.map((manager) => {
        const id = manager._id.toString();
        const bookingRow = bookingMap.get(id);
        return {
          ...toPublicUser(manager),
          packageCount: packageMap.get(id) ?? 0,
          bookingCount: bookingRow?.bookings ?? 0,
          completedBookings: bookingRow?.completed ?? 0,
          revenue: revenueMap.get(id) ?? 0,
        };
      }),
    });
  }),
);

adminRouter.get(
  "/managers/:id",
  asyncHandler(async (req, res) => {
    const manager = await UserModel.findById(req.params.id).lean();
    if (!manager) throw new ApiError(404, "Manager not found");

    const [packages, bookings] = await Promise.all([
      PackageModel.find({ managerId: req.params.id, isDeleted: false })
        .sort({ createdAt: -1 })
        .lean(),
      BookingModel.find({ managerId: req.params.id }).sort({ createdAt: -1 }).limit(10).lean(),
    ]);

    res.json({
      success: true,
      data: {
        manager: toPublicUser(manager),
        packages: packages.map((pkg) => ({
          id: pkg._id.toString(),
          name: pkg.name,
          pricePerPerson: pkg.pricePerPerson,
          isPublished: pkg.isPublished,
          menuItems: pkg.menuItems.length,
        })),
        bookings: bookings.map((booking) => ({
          id: booking._id.toString(),
          code: booking.code,
          customerName: booking.customerName,
          eventDate: booking.eventDate,
          totalAmount: booking.totalAmount,
          status: booking.status,
          paymentStatus: booking.paymentStatus,
        })),
      },
    });
  }),
);

adminRouter.post(
  "/managers",
  asyncHandler(async (req, res) => {
    const { email } = req.body as { email?: string };
    if (!email) throw new ApiError(400, "Email is required to authorize a manager");

    const user = await UserModel.findOne({ email: email.toLowerCase() });
    if (!user) {
      throw new ApiError(
        404,
        "No account uses this email yet. Ask the partner to register first, then authorise.",
      );
    }
    if (user.role === "admin") throw new ApiError(400, "This user is already an admin");

    await UserModel.updateOne(
      { _id: user._id },
      { $set: { role: "manager", managerStatus: "approved", updatedAt: new Date() } },
    );

    res.json({ success: true, message: `${user.name} is now a catering manager` });
  }),
);

adminRouter.get(
  "/applications",
  asyncHandler(async (req, res) => {
    const status = (req.query.status as string) || "pending";
    const applications = await ManagerApplicationModel.find({ status })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ success: true, data: applications });
  }),
);

adminRouter.patch(
  "/applications/:id",
  asyncHandler(async (req, res) => {
    const { status, note } = req.body as { status?: "approved" | "rejected"; note?: string };
    if (!status || !["approved", "rejected"].includes(status)) {
      throw new ApiError(400, "Status must be approved or rejected");
    }

    const application = await ManagerApplicationModel.findById(req.params.id);
    if (!application) throw new ApiError(404, "Application not found");

    application.status = status;
    application.reviewNote = note ?? "";
    application.reviewedAt = new Date();
    await application.save();

    if (status === "approved") {
      await UserModel.updateOne(
        { _id: application.userId },
        {
          $set: {
            role: "manager",
            managerStatus: "approved",
            businessName: application.businessName,
            businessDescription: application.description,
            phone: application.contactNumber,
            address: application.address,
            updatedAt: new Date(),
          },
        },
      );
    } else {
      await UserModel.updateOne(
        { _id: application.userId },
        { $set: { managerStatus: "rejected", updatedAt: new Date() } },
      );
    }

    res.json({ success: true, message: `Application ${status}`, data: application });
  }),
);

adminRouter.get(
  "/packages",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const query = req.query as Record<string, string | undefined>;
    const filter: Record<string, unknown> = { isDeleted: false };

    if (query.q) filter.name = { $regex: escapeRegex(query.q), $options: "i" };
    if (query.category) filter.categorySlug = query.category;
    if (query.published === "true") filter.isPublished = true;
    if (query.published === "false") filter.isPublished = false;

    const [packages, total] = await Promise.all([
      PackageModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PackageModel.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: packages.map((pkg) => ({ ...pkg, id: pkg._id.toString() })),
      meta: buildPaginationMeta(total, page, limit),
    });
  }),
);

adminRouter.patch(
  "/packages/:id/visibility",
  asyncHandler(async (req, res) => {
    const { isPublished } = req.body as { isPublished?: boolean };
    if (typeof isPublished !== "boolean") throw new ApiError(400, "isPublished must be a boolean");

    const pkg = await PackageModel.findByIdAndUpdate(
      req.params.id,
      { $set: { isPublished } },
      { new: true },
    );
    if (!pkg) throw new ApiError(404, "Package not found");

    res.json({
      success: true,
      message: isPublished ? "Package is now live" : "Package hidden from customers",
      data: { id: pkg._id.toString(), isPublished: pkg.isPublished },
    });
  }),
);
