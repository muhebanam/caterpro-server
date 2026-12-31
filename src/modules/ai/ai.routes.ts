import { Router } from "express";
import rateLimit from "express-rate-limit";
import { PackageModel } from "../../models/package.model.js";
import { optionalAuth, requireUser } from "../../middleware/auth.js";
import { ApiError, asyncHandler } from "../../middleware/error.js";
import { env } from "../../config/env.js";
import { aiChatSchema } from "../../validation/schemas.js";

export const aiRouter = Router();

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "You are sending messages too quickly. Please wait a moment and try again.",
  },
});

type CatalogPackage = {
  name: string;
  category: string;
  pricePerPerson: number;
  minGuests: number;
  description: string;
  menu: string[];
  business: string;
};

async function loadCatalog(): Promise<CatalogPackage[]> {
  const packages = await PackageModel.find({ isPublished: true, isDeleted: false })
    .sort({ isFeatured: -1, ratingAverage: -1 })
    .limit(40)
    .lean();

  return packages.map((pkg) => ({
    name: pkg.name,
    category: pkg.categoryName,
    pricePerPerson: pkg.pricePerPerson,
    minGuests: pkg.minGuests,
    description: pkg.description,
    menu: pkg.menuItems.slice(0, 8).map((item) => item.name),
    business: pkg.managerBusinessName || "CaterPro partner",
  }));
}

function systemPrompt(catalog: CatalogPackage[]) {
  const catalogText = catalog
    .map(
      (pkg, index) =>
        `${index + 1}. ${pkg.name} | category: ${pkg.category} | price: ৳${pkg.pricePerPerson}/person | min guests: ${pkg.minGuests} | menu: ${pkg.menu.join(", ")} | by ${pkg.business}`,
    )
    .join("\n");

  return [
    "You are CaterPro Assistant, a warm and practical catering advisor for CaterPro in Bangladesh.",
    "Speak in the same language as the customer (Bangla or English). Be concise (under 150 words) and use BDT (৳).",
    "RULES:",
    "1. Recommend ONLY packages from the CATALOG below. Never invent packages, prices, availability or menus.",
    "2. When a customer gives guests and budget, estimate cost = price per person × guests and pick packages within budget.",
    "3. Mention the exact package name and estimated total when recommending.",
    "4. If nothing in the catalog fits, say so honestly and suggest adjusting guests, budget or category.",
    "5. Payment is after service completion: booking request → manager confirms → event completes → customer pays the full amount online. No advance or partial payments.",
    "6. Never promise discounts, negotiations or custom quotations. Managers cannot change package prices.",
    "7. Keep answers about catering and CaterPro only.",
    "",
    "CATALOG:",
    catalogText || "(no packages are published right now)",
  ].join("\n");
}

function fallbackReply(message: string, catalog: CatalogPackage[]): string {
  const guestMatch = message.match(/(\d[\d,]*)\s*(?:guests?|people|persons?|জন|অতিথি)/i);
  const budgetMatch = message.match(/(?:৳|bdt|tk|taka)?\s*(\d[\d,]{3,})\s*(?:bdt|tk|taka|৳)?/i);

  const guests = guestMatch ? Number(guestMatch[1].replace(/,/g, "")) : undefined;
  const budget = budgetMatch ? Number(budgetMatch[1].replace(/,/g, "")) : undefined;

  const affordable = catalog
    .filter((pkg) => {
      if (guests && guests < pkg.minGuests) return false;
      if (guests && budget) return pkg.pricePerPerson * guests <= budget;
      if (budget && !guests) return pkg.pricePerPerson * Math.max(pkg.minGuests, 50) <= budget;
      return true;
    })
    .slice(0, 3);

  if (!affordable.length) {
    return "Right now no published package fits those numbers. Try a slightly higher budget or a smaller guest count, and our team can guide you further.";
  }

  const lines = affordable.map((pkg) => {
    const estimate = guests ? ` — approx ৳${(pkg.pricePerPerson * guests).toLocaleString("en-US")} for ${guests} guests` : "";
    return `• ${pkg.name} (${pkg.category}) at ৳${pkg.pricePerPerson}/person, min ${pkg.minGuests} guests${estimate}`;
  });

  return [
    "Here are packages that fit your event:",
    ...lines,
    "",
    "How booking works: send a request, the manager confirms availability, and you pay the full amount online only after the event is completed.",
  ].join("\n");
}

aiRouter.post(
  "/assistant",
  optionalAuth,
  aiLimiter,
  asyncHandler(async (req, res) => {
    const { message, history } = aiChatSchema.parse(req.body);
    const catalog = await loadCatalog();

    if (!env.GEMINI_API_KEY) {
      res.json({
        success: true,
        data: {
          reply: fallbackReply(message, catalog),
          source: "rules",
          configured: false,
        },
      });
      return;
    }

    const contents = [
      ...history.map((entry) => ({
        role: entry.role === "assistant" ? "model" : "user",
        parts: [{ text: entry.content }],
      })),
      { role: "user", parts: [{ text: message }] },
    ];

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt(catalog) }] },
            contents,
            generationConfig: { temperature: 0.5, maxOutputTokens: 700, topP: 0.9 },
          }),
          signal: AbortSignal.timeout(25_000),
        },
      );

      if (!response.ok) {
        const details = await response.text();
        console.error("Gemini API error:", response.status, details.slice(0, 400));
        throw new Error("AI provider unavailable");
      }

      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };

      const reply = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();

      if (!reply) throw new Error("Empty AI response");

      res.json({ success: true, data: { reply, source: "gemini", configured: true } });
    } catch (error) {
      console.error("AI assistant error:", error);
      res.json({
        success: true,
        data: {
          reply: fallbackReply(message, catalog),
          source: "rules",
          configured: false,
          notice: "Our AI is taking a short break — here are live package suggestions instead.",
        },
      });
    }
  }),
);

aiRouter.get("/health", (_req, res) => {
  res.json({
    success: true,
    data: { configured: Boolean(env.GEMINI_API_KEY), model: env.GEMINI_API_KEY ? env.GEMINI_MODEL : null },
  });
});
