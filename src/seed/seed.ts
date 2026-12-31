import type { Db } from "mongodb";
import type { MongoClient } from "mongodb";
import { createAuth } from "../auth/auth.js";
import { env, serverUrl } from "../config/env.js";
import { CategoryModel } from "../models/category.model.js";
import { PackageModel } from "../models/package.model.js";
import { BookingModel } from "../models/booking.model.js";
import { TransactionModel } from "../models/transaction.model.js";
import { ReviewModel } from "../models/review.model.js";
import { UserModel } from "../models/user.model.js";
import { slugify } from "../utils/http.js";
import { IMAGES } from "./images.js";

const DEMO_PASSWORD = "CaterPro@123";

const CATEGORIES = [
  {
    name: "Wedding Catering",
    slug: "wedding-catering",
    description: "Grand wedding feasts with traditional and modern menus.",
    image: IMAGES.categories.wedding,
    icon: "heart",
    order: 1,
  },
  {
    name: "Corporate Catering",
    slug: "corporate-catering",
    description: "Polished lunch buffets and meeting catering for teams.",
    image: IMAGES.categories.corporate,
    icon: "briefcase",
    order: 2,
  },
  {
    name: "Birthday Catering",
    slug: "birthday-catering",
    description: "Joyful party spreads with cakes, snacks and live counters.",
    image: IMAGES.categories.birthday,
    icon: "cake",
    order: 3,
  },
  {
    name: "Outdoor Catering",
    slug: "outdoor-catering",
    description: "Grill counters and open-air catering for any venue.",
    image: IMAGES.categories.outdoor,
    icon: "sun",
    order: 4,
  },
  {
    name: "Family Gathering",
    slug: "family-gathering",
    description: "Warm, home-style menus for reunions and get-togethers.",
    image: IMAGES.categories.family,
    icon: "users",
    order: 5,
  },
];

type SeedPackage = {
  name: string;
  categorySlug: string;
  image: string;
  pricePerPerson: number;
  minGuests: number;
  description: string;
  menu: Array<{ name: string; description: string; category: string }>;
  isFeatured: boolean;
};

