import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { UpdateProfileSchema } from "@/lib/validation/schemas";
import { UserService } from "@/modules/users/user.service";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const profile = await UserService.getProfile(user.id);
    return NextResponse.json({ user: profile });
  } catch (err) {
    return handleRouteError(err, "GET /api/auth/me");
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await parseJsonBody(request, UpdateProfileSchema);
    const updated = await UserService.updateProfile(user.id, body);
    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleRouteError(err, "PATCH /api/auth/me");
  }
}
