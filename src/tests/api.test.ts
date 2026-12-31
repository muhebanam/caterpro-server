import type { Server } from "node:http";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../app.js";
import { connectMongo, disconnectMongo } from "../config/db.js";
import { UserModel } from "../models/user.model.js";
import { CategoryModel } from "../models/category.model.js";
import { PackageModel } from "../models/package.model.js";
import { BookingModel } from "../models/booking.model.js";
import { TransactionModel } from "../models/transaction.model.js";

const AUTH_URL = process.env.SERVER_URL as string;
const PASSWORD = "TestPass123!";

let mongo: MongoMemoryServer;
let server: Server;
let customerId = "";
let managerId = "";
let categoryId = "";
let packageId = "";

async function signUp(email: string, name: string) {
  const agent = request.agent(server);
  const response = await agent.post("/api/auth/sign-up/email").send({ name, email, password: PASSWORD });
  if (response.status >= 400) {
    throw new Error(`signup failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return { agent, body: response.body as Record<string, unknown> };
}

async function tokenFor(agent: ReturnType<typeof request.agent>) {
  const response = await agent.get("/api/auth/token");
  const token = (response.body as { token?: string }).token;
  if (!token) {
    throw new Error(`token failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return token;
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  const { client, db } = await connectMongo(mongo.getUri());
  const app = await createApp(db, client, AUTH_URL);

  server = app.listen(5100);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));

  const customer = await signUp("customer@test.com", "Test Customer");
  const manager = await signUp("manager@test.com", "Test Manager");

   const customerDoc = await UserModel.findOne({ email: "customer@test.com" });
  const managerDoc = await UserModel.findOne({ email: "manager@test.com" });
  customerId = customerDoc!._id.toString();
  managerId = managerDoc!._id.toString();

  await UserModel.updateOne(
    { _id: managerId },
    { $set: { role: "manager", managerStatus: "approved", active: true } },
  );

  const category = await CategoryModel.create({
    name: "Wedding Catering",
    slug: "wedding-catering",
    description: "Wedding menus",
    icon: "heart",
  });
  categoryId = category._id.toString();

  const pkg = await PackageModel.create({
    name: "Royal Test Feast",
    slug: "royal-test-feast",
    description: "A test catering package with a fixed per person price.",
    categoryId: category._id,
    categorySlug: category.slug,
    categoryName: category.name,
    image: "https://example.com/feast.jpg",
    pricePerPerson: 500,
    minGuests: 50,
    menuItems: [
      { name: "Kacchi Biryani", description: "Signature rice", category: "Main Course" },
      { name: "Firni", description: "Dessert", category: "Dessert" },
    ],
    managerId,
    managerName: "Test Manager",
    managerBusinessName: "Test Catering",
    isPublished: true,
    isFeatured: true,
  });
  packageId = pkg._id.toString();

  for (const price of [700, 900]) {    await PackageModel.create({
      name: `Package ${price}`,
      slug: `package-${price}`,
      description: "Secondary package used for sorting and filtering tests.",
      categoryId: category._id,
      categorySlug: category.slug,
      categoryName: category.name,
      image: "https://example.com/pkg.jpg",
      pricePerPerson: price,
      minGuests: 20,
      menuItems: [{ name: "Platter", description: "Mixed platter", category: "Main Course" }],
      managerId,
      managerName: "Test Manager",
      isPublished: true,
    });
  }

});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectMongo();
  await mongo.stop();
});

