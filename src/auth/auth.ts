import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { jwt } from "better-auth/plugins";
import type { Db } from "mongodb";
import type { MongoClient } from "mongodb";
import { env, isProduction, serverUrl } from "../config/env.js";

export type AuthInstance = ReturnType<typeof createAuth>;

export function createAuth(db: Db, client: MongoClient) {
  const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

  return betterAuth({
    appName: "CaterPro",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: serverUrl,
    basePath: "/api/auth",
    trustedOrigins: [env.CLIENT_URL],
    database: mongodbAdapter(db, { client, transaction: false }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    socialProviders: googleEnabled
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID as string,
            clientSecret: env.GOOGLE_CLIENT_SECRET as string,
            prompt: "select_account",
          },
        }
      : {},
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "customer",
          input: false,
        },
        phone: { type: "string", required: false, input: true },
        address: { type: "string", required: false, input: true },
        businessName: { type: "string", required: false, input: false },
        businessDescription: { type: "string", required: false, input: false },
        businessLogo: { type: "string", required: false, input: false },
        managerStatus: {
          type: "string",
          required: false,
          defaultValue: "none",
          input: false,
        },
        active: {
          type: "boolean",
          required: false,
          defaultValue: true,
          input: false,
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    advanced: {
      useSecureCookies: isProduction,
      defaultCookieAttributes: isProduction
        ? { sameSite: "none", secure: true, httpOnly: true, path: "/" }
        : { sameSite: "lax", secure: false, httpOnly: true, path: "/" },
    },
    plugins: [
      jwt({
        jwt: {
          issuer: serverUrl,
          audience: env.CLIENT_URL,
          expirationTime: "1h",
          definePayload: ({ user }) => ({
            email: user.email,
            name: user.name,
            role: user.role ?? "customer",
          }),
        },
      }),
    ],
    rateLimit: {
      enabled: env.NODE_ENV !== "test",
      window: 60,
      max: 120,
    },
  });
}