const PACKAGES: SeedPackage[] = [
  {
    name: "Royal Wedding Feast",
    categorySlug: "wedding-catering",
    image: IMAGES.packages.royalWedding,
    pricePerPerson: 1250,
    minGuests: 100,
    description:
      "An heirloom wedding spread built around kacchi biryani, slow-roasted meats and a live dessert counter. Designed for grand receptions where every guest remembers the food.",
    isFeatured: true,
    menu: [
      { name: "Kacchi Mutton Biryani", description: "Aromatic basmati layered with slow-cooked mutton and saffron.", category: "Main Course" },
      { name: "Shahi Chicken Roast", description: "Whole chicken roasted in a rich yogurt and nut gravy.", category: "Main Course" },
      { name: "Beef Bhuna", description: "Tender beef simmered until the masala clings to every piece.", category: "Main Course" },
      { name: "Morog Polao", description: "Fragrant chicken pilaf with ghee and whole spices.", category: "Rice & Bread" },
      { name: "Borhani", description: "Chilled spiced yogurt drink, the classic wedding companion.", category: "Beverage" },
      { name: "Firni", description: "Silky rice pudding finished with pistachio and rose water.", category: "Dessert" },
      { name: "Salad & Chutney Platter", description: "Cucumber, tomato, onion and tamarind chutney.", category: "Side Dish" },
    ],
  },
  {
    name: "Corporate Executive Lunch",
    categorySlug: "corporate-catering",
    image: IMAGES.packages.corporateExecutive,
    pricePerPerson: 780,
    minGuests: 40,
    description:
      "A calm, professional lunch buffet for board meetings and training days. Balanced menus, punctual service and tidy presentation that keeps your schedule intact.",
    isFeatured: true,
    menu: [
      { name: "Grilled Chicken with Lemon Butter", description: "Herb-marinated chicken breast with a light lemon butter sauce.", category: "Main Course" },
      { name: "Pilaf Rice", description: "Basmati rice tossed with peas, carrots and cumin.", category: "Rice & Bread" },
      { name: "Roasted Vegetable Medley", description: "Seasonal vegetables roasted with olive oil and herbs.", category: "Side Dish" },
      { name: "Signature Garden Salad", description: "Crisp greens, cherry tomato and house vinaigrette.", category: "Appetizer" },
      { name: "Assorted Naan", description: "Soft naan baked fresh on site.", category: "Rice & Bread" },
      { name: "Chocolate Brownie", description: "Fudgy brownie square served warm.", category: "Dessert" },
      { name: "Fresh Lime Cooler", description: "Light, chilled lime drink for the afternoon.", category: "Beverage" },
    ],
  },
  {
    name: "Birthday Celebration Spread",
    categorySlug: "birthday-catering",
    image: IMAGES.packages.birthdayBash,
    pricePerPerson: 950,
    minGuests: 50,
    description:
      "A playful party menu with snack counters, colourful mains and a showpiece cake. Perfect for milestone birthdays that need energy and plenty of seconds.",
    isFeatured: true,
    menu: [
      { name: "Chicken Cheese Kebab", description: "Minced chicken skewers with a molten cheese centre.", category: "Appetizer" },
      { name: "Butter Chicken Pasta", description: "Creamy pasta with a gentle Bangladeshi spice twist.", category: "Main Course" },
      { name: "Mini Beef Sliders", description: "Soft buns, smoked beef patties and pickled onions.", category: "Appetizer" },
      { name: "Celebration Cake", description: "Two-tier vanilla and chocolate cake with fresh cream.", category: "Dessert" },
      { name: "French Fries Counter", description: "Crispy fries with three house dips.", category: "Side Dish" },
      { name: "Mocktail Bar", description: "Three fruit mocktails mixed to order.", category: "Beverage" },
    ],
  },
  {
    name: "Garden Party Grill",
    categorySlug: "outdoor-catering",
    image: IMAGES.packages.gardenGrill,
    pricePerPerson: 1100,
    minGuests: 60,
    description:
      "Open-air grill stations with smoky kebabs, charred vegetables and warm flatbreads. Our team brings the live counter, you bring the guests.",
    isFeatured: false,
    menu: [
      { name: "Seekh Kebab Station", description: "Beef and chicken seekh kebab grilled live.", category: "Main Course" },
      { name: "Tandoori Chicken", description: "Charred tandoori chicken with mint chutney.", category: "Main Course" },
      { name: "Grilled Corn & Peppers", description: "Smoky vegetables with chaat masala.", category: "Side Dish" },
      { name: "Roomali Roti", description: "Thin, soft roti folded at the counter.", category: "Rice & Bread" },
      { name: "Mango Lassi", description: "Thick sweet yogurt drink with fresh mango.", category: "Beverage" },
      { name: "Kulfi Falooda", description: "Traditional frozen dessert with vermicelli.", category: "Dessert" },
    ],
  },
  {
    name: "Family Comfort Table",
    categorySlug: "family-gathering",
    image: IMAGES.packages.familyTable,
    pricePerPerson: 650,
    minGuests: 30,
    description:
      "Home-style favourites served family style — the kind of menu that makes a reunion feel effortless. Generous portions, familiar flavours, no fuss.",
    isFeatured: true,
    menu: [
      { name: "Chicken Roast", description: "Slow-roasted chicken in a mild onion gravy.", category: "Main Course" },
      { name: "Plain Polao", description: "Fragrant rice cooked with ghee and cardamom.", category: "Rice & Bread" },
      { name: "Mixed Vegetable Curry", description: "Seasonal vegetables in a light coconut gravy.", category: "Main Course" },
      { name: "Dal Tadka", description: "Yellow lentils finished with garlic and cumin.", category: "Side Dish" },
      { name: "Payesh", description: "Bengali rice pudding with raisins and nuts.", category: "Dessert" },
      { name: "Lemon Water", description: "Simple, refreshing lemon drink.", category: "Beverage" },
    ],
  },
  {
    name: "Bengali Wedding Grandeur",
    categorySlug: "wedding-catering",
    image: IMAGES.packages.bengaliFeast,
    pricePerPerson: 1450,
    minGuests: 150,
    description:
      "The full traditional Bangladeshi wedding menu, from kacchi to jorda, served with polished live counters and dedicated service staff.",
    isFeatured: false,
    menu: [
      { name: "Kacchi Biryani", description: "Signature mutton kacchi with alubukhara and saffron.", category: "Main Course" },
      { name: "Chicken Roast", description: "Whole roast chicken in rich cashew gravy.", category: "Main Course" },
      { name: "Korma", description: "Slow-braised beef korma with fried onion.", category: "Main Course" },
      { name: "Shami Kebab", description: "Soft lentil and beef kebab served warm.", category: "Appetizer" },
      { name: "Jorda", description: "Sweet saffron rice with pineapple and nuts.", category: "Dessert" },
      { name: "Borhani & Water", description: "Chilled borhani and bottled water service.", category: "Beverage" },
    ],
  },
  {
    name: "Iftar Harmony Platter",
    categorySlug: "family-gathering",
    image: IMAGES.packages.iftar,
    pricePerPerson: 720,
    minGuests: 40,
    description:
      "A complete iftar table with traditional favourites and a warm dinner spread. Timed service so everything lands exactly at maghrib.",
    isFeatured: false,
    menu: [
      { name: "Chola & Piyaju", description: "Spiced chickpeas with crisp lentil fritters.", category: "Appetizer" },
      { name: "Beguni", description: "Batter-fried eggplant slices.", category: "Appetizer" },
      { name: "Chicken Biryani", description: "Fragrant chicken biryani with boiled egg.", category: "Main Course" },
      { name: "Roast Chicken", description: "Mildly spiced roast chicken.", category: "Main Course" },
      { name: "Jilapi & Firni", description: "Sweet jilapi with creamy firni.", category: "Dessert" },
      { name: "Lemon Sherbet", description: "Cooling sherbet for iftar.", category: "Beverage" },
    ],
  },
  {
    name: "Anniversary Candlelight Dinner",
    categorySlug: "family-gathering",
    image: IMAGES.packages.anniversary,
    pricePerPerson: 1600,
    minGuests: 20,
    description:
      "An intimate plated dinner for anniversaries and small celebrations. Four courses, quiet service and a dessert moment worth photographing.",
    isFeatured: false,
    menu: [
      { name: "Herb Mushroom Soup", description: "Creamy wild mushroom soup with garlic croutons.", category: "Appetizer" },
      { name: "Grilled Fish with Lemon Butter", description: "Fresh fish fillet with a citrus butter sauce.", category: "Main Course" },
      { name: "Herb Rice Pilaf", description: "Buttered rice with parsley and toasted almonds.", category: "Rice & Bread" },
      { name: "Chocolate Lava Cake", description: "Warm chocolate cake with a molten centre.", category: "Dessert" },
      { name: "Sparkling Mocktail", description: "Chilled fruit spritzer for the toast.", category: "Beverage" },
    ],
  },
];

