import { NextResponse } from "next/server";
import { evalTokenRequestSchema } from "@/lib/validation/auth";
import { handleRouteError } from "@/server/middleware/auth-guard";
import { issueEvalToken } from "@/server/services/eval-token.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mandatory Evaluation Token Contract:
 * POST /api/eval/token
 * Request:  { "diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": string[], "city": string, "budget": number }
 * Response: { "token": "<raw-bearer-token>" }
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON request body", code: "INVALID_JSON" },
        { status: 400 }
      );
    }

    const input = evalTokenRequestSchema.parse(body);
    const result = await issueEvalToken(input);

    return NextResponse.json({ token: result.token }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
