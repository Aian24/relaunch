# ReLaunch Studio — Full Next-Phase Plan (Priority 1 & Priority 2)

> **Baseline:** ReLaunch Studio Portal (Client/Project Model, Raw-Footage Trimmer, Ad Generator, Review Queue, Approved Vault, Creators, Master Tracks, Trash, XML/ZIP exports, PostgreSQL 16 + Redis 7 Docker stack on Plesk `relaunch.us`) is deployed and live.
> **Purpose:** Actionable engineering roadmap for **Priority 1 (Production Hardening)** and **Priority 2 (Proactive Agency Upgrades)** while awaiting the next client ticket.

---

## Priority 1 — Production Hardening (High-Impact Backend & Ops)

### 1.1 Live PostgreSQL 16 Sync for `ad_jobs` (Replace JSON-Only Reads/Writes)

#### Why This Matters
Right now, `src/lib/clientStore.ts` reads/writes `clients`, `client_raw_footage`, `client_clips`, `client_media_assets`, `client_approved_creators`, `review_links`, and `approved_deliverables` in PostgreSQL 16—**but `src/lib/adJob.ts` still reads and writes only `public/storage/ad-jobs.json`**.
As a result:
- New ads created in `/studio/generate`, QA decisions in `/studio/review`, and restore/purge actions in `/studio/deleted` only hit PostgreSQL `ad_jobs` when `npm run migrate:clients` is manually run.
- Live queries on `/studio/clients` and `/studio/clients/[id]` that join against `ad_jobs` can drift out of sync with `ad-jobs.json`.

#### Files to Update
- Core store: `src/lib/adJob.ts` (and shared DB helpers in `src/lib/studioDb.ts`)
- Callers (`10` files across API routes & stores):
  1. `src/app/api/studio/generate/route.ts` (`saveAdJob`)
  2. `src/app/api/studio/review/route.ts` (`getAllAdJobs`, `getAdJobById`, `saveAdJob`, `deleteAdJobs`, `deleteAdJob`, `clearAllAdJobs`)
  3. `src/app/api/studio/deleted/route.ts` (`getDeletedAdJobs`, `restoreAdJobs`, `restoreAllAdJobs`, `permanentlyDeleteAdJobs`, `clearAllDeletedAdJobs`)
  4. `src/app/api/studio/clients/[id]/route.ts` (`getAllAdJobs`)
  5. `src/app/api/studio/clients/[id]/review-links/route.ts` (`getAdJobById`)
  6. `src/app/api/studio/deliveries/[jobId]/sync/route.ts` (`getAdJobById`, `saveAdJob`)
  7. `src/app/api/studio/deliveries/[jobId]/zip/route.ts` (`getAdJobById`)
  8. `src/app/api/studio/export/kit/route.ts` (`getAdJobById`)
  9. `src/app/api/studio/export/xml/route.ts` (`getAdJobById`)
  10. `src/lib/clientStore.ts` & `scripts/migrate-to-client-model.ts`

#### Implementation Steps
1. **Refactor `src/lib/adJob.ts` to Postgres-first with local JSON mirror:**
   - Mirror the dual-mode pattern already used in `src/lib/clientStore.ts`: check `await isPostgresAvailable()`.
   - When Postgres is available, read/write directly against the `ad_jobs` table (`relaunch-studio-engine/db/migrations/002_client_model_and_footage_trimmer.sql`) and mirror writes back to `public/storage/ad-jobs.json` for local compatibility.
   - Add row-to-`AdJob` mapper + parameterized `UPSERT` (`ON CONFLICT (id) DO UPDATE`) helper so SQL write logic isn't duplicated between `adJob.ts` and `scripts/migrate-to-client-model.ts`.
   - When Postgres is unreachable (local Windows dev without Docker), cleanly fall back to `public/storage/ad-jobs.json`.
2. **Convert `adJob.ts` exports to `async` functions and `await` them in all callers:**
   - `getAllAdJobsAsync` / `getAllAdJobs` → `async function getAllAdJobs(includeDeleted = false): Promise<AdJob[]>`
   - `getDeletedAdJobs`, `getAdJobById`, `saveAdJob`, `softDeleteAdJobs`, `softDeleteAllAdJobs`, `restoreAdJobs`, `restoreAllAdJobs`, `permanentlyDeleteAdJobs`, `clearAllDeletedAdJobs`
   - Update all 9 API routes + `clientStore.ts` + `scripts/migrate-to-client-model.ts` to `await` these calls.
