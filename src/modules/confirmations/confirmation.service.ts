import crypto from "crypto";
import { prisma } from "@/lib/db/prisma";
import { getEnvInt } from "@/lib/utils";
import type { Prisma } from "@prisma/client";

export interface CreateConfirmationInput {
  userId: string;
  restaurantId: string;
  addressId: string | null;
  cartVersion: number;
  cartSnapshotHash: string;
  cartSnapshotJson: Prisma.InputJsonValue;
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  distanceKm: number;
  etaMinutes: number;
  budgetLimit: number | null;
  requiresHighValueApproval: boolean;
  highValueApproved: boolean;
  ttlSeconds?: number;
}

/**
 * Dedicated ConfirmationService implementing unguessable, user-bound,
 * cart-snapshot-bound, short-lived, single-use confirmation tokens.
 */
export class ConfirmationService {
  static generateToken(): string {
    return `conf_${crypto.randomBytes(24).toString("hex")}`;
  }

  static getTtlSeconds(): number {
    return Math.max(30, getEnvInt("CONFIRMATION_TTL_SECONDS", 300));
  }

  static async createConfirmation(input: CreateConfirmationInput) {
    const token = this.generateToken();
    const ttlSeconds = input.ttlSeconds ?? this.getTtlSeconds();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    return await prisma.$transaction(async (tx) => {
      // Invalidate any prior PENDING confirmations for this user so only the
      // latest preview confirmation is valid.
      await tx.orderConfirmation.updateMany({
        where: { userId: input.userId, status: "PENDING" },
        data: {
          status: "INVALIDATED",
          invalidatedAt: new Date(),
          invalidationReason: "Superseded by newer order preview.",
        },
      });

      return await tx.orderConfirmation.create({
        data: {
          token,
          userId: input.userId,
          restaurantId: input.restaurantId,
          addressId: input.addressId,
          cartVersion: input.cartVersion,
          cartSnapshotHash: input.cartSnapshotHash,
          cartSnapshotJson: input.cartSnapshotJson,
          subtotal: input.subtotal,
          taxAmount: input.taxAmount,
          deliveryFee: input.deliveryFee,
          totalAmount: input.totalAmount,
          distanceKm: input.distanceKm,
          etaMinutes: input.etaMinutes,
          budgetLimit: input.budgetLimit,
          requiresHighValueApproval: input.requiresHighValueApproval,
          highValueApproved: input.highValueApproved,
          status: "PENDING",
          expiresAt,
        },
      });
    });
  }

  static async findByTokenOrId(confirmationRef: string) {
    return await prisma.orderConfirmation.findFirst({
      where: {
        OR: [{ token: confirmationRef }, { id: confirmationRef }],
      },
    });
  }

  static async invalidatePendingForUser(userId: string, reason: string) {
    return await prisma.orderConfirmation.updateMany({
      where: { userId, status: "PENDING" },
      data: {
        status: "INVALIDATED",
        invalidatedAt: new Date(),
        invalidationReason: reason,
      },
    });
  }
}
