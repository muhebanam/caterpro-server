import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const FOOD_CATEGORIES = [
  "Main Course",
  "Appetizer",
  "Dessert",
  "Beverage",
  "Rice & Bread",
  "Side Dish",
] as const;

const menuItemSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    category: {
      type: String,
      enum: FOOD_CATEGORIES,
      default: "Main Course",
    },
    image: { type: String, default: "" },
  },
  { _id: true },
);

const packageSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, required: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    categorySlug: { type: String, required: true, index: true },
    categoryName: { type: String, required: true },
    image: { type: String, default: "" },
    gallery: { type: [String], default: [] },
    pricePerPerson: { type: Number, required: true, min: 1 },
    minGuests: { type: Number, required: true, min: 1, default: 20 },
    maxGuests: { type: Number, default: 5000 },
    menuItems: { type: [menuItemSchema], default: [] },
    additionalInfo: { type: String, default: "" },
    managerId: { type: String, required: true, index: true },
    managerName: { type: String, default: "" },
    managerBusinessName: { type: String, default: "" },
    managerLogo: { type: String, default: "" },
    isPublished: { type: Boolean, default: true, index: true },
    isFeatured: { type: Boolean, default: false },
    ratingAverage: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    isDeleted: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

packageSchema.index({ isPublished: 1, isDeleted: 1, pricePerPerson: 1 });
packageSchema.index({ name: "text", description: "text" });

export type PackageDocument = InferSchemaType<typeof packageSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const PackageModel =
  (mongoose.models.Package as mongoose.Model<PackageDocument>) ??
  mongoose.model<PackageDocument>("Package", packageSchema);
