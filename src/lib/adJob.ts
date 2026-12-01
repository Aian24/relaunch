/**
 * ReLaunch Studio — Unified "Ad Job" Data Model & Store
 * 
 * Central schema linking the Generator, Render Worker, Review Gate, and Delivery.
 * Runs seamlessly on local dev (in-memory + local JSON fallback) or PostgreSQL 16 on VPS.
 */

export type AdJobStatus =
  | 'draft'
  | 'queued'
  | 'rendering'
  | 'needs_review'
  | 'approved'
  | 'rejected'
  | 'recut'
  | 'delivered'
  | 'deleted';

export interface AdKitCopyDraft {
  primaryText1?: string;
  primaryText2?: string;
  primaryText3?: string;
  headline1?: string;
  headline2?: string;
  headline3?: string;
  description?: string;
  callToAction?: string;
  refinedBy?: string;
  updatedAt?: string;
}

export interface AdJobComplianceChecks {
  creatorVerification: boolean;    // Real UGC / creator hook verified
  scriptClaims: boolean;           // No misleading or unsubstantiated claims
  clientFootagePresent: boolean;   // Authentic client product/location footage confirmed
  disclosureState: boolean;        // AI disclosure badge confirmed burned into media
  creativeDirectorSignOff?: boolean; // Human Creative Director taste gate sign-off
  cdSignOffNotes?: string;         // Creative Director editorial notes
}

export interface AdJobSceneClipRef {
  clipId?: string;
  sourceRawId?: string;
  inPoint?: number;
  outPoint?: number;
  label?: string;
}

export interface AdJob {
  id: string;
  clientId?: string;
  isSample?: boolean;
  brandId: string;
  brandName: string;
  creativeAngle: string;
  hookType: 'problem' | 'question' | 'testimonial' | 'curiosity' | 'listicle';
  hookText: string;
  creator: {
    id: string;
    name: string;
    handle?: string;
    hookClipUrl: string;           // 0–3s UGC/sample creator hook
  };
  clientFootageUrl: string;        // 3–15s raw client footage
  sceneClips?: {
    scene2?: AdJobSceneClipRef;
    scene3?: AdJobSceneClipRef;
  };
  aiScene: {
    prompt: string;                // Grok Imagine prompt
    model: string;                 // 'grok-1.5' default
    durationSeconds: number;       // 7s (15–22s timeline segment)
    clipUrl?: string;              // Rendered Grok MP4 in R2
  };
  script: {
    body: string;
    ctaText: string;
    voiceId: string;
    voiceoverUrl?: string;
    wordTimestamps?: Array<{ word: string; start: number; end: number }>;
  };
  variants: {
    v9x16?: string;
    v1x1?: string;
    v4x5?: string;
    thumbnail?: string;
    v4k?: string;
    vClean?: string;
    stemVo?: string;
    stemMusic?: string;
  };
  complianceChecks: AdJobComplianceChecks;
  status: AdJobStatus;
  reviewLog?: {
    reviewerName: string;
    decision: 'approve' | 'reject' | 'recut';
    notes?: string;
    approvedAt: string;
  };
  delivery?: {
    googleDriveFolderId?: string;
    googleDriveFileIds?: {
      v9x16?: string;
      v1x1?: string;
      v4x5?: string;
    };
    deliveredAt?: string;
    status: 'pending' | 'delivered' | 'failed';
  };
  adKitDraft?: AdKitCopyDraft;
  isRealFootageDominant?: boolean;
  hasSyntheticScenes?: boolean;
  deliveredAt?: string;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
}

import fs from "fs";
import path from "path";
import { isPostgresAvailable, pgQuery } from "@/lib/studioDb";

const JOBS_FILE = path.resolve(process.cwd(), "public/storage/ad-jobs.json");

function loadJobsFromFile(): Map<string, AdJob> {
  const store = new Map<string, AdJob>();
  try {
    if (fs.existsSync(JOBS_FILE)) {
      const data = JSON.parse(fs.readFileSync(JOBS_FILE, "utf-8"));
      if (Array.isArray(data)) {
        for (const job of data) {
          if (job?.id) store.set(job.id, job);
        }
      }
    }
  } catch (err) {
    console.error("Error loading ad-jobs.json:", err);
  }
  return store;
}

