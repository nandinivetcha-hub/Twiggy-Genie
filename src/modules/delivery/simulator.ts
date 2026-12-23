import { prisma } from "@/lib/db/prisma";
import { getEnvInt } from "@/lib/utils";
import type { OrderStatus } from "@prisma/client";

export const ORDER_PROGRESSION: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

const TRANSITION_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received and confirmed.",
  ACCEPTED: "Restaurant accepted your order.",
  PREPARING: "Chef is freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled.",
};

export function getStepSeconds(): number {
  return Math.max(5, getEnvInt("SIMULATOR_STEP_SECONDS", 20));
}

export function getNextStatus(current: OrderStatus): OrderStatus | null {
  const idx = ORDER_PROGRESSION.indexOf(current);
  if (idx === -1 || idx >= ORDER_PROGRESSION.length - 1) return null;
  return ORDER_PROGRESSION[idx + 1];
}

export function isValidTransition(from: OrderStatus, to: OrderStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canCancelOrder(status: OrderStatus): boolean {
  return VALID_TRANSITIONS[status]?.includes("CANCELLED") ?? false;
}

/**
 * Transitions a single order atomically to the next valid status if its
 * `nextTransitionAt` timestamp has passed. Safe across concurrent workers and
 * serverless invocations (idempotent conditional updateMany).
 */
export async function advanceOrderIfDue(
  orderId: string,
  now: Date = new Date()
): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, status: true, nextTransitionAt: true },
  });
  if (!order || !order.nextTransitionAt) return false;
  if (order.nextTransitionAt.getTime() > now.getTime()) return false;

  const next = getNextStatus(order.status);
  if (!next || !isValidTransition(order.status, next)) return false;

  const stepMs = getStepSeconds() * 1000;
  const followingStatus = getNextStatus(next);
  const nextTransitionAt = followingStatus
    ? new Date(now.getTime() + stepMs)
    : null;

  const advanced = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: {
        id: order.id,
        status: order.status,
      },
      data: {
        status: next,
        nextTransitionAt,
      },
    });
    if (updated.count === 0) return false;

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: next,
        note: TRANSITION_NOTES[next],
        actor: "delivery_simulator",
      },
    });
    return true;
  });

  // Catch up multiple elapsed steps if the order hasn't been polled recently
  if (advanced && nextTransitionAt && nextTransitionAt.getTime() <= now.getTime()) {
    await advanceOrderIfDue(orderId, now);
  }
  return advanced;
}

/**
 * Sweeps all active orders whose transition time has elapsed.
 * Used by both `scripts/run-simulator.ts` and `/api/orders/tick` (Vercel Cron).
 */
export async function tickDeliverySimulator(
  now: Date = new Date()
): Promise<{ checked: number; advanced: number }> {
  const dueOrders = await prisma.order.findMany({
    where: {
      status: {
        in: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"],
      },
      nextTransitionAt: { lte: now },
    },
    select: { id: true },
    take: 100,
  });

  let advanced = 0;
  for (const o of dueOrders) {
    const ok = await advanceOrderIfDue(o.id, now);
    if (ok) advanced++;
  }
  return { checked: dueOrders.length, advanced };
}
