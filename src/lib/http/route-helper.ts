import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AppError, toErrorResponse } from "@/lib/errors/app-error";
import { logger } from "@/lib/logger";

export function handleRouteError(err: unknown, context?: string) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: err.issues
            .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
            .join("; "),
          details: err.issues,
        },
      },
      { status: 400 }
    );
  }
  const mapped = toErrorResponse(err);
  if (mapped.status >= 500) {
    logger.error(context ?? "Unhandled route error", {
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
  }
  return NextResponse.json(mapped.body, { status: mapped.status });
}

export async function parseJsonBody<S extends ZodType<unknown, any, unknown>>(
  request: Request,
  schema: S
): Promise<S["_output"]> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError("BAD_REQUEST", "Invalid JSON request body.", 400);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw parsed.error;
  }
  return parsed.data;
}

export function parseSearchParams<S extends ZodType<unknown, any, unknown>>(
  request: Request,
  schema: S
): S["_output"] {
  const url = new URL(request.url);
  const obj: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    obj[key] = value;
  });
  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    throw parsed.error;
  }
  return parsed.data;
}
