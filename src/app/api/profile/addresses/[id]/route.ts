import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { handleRouteError } from "@/lib/http/route-helper";
import { UserService } from "@/modules/users/user.service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const res = await UserService.deleteAddress(user.id, id);
    return NextResponse.json(res);
  } catch (err) {
    return handleRouteError(err, "DELETE /api/profile/addresses/[id]");
  }
}
