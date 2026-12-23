import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { signAuthToken } from "@/lib/auth/jwt";
import { normalizeAllergen } from "@/modules/safety/allergens";
import { CITY_DEFAULT_COORDS } from "@/modules/delivery/eta";
import type { DietPreference } from "@prisma/client";

export class UserService {
  static async signup(input: {
    name: string;
    email: string;
    password: string;
    diet: DietPreference;
    allergens: string[];
    city: string;
    defaultBudget: number;
  }) {
    const email = input.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(
        "CONFLICT",
        "An account with this email already exists.",
        409
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const normalizedAllergens = [
      ...new Set(input.allergens.map(normalizeAllergen).filter(Boolean)),
    ];
    const cityCoords =
      CITY_DEFAULT_COORDS[input.city.trim().toLowerCase()] ??
      CITY_DEFAULT_COORDS.bengaluru;

    const user = await prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        passwordHash,
        isEvalUser: false,
        preference: {
          create: {
            diet: input.diet,
            allergens: normalizedAllergens,
            defaultBudget: Math.round(input.defaultBudget),
            city: input.city.trim(),
          },
        },
        addresses: {
          create: {
            label: "Default",
            line1: cityCoords.label,
            city: input.city.trim(),
            lat: cityCoords.lat,
            lng: cityCoords.lng,
            isDefault: true,
          },
        },
        cart: { create: {} },
      },
      include: {
        preference: true,
        addresses: true,
      },
    });

    const token = await signAuthToken({
      sub: user.id,
      email: user.email,
      isEvalUser: false,
    });

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        preference: user.preference,
        addresses: user.addresses,
      },
    };
  }

  static async login(input: { email: string; password: string }) {
    const email = input.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        preference: true,
        addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      },
    });
    if (!user) {
      throw new AppError("UNAUTHORIZED", "Invalid email or password.", 401);
    }

    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) {
      throw new AppError("UNAUTHORIZED", "Invalid email or password.", 401);
    }

    const token = await signAuthToken({
      sub: user.id,
      email: user.email,
      isEvalUser: user.isEvalUser,
    });

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        preference: user.preference,
        addresses: user.addresses,
      },
    };
  }

  /**
   * Automated Evaluation Contract (POST /api/eval/token).
   * Creates a fresh isolated user with the requested diet/allergens/city/budget
   * and returns a valid JWT bearer token accepted by /mcp and all API routes.
   */
  static async createEvalUserToken(input: {
    diet: DietPreference;
    allergens: string[];
    city: string;
    budget: number;
  }): Promise<{ token: string; userId: string }> {
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
    const email = `eval-${uniqueSuffix}@eval.twiggygenie.local`;
    const randomPassword = crypto.randomBytes(24).toString("base64url");
    const passwordHash = await bcrypt.hash(randomPassword, 10);

    const normalizedAllergens = [
      ...new Set(input.allergens.map(normalizeAllergen).filter(Boolean)),
    ];
    const cityTrimmed = input.city.trim();
    const cityCoords =
      CITY_DEFAULT_COORDS[cityTrimmed.toLowerCase()] ??
      CITY_DEFAULT_COORDS.bengaluru;

    const user = await prisma.user.create({
      data: {
        email,
        name: `Eval User (${input.diet}, ${cityTrimmed})`,
        passwordHash,
        isEvalUser: true,
        preference: {
          create: {
            diet: input.diet,
            allergens: normalizedAllergens,
            defaultBudget: Math.round(input.budget),
            city: cityTrimmed,
          },
        },
        addresses: {
          create: {
            label: "Eval Delivery Address",
            line1: cityCoords.label,
            city: cityTrimmed,
            lat: cityCoords.lat,
            lng: cityCoords.lng,
            isDefault: true,
          },
        },
        cart: { create: {} },
      },
    });

    const token = await signAuthToken({
      sub: user.id,
      email: user.email,
      isEvalUser: true,
    });

    return { token, userId: user.id };
  }

  static async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        preference: true,
        addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
        preferenceMemories: { orderBy: { confidence: "desc" }, take: 20 },
      },
    });
    if (!user) throw new AppError("NOT_FOUND", "User not found.", 404);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      isEvalUser: user.isEvalUser,
      createdAt: user.createdAt,
      preference: user.preference,
      addresses: user.addresses,
      preferenceMemories: user.preferenceMemories,
    };
  }

  static async updateProfile(
    userId: string,
    input: {
      name?: string;
      diet?: DietPreference;
      allergens?: string[];
      city?: string;
      defaultBudget?: number;
      maxSpiceLevel?: number | null;
      preferredCuisines?: string[];
    }
  ) {
    const normalizedAllergens = input.allergens
      ? [...new Set(input.allergens.map(normalizeAllergen).filter(Boolean))]
      : undefined;

    await prisma.$transaction(async (tx) => {
      if (input.name !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: { name: input.name.trim() },
        });
      }

      const prefUpdate: Record<string, unknown> = {};
      if (input.diet !== undefined) prefUpdate.diet = input.diet;
      if (normalizedAllergens !== undefined)
        prefUpdate.allergens = normalizedAllergens;
      if (input.city !== undefined) prefUpdate.city = input.city.trim();
      if (input.defaultBudget !== undefined)
        prefUpdate.defaultBudget = Math.round(input.defaultBudget);
      if (input.maxSpiceLevel !== undefined)
        prefUpdate.maxSpiceLevel = input.maxSpiceLevel;
      if (input.preferredCuisines !== undefined)
        prefUpdate.preferredCuisines = input.preferredCuisines;

      if (Object.keys(prefUpdate).length > 0) {
        await tx.userPreference.upsert({
          where: { userId },
          update: prefUpdate,
          create: {
            userId,
            diet: (input.diet ?? "veg") as DietPreference,
            allergens: normalizedAllergens ?? [],
            city: input.city?.trim() ?? "Bengaluru",
            defaultBudget: input.defaultBudget ?? 500,
            maxSpiceLevel: input.maxSpiceLevel ?? null,
            preferredCuisines: input.preferredCuisines ?? [],
          },
        });

        // Invalidate pending confirmations when safety constraints change
        await tx.orderConfirmation.updateMany({
          where: { userId, status: "PENDING" },
          data: {
            status: "INVALIDATED",
            invalidatedAt: new Date(),
            invalidationReason: "User dietary or budget preferences changed.",
          },
        });
      }
    });

    return await this.getProfile(userId);
  }

  static async listAddresses(userId: string) {
    return await prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
  }

  static async addAddress(
    userId: string,
    input: {
      label: string;
      line1: string;
      area?: string;
      city: string;
      pincode?: string;
      lat?: number;
      lng?: number;
      isDefault?: boolean;
    }
  ) {
    const cityCoords = CITY_DEFAULT_COORDS[input.city.trim().toLowerCase()];
    const lat = input.lat ?? cityCoords?.lat ?? null;
    const lng = input.lng ?? cityCoords?.lng ?? null;

    return await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.address.updateMany({
          where: { userId },
          data: { isDefault: false },
        });
      }
      const existingCount = await tx.address.count({ where: { userId } });
      return await tx.address.create({
        data: {
          userId,
          label: input.label.trim(),
          line1: input.line1.trim(),
          area: input.area?.trim() ?? null,
          city: input.city.trim(),
          pincode: input.pincode?.trim() ?? null,
          lat,
          lng,
          isDefault: Boolean(input.isDefault || existingCount === 0),
        },
      });
    });
  }

  static async deleteAddress(userId: string, addressId: string) {
    const existing = await prisma.address.findUnique({
      where: { id: addressId },
    });
    if (!existing || existing.userId !== userId) {
      throw new AppError("NOT_FOUND", "Address not found.", 404);
    }
    await prisma.address.delete({ where: { id: addressId } });
    return { deleted: true, id: addressId };
  }

  /**
   * Bonus: Learn preference memory from placed orders.
   */
  static async recordOrderPreferenceMemory(
    userId: string,
    cuisine: string,
    avgSpice: number
  ) {
    try {
      await prisma.preferenceMemory.upsert({
        where: { userId_key: { userId, key: `cuisine:${cuisine.toLowerCase()}` } },
        update: {
          value: cuisine,
          confidence: { increment: 0.1 },
          source: "order_history",
        },
        create: {
          userId,
          key: `cuisine:${cuisine.toLowerCase()}`,
          value: cuisine,
          confidence: 0.5,
          source: "order_history",
        },
      });
      await prisma.preferenceMemory.upsert({
        where: { userId_key: { userId, key: "typical_spice_level" } },
        update: {
          value: String(Math.round(avgSpice)),
          confidence: 0.8,
          source: "order_history",
        },
        create: {
          userId,
          key: "typical_spice_level",
          value: String(Math.round(avgSpice)),
          confidence: 0.6,
          source: "order_history",
        },
      });
    } catch {
      // Non-blocking bonus feature
    }
  }
}