3. **Update `clients.last_activity_at` automatically on ad state changes:**
   - When an ad job is saved, approved, rejected, or restored, touch `clients.last_activity_at = NOW()` for `job.clientId`.

#### Verification Checklist
- [ ] `npx tsc --noEmit` exits `0`.
- [ ] Create ad in `/studio/generate` → verify row immediately exists in Postgres `ad_jobs` without running `migrate:clients`.
- [ ] Approve/Recut/Delete/Restore/Purge in `/studio/review` & `/studio/deleted` → verify status & counts on `/studio/clients` update live from Postgres.

---

### 1.2 Cloudflare R2 Object Storage & Presigned Raw Upload Setup

#### Why This Matters
`src/lib/r2Storage.ts` falls back to writing raw uploads, playable MP4s, sprites, and rendered variants into `public/storage/` on the Plesk VPS whenever `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` are empty. `/api/studio/clients/[id]/footage/presign` already exists and returns `directUploadSupported: false` until R2 is configured. Storing multi-minute client phone `.mov` / HEVC files directly on VPS disk risks exhausting storage and hitting Nginx/Passenger request body limits.

#### Configuration & Implementation Steps
1. **Create 3 R2 Buckets in Cloudflare:**
   - `relaunch-raw-assets` (private or signed access for raw `.mov`/`.mp4` + playable masters)
   - `relaunch-rendered-variants` (final `9:16`, `1:1`, `4:5`, `4K` renders)
   - `relaunch-thumbnails` (trimmer thumbnails & scrubbing sprite sheets)
2. **Apply CORS Policy on `relaunch-raw-assets`:**
   - Allow origins: `https://relaunch.us` (and `http://localhost:3000` for dev)
   - Allow methods: `PUT`, `GET`, `HEAD`
   - Allow headers: `Content-Type`, `Content-Length`
   - Expose headers: `ETag`
3. **Add R2 Credentials to Plesk `.env.local` / Node.js Environment:**
   ```env
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_ACCESS_KEY_ID=<R2_ACCESS_KEY>
   S3_SECRET_ACCESS_KEY=<R2_SECRET_KEY>
   S3_BUCKET_RAW=relaunch-raw-assets
   S3_BUCKET_VARIANTS=relaunch-rendered-variants
   S3_BUCKET_THUMBNAILS=relaunch-thumbnails
   S3_PUBLIC_DOMAIN=https://media.relaunch.us
   ```
4. **Harden Presigned Upload Flow & Cleanup (`src/lib/r2Storage.ts` & `src/components/studio/ClientFootageTab.tsx`):**
   - Confirm `/api/studio/clients/[id]/footage/presign` returns `{ directUploadSupported: true, uploadUrl, storageUrl }`.
   - Confirm `ClientFootageTab.tsx` `PUT`s directly to `uploadUrl` and triggers `/api/studio/clients/[id]/footage/raw` ingest cleanly.
   - Add an automatic temp-file cleanup guard so `public/storage/tmp/*` never accumulates on the VPS after `processRawFootageIngest` completes.

#### Verification Checklist
- [ ] Upload a 100 MB+ `.mov` file from browser directly to R2 via presigned `PUT` (zero Next.js body-size errors).
- [ ] Verify playable H.264 MP4, thumbnail, and 10-frame scrubbing sprite appear in R2 and load smoothly in `ClientFootageTrimmer.tsx`.

---

### 1.3 Background Worker Queue (`studio-redis` + BullMQ) for Heavy FFmpeg Jobs

#### Why This Matters
Currently `processRawFootageIngest` (`src/lib/rawFootageIngest.ts`) runs `ffprobe`, H.264 transcoding, and sprite extraction inside the Next.js HTTP process. For 3–10 minute raw client footage or multi-format renders, synchronous processing risks HTTP gateway timeouts and high CPU spikes on Passenger. `studio-redis` is already running in Docker (`127.0.0.1:6379`) and BullMQ worker scaffolding already lives in `relaunch-studio-engine/render-worker/`.