describe("CaterPro API", () => {
  it("reports a healthy connected service", async () => {
    const response = await request(server).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.data.db).toBe("connected");
  });

  it("registers a customer and ignores attempts to self-assign a role", async () => {
    const agent = request.agent(server);
    const response = await agent
      .post("/api/auth/sign-up/email")
      .send({ name: "Sneaky Admin", email: "sneaky@test.com", password: PASSWORD, role: "admin" });

    expect([200, 201]).toContain(response.status);

    const user = await UserModel.findOne({ email: "sneaky@test.com" });
    expect(user?.role).toBe("customer");
  });

  it("verifies BetterAuth JWTs and rejects missing or invalid tokens", async () => {
    const customer = await signUp("jwt-customer@test.com", "JWT Customer");
    const token = await tokenFor(customer.agent);

    const ok = await request(server)
      .get("/api/profile/me")
      .set("Authorization", `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.email).toBe("jwt-customer@test.com");

    const anonymous = await request(server).get("/api/profile/me");
    expect(anonymous.status).toBe(401);

    const invalid = await request(server)
      .get("/api/profile/me")
      .set("Authorization", "Bearer not-a-real-token");
    expect(invalid.status).toBe(401);
  });

  it("enforces role based authorisation on admin routes", async () => {
    const customer = await signUp("rbac-customer@test.com", "RBAC Customer");
    const token = await tokenFor(customer.agent);

    const denied = await request(server)
      .get("/api/stats/admin")
      .set("Authorization", `Bearer ${token}`);
    expect(denied.status).toBe(403);
  });

  it("searches, filters, sorts and paginates packages on the server", async () => {
    const ascending = await request(server).get("/api/packages?sort=price_asc&limit=2");
    expect(ascending.status).toBe(200);
    expect(ascending.body.meta.total).toBe(3);
    expect(ascending.body.meta.limit).toBe(2);
    expect(ascending.body.data[0].pricePerPerson).toBe(500);

    const filtered = await request(server).get("/api/packages?minPrice=600&maxPrice=800");
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].pricePerPerson).toBe(700);

    const searched = await request(server).get("/api/packages?q=royal");
    expect(searched.body.data).toHaveLength(1);
    expect(searched.body.data[0].name).toBe("Royal Test Feast");

    const category = await request(server).get("/api/packages?category=wedding-catering");
    expect(category.body.meta.total).toBe(3);
  });

  it("creates bookings with a server calculated total and validates guests", async () => {
    const customer = await signUp("booking-customer@test.com", "Booking Customer");
    const token = await tokenFor(customer.agent);

    const tooFew = await request(server)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${token}`)
      .send({
        packageId,
        eventType: "Wedding",
        eventDate: new Date(Date.now() + 14 * 86400000).toISOString(),
        eventLocation: "Gulshan, Dhaka",
        guestCount: 10,
        customerPhone: "+8801700000000",
      });
    expect(tooFew.status).toBe(400);

    const created = await request(server)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${token}`)
      .send({
        packageId,
        eventType: "Wedding",
        eventDate: new Date(Date.now() + 14 * 86400000).toISOString(),
        eventLocation: "Gulshan, Dhaka",
        guestCount: 100,
        customerPhone: "+8801700000000",
        totalAmount: 1,
      });

    expect(created.status).toBe(201);
    expect(created.body.data.totalAmount).toBe(50000);
    expect(created.body.data.status).toBe("pending");
    expect(created.body.data.paymentStatus).toBe("unpaid");
  });

  it("runs the full booking, completion and payment workflow with duplicate protection", async () => {
    const customer = await signUp("flow-customer@test.com", "Flow Customer");
    const customerToken = await tokenFor(customer.agent);

    const managerDoc = await UserModel.findOne({ email: "manager@test.com" });
    const managerAgent = request.agent(server);
    await managerAgent
      .post("/api/auth/sign-in/email")
      .send({ email: "manager@test.com", password: PASSWORD });
    const managerToken = await tokenFor(managerAgent);
    expect(managerDoc?.role).toBe("manager");

    const bookingResponse = await request(server)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        packageId,
        eventType: "Corporate Lunch",
        eventDate: new Date(Date.now() + 10 * 86400000).toISOString(),
        eventLocation: "Banani, Dhaka",
        guestCount: 60,
        customerPhone: "+8801700000002",
      });

    expect(bookingResponse.status).toBe(201);
    const bookingId = bookingResponse.body.data.id as string;
    expect(bookingResponse.body.data.totalAmount).toBe(30000);

    const earlyPayment = await request(server)
      .post("/api/payments/initiate")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ bookingId });
    expect(earlyPayment.status).toBe(400);

    const steps = ["confirmed", "preparation", "in_progress", "completed"];
    for (const status of steps) {
      const response = await request(server)
        .patch(`/api/bookings/${bookingId}/status`)
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ status });
      expect(response.status).toBe(200);
    }

    const bookingAfter = await BookingModel.findById(bookingId);
    expect(bookingAfter?.status).toBe("completed");
    expect(bookingAfter?.paymentStatus).toBe("awaiting_payment");

    const initiate = await request(server)
      .post("/api/payments/initiate")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ bookingId });

    expect(initiate.status).toBe(201);
    expect(initiate.body.data.mode).toBe("mock");
    const transactionId = initiate.body.data.transactionId as string;

    const paid = await request(server)
      .post(`/api/payments/mock/${transactionId}/pay`)
      .set("Authorization", `Bearer ${customerToken}`);
    expect(paid.status).toBe(200);

    const bookingPaid = await BookingModel.findById(bookingId);
    expect(bookingPaid?.paymentStatus).toBe("paid");

    const duplicate = await request(server)
      .post("/api/payments/initiate")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ bookingId });
    expect(duplicate.status).toBe(409);

    const transactions = await TransactionModel.find({ bookingId });
    expect(transactions).toHaveLength(1);
    expect(transactions[0].status).toBe("paid");
  });

  it("does not mark a transaction paid when the linked booking is not completed", async () => {
    const customer = await signUp("uncompleted-pay@test.com", "Early Pay Customer");
    const token = await tokenFor(customer.agent);

    const bookingResponse = await request(server)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${token}`)
      .send({
        packageId,
        eventType: "Birthday",
        eventDate: new Date(Date.now() + 12 * 86400000).toISOString(),
        eventLocation: "Dhanmondi, Dhaka",
        guestCount: 50,
        customerPhone: "+8801700000003",
      });
    expect(bookingResponse.status).toBe(201);
    const bookingId = bookingResponse.body.data.id as string;

    const txn = await TransactionModel.create({
      transactionId: `TXN-EARLY-${Date.now()}`,
      bookingId,
      bookingCode: bookingResponse.body.data.code as string,
      customerId: bookingResponse.body.data.customerId as string,
      customerName: "Early Pay Customer",
      managerId,
      amount: 25000,
      provider: "mock",
      status: "pending",
    });

    const res = await request(server)
      .post(`/api/payments/mock/${txn.transactionId}/pay`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(400);

    const txnAfter = await TransactionModel.findById(txn._id);
    expect(txnAfter?.status).toBe("pending");
    const bookingAfter = await BookingModel.findById(bookingId);
    expect(bookingAfter?.paymentStatus).toBe("unpaid");
  });

  it("does not mark a second transaction paid when the booking is already paid", async () => {
    const customer = await signUp("double-pay@test.com", "Double Pay Customer");
    const customerToken = await tokenFor(customer.agent);

    const managerAgent = request.agent(server);
    await managerAgent
      .post("/api/auth/sign-in/email")
      .send({ email: "manager@test.com", password: PASSWORD });
    const managerToken = await tokenFor(managerAgent);

    const bookingResponse = await request(server)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        packageId,
        eventType: "Reception",
        eventDate: new Date(Date.now() + 15 * 86400000).toISOString(),
        eventLocation: "Uttara, Dhaka",
        guestCount: 50,
        customerPhone: "+8801700000004",
      });
    expect(bookingResponse.status).toBe(201);
    const bookingId = bookingResponse.body.data.id as string;

    for (const status of ["confirmed", "preparation", "in_progress", "completed"]) {
      const r = await request(server)
        .patch(`/api/bookings/${bookingId}/status`)
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ status });
      expect(r.status).toBe(200);
    }

    const initiate = await request(server)
      .post("/api/payments/initiate")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ bookingId });
    expect(initiate.status).toBe(201);
    const firstTxnId = initiate.body.data.transactionId as string;

    const firstPay = await request(server)
      .post(`/api/payments/mock/${firstTxnId}/pay`)
      .set("Authorization", `Bearer ${customerToken}`);
    expect(firstPay.status).toBe(200);

    const secondTxn = await TransactionModel.create({
      transactionId: `TXN-DUP-${Date.now()}`,
      bookingId,
      bookingCode: bookingResponse.body.data.code as string,
      customerId: bookingResponse.body.data.customerId as string,
      customerName: "Double Pay Customer",
      managerId,
      amount: 25000,
      provider: "mock",
      status: "pending",
    });

    const secondPay = await request(server)
      .post(`/api/payments/mock/${secondTxn.transactionId}/pay`)
      .set("Authorization", `Bearer ${customerToken}`);
    expect(secondPay.status).toBe(409);

    const secondAfter = await TransactionModel.findById(secondTxn._id);
    expect(secondAfter?.status).toBe("pending");
  });

  it("answers the AI assistant with live package data when no API key is set", async () => {
    const customer = await signUp("ai-customer@test.com", "AI Customer");
    const token = await tokenFor(customer.agent);

    const response = await request(server)
      .post("/api/ai/assistant")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "I am planning a birthday for 100 guests with a budget of 60000 BDT" });

    expect(response.status).toBe(200);
    expect(response.body.data.configured).toBe(false);
    expect(String(response.body.data.reply)).toContain("Royal Test Feast");
  });
});



