import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),
  SERVER_URL: z.string().url().optional(),
  BETTER_AUTH_SECRET: z.string().min(16).default("caterpro-local-development-secret-key"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  SSLCOMMERZ_SANDBOX: z.enum(["true", "false"]).default("true"),
  PAYMENT_MODE: z.enum(["sslcommerz", "mock"]).default("mock"),
  ALLOW_MOCK_PAYMENT: z.enum(["true", "false"]).default("false"),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_NAME: z.string().default("CaterPro Admin"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment configuration:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export const isProduction = env.NODE_ENV === "production";

if (isProduction && env.BETTER_AUTH_SECRET.includes("local-development")) {
  throw new Error(
    "BETTER_AUTH_SECRET must be replaced with a strong random value in production.",
  );
}

const sslcommerzConfigured = Boolean(env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD);

export const paymentMode: "sslcommerz" | "mock" =
  env.PAYMENT_MODE === "sslcommerz" && sslcommerzConfigured
    ? "sslcommerz"
    : "mock";

export const mockPaymentAllowed =
  !isProduction && env.PAYMENT_MODE === "mock" ? true : env.ALLOW_MOCK_PAYMENT === "true";

export const serverUrl =
  env.SERVER_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ??
  `http://localhost:${env.PORT}`;
