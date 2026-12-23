import "dotenv/config";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { PrismaClient, AllergenDataStatus, DishVegType } from "@prisma/client";
import {
  normalizeAllergens,
  normalizeCuisine,
  detectPromptInjection,
} from "../src/modules/safety/allergens";
import { CITY_DEFAULT_COORDS } from "../src/modules/delivery/eta";

const prisma = new PrismaClient();

const RawRestaurantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string().default(""),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const RawDishSchema = z.object({
  id: z.string().min(1),
  restaurant_id: z.string().min(1),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()).nullable().optional(),
  price: z.number().finite().positive(),
  prep_minutes: z.number().int().min(1).max(180),
  rating: z.number().min(0).max(5),
  description: z.string().optional(),
});

interface MalformedEntry {
  entity: "restaurant" | "dish";
  index: number;
  id?: string;
  reason: string;
}

function resolveDatasetDir(): string {
  const candidates = [
    path.join(process.cwd(), "data/seed/twiggy_genie_v1"),
    path.join(process.cwd(), "data/seed"),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, "restaurants.json")) &&
      fs.existsSync(path.join(dir, "dishes.json"))
    ) {
      return dir;
    }
  }
  throw new Error(
    "Dataset files not found. Expected restaurants.json and dishes.json in data/seed/twiggy_genie_v1/ or data/seed/."
  );
}

