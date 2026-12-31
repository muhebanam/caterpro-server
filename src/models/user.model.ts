import mongoose, { Schema, type InferSchemaType } from "mongoose";

const userSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    emailVerified: { type: Boolean, default: false },
    image: { type: String },
    role: { type: String, enum: ["customer", "manager", "admin"], default: "customer" },
    phone: { type: String },
    address: { type: String },
    businessName: { type: String },
    businessDescription: { type: String },
    businessLogo: { type: String },
    managerStatus: {
      type: String,
      enum: ["none", "pending", "approved", "rejected"],
      default: "none",
    },
    active: { type: Boolean, default: true },
    createdAt: { type: Date },
    updatedAt: { type: Date },
  },
  {
    collection: "user",
    strict: false,
    versionKey: false,
  },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1 });

export type UserDocument = InferSchemaType<typeof userSchema> & { _id: mongoose.Types.ObjectId };

export const UserModel =
  (mongoose.models.User as mongoose.Model<UserDocument>) ??
  mongoose.model<UserDocument>("User", userSchema);

export function toPublicUser(user: Partial<UserDocument> & { _id: mongoose.Types.ObjectId }) {
  return {
    id: user._id.toString(),
    name: user.name ?? "",
    email: user.email ?? "",
    image: user.image ?? null,
    role: user.role ?? "customer",
    phone: user.phone ?? null,
    address: user.address ?? null,
    businessName: user.businessName ?? null,
    businessDescription: user.businessDescription ?? null,
    businessLogo: user.businessLogo ?? null,
    managerStatus: user.managerStatus ?? "none",
    active: user.active !== false,
    createdAt: user.createdAt ?? null,
  };
}
