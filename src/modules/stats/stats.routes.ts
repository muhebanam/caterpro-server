import { Router } from "express";
import { BookingModel } from "../../models/booking.model.js";
import { PackageModel } from "../../models/package.model.js";
import { TransactionModel } from "../../models/transaction.model.js";
import { UserModel } from "../../models/user.model.js";
import { CategoryModel } from "../../models/category.model.js";
import { ManagerApplicationModel } from "../../models/manager-application.model.js";
import { authenticate, requireRole, requireUser } from "../../middleware/auth.js";
import { asyncHandler } from "../../middleware/error.js";
import { serializeBooking } from "../bookings/booking.service.js";

export const statsRouter = Router();

function sixMonthsAgo() {
  const date = new Date();
  date.setMonth(date.getMonth() - 5);
  date.setDate(1);
  date.setHours(0, 0, 0, 0);
  return date;
}

async function monthlyRevenue(match: Record<string, unknown>) {
  const rows = await TransactionModel.aggregate([
    { $match: { status: "paid", paidAt: { $gte: sixMonthsAgo() }, ...match } },
    {
      $group: {
        _id: { year: { $year: "$paidAt" }, month: { $month: "$paidAt" } },
        revenue: { $sum: "$amount" },
        transactions: { $sum: 1 },
      },
    },
    { $sort: { "_id.year": 1, "_id.month": 1 } },
  ]);

  const months: Array<{ key: string; label: string; revenue: number; transactions: number }> = [];
  const cursor = new Date(sixMonthsAgo());
  for (let index = 0; index < 6; index += 1) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    const row = rows.find(
      (item) => item._id.year === cursor.getFullYear() && item._id.month === cursor.getMonth() + 1,
    );
    months.push({
      key,
      label: cursor.toLocaleString("en-US", { month: "short" }),
      revenue: row?.revenue ?? 0,
      transactions: row?.transactions ?? 0,
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

statsRouter.get(
  "/customer",
  authenticate,
  requireRole("customer"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const customerId = user.id;

    const [summary] = await BookingModel.aggregate([
      { $match: { customerId } },
      {
        $group: {
          _id: null,
          totalBookings: { $sum: 1 },
          pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
          confirmed: { $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] } },
          completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] } },
          totalPaid: {
            $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0] },
          },
          awaitingPayment: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "completed"] },
                    { $ne: ["$paymentStatus", "paid"] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    const recentBookings = await BookingModel.find({ customerId })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    const statusDistribution = await BookingModel.aggregate([
      { $match: { customerId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);

    res.json({
      success: true,
      data: {
        summary: summary ?? {
          totalBookings: 0,
          pending: 0,
          confirmed: 0,
          completed: 0,
          cancelled: 0,
          totalPaid: 0,
          awaitingPayment: 0,
        },
        recentBookings: recentBookings.map((booking) =>
          serializeBooking(booking as Record<string, unknown>),
        ),
        statusDistribution,
      },
    });
  }),
);

statsRouter.get(
  "/manager",
  authenticate,
  requireRole("manager", "admin"),
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const match = user.role === "manager" ? { managerId: user.id } : {};

    const [packageCount, bookingSummary] = await Promise.all([
      PackageModel.countDocuments({
        ...(user.role === "manager" ? { managerId: user.id } : {}),
        isDeleted: false,
      }),
      BookingModel.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            totalRequests: { $sum: 1 },
            confirmed: { $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] } },
            completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
            pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
            revenue: {
              $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0] },
            },
            awaitingPayment: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$status", "completed"] },
                      { $ne: ["$paymentStatus", "paid"] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            awaitingPaymentAmount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$status", "completed"] },
                      { $ne: ["$paymentStatus", "paid"] },
                    ],
                  },
                  "$totalAmount",
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    const [transactions, revenue] = await Promise.all([
      monthlyRevenue(user.role === "manager" ? { managerId: user.id } : {}),
      TransactionModel.aggregate([
        { $match: { status: "paid", ...(user.role === "manager" ? { managerId: user.id } : {}) } },
        { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]),
    ]);

    const statusDistribution = await BookingModel.aggregate([
      { $match: match },
      { $group: { _id: "$status", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);

    const popularPackages = await BookingModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$packageSnapshot.name",
          bookings: { $sum: 1 },
          revenue: { $sum: "$totalAmount" },
        },
      },
      { $sort: { bookings: -1 } },
      { $limit: 5 },
    ]);

    const recentBookings = await BookingModel.find(match).sort({ createdAt: -1 }).limit(6).lean();

    res.json({
      success: true,
      data: {
        summary: {
          packageCount,
          totalRequests: bookingSummary[0]?.totalRequests ?? 0,
          confirmed: bookingSummary[0]?.confirmed ?? 0,
          completed: bookingSummary[0]?.completed ?? 0,
          pending: bookingSummary[0]?.pending ?? 0,
          awaitingPayment: bookingSummary[0]?.awaitingPayment ?? 0,
          awaitingPaymentAmount: bookingSummary[0]?.awaitingPaymentAmount ?? 0,
          revenue: revenue[0]?.total ?? 0,
          successfulTransactions: revenue[0]?.count ?? 0,
        },
        monthlyRevenue: transactions,
        statusDistribution,
        popularPackages,
        recentBookings: recentBookings.map((booking) =>
          serializeBooking(booking as Record<string, unknown>),
        ),
      },
    });
  }),
);

