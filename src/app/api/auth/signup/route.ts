import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME } from "@/lib/auth/jwt";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { SignupSchema } from "@/lib/validation/schemas";
import { UserService } from "@/modules/users/user.service";

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, SignupSchema);
    const result = await UserService.signup(body);
    const res = NextResponse.json(result, { status: 201 });
    res.cookies.set(AUTH_COOKIE_NAME, result.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return handleRouteError(err, "POST /api/auth/signup");
  }
}
