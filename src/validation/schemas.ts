import { z } from "zod";
import { FOOD_CATEGORIES } from "../models/package.model.js";
import { BOOKING_STATUSES } from "../models/booking.model.js";

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Invalid identifier");

export const menuItemSchema = z.object({
  name: z.string().trim().min(2, "Menu item name is required").max(80),
  description: z.string().trim().max(300).optional().default(""),
  category: z.enum(FOOD_CATEGORIES).default("Main Course"),
  image: z.string().trim().max(2_000_000).optional().default(""),
});

export const packageCreateSchema = z.object({
  name: z.string().trim().min(3, "Package name is required").max(120),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(2000),
  categoryId: objectId,
  image: z.string().trim().min(1, "Package image is required").max(2_000_000),
  gallery: z.array(z.string().trim()).max(6).optional().default([]),
  pricePerPerson: z.coerce.number().min(50, "Price per person must be at least 50 BDT").max(100000),
  minGuests: z.coerce.number().int().min(1, "Minimum guests must be at least 1").max(5000),
  maxGuests: z.coerce.number().int().min(1).max(20000).optional(),
  menuItems: z.array(menuItemSchema).min(1, "Add at least one menu item").max(40),
  additionalInfo: z.string().trim().max(1000).optional().default(""),
  isPublished: z.boolean().optional().default(true),
  isFeatured: z.boolean().optional().default(false),
});

export const packageUpdateSchema = packageCreateSchema.partial();

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Category name is required").max(60),
  description: z.string().trim().max(400).optional().default(""),
  image: z.string().trim().max(2_000_000).optional().default(""),
  icon: z.string().trim().max(40).optional().default("utensils"),
  isActive: z.boolean().optional().default(true),
  order: z.coerce.number().int().min(0).max(100).optional().default(0),
});

export const categoryUpdateSchema = categorySchema.partial();

export const bookingCreateSchema = z.object({
  packageId: objectId,
  eventType: z.string().trim().min(2, "Event type is required").max(60),
  eventDate: z.coerce
    .date()
    .refine((date) => date.getTime() > Date.now() + 24 * 60 * 60 * 1000, {
      message: "Event date must be at least 24 hours in the future",
    }),
  eventLocation: z.string().trim().min(5, "Event location is required").max(200),
  guestCount: z.coerce.number().int().min(1, "Guest count is required").max(20000),
  specialInstructions: z.string().trim().max(800).optional().default(""),
  customerPhone: z.string().trim().min(6, "Contact number is required").max(30),
});

export const bookingStatusSchema = z.object({
  status: z.enum(BOOKING_STATUSES).exclude(["cancelled"]),
  note: z.string().trim().max(400).optional().default(""),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().max(300).optional().default(""),
});

export const reviewSchema = z.object({
  bookingId: objectId,
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(800).optional().default(""),
});

export const managerApplicationSchema = z.object({
  businessName: z.string().trim().min(2, "Business name is required").max(120),
  contactNumber: z.string().trim().min(6, "Contact number is required").max(30),
  address: z.string().trim().min(5, "Business address is required").max(250),
  description: z.string().trim().min(30, "Tell customers about your business (min 30 chars)").max(1200),
  experienceYears: z.coerce.number().int().min(0).max(80).optional().default(0),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(250).optional(),
  image: z.string().trim().max(2_000_000).optional(),
  businessName: z.string().trim().max(120).optional(),
  businessDescription: z.string().trim().max(1200).optional(),
  businessLogo: z.string().trim().max(2_000_000).optional(),
});

export const aiChatSchema = z.object({
  message: z.string().trim().min(2, "Please tell us what you need").max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(3000),
      }),
    )
    .max(12)
    .optional()
    .default([]),
});

export const adminUserUpdateSchema = z.object({
  role: z.enum(["customer", "manager", "admin"]).optional(),
  active: z.boolean().optional(),
  note: z.string().trim().max(300).optional(),
});

export const transactionFilterSchema = z.object({
  status: z.enum(["pending", "paid", "failed", "refunded"]).optional(),
});

export const idParamSchema = z.object({ id: objectId });
