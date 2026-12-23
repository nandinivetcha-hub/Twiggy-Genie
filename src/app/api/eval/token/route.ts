import { NextResponse } from "next/server";
import { parseJsonBody, handleRouteError } from "@/lib/http/route-helper";
import { EvalTokenSchema } from "@/lib/validation/schemas";
import { UserService } from "@/modules/users/user.service";

/**
 * CRITICAL AUTOMATED EVALUATION CONTRACT
 * POST /api/eval/token
 * Request:  { "diet": "veg", "allergens": ["peanuts"], "city": "Hyderabad", "budget": 500 }
 * Response: { "token": "<valid JWT bearer token authenticating /mcp>" }
 */
export async function POST(request: Request) {
  try {
    const optionalKey = process.env.EVAL_API_KEY;
    if (optionalKey && optionalKey.length > 0) {
      const provided = request.headers.get("x-eval-api-key");
      if (provided !== optionalKey) {
        return NextResponse.json(
          { error: { code: "UNAUTHORIZED", message: "Invalid eval API key." } },
          { status: 401 }
        );
      }
    }

    const body = await parseJsonBody(request, EvalTokenSchema);
    const { token } = await UserService.createEvalUserToken(body);

    // Return EXACTLY { "token": "..." } per competition contract
    return NextResponse.json({ token }, { status: 200 });
  } catch (err) {
    return handleRouteError(err, "POST /api/eval/token");
  }
}