async function ensureUser(
  auth: ReturnType<typeof createAuth>,
  input: { name: string; email: string; role: "customer" | "manager" | "admin"; extra?: Record<string, unknown> },
) {
  let existing = await UserModel.findOne({ email: input.email });

  if (!existing) {
    try {
      await auth.api.signUpEmail({
        body: {
          name: input.name,
          email: input.email,
          password: DEMO_PASSWORD,
        },
      });
    } catch (error) {
      console.error(`signup failed for ${input.email}:`, (error as Error).message);
    }
    existing = await UserModel.findOne({ email: input.email });
  }

  if (!existing) throw new Error(`Could not create seed user ${input.email}`);

  await UserModel.updateOne(
    { _id: existing._id },
    {
      $set: {
        name: input.name,
        role: input.role,
        active: true,
        emailVerified: true,
        ...(input.role === "manager"
          ? {
              managerStatus: "approved",
              businessName: "Nokshi Catering House",
              businessDescription:
                "A family-run catering house from Dhaka with 14 years of wedding and corporate experience.",
              phone: "+8801700000001",
              address: "House 12, Road 7, Dhanmondi, Dhaka",
            }
          : {}),
        ...(input.role === "admin" ? { managerStatus: "none" } : {}),
        ...(input.extra ?? {}),
      },
    },
  );

  const refreshed = await UserModel.findOne({ email: input.email });
  return refreshed!;
}

