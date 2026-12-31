import mongoose, { Schema, type InferSchemaType } from "mongoose";

const managerApplicationSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    applicantName: { type: String, required: true },
    email: { type: String, required: true },
    businessName: { type: String, required: true },
    contactNumber: { type: String, required: true },
    address: { type: String, required: true },
    description: { type: String, required: true },
    experienceYears: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    reviewNote: { type: String, default: "" },
    reviewedAt: { type: Date },
  },
  { timestamps: true },
);

managerApplicationSchema.index({ userId: 1, status: 1 });

export type ManagerApplicationDocument = InferSchemaType<typeof managerApplicationSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ManagerApplicationModel =
  (mongoose.models.ManagerApplication as mongoose.Model<ManagerApplicationDocument>) ??
  mongoose.model<ManagerApplicationDocument>("ManagerApplication", managerApplicationSchema);
