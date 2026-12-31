import { Router } from "express";
import { MediaModel } from "../../models/media.model.js";
import { authenticate, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import { serverUrl } from "../../config/env.js";

export const mediaRouter = Router();

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/gif"];

mediaRouter.post(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    const user = requireUser(req);
    const { dataUrl, filename } = req.body as { dataUrl?: string; filename?: string };

    if (!dataUrl || typeof dataUrl !== "string") {
      throw new ApiError(400, "Image data is required");
    }

    const match = dataUrl.match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
    if (!match) throw new ApiError(400, "Only base64 image uploads are supported");

    const [, mimeType, base64] = match;
    if (!ALLOWED.includes(mimeType.toLowerCase())) {
      throw new ApiError(400, "Please upload a PNG, JPEG, WEBP or GIF image");
    }

    const buffer = Buffer.from(base64, "base64");
    if (buffer.byteLength > MAX_BYTES) {
      throw new ApiError(413, "Image must be smaller than 2 MB");
    }

    const media = await MediaModel.create({
      filename: filename || `upload-${Date.now()}`,
      mimeType,
      size: buffer.byteLength,
      data: buffer,
      uploadedBy: user.id,
    });

    res.status(201).json({
      success: true,
      data: { id: media._id.toString(), url: `${serverUrl}/api/media/${media._id.toString()}` },
    });
  }),
);

mediaRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const media = await MediaModel.findById(req.params.id);
    if (!media) throw new ApiError(404, "Image not found");

    res.setHeader("Content-Type", media.mimeType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.send(media.data);
  }),
);
