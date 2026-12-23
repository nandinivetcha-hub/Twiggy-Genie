import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";

export async function GET() {
  try {
    const [restaurants, dishes] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
    ]);
    return NextResponse.json({
      status: "ok",
      service: "twiggy-genie",
      timestamp: new Date().toISOString(),
      database: { connected: true, restaurants, dishes },
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        database: {
          connected: false,
          error: err instanceof Error ? err.message : "DB error",
        },
      },
      { status: 503 }
    );
  }
}
