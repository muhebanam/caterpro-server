import mongoose, { Schema, type InferSchemaType } from "mongoose";

const reviewSchema = new Schema(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true, unique: true },
    packageId: { type: Schema.Types.ObjectId, ref: "Package", required: true, index: true },
    managerId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, default: "" },
    customerImage: { type: String, default: "" },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "", maxlength: 800 },
    isVisible: { type: Boolean, default: true },
  },
  { timestamps: true },
);

reviewSchema.index({ isVisible: 1, createdAt: -1 });

export type ReviewDocument = InferSchemaType<typeof reviewSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ReviewModel =
  (mongoose.models.Review as mongoose.Model<ReviewDocument>) ??
  mongoose.model<ReviewDocument>("Review", reviewSchema);
