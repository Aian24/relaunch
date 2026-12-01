import { NextResponse } from "next/server";
import { requireStudioAdmin, signClientPortalToken, signClientShareToken } from "@/lib/studioAuth";

export const dynamic = "force-dynamic";

/**
 * Generates an HMAC-signed token scoped to a single variant OR a client's multi-ad review portal.
 */
export async function GET(request: Request) {
  const auth = await requireStudioAdmin(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const variantId = (searchParams.get("variantId") || "").trim();
  const clientId = (searchParams.get("clientId") || "").trim();

  if (clientId) {
    const shareToken = await signClientPortalToken(clientId);
    return NextResponse.json({ ok: true, scope: "client_portal", clientId, shareToken });
  }

  if (!variantId) {
    return NextResponse.json({ ok: false, error: "variantId or clientId is required" }, { status: 400 });
  }

  const shareToken = await signClientShareToken(variantId);
  return NextResponse.json({ ok: true, scope: "client_review", variantId, shareToken });
}