#### Implementation Steps
1. **Define Redis Queue (`studio-ingest` / `studio-render`) in shared config:**
   - Add `REDIS_URL=redis://127.0.0.1:6379` to `.env.example` and `.env.local` on Plesk.
   - Queue payload for raw ingest: `{ rawId, clientId, clientSlug, storageUrl, filename }`.
2. **Enforce Non-Blocking Upload API (`POST /api/studio/clients/[id]/footage/raw`):**
   - Save DB row (`status: 'raw'`), enqueue job to `studio-redis` (when Redis is configured; gracefully fall back to in-process async execution in local dev without Redis), and immediately return `202 Accepted`.
3. **Run Worker Process on VPS (`relaunch-studio-engine/render-worker`):**
   - Execute `processRawFootageIngest` inside the standalone worker with concurrency `1–2` so CPU stays predictable.
   - Expose job status via existing `client_raw_footage.status` (`raw` → `processing` → `processed` | `failed`) and ensure `ClientFootageTab.tsx` polls every `3s` while any row is `raw` or `processing`.
4. **Add Stalled-Job Watchdog:**
   - Mark any `processing` job older than 15 minutes as `failed` with a "Retry Transcode" button in `ClientFootageTab.tsx`.

#### Verification Checklist
- [ ] Upload 3 raw videos simultaneously → API returns in `< 500ms`.
- [ ] UI transitions smoothly from `raw` → `processing` → `processed` without page reload.

---

### 1.4 Production Security Audit, Health Endpoint & Smoke Tests

#### Why This Matters
- In `src/lib/studioAuth.ts`, if `STUDIO_AUTH_SECRET` is missing or `< 16` chars, signing falls back to `FAL_KEY` / `ELEVENLABS_API_KEY` / `RESEND_API_KEY`. Dedicated auth secrets prevent accidental session invalidation if API keys rotate.
- Having `/api/studio/health` and an automated smoke test prevents regressions before every `git push` + Plesk rebuild.

#### Implementation Steps
1. **Lock Down Production Auth Env Vars on Plesk (`.env.local`):**
   - Set dedicated `STUDIO_AUTH_SECRET` (64-char random hex).
   - Confirm strong `STUDIO_ADMIN_EMAIL` & `STUDIO_ADMIN_PASSWORD`.
   - Confirm `NODE_ENV=production` keeps `Secure; HttpOnly; SameSite=Lax` cookies active.
2. **Add `GET /api/studio/health` (Admin-Protected):**
   - Checks and reports JSON status + latency for:
     - PostgreSQL 16 (`SELECT 1` + table counts)
     - Redis (`PING`)
     - FFmpeg / `ffprobe` binary availability (`ffmpeg-static` / system path)
     - Cloudflare R2 (`isR2Configured()` + `HeadBucket` / test sign)
   - Display a tiny green/amber status dot in `StudioAdminShell.tsx` or `/studio/clients` footer (optional).
3. **Create Automated Smoke Test Script (`scripts/smoke-test-studio.ts`):**
   - Tests auth guard (`401` when logged out), login cookie flow, client CRUD, clip trim validation, `/api/studio/review?excludeSamples=true`, and `/api/studio/health`.

#### Verification Checklist
- [ ] `GET /api/studio/health` returns `200 OK` with Postgres, Redis, FFmpeg, and R2 statuses.
- [ ] `npx tsx scripts/smoke-test-studio.ts` passes after build on staging/local before every deploy.

---

## Priority 2 — Proactive Agency Workflow Upgrades (Client Pitch Candidates)

### 2.1 Batch Ad Generator (3–5 Angles / Hooks per Run)

#### Concept
Right now `/studio/generate` creates 1 ad per generation request. Performance marketing agencies typically test **3–5 hooks or angles per product batch** against the same client clips and voiceover brief.

#### Scope
- **UI (`src/app/studio/generate/page.tsx`):**
  - Add a **"Batch Mode (1 / 3 / 5 Variants)"** selector right next to the Generate CTA.
  - Let the operator pick multiple Hook Types (`problem`, `question`, `testimonial`, `curiosity`, `listicle`) or auto-fill 3 distinct angles using the client's `brandProfile` (`offerPromo`, `targetAudience`, `approvedClaims`).
