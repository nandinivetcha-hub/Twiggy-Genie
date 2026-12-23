import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { AddressCreateSchema } from "@/lib/validation/schemas";
import { UserService } from "@/modules/users/user.service";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const addresses = await UserService.listAddresses(user.id);
    return NextResponse.json({ addresses });
  } catch (err) {
    return handleRouteError(err, "GET /api/profile/addresses");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await parseJsonBody(request, AddressCreateSchema);
    const address = await UserService.addAddress(user.id, body);
    return NextResponse.json({ address }, { status: 201 });
  } catch (err) {
    return handleRouteError(err, "POST /api/profile/addresses");
  }
}
