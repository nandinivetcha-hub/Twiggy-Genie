import { cookies } from "next/headers";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import {
  AUTH_COOKIE_NAME,
  extractBearerToken,
  parseCookieValue,
  verifyAuthToken,
} from "@/lib/auth/jwt";
import type { DietPreference } from "@prisma/client";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  isEvalUser: boolean;
  preference: {
    diet: DietPreference;
    allergens: string[];
    defaultBudget: number;
    city: string;
    maxSpiceLevel: number | null;
    preferredCuisines: string[];
  };
  defaultAddress: {
    id: string;
    label: string;
    line1: string;
    area: string | null;
    city: string;
    pincode: string | null;
    lat: number | null;
    lng: number | null;
  } | null;
}

export async function loadAuthenticatedUserById(
  userId: string
): Promise<AuthenticatedUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      preference: true,
      addresses: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
        take: 1,
      },
    },
  });
  if (!user) return null;

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isEvalUser: user.isEvalUser,
    preference: user.preference
      ? {
          diet: user.preference.diet,
          allergens: user.preference.allergens,
          defaultBudget: user.preference.defaultBudget,
          city: user.preference.city,
          maxSpiceLevel: user.preference.maxSpiceLevel,
          preferredCuisines: user.preference.preferredCuisines,
        }
      : {
          diet: "veg",
          allergens: [],
          defaultBudget: 500,
          city: "Bengaluru",
          maxSpiceLevel: null,
          preferredCuisines: [],
        },
    defaultAddress: user.addresses[0]
      ? {
          id: user.addresses[0].id,
          label: user.addresses[0].label,
          line1: user.addresses[0].line1,
          area: user.addresses[0].area,
          city: user.addresses[0].city,
          pincode: user.addresses[0].pincode,
          lat: user.addresses[0].lat,
          lng: user.addresses[0].lng,
        }
      : null,
  };
}

export async function extractTokenFromRequest(
  request: Request
): Promise<string | null> {
  const bearer = extractBearerToken(request.headers.get("authorization"));
  if (bearer) return bearer;

  const cookieFromHeader = parseCookieValue(
    request.headers.get("cookie"),
    AUTH_COOKIE_NAME
  );
  if (cookieFromHeader) return cookieFromHeader;

  try {
    const cookieStore = await cookies();
    const fromStore = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    if (fromStore) return fromStore;
  } catch {
    // Not inside Next.js request context (e.g., direct unit/integration test)
  }
  return null;
}

export async function getOptionalAuth(
  request: Request
): Promise<AuthenticatedUser | null> {
  const token = await extractTokenFromRequest(request);
  if (!token) return null;
  try {
    const payload = await verifyAuthToken(token);
    return await loadAuthenticatedUserById(payload.sub);
  } catch {
    return null;
  }
}

export async function requireAuth(request: Request): Promise<AuthenticatedUser> {
  const token = await extractTokenFromRequest(request);
  if (!token) {
    throw new AppError(
      "UNAUTHORIZED",
      "Authentication required. Provide Authorization: Bearer <token> or sign in.",
      401
    );
  }
  let payload;
  try {
    payload = await verifyAuthToken(token);
  } catch {
    throw new AppError(
      "UNAUTHORIZED",
      "Invalid or expired authentication token.",
      401
    );
  }
  const user = await loadAuthenticatedUserById(payload.sub);
  if (!user) {
    throw new AppError(
      "UNAUTHORIZED",
      "Authenticated user no longer exists.",
      401
    );
  }
  return user;
}

export async function requireAuthFromToken(
  token: string | null | undefined
): Promise<AuthenticatedUser> {
  if (!token) {
    throw new AppError(
      "UNAUTHORIZED",
      "Bearer token required for MCP access.",
      401
    );
  }
  let payload;
  try {
    payload = await verifyAuthToken(token);
  } catch {
    throw new AppError(
      "UNAUTHORIZED",
      "Invalid or expired bearer token.",
      401
    );
  }
  const user = await loadAuthenticatedUserById(payload.sub);
  if (!user) {
    throw new AppError(
      "UNAUTHORIZED",
      "User associated with bearer token does not exist.",
      401
    );
  }
  return user;
}
