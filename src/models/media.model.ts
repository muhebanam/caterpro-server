import mongoose, { Schema, type InferSchemaType } from "mongoose";

const mediaSchema = new Schema(
  {
    filename: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
    uploadedBy: { type: String, default: "" },
  },
  { timestamps: true },
);

export type MediaDocument = InferSchemaType<typeof mediaSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const MediaModel =
  (mongoose.models.Media as mongoose.Model<MediaDocument>) ??
  mongoose.model<MediaDocument>("Media", mediaSchema);