export async function seed(db: Db, client: MongoClient) {
  const auth = createAuth(db, client);

  const adminEmail = env.ADMIN_EMAIL ?? "admin@caterpro.app";
  const adminPassword = env.ADMIN_PASSWORD ?? DEMO_PASSWORD;

  const admin = await ensureUser(auth, {
    name: env.ADMIN_NAME,
    email: adminEmail,
    role: "admin",
  });

  const manager = await ensureUser(auth, {
    name: "Nusrat Jahan",
    email: "manager@caterpro.app",
    role: "manager",
  });

  const managerTwo = await ensureUser(auth, {
    name: "Rafiq Hasan",
    email: "manager2@caterpro.app",
    role: "manager",
  });

  const customer = await ensureUser(auth, {
    name: "Ayesha Rahman",
    email: "customer@caterpro.app",
    role: "customer",
    extra: { phone: "+8801800000001", address: "Uttara, Dhaka" },
  });

  if (env.ADMIN_PASSWORD && adminPassword !== DEMO_PASSWORD) {
    console.log("ℹ️  ADMIN_PASSWORD was provided — set it through the BetterAuth admin flow if needed.");
  }

  const categoryDocs = [];
  for (const category of CATEGORIES) {
    const doc = await CategoryModel.findOneAndUpdate(
      { slug: category.slug },
      { $set: { ...category, isActive: true } },
      { new: true, upsert: true },
    );
    categoryDocs.push(doc);
  }

  const categoryBySlug = new Map(categoryDocs.map((doc) => [doc.slug, doc]));

  const packageDocs: Array<InstanceType<typeof PackageModel>> = [];
  for (const [index, pkg] of PACKAGES.entries()) {
    const category = categoryBySlug.get(pkg.categorySlug);
    if (!category) continue;

    const managerForPackage = index % 3 === 0 ? managerTwo : manager;
    const slug = slugify(pkg.name);
    const doc = await PackageModel.findOneAndUpdate(
      { slug },
      {
        $set: {
          name: pkg.name,
          slug,
          description: pkg.description,
          categoryId: category._id,
          categorySlug: category.slug,
          categoryName: category.name,
          image: pkg.image,
          gallery: [pkg.image],
          pricePerPerson: pkg.pricePerPerson,
          minGuests: pkg.minGuests,
          maxGuests: 5000,
          menuItems: pkg.menu.map((item, menuIndex) => ({
            ...item,
            image: menuIndex % 3 === 0 ? pkg.image : "",
          })),
          additionalInfo:
            "Service includes uniformed waiting staff, buffet setup and clean-up. Transport outside Dhaka quoted separately after the manager confirms availability.",
          managerId: managerForPackage._id.toString(),
          managerName: managerForPackage.name,
          managerBusinessName: managerForPackage.businessName ?? "CaterPro Partner",
          managerLogo: "",
          isPublished: true,
          isFeatured: pkg.isFeatured,
          isDeleted: false,
        },
      },
      { new: true, upsert: true },
    );
    packageDocs.push(doc);
  }

  const existingBookings = await BookingModel.countDocuments({ customerId: customer._id.toString() });

  if (existingBookings === 0 && packageDocs.length >= 4) {
    const pick = (index: number) => packageDocs[index % packageDocs.length];
    const daysFromNow = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const bookingSeeds = [
      { pkg: pick(0), status: "pending", paymentStatus: "unpaid", days: 21, guests: 120, eventType: "Wedding Reception" },
      { pkg: pick(1), status: "confirmed", paymentStatus: "unpaid", days: 12, guests: 60, eventType: "Corporate Lunch" },
      { pkg: pick(2), status: "preparation", paymentStatus: "unpaid", days: 5, guests: 80, eventType: "Birthday Party" },
      { pkg: pick(4), status: "completed", paymentStatus: "paid", days: -10, guests: 45, eventType: "Family Reunion" },
      { pkg: pick(0), status: "completed", paymentStatus: "awaiting_payment", days: -3, guests: 100, eventType: "Wedding Reception" },
    ];

    for (const [index, seed] of bookingSeeds.entries()) {
      const totalAmount = seed.pkg.pricePerPerson * seed.guests;
      const booking = await BookingModel.create({
        code: `CP-SEED${String(index + 1).padStart(3, "0")}`,
        customerId: customer._id.toString(),
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone ?? "+8801800000001",
        managerId: seed.pkg.managerId,
        packageId: seed.pkg._id,
        packageSnapshot: {
          name: seed.pkg.name,
          image: seed.pkg.image,
          pricePerPerson: seed.pkg.pricePerPerson,
          categoryName: seed.pkg.categoryName,
          minGuests: seed.pkg.minGuests,
          menuItems: seed.pkg.menuItems.map((item) => ({
            name: item.name,
            description: item.description,
            category: item.category,
            image: item.image,
          })),
          managerBusinessName: seed.pkg.managerBusinessName,
        },
        eventType: seed.eventType,
        eventDate: daysFromNow(seed.days),
        eventLocation: "Gulshan Community Centre, Dhaka",
        guestCount: seed.guests,
        specialInstructions: "Please keep two vegetarian main courses at the counter.",
        totalAmount,
        status: seed.status,
        paymentStatus: seed.paymentStatus,
        acceptedAt: seed.status === "pending" ? undefined : daysFromNow(-1),
        completedAt: seed.paymentStatus === "paid" || seed.paymentStatus === "awaiting_payment" ? daysFromNow(-1) : undefined,
        statusHistory: [
          { status: "pending", at: daysFromNow(seed.days - 30), by: customer._id.toString(), note: "Booking request submitted" },
          ...(seed.status !== "pending"
            ? [{ status: seed.status, at: daysFromNow(-1), by: seed.pkg.managerId, note: "Seed data" }]
            : []),
        ],
      });

      if (seed.paymentStatus === "paid") {
        await TransactionModel.create({
          transactionId: `CPTX-SEED-${index + 1}`,
          bookingId: booking._id,
          bookingCode: booking.code,
          customerId: booking.customerId,
          customerName: booking.customerName,
          managerId: booking.managerId,
          amount: booking.totalAmount,
          provider: "mock",
          method: "bKash (simulated)",
          status: "paid",
          providerTransactionId: `SEED-TXN-${index + 1}`,
          paidAt: daysFromNow(-1),
        });

        await ReviewModel.create({
          bookingId: booking._id,
          packageId: booking.packageId,
          managerId: booking.managerId,
          customerId: booking.customerId,
          customerName: booking.customerName,
          rating: 5,
          comment:
            "The team arrived early, set everything up beautifully and the food was still hot when guests were served. Highly recommended.",
        });

        await PackageModel.updateOne(
          { _id: booking.packageId },
          { $set: { ratingAverage: 5, ratingCount: 1 } },
        );
      }
    }
  }

  const extraReviews = [
    {
      code: "CP-SEED-R1",
      pkgIndex: 1,
      guests: 60,
      rating: 5,
      comment:
        "Lunch arrived ten minutes early, the setup was spotless and every dish was labelled. Our leadership team asked who catered it twice.",
    },
    {
      code: "CP-SEED-R2",
      pkgIndex: 2,
      guests: 75,
      rating: 4,
      comment:
        "The kids loved the sliders and the cake table. Service was warm and the manager kept us updated all evening.",
    },
  ];

  for (const [index, extra] of extraReviews.entries()) {
    const pkg = packageDocs[extra.pkgIndex];
    if (!pkg) continue;

    const exists = await BookingModel.findOne({ code: extra.code });
    if (exists) continue;

    const booking = await BookingModel.create({
      code: extra.code,
      customerId: customer._id.toString(),
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone ?? "+8801800000001",
      managerId: pkg.managerId,
      packageId: pkg._id,
      packageSnapshot: {
        name: pkg.name,
        image: pkg.image,
        pricePerPerson: pkg.pricePerPerson,
        categoryName: pkg.categoryName,
        minGuests: pkg.minGuests,
        menuItems: pkg.menuItems.map((item) => ({
          name: item.name,
          description: item.description,
          category: item.category,
          image: item.image,
        })),
        managerBusinessName: pkg.managerBusinessName,
      },
      eventType: index === 0 ? "Corporate Lunch" : "Birthday Party",
      eventDate: new Date(Date.now() - (index + 4) * 24 * 60 * 60 * 1000),
      eventLocation: index === 0 ? "Banani, Dhaka" : "Bashundhara, Dhaka",
      guestCount: extra.guests,
      specialInstructions: "",
      totalAmount: pkg.pricePerPerson * extra.guests,
      status: "completed",
      paymentStatus: "paid",
      acceptedAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000),
      completedAt: new Date(Date.now() - (index + 2) * 24 * 60 * 60 * 1000),
      statusHistory: [
        { status: "pending", at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), by: customer._id.toString(), note: "Booking request submitted" },
        { status: "completed", at: new Date(Date.now() - (index + 2) * 24 * 60 * 60 * 1000), by: pkg.managerId, note: "Seed data" },
      ],
    });

    await TransactionModel.create({
      transactionId: `CPTX-SEED-R${index + 1}`,
      bookingId: booking._id,
      bookingCode: booking.code,
      customerId: booking.customerId,
      customerName: booking.customerName,
      managerId: booking.managerId,
      amount: booking.totalAmount,
      provider: "mock",
      method: "Card (simulated)",
      status: "paid",
      providerTransactionId: `SEED-TXN-R${index + 1}`,
      paidAt: new Date(Date.now() - (index + 1) * 24 * 60 * 60 * 1000),
    });

    await ReviewModel.create({
      bookingId: booking._id,
      packageId: booking.packageId,
      managerId: booking.managerId,
      customerId: booking.customerId,
      customerName: booking.customerName,
      rating: extra.rating,
      comment: extra.comment,
    });

    await PackageModel.updateOne(
      { _id: booking.packageId },
      { $set: { ratingAverage: extra.rating, ratingCount: 1 } },
    );
  }

  console.log("\n✅ Seed complete");
  console.log(`   Admin:    ${adminEmail} (password redacted; uses ADMIN_PASSWORD or demo default)`);
  console.log(`   Manager:  manager@caterpro.app (demo account)`);
  console.log(`   Customer: customer@caterpro.app (demo account)`);
  console.log(`   API:      ${serverUrl}`);
}
