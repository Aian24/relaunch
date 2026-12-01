/**
 * ReLaunch Studio — Automated End-to-End Smoke Test
 *
 * Usage:
 *   npm run test:smoke
 *   SMOKE_BASE_URL=http://127.0.0.1:3000 npm run test:smoke
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { findFfmpegBinary } from "../src/lib/ffmpegUtils";
import { isPostgresAvailable, getStudioPgPool } from "../src/lib/studioDb";
import { pingStudioRedis } from "../src/lib/studioRedis";
import { getAllAdJobs, getAdJobById, getDeletedAdJobs, permanentlyDeleteAdJobs, restoreAdJobs, saveAdJob, softDeleteAdJob, type AdJob } from "../src/lib/adJob";
import { listClients } from "../src/lib/clientStore";
import { toPlayableMediaUrl } from "../src/lib/mediaUrl";
import {
  signClientPortalToken,
  signClientShareToken,
  signStudioSession,
  verifyClientPortalToken,
  verifyClientShareToken,
  verifyStudioSession,
} from "../src/lib/studioAuth";
import { ClientCreateSchema } from "../src/types/client";

async function run() {
  console.log("=== ReLaunch Studio Smoke Test ===");

  // 1. Zod Schema Validation
  const parsed = ClientCreateSchema.parse({
    name: "Smoke Test Client",
    status: "active",
    brandProfile: { category: "DTC Ecommerce", offerPromo: "20% Off" },
  });
  assert.equal(parsed.name, "Smoke Test Client");
  assert.equal(parsed.brandProfile.category, "DTC Ecommerce");
  console.log("  [PASS] Client Zod schemas");

  // 2. Auth Session & Client Share Token Crypto
  const sessionToken = await signStudioSession("admin@relaunch.us", "Smoke Runner", 300);
  const verifiedSession = await verifyStudioSession(sessionToken);
  assert.ok(verifiedSession && verifiedSession.sub === "admin@relaunch.us");

  const shareToken = await signClientShareToken("smoke-variant-1", 300);
  assert.equal(await verifyClientShareToken("smoke-variant-1", shareToken), true);
  assert.equal(await verifyClientShareToken("other-variant", shareToken), false);

  const portalToken = await signClientPortalToken("smoke-client-1", 300);
  assert.equal(await verifyClientPortalToken("smoke-client-1", portalToken), true);
  assert.equal(await verifyClientPortalToken("other-client", portalToken), false);

  assert.equal(
    toPlayableMediaUrl("s3://relaunch-raw-assets/clients/demo/clip.mp4"),
    "/api/studio/media?ref=s3%3A%2F%2Frelaunch-raw-assets%2Fclients%2Fdemo%2Fclip.mp4"
  );
  assert.equal(toPlayableMediaUrl("/storage/demo.mp4"), "/storage/demo.mp4");
  console.log("  [PASS] HMAC-SHA256 Session, Single & Portal Share Tokens, Media URLs");

  // 3. FFmpeg Binary Check
  const ffmpegPath = findFfmpegBinary();
  assert.ok(ffmpegPath === "ffmpeg" || fs.existsSync(ffmpegPath), `Missing ffmpeg binary: ${ffmpegPath}`);
  console.log(`  [PASS] FFmpeg binary resolved (${ffmpegPath})`);

  // 4. Data Stores (Clients & Ad Jobs)
  const [pgUp, redis, clients, jobs] = await Promise.all([
    isPostgresAvailable(),
    pingStudioRedis(),
    listClients({ includeSamples: true }),
    getAllAdJobs(false),
  ]);

  if (process.env.REQUIRE_POSTGRES === "1") {
    assert.ok(pgUp, "Postgres required (REQUIRE_POSTGRES=1) but unreachable");
  }
  if (process.env.REQUIRE_REDIS === "1") {
    assert.ok(redis.reachable, "Redis required (REQUIRE_REDIS=1) but unreachable");
  }

  assert.ok(clients.length > 0, "Expected seeded or stored clients > 0");
  console.log(
    `  [PASS] Data stores (${pgUp ? "PostgreSQL" : "JSON fallback"}, Redis=${redis.reachable ? "up" : "offline"}, clients=${clients.length}, adJobs=${jobs.length})`
  );

  // 4b. AdJob Save -> Soft Delete -> Restore -> Permanent Purge Roundtrip
  const smokeJobId = `smoke-job-${Date.now()}`;
  const smokeJob: AdJob = {
    id: smokeJobId,
    clientId: clients[0].id,
    isSample: Boolean(clients[0].isSample),
    brandId: clients[0].slug,
    brandName: clients[0].name,
    creativeAngle: "Smoke Verification",
    hookType: "problem",
    hookText: "Smoke hook text",
    creator: { id: "emily", name: "Emily", hookClipUrl: "/creators/emily/hooks/emily-hook-01.mp4" },
    clientFootageUrl: "/videos/ai-recommendations.mp4",
    aiScene: { prompt: "Smoke prompt", model: "kling-1080p", durationSeconds: 5 },
    script: { body: "Smoke script", ctaText: "Learn More", voiceId: "pNInz6obpgDQGcFmaJgB" },
    variants: { v9x16: "/videos/ai-recommendations.mp4" },
    complianceChecks: {
      creatorVerification: true,
      scriptClaims: true,
      clientFootagePresent: true,
      disclosureState: false,
    },
    status: "needs_review",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  try {
    await saveAdJob(smokeJob);
    const fetched = await getAdJobById(smokeJobId);
    assert.ok(fetched && fetched.id === smokeJobId, "saveAdJob -> getAdJobById failed");

    await softDeleteAdJob(smokeJobId);
    const trashed = await getDeletedAdJobs();
    assert.ok(trashed.some((j) => j.id === smokeJobId), "softDeleteAdJob -> getDeletedAdJobs failed");

    await restoreAdJobs([smokeJobId]);
    const restored = await getAdJobById(smokeJobId);
    assert.ok(restored && restored.status === "needs_review", "restoreAdJobs failed");
    console.log("  [PASS] AdJob Save -> Trash -> Restore -> Purge roundtrip");
  } finally {
    await permanentlyDeleteAdJobs([smokeJobId]);
  }

  // 5. Optional Live HTTP Check
  const baseUrl = process.env.SMOKE_BASE_URL?.trim();
  if (baseUrl) {
    const unauthHealth = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/studio/health`);
    assert.equal(unauthHealth.status, 401, "Expected /api/studio/health without session to return 401");
    console.log(`  [PASS] Live HTTP auth guard (${baseUrl}/api/studio/health -> 401)`);
  }

  console.log("=== Smoke Test Passed ===");
  const pool = getStudioPgPool();
  if (pool) await pool.end();
}

run().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});

