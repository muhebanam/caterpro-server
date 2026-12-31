import { env } from "../../config/env.js";

const SANDBOX_BASE = "https://sandbox.sslcommerz.com";
const LIVE_BASE = "https://securepay.sslcommerz.com";

function baseUrl() {
  return env.SSLCOMMERZ_SANDBOX === "true" ? SANDBOX_BASE : LIVE_BASE;
}

export type CreateSessionInput = {
  transactionId: string;
  amount: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  productName: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
};

export async function createSslcommerzSession(input: CreateSessionInput) {
  const params = new URLSearchParams({
    store_id: env.SSLCOMMERZ_STORE_ID ?? "",
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD ?? "",
    total_amount: input.amount.toFixed(2),
    currency: "BDT",
    tran_id: input.transactionId,
    success_url: input.successUrl,
    fail_url: input.failUrl,
    cancel_url: input.cancelUrl,
    ipn_url: input.ipnUrl,
    cus_name: input.customerName,
    cus_email: input.customerEmail || "customer@caterpro.app",
    cus_add1: input.customerAddress || "Dhaka",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    cus_phone: input.customerPhone || "01700000000",
    shipping_method: "NO",
    product_name: input.productName,
    product_category: "Catering",
    product_profile: "general",
    num_of_item: "1",
    value_a: input.transactionId,
  });

  const response = await fetch(`${baseUrl()}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });

  const payload = (await response.json()) as Record<string, unknown>;
  const gatewayUrl = payload.GatewayPageURL as string | undefined;

  if (!response.ok || !gatewayUrl) {
    throw new Error(
      (payload.failedreason as string) || "SSLCommerz did not return a payment gateway URL",
    );
  }

  return { gatewayUrl, raw: payload };
}

export type SslcommerzValidation = {
  status: string;
  tran_id: string;
  val_id: string;
  amount: string;
  currency: string;
  bank_tran_id?: string;
  card_type?: string;
  card_issuer?: string;
  risk_level?: string;
};

export async function validateSslcommerzPayment(valId: string) {
  const query = new URLSearchParams({
    val_id: valId,
    store_id: env.SSLCOMMERZ_STORE_ID ?? "",
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD ?? "",
    format: "json",
    v: "1",
  });

  const response = await fetch(
    `${baseUrl()}/validator/api/validationserverAPI.php?${query.toString()}`,
  );

  if (!response.ok) {
    throw new Error("Unable to reach the SSLCommerz validation service");
  }

  return (await response.json()) as SslcommerzValidation;
}
