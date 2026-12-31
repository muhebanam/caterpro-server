import type { NextFunction, Request, Response } from "express";

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    res.status(err.status).json({
      success: false,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof Error && err.name === "ValidationError") {
    res.status(400).json({ success: false, message: err.message });
    return;
  }

  if (err instanceof Error && err.name === "CastError") {
    res.status(400).json({ success: false, message: "Invalid identifier supplied" });
    return;
  }

  if (err instanceof Error && "code" in err && (err as { code?: number }).code === 11000) {
    res.status(409).json({ success: false, message: "A record with this value already exists" });
    return;
  }

  console.error("💥 Unhandled error:", err);
  res.status(500).json({
    success: false,
    message: "Something went wrong on our side. Please try again.",
  });
}