statsRouter.get(
  "/admin",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (_req, res) => {
    const [roleCounts, packageCount, bookingSummary, revenueAgg, categories, pendingApplications] =
      await Promise.all([
        UserModel.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
        PackageModel.countDocuments({ isDeleted: false, isPublished: true }),
        BookingModel.aggregate([
          {
            $group: {
              _id: null,
              totalBookings: { $sum: 1 },
              completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
              pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
            },
          },
        ]),
        TransactionModel.aggregate([
          { $match: { status: "paid" } },
          {
            $group: {
              _id: null,
              total: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ]),
        CategoryModel.aggregate([
          { $lookup: { from: "packages", localField: "_id", foreignField: "categoryId", as: "packages" } },
          {
            $project: {
              name: 1,
              slug: 1,
              packages: {
                $size: {
                  $filter: {
                    input: "$packages",
                    as: "pkg",
                    cond: { $and: [{ $eq: ["$$pkg.isDeleted", false] }, { $eq: ["$$pkg.isPublished", true] }] },
                  },
                },
              },
            },
          },
          { $sort: { packages: -1 } },
        ]),
        ManagerApplicationModel.countDocuments({ status: "pending" }),
      ]);

    const roleMap = Object.fromEntries(roleCounts.map((row) => [row._id, row.count]));
    const monthly = await monthlyRevenue({});
    const statusDistribution = await BookingModel.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);
    const popularPackages = await BookingModel.aggregate([
      { $group: { _id: "$packageSnapshot.name", bookings: { $sum: 1 }, revenue: { $sum: "$totalAmount" } } },
      { $sort: { bookings: -1 } },
      { $limit: 6 },
    ]);

    res.json({
      success: true,
      data: {
        summary: {
          customers: roleMap.customer ?? 0,
          managers: roleMap.manager ?? 0,
          admins: roleMap.admin ?? 0,
          packages: packageCount,
          totalBookings: bookingSummary[0]?.totalBookings ?? 0,
          completedEvents: bookingSummary[0]?.completed ?? 0,
          pendingBookings: bookingSummary[0]?.pending ?? 0,
          revenue: revenueAgg[0]?.total ?? 0,
          successfulTransactions: revenueAgg[0]?.count ?? 0,
          pendingApplications,
        },
        monthlyRevenue: monthly,
        statusDistribution,
        popularPackages,
        categoryDistribution: categories,
      },
    });
  }),
);