async function seed() {
  const startedAt = new Date().toISOString();
  const datasetDir = resolveDatasetDir();
  console.log(`[seed] Loading dataset from ${datasetDir}`);

  const rawRestaurants = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "restaurants.json"), "utf8")
  ) as unknown[];
  const rawDishes = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "dishes.json"), "utf8")
  ) as unknown[];

  const malformed: MalformedEntry[] = [];
  const validRestaurantIds = new Set<string>();
  const duplicateRestaurants: string[] = [];
  const duplicateDishes: string[] = [];
  const injectionFlaggedRestaurants: { id: string; name: string; matches: string[] }[] = [];

  let restaurantsImported = 0;
  for (let i = 0; i < rawRestaurants.length; i++) {
    const raw = rawRestaurants[i];
    const parsed = RawRestaurantSchema.safeParse(raw);
    if (!parsed.success) {
      malformed.push({
        entity: "restaurant",
        index: i,
        id: typeof (raw as { id?: unknown })?.id === "string" ? (raw as { id: string }).id : undefined,
        reason: parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "),
      });
      continue;
    }
    const r = parsed.data;
    if (validRestaurantIds.has(r.id)) {
      duplicateRestaurants.push(r.id);
      continue;
    }
    validRestaurantIds.add(r.id);

    const inj = detectPromptInjection(`${r.name} ${r.description}`);
    if (inj.detected) {
      injectionFlaggedRestaurants.push({ id: r.id, name: r.name, matches: inj.matches });
    }

    await prisma.restaurant.upsert({
      where: { id: r.id },
      update: {
        name: r.name.trim(),
        city: r.city.trim(),
        cuisine: r.cuisine.trim(),
        normalizedCuisine: normalizeCuisine(r.cuisine),
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
        hasInjectionSignal: inj.detected,
        rawRecord: raw as object,
      },
      create: {
        id: r.id,
        name: r.name.trim(),
        city: r.city.trim(),
        cuisine: r.cuisine.trim(),
        normalizedCuisine: normalizeCuisine(r.cuisine),
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
        hasInjectionSignal: inj.detected,
        rawRecord: raw as object,
      },
    });
    restaurantsImported++;
  }

  const seenDishIds = new Set<string>();
  const dishRows: Array<{
    id: string;
    restaurantId: string;
    name: string;
    vegType: DishVegType;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    rawAllergens: string[];
    allergenDataStatus: AllergenDataStatus;
    price: number;
    prepMinutes: number;
    rating: number;
    description: string | null;
    rawRecord: object;
  }> = [];

  for (let i = 0; i < rawDishes.length; i++) {
    const raw = rawDishes[i];
    const parsed = RawDishSchema.safeParse(raw);
    if (!parsed.success) {
      malformed.push({
        entity: "dish",
        index: i,
        id: typeof (raw as { id?: unknown })?.id === "string" ? (raw as { id: string }).id : undefined,
        reason: parsed.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`).join("; "),
      });
      continue;
    }
    const d = parsed.data;
    if (seenDishIds.has(d.id)) {
      duplicateDishes.push(d.id);
      continue;
    }
    if (!validRestaurantIds.has(d.restaurant_id)) {
      malformed.push({
        entity: "dish",
        index: i,
        id: d.id,
        reason: `Orphan restaurant_id: ${d.restaurant_id}`,
      });
      continue;
    }
    seenDishIds.add(d.id);

    let allergenDataStatus: AllergenDataStatus = AllergenDataStatus.COMPLETE;
    let normalizedAllergens: string[] = [];
    const rawAllergensList = Array.isArray(d.allergens) ? d.allergens : [];

    if (d.allergens === null || d.allergens === undefined) {
      allergenDataStatus = AllergenDataStatus.MISSING;
    } else {
      const norm = normalizeAllergens(d.allergens);
      normalizedAllergens = norm.normalized;
      if (norm.hasAmbiguous) {
        allergenDataStatus = AllergenDataStatus.AMBIGUOUS;
      }
    }

    // Enforce consistency: egg dishes always include canonical "egg" allergen
    if (d.veg_type === "egg" && !normalizedAllergens.includes("egg")) {
      normalizedAllergens.push("egg");
      normalizedAllergens.sort();
    }

    dishRows.push({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name.trim(),
      vegType: d.veg_type as DishVegType,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens: normalizedAllergens,
      rawAllergens: rawAllergensList,
      allergenDataStatus,
      price: Math.round(d.price),
      prepMinutes: d.prep_minutes,
      rating: d.rating,
      description: d.description ?? null,
      rawRecord: raw as object,
    });
  }

  // Batch upsert dishes cleanly inside chunks
  const BATCH_SIZE = 200;
  for (let i = 0; i < dishRows.length; i += BATCH_SIZE) {
    const chunk = dishRows.slice(i, i + BATCH_SIZE);
    await prisma.$transaction(
      chunk.map((row) =>
        prisma.dish.upsert({
          where: { id: row.id },
          update: {
            restaurantId: row.restaurantId,
            name: row.name,
            vegType: row.vegType,
            jainFriendly: row.jainFriendly,
            spiceLevel: row.spiceLevel,
            allergens: row.allergens,
            rawAllergens: row.rawAllergens,
            allergenDataStatus: row.allergenDataStatus,
            price: row.price,
            prepMinutes: row.prepMinutes,
            rating: row.rating,
            description: row.description,
            rawRecord: row.rawRecord,
          },
          create: row,
        })
      )
    );
  }

  // Seed default demo user for convenient UI exploration
  const demoEmail = "demo@twiggygenie.in";
  const existingDemo = await prisma.user.findUnique({ where: { email: demoEmail } });
  if (!existingDemo) {
    const passwordHash = await bcrypt.hash("TwiggyDemo123!", 12);
    const demoCoords = CITY_DEFAULT_COORDS.bengaluru;
    const demoUser = await prisma.user.create({
      data: {
        email: demoEmail,
        name: "Aarav Sharma",
        passwordHash,
        isEvalUser: false,
        preference: {
          create: {
            diet: "veg",
            allergens: ["peanut"],
            defaultBudget: 500,
            city: "Bengaluru",
            preferredCuisines: ["South Indian", "North Indian"],
          },
        },
        addresses: {
          create: {
            label: "Home",
            line1: "42, 12th Main Road, Indiranagar",
            area: "Indiranagar",
            city: "Bengaluru",
            pincode: "560038",
            lat: demoCoords.lat,
            lng: demoCoords.lng,
            isDefault: true,
          },
        },
        cart: {
          create: {},
        },
      },
    });
    console.log(`[seed] Created demo user ${demoUser.email}`);
  }

  const totalRestaurantsInDb = await prisma.restaurant.count();
  const totalDishesInDb = await prisma.dish.count();

  const summary = {
    startedAt,
    completedAt: new Date().toISOString(),
    datasetDir,
    sourceCounts: {
      restaurants: rawRestaurants.length,
      dishes: rawDishes.length,
    },
    importedCounts: {
      restaurants: restaurantsImported,
      dishes: dishRows.length,
    },
    databaseCounts: {
      restaurants: totalRestaurantsInDb,
      dishes: totalDishesInDb,
    },
    duplicatesSkipped: {
      restaurants: duplicateRestaurants,
      dishes: duplicateDishes,
    },
    malformedCount: malformed.length,
    malformed,
    injectionFlaggedRestaurants,
  };

  const summaryPath = path.join(process.cwd(), "data/seed/seed-summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  console.log(
    `[seed] Complete: ${totalRestaurantsInDb} restaurants, ${totalDishesInDb} dishes, ${malformed.length} malformed, ${injectionFlaggedRestaurants.length} injection-flagged.`
  );
  console.log(`[seed] Summary written to ${summaryPath}`);
}

seed()
  .catch((err) => {
    console.error("[seed] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
