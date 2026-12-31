import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { UserModel } from "../models/user.model.js";
import { ApiError } from "./error.js";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: "customer" | "manager" | "admin";
  active: boolean;
};

const verifierCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJwksVerifier(jwksUrl: string) {
  const cached = verifierCache.get(jwksUrl);
  if (cached) return cached;

  const verifier = createRemoteJWKSet(new URL(jwksUrl), {
    cacheMaxAge: 10 * 60 * 1000,
    cooldownDuration: 5_000,
  });
  verifierCache.set(jwksUrl, verifier);
  return verifier;
}

async function resolveUser(payload: JWTPayload): Promise<AuthUser | null> {
  const userId = typeof payload.sub === "string" ? payload.sub : null;
  if (!userId) return null;

  const user = await UserModel.findById(userId).lean();
  if (!user) return null;

  return {
    id: user._id.toString(),
    name: user.name ?? "",
    email: user.email ?? "",
    image: user.image ?? null,
    role: (user.role as AuthUser["role"]) ?? "customer",
    active: user.active !== false,
  };
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next();
    return;
  }

  try {
    const authUrl: string = req.app.locals.authUrl;
    const token = header.slice("Bearer ".length).trim();
    const { payload } = await jwtVerify(token, getJwksVerifier(`${authUrl}/api/auth/jwks`), {
      issuer: authUrl,
      clockTolerance: 10,
    });
    const user = await resolveUser(payload);
    if (user && user.active) {
      req.user = user;
    }
  } catch {
    // optional auth: invalid tokens simply behave as anonymous visitors
  }

  next();
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next(new ApiError(401, "Authentication required. Please sign in to continue."));
    return;
  }

  try {
    const authUrl: string = req.app.locals.authUrl;
    const token = header.slice("Bearer ".length).trim();
    const { payload } = await jwtVerify(token, getJwksVerifier(`${authUrl}/api/auth/jwks`), {
      issuer: authUrl,
      clockTolerance: 10,
    });

    const user = await resolveUser(payload);
    if (!user) {
      next(new ApiError(401, "Your session is no longer valid. Please sign in again."));
      return;
    }

    if (!user.active) {
      next(new ApiError(403, "This account has been deactivated. Contact support."));
      return;
    }

    req.user = user;
    next();
  } catch {
    next(new ApiError(401, "Invalid or expired access token."));
  }
}

export function requireRole(...roles: AuthUser["role"][]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new ApiError(401, "Authentication required."));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ApiError(403, "You do not have permission to perform this action."));
      return;
    }
    next();
  };
}

export function requireUser(req: Request): AuthUser {
  if (!req.user) {
    throw new ApiError(401, "Authentication required.");
  }
  return req.user;
}
