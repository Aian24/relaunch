import { NextResponse } from "next/server";
import { requireStudioAdmin } from "@/lib/studioAuth";
import { createPresignedDownloadUrl } from "@/lib/r2Storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireStudioAdmin(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const ref = (searchParams.get("ref") || "").trim();
  if (!ref) {
    return NextResponse.json({ ok: false, error: "ref is required" }, { status: 400 });
  }

  if (ref.startsWith("s3://")) {
    const signedUrl = await createPresignedDownloadUrl(ref, 900);
    if (!signedUrl) {
      return NextResponse.json({ ok: false, error: "Media object unavailable" }, { status: 404 });
    }
    const target = signedUrl.startsWith("/") ? new URL(signedUrl, request.url) : signedUrl;
    const res = NextResponse.redirect(target, 302);
    res.headers.set("Cache-Control", "private, max-age=300");
    return res;
  }

  if (ref.startsWith("/storage/") || ref.startsWith("/videos/") || ref.startsWith("/creators/")) {
    return NextResponse.redirect(new URL(ref, request.url), 302);
  }

  return NextResponse.json({ ok: false, error: "Unsupported media reference" }, { status: 400 });
}