- **API (`src/app/api/studio/generate/route.ts`):**
  - Loop or parallelize variant creation under a shared batch label (`batchName` / `batchId`) while respecting `STUDIO_DAILY_GENERATE_CAP` and reusing selected client clips without redundant AI video calls.
- **Review Grouping (`src/app/studio/review/page.tsx`):**
  - Show a compact batch badge (`Batch of 3`) so the Creative Director can compare hooks side-by-side and approve the winner(s).

---

### 2.2 In-App Walkthrough & Onboarding Drawer

#### Concept
You already produced a 1080p voiceover tutorial video covering the entire Studio Portal:
`https://drive.google.com/file/d/1Jzt7F-ZTGJU0N1BhFPhLm47X7470WQ7f/view?usp=sharing`

Surfacing it inside the Studio UI makes it effortless for the client and new editors to self-onboard without digging through chat history.

#### Scope
- **Navbar Trigger (`src/components/studio/StudioAdminShell.tsx`):**
  - Add a clean compact **`Walkthrough`** button (Lucide `PlayCircle` / `BookOpen` icon) next to `Public Site`.
- **Slide-Over Modal / Drawer (`src/components/studio/StudioTutorialModal.tsx`):**
  - Embeds the Google Drive preview player (`.../preview`) alongside quick jump-links (`1. Clients → 2. Footage Trimmer → 3. Ad Generator → 4. Review Queue → 5. Approved Vault & Exports`) and a 5-step agency SOP checklist.

---

### 2.3 Client-Level Multi-Ad Review Portal Links

#### Concept
Currently white-label client sign-off links (`?clientView=true&variantId=...&shareToken=...` in `src/middleware.ts` & `src/lib/studioAuth.ts`) authorize **one variant ID** at a time. When an agency sends 4–6 ads to a client for weekly approval, sending 1 single link for all `In Review` ads for that client streamlines feedback.

#### Scope
- **Token Utility (`src/lib/studioAuth.ts`):**
  - Extend share tokens (or add `scope: "client_batch"`) keyed by `clientId` + optional `jobIds[]` with the same 30-day HMAC-SHA256 signature and revocation support in `review_links`.
- **Middleware & API (`src/middleware.ts`, `src/app/api/studio/review/route.ts`, `src/app/api/studio/clients/[id]/review-links/route.ts`):**
  - Allow `?clientId=...&clientView=true&shareToken=...` to load only that client's `needs_review` / `approved` variants (strictly excluding other clients and internal admin controls).
- **UI (`src/app/studio/clients/[id]/page.tsx` → Review Links tab + `src/app/studio/review/page.tsx`):**
  - Add a **"Copy Client Review Portal Link (All Pending Ads)"** button in the client's Review Links tab alongside single-ad share links.
  - Show a clean client-facing switcher sidebar on `/studio/review?clientView=true&clientId=...` so the client can click through all pending ads, approve, or leave revision notes on one screen.

---

## Recommended Execution Order

| Order | Task | Priority | Dependencies | Target Outcome |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **1.1 Live Postgres `ad_jobs` Sync** | P1 | Existing `studio-postgres` | Zero JSON/Postgres drift; real-time client metrics |
| **2** | **1.4 Auth Secret Check + `/api/studio/health` + Smoke Test** | P1 | Step 1 | Verified uptime & automated regression safety |
| **3** | **1.2 Cloudflare R2 Buckets, CORS & Presigned Uploads** | P1 | Cloudflare R2 account | No large video files on VPS disk; fast direct uploads |
| **4** | **1.3 BullMQ Worker (`studio-redis`) for Transcodes** | P1 | Step 3 + Redis | Zero HTTP timeouts on long 4K/.mov uploads |
| **5** | **2.2 In-App Tutorial Drawer** | P2 | Tutorial Drive URL | Instant onboarding for editors & client |
| **6** | **2.3 Multi-Ad Client Review Portal Links** | P2 | Step 1 | Single link for weekly client approvals |
| **7** | **2.1 Batch Ad Generator (3–5 Variants)** | P2 | Steps 1 & 4 | Multi-angle campaign production per click |