function saveJobsToFile(store: Map<string, AdJob>): void {
  try {
    const dir = path.dirname(JOBS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(JOBS_FILE, JSON.stringify(Array.from(store.values()), null, 2), "utf-8");
  } catch (err) {
    console.error("Error writing ad-jobs.json:", err);
  }
}

export function getAllAdJobsFromFile(includeDeleted = false): AdJob[] {
  const store = loadJobsFromFile();
  const all = Array.from(store.values());
  return includeDeleted ? all : all.filter((job) => job.status !== "deleted");
}

export function saveAdJobToFile(job: AdJob): AdJob {
  const store = loadJobsFromFile();
  job.updatedAt = job.updatedAt || new Date().toISOString();
  store.set(job.id, job);
  saveJobsToFile(store);
  return job;
}

function parseJsonCol<T>(val: any, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function toIsoString(val: any): string {
  if (!val) return new Date().toISOString();
  return new Date(val).toISOString();
}

function mapPgAdJobRow(row: any): AdJob {
  return {
    id: row.id,
    clientId: row.client_id || undefined,
    isSample: Boolean(row.is_sample),
    brandId: row.brand_id,
    brandName: row.brand_name,
    creativeAngle: row.creative_angle,
    hookType: (row.hook_type || "problem") as AdJob["hookType"],
    hookText: row.hook_text || "",
    creator: parseJsonCol(row.creator_json, { id: "", name: "", hookClipUrl: "" }),
    clientFootageUrl: row.client_footage_url || "",
    sceneClips: parseJsonCol(row.scene_clips_json, undefined),
    aiScene: parseJsonCol(row.ai_scene_json, { prompt: "", model: "grok-1.5", durationSeconds: 7 }),
    script: parseJsonCol(row.script_json, { body: "", ctaText: "", voiceId: "" }),
    variants: parseJsonCol(row.variants_json, {}),
    complianceChecks: parseJsonCol(row.compliance_checks_json, {
      creatorVerification: false,
      scriptClaims: false,
      clientFootagePresent: false,
      disclosureState: false,
    }),
    adKitDraft: parseJsonCol(row.ad_kit_draft_json, undefined),
    isRealFootageDominant: row.is_real_footage_dominant ?? true,
    hasSyntheticScenes: row.has_synthetic_scenes ?? false,
    status: (row.status || "needs_review") as AdJobStatus,
    reviewLog: parseJsonCol(row.review_log_json, undefined),
    delivery: parseJsonCol(row.delivery_json, undefined),
    deliveredAt: row.delivered_at ? toIsoString(row.delivered_at) : undefined,
    deletedAt: row.deleted_at ? toIsoString(row.deleted_at) : undefined,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

/**
 * Shared idempotent PostgreSQL upsert for a single AdJob.
 * Used by both runtime APIs and the migration script.
 */
export async function upsertAdJobToPostgres(job: AdJob): Promise<void> {
  await pgQuery(
    `INSERT INTO ad_jobs (
      id, client_id, is_sample, brand_id, brand_name, creative_angle, hook_type, hook_text,
      creator_json, client_footage_url, ai_scene_json, scene_clips_json, script_json,
      variants_json, compliance_checks_json, ad_kit_draft_json, is_real_footage_dominant,
      has_synthetic_scenes, status, review_log_json, delivery_json, delivered_at, deleted_at,
      created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11, $12, $13,
      $14, $15, $16, $17,
      $18, $19, $20, $21, $22, $23,
      $24, $25
    )
    ON CONFLICT (id) DO UPDATE SET
      client_id = COALESCE(EXCLUDED.client_id, ad_jobs.client_id),
      is_sample = EXCLUDED.is_sample,
      creative_angle = EXCLUDED.creative_angle,
      hook_type = EXCLUDED.hook_type,
      hook_text = EXCLUDED.hook_text,
      creator_json = EXCLUDED.creator_json,
      client_footage_url = EXCLUDED.client_footage_url,
      ai_scene_json = EXCLUDED.ai_scene_json,
      scene_clips_json = COALESCE(EXCLUDED.scene_clips_json, ad_jobs.scene_clips_json),
      script_json = EXCLUDED.script_json,
      variants_json = EXCLUDED.variants_json,
      compliance_checks_json = EXCLUDED.compliance_checks_json,
      ad_kit_draft_json = COALESCE(EXCLUDED.ad_kit_draft_json, ad_jobs.ad_kit_draft_json),
      is_real_footage_dominant = EXCLUDED.is_real_footage_dominant,
      has_synthetic_scenes = EXCLUDED.has_synthetic_scenes,
      status = EXCLUDED.status,
      review_log_json = COALESCE(EXCLUDED.review_log_json, ad_jobs.review_log_json),
      delivery_json = COALESCE(EXCLUDED.delivery_json, ad_jobs.delivery_json),
      delivered_at = COALESCE(EXCLUDED.delivered_at, ad_jobs.delivered_at),
      deleted_at = EXCLUDED.deleted_at,
      updated_at = EXCLUDED.updated_at`,
    [
      job.id,
      job.clientId || null,
      Boolean(job.isSample),
      job.brandId,
      job.brandName,
      job.creativeAngle,
      job.hookType,
      job.hookText,
      JSON.stringify(job.creator || {}),
      job.clientFootageUrl || "",
      JSON.stringify(job.aiScene || {}),
      JSON.stringify(job.sceneClips || {}),
      JSON.stringify(job.script || {}),
      JSON.stringify(job.variants || {}),
      JSON.stringify(job.complianceChecks || {}),
      job.adKitDraft ? JSON.stringify(job.adKitDraft) : null,
      job.isRealFootageDominant ?? true,
      job.hasSyntheticScenes ?? false,
      job.status,
      job.reviewLog ? JSON.stringify(job.reviewLog) : null,
      job.delivery ? JSON.stringify(job.delivery) : null,
      job.deliveredAt || job.delivery?.deliveredAt || null,
      job.deletedAt || null,
      job.createdAt || new Date().toISOString(),
      job.updatedAt || new Date().toISOString(),
    ]
  );

  if (job.clientId) {
    await pgQuery(
      "UPDATE clients SET last_activity_at = GREATEST(COALESCE(last_activity_at, NOW()), $2::timestamptz) WHERE id = $1",
      [job.clientId, job.updatedAt || new Date().toISOString()]
    ).catch(() => { });
  }
}

export async function getAllAdJobs(includeDeleted = false): Promise<AdJob[]> {
  if (await isPostgresAvailable()) {
    const rows = await pgQuery(
      `SELECT * FROM ad_jobs ${includeDeleted ? "" : "WHERE status <> 'deleted'"} ORDER BY created_at DESC`
    );
    return rows.map(mapPgAdJobRow);
  }
  return getAllAdJobsFromFile(includeDeleted);
}

export async function getDeletedAdJobs(): Promise<AdJob[]> {
  if (await isPostgresAvailable()) {
    const rows = await pgQuery(
      `SELECT * FROM ad_jobs WHERE status = 'deleted' ORDER BY COALESCE(deleted_at, updated_at) DESC`
    );
    return rows.map(mapPgAdJobRow);
  }
  const store = loadJobsFromFile();
  return Array.from(store.values())
    .filter((job) => job.status === "deleted")
    .sort((a, b) => new Date(b.deletedAt || b.updatedAt).getTime() - new Date(a.deletedAt || a.updatedAt).getTime());
}

export async function getAdJobById(id: string): Promise<AdJob | null> {
  if (await isPostgresAvailable()) {
    const rows = await pgQuery("SELECT * FROM ad_jobs WHERE id = $1 LIMIT 1", [id]);
    return rows[0] ? mapPgAdJobRow(rows[0]) : null;
  }
  const store = loadJobsFromFile();
  return store.get(id) || null;
}

export async function saveAdJob(job: AdJob): Promise<AdJob> {
  job.updatedAt = new Date().toISOString();
  saveAdJobToFile(job);
  if (await isPostgresAvailable()) {
    await upsertAdJobToPostgres(job);
  }
  return job;
}

export async function clearAllAdJobs(): Promise<void> {
  await softDeleteAllAdJobs();
}

export async function softDeleteAdJobs(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return false;
  const store = loadJobsFromFile();
  let changed = false;
  const now = new Date().toISOString();
  for (const id of ids) {
    const job = store.get(id);
    if (job && job.status !== "deleted") {
      job.status = "deleted";
      job.deletedAt = now;
      job.updatedAt = now;
      store.set(id, job);
      changed = true;
    }
  }
  if (changed) saveJobsToFile(store);

  if (await isPostgresAvailable()) {
    const updated = await pgQuery<{ id: string }>(
      `UPDATE ad_jobs
       SET status = 'deleted', deleted_at = $2::timestamptz, updated_at = $2::timestamptz
       WHERE id = ANY($1::text[]) AND status <> 'deleted'
       RETURNING id`,
      [ids, now]
    );
    if (updated.length > 0) changed = true;
  }
  return changed;
}

export async function softDeleteAdJob(id: string): Promise<boolean> {
  return softDeleteAdJobs([id]);
}

export async function softDeleteAllAdJobs(): Promise<boolean> {
  const store = loadJobsFromFile();
  let changed = false;
  const now = new Date().toISOString();
  for (const [id, job] of Array.from(store.entries())) {
    if (job.status !== "deleted") {
      job.status = "deleted";
      job.deletedAt = now;
      job.updatedAt = now;
      store.set(id, job);
      changed = true;
    }
  }
  if (changed) saveJobsToFile(store);

  if (await isPostgresAvailable()) {
    const updated = await pgQuery<{ id: string }>(
      `UPDATE ad_jobs
       SET status = 'deleted', deleted_at = $1::timestamptz, updated_at = $1::timestamptz
       WHERE status <> 'deleted'
       RETURNING id`,
      [now]
    );
    if (updated.length > 0) changed = true;
  }
  return changed;
}

export async function restoreAdJobs(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return false;
  const store = loadJobsFromFile();
  let changed = false;
  const now = new Date().toISOString();
  for (const id of ids) {
    const job = store.get(id);
    if (job && job.status === "deleted") {
      job.status = "needs_review";
      delete job.deletedAt;
      job.updatedAt = now;
      store.set(id, job);
      changed = true;
    }
  }
  if (changed) saveJobsToFile(store);

  if (await isPostgresAvailable()) {
    const updated = await pgQuery<{ id: string }>(
      `UPDATE ad_jobs
       SET status = 'needs_review', deleted_at = NULL, updated_at = $2::timestamptz
       WHERE id = ANY($1::text[]) AND status = 'deleted'
       RETURNING id`,
      [ids, now]
    );
    if (updated.length > 0) changed = true;
  }
  return changed;
}

export async function restoreAllAdJobs(): Promise<boolean> {
  const store = loadJobsFromFile();
  let changed = false;
  const now = new Date().toISOString();
  for (const [id, job] of Array.from(store.entries())) {
    if (job.status === "deleted") {
      job.status = "needs_review";
      delete job.deletedAt;
      job.updatedAt = now;
      store.set(id, job);
      changed = true;
    }
  }
  if (changed) saveJobsToFile(store);

  if (await isPostgresAvailable()) {
    const updated = await pgQuery<{ id: string }>(
      `UPDATE ad_jobs
       SET status = 'needs_review', deleted_at = NULL, updated_at = $1::timestamptz
       WHERE status = 'deleted'
       RETURNING id`,
      [now]
    );
    if (updated.length > 0) changed = true;
  }
  return changed;
}

export async function permanentlyDeleteAdJobs(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return false;
  const store = loadJobsFromFile();
  let changed = false;
  for (const id of ids) {
    if (store.delete(id)) changed = true;
  }
  if (changed) saveJobsToFile(store);

  if (await isPostgresAvailable()) {
    const deleted = await pgQuery<{ id: string }>(
      `DELETE FROM ad_jobs WHERE id = ANY($1::text[]) RETURNING id`,
      [ids]
    );
    if (deleted.length > 0) changed = true;
  }
  return changed;
}

export async function clearAllDeletedAdJobs(): Promise<boolean> {
  const store = loadJobsFromFile();
  let changed = false;
  for (const [id, job] of Array.from(store.entries())) {
    if (job.status === "deleted") {
      store.delete(id);
      changed = true;
    }
  }
  if (changed) saveJobsToFile(store);

  if (await isPostgresAvailable()) {
    const deleted = await pgQuery<{ id: string }>(
      `DELETE FROM ad_jobs WHERE status = 'deleted' RETURNING id`
    );
    if (deleted.length > 0) changed = true;
  }
  return changed;
}

export async function deleteAdJobs(ids: string[]): Promise<boolean> {
  return softDeleteAdJobs(ids);
}

export async function deleteAdJob(id: string): Promise<boolean> {
  return softDeleteAdJobs([id]);
}
