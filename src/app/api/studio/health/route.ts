import { NextResponse } from "next/server";
import fs from "fs";
import { execFile } from "child_process";
import { promisify } from "util";
import { requireStudioAdmin } from "@/lib/studioAuth";
import { getLastPostgresError, isPostgresAvailable, pgQuery } from "@/lib/studioDb";
import { pingStudioRedis } from "@/lib/studioRedis";
import { findFfmpegBinary } from "@/lib/ffmpegUtils";
import {
  BUCKET_RAW,
  BUCKET_THUMBNAILS,
  BUCKET_VARIANTS,
  isR2Configured,
  S3_PUBLIC_DOMAIN,
} from "@/lib/r2Storage";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);

export async function GET(request: Request) {
  const auth = await requireStudioAdmin(request);
  if (!auth.ok) return auth.response;

  const pgStart = Date.now();
  const pgOk = await isPostgresAvailable();
  const pgLatencyMs = Date.now() - pgStart;

  let pgCounts: Record<string, number> | null = null;
  if (pgOk) {
    try {
      const [clients, jobs, raw, clips] = await Promise.all([
        pgQuery<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM clients"),
        pgQuery<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM ad_jobs WHERE status <> 'deleted'"),
        pgQuery<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM client_raw_footage"),
        pgQuery<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM client_clips WHERE status = 'active'"),
      ]);
      pgCounts = {
        clients: Number(clients[0]?.cnt || 0),
        adJobs: Number(jobs[0]?.cnt || 0),
        rawFootage: Number(raw[0]?.cnt || 0),
        clips: Number(clips[0]?.cnt || 0),
      };
    } catch {
      pgCounts = null;
    }
  }

  const redis = await pingStudioRedis();

  const ffmpegBin = findFfmpegBinary();
  let ffmpegReady = false;
  let ffmpegVersion = "";
  try {
    const { stdout } = await execFileAsync(ffmpegBin, ["-version"], { timeout: 3000 });
    ffmpegReady = true;
    ffmpegVersion = String(stdout || "").split(/\r?\n/)[0] || "ffmpeg ready";
  } catch {
    ffmpegReady = fs.existsSync(ffmpegBin);
  }

  const authSecret = process.env.STUDIO_AUTH_SECRET?.trim() || "";
  const hasDedicatedAuthSecret = authSecret.length >= 16;
  const usingDefaultAdminEmail = !process.env.STUDIO_ADMIN_EMAIL?.trim();
  const usingDefaultAdminPassword = !process.env.STUDIO_ADMIN_PASSWORD?.trim();

  const r2Configured = isR2Configured();

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
    services: {
      postgres: {
        reachable: pgOk,
        mode: pgOk ? "postgresql" : "json-fallback",
        latencyMs: pgLatencyMs,
        error: pgOk ? undefined : getLastPostgresError() || undefined,
        counts: pgCounts,
      },
      redis,
      ffmpeg: {
        ready: ffmpegReady,
        binary: ffmpegBin,
        version: ffmpegVersion,
      },
      r2: {
        configured: r2Configured,
        mode: r2Configured ? "cloudflare-r2" : "local-storage-fallback",
        buckets: {
          raw: BUCKET_RAW,
          variants: BUCKET_VARIANTS,
          thumbnails: BUCKET_THUMBNAILS,
        },
        publicDomain: S3_PUBLIC_DOMAIN || null,
      },
      auth: {
        hasDedicatedAuthSecret,
        usingDefaultAdminEmail,
        usingDefaultAdminPassword,
      },
    },
  });
}

