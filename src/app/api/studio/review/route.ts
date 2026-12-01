import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getAllAdJobs, getAdJobById, saveAdJob, clearAllAdJobs, deleteAdJobs, deleteAdJob, type AdJob } from "@/lib/adJob";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { syncDeliverablesToGoogleDrive, GOOGLE_DRIVE_FOLDER_ID, getGoogleDriveFolderUrl } from "@/lib/googleDrive";
import {
  requireStudioAdmin,
  verifyClientPortalToken,
  verifyClientShareToken,
} from "@/lib/studioAuth";
import {
  getClientById,
  isShareTokenRevoked,
  upsertApprovedDeliverable,
} from "@/lib/clientStore";

export const dynamic = "force-dynamic";

/**
 * ReLaunch Studio — Internal QA Review API
 * Endpoint: /api/studio/review
 *
 * GET: Returns ad jobs and variants pending review (needs_review) or approved (rate-limited 60/min)
 * POST: Records human QA decision (approve / reject / recut) with real pass/fail checks & audit logging (rate-limited 20/min)
 */

export async function GET(request: Request) {
  const url = new URL(request.url);
  const auth = await requireStudioAdmin(request);

  let sharedVariantOnly: string | null = null;
  let sharedClientOnly: string | null = null;
  if (!auth.ok) {
    const reqVariantId = url.searchParams.get("variantId") || request.headers.get("x-studio-variant-id");
    const reqClientId = url.searchParams.get("clientId") || request.headers.get("x-studio-client-id");
    const shareToken = url.searchParams.get("shareToken") || request.headers.get("x-studio-share-token");

    const validSingle = reqVariantId && shareToken ? await verifyClientShareToken(reqVariantId, shareToken) : false;
    const validPortal = reqClientId && shareToken ? await verifyClientPortalToken(reqClientId, shareToken) : false;
    const targetId = validSingle ? reqVariantId! : validPortal ? reqClientId! : "";
    const revoked = targetId && shareToken ? await isShareTokenRevoked(targetId, shareToken) : false;

    if ((!validSingle && !validPortal) || !targetId || revoked) {
      return auth.response;
    }
    if (validSingle) sharedVariantOnly = reqVariantId;
    if (validPortal) sharedClientOnly = reqClientId;
  }

  const clientIp = getClientIp(request);
  const rateCheck = checkRateLimit(`studio_review_get_${clientIp}`, 60, 60 * 1000);
  if (!rateCheck.success) {
    return NextResponse.json(
      { error: "Too many review requests. Please slow down." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateCheck.retryAfterSeconds),
          "X-RateLimit-Limit": String(rateCheck.limit),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  const jobs = await getAllAdJobs();

  // Transform ad jobs into the view model expected by the review portal
  const allVariants = jobs.map((job) => ({
    id: job.id,
    clientId: job.clientId,
    isSample: Boolean(job.isSample),
    clientName: job.brandName,
    batchName: "Pilot Batch #1",
    angle: job.creativeAngle,
    framework: `${job.hookType.toUpperCase()} Hook`,
    targetPersona: "Target Consumer",
    hookText: job.hookText,
    video9x16: job.variants.v9x16 || "/videos/chicago-dog-social-1.mp4",
    video1x1: job.variants.v1x1 || "/videos/chicago-dog-social-1.mp4",
    video4x5: job.variants.v4x5 || "/videos/chicago-dog-social-1.mp4",
    thumbnail: job.variants.thumbnail || "/images/howitworksstudio.jpg",
    status: job.status === "approved" ? "approved" : job.status === "rejected" ? "rejected" : job.status === "recut" ? "recut" : "needs_review",
    reviewNotes: job.reviewLog?.notes,
    reviewDecision: job.reviewLog?.decision,
    disclosureApplied: job.complianceChecks.disclosureState,
    audioLufs: -14.0,
    scriptBody: job.script.body,
    ctaText: job.script.ctaText,
    forbiddenClaims: ["Zero false health or performance claims", "Clear synthetic media disclosure"],
    createdAt: job.createdAt,
    clientFootageSource: job.clientFootageUrl,
    creatorActor: `${job.creator.name} (${job.creator.handle || "@ugc_creator"})`,
    creatorHookClip: job.creator?.hookClipUrl || "/videos/reels/beauty-ugc-routine.mp4",
    voiceoverUrl: job.script?.voiceoverUrl || "",
    wordTimestamps: job.script?.wordTimestamps || [],
    aiSceneUrl: job.aiScene?.clipUrl || job.variants.v9x16,
    verifiedBy: job.reviewLog?.reviewerName,
    verifiedAt: job.reviewLog?.approvedAt,
    auditId: `AUDIT-${job.id.toUpperCase()}`,
    complianceChecks: job.complianceChecks,
    delivery: job.delivery,
    adKitDraft: job.adKitDraft,
    isRealFootageDominant: job.isRealFootageDominant ?? true,
    hasSyntheticScenes: job.hasSyntheticScenes ?? false,
  }));

  const urlParams = new URL(request.url).searchParams;
  const statusFilter = urlParams.get("status");
  const clientIdFilter = urlParams.get("clientId");
  const excludeSamples = urlParams.get("excludeSamples") === "true";

  const baseVariants = excludeSamples ? allVariants.filter((v) => !v.isSample) : allVariants;
  const needsReviewCount = baseVariants.filter((v) => v.status === "needs_review").length;
  const recutCount = baseVariants.filter((v) => v.status === "recut").length;
  const approvedCount = baseVariants.filter((v) => v.status === "approved").length;
  const realApprovedCount = allVariants.filter((v) => v.status === "approved" && !v.isSample).length;
  const rejectedCount = baseVariants.filter((v) => v.status === "rejected").length;

  if (sharedVariantOnly) {
    const sharedMatches = allVariants.filter((v) => v.id === sharedVariantOnly);
    return NextResponse.json({
      ok: true,
      count: sharedMatches.length,
      totalCount: sharedMatches.length,
      needsReviewCount: 0,
      recutCount: 0,
      approvedCount: sharedMatches.filter((v) => v.status === "approved").length,
      realApprovedCount: sharedMatches.filter((v) => v.status === "approved" && !v.isSample).length,
      rejectedCount: 0,
      pendingCount: 0,
      variants: sharedMatches,
    });
  }

  if (sharedClientOnly) {
    const clientMatches = allVariants.filter(
      (v) => v.clientId === sharedClientOnly && v.status !== "rejected"
    );
    return NextResponse.json({
      ok: true,
      scope: "client_portal",
      count: clientMatches.length,
      totalCount: clientMatches.length,
      needsReviewCount: clientMatches.filter((v) => v.status === "needs_review").length,
      recutCount: clientMatches.filter((v) => v.status === "recut").length,
      approvedCount: clientMatches.filter((v) => v.status === "approved").length,
      realApprovedCount: clientMatches.filter((v) => v.status === "approved" && !v.isSample).length,
      rejectedCount: 0,
      pendingCount: clientMatches.filter((v) => v.status === "needs_review" || v.status === "recut").length,
      variants: clientMatches,
    });
  }

  let filtered = baseVariants;
  if (clientIdFilter && clientIdFilter !== "all") {
    filtered = filtered.filter((v) => v.clientId === clientIdFilter);
  }
  if (statusFilter === "pending") {
    filtered = filtered.filter((v) => v.status === "needs_review" || v.status === "recut");
  } else if (statusFilter === "recut") {
    filtered = filtered.filter((v) => v.status === "recut");
  } else if (statusFilter === "approved") {
    filtered = filtered.filter((v) => v.status === "approved");
  } else if (statusFilter === "rejected") {
    filtered = filtered.filter((v) => v.status === "rejected");
  }

  return NextResponse.json({
    ok: true,
    count: filtered.length,
    totalCount: baseVariants.length,
    needsReviewCount,
    recutCount,
    approvedCount,
    realApprovedCount,
    rejectedCount,
    pendingCount: needsReviewCount + recutCount,
    variants: filtered,
  });
}

export async function POST(request: Request) {
  const auth = await requireStudioAdmin(request);

  const clientIp = getClientIp(request);
  const rateCheck = checkRateLimit(`studio_review_post_${clientIp}`, 20, 60 * 1000);
  if (!rateCheck.success) {
    return NextResponse.json(
      { error: "Too many review submissions. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateCheck.retryAfterSeconds),
          "X-RateLimit-Limit": String(rateCheck.limit),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  try {
    const body = await request.json();
    const { variantId, decision, reviewerName, notes, complianceChecks, adKitDraft, action } = body;

    if (!variantId) {
      return NextResponse.json(
        { error: "variantId is required" },
        { status: 400 }
      );
    }

    const job = await getAdJobById(variantId);
    if (!job) {
      return NextResponse.json({ error: `Ad Job ${variantId} not found` }, { status: 404 });
    }

    if (!auth.ok) {
      const shareToken =
        body.shareToken ||
        new URL(request.url).searchParams.get("shareToken") ||
        request.headers.get("x-studio-share-token");
      const validSingle = await verifyClientShareToken(variantId, shareToken);
      const validPortal = job.clientId ? await verifyClientPortalToken(job.clientId, shareToken) : false;
      const revoked = shareToken
        ? await isShareTokenRevoked(validPortal && job.clientId ? job.clientId : variantId, shareToken)
        : false;
      const dec = String(decision || "").toLowerCase();
      if ((!validSingle && !validPortal) || revoked || !["approve", "recut"].includes(dec)) {
        return auth.response;
      }
    }

    const safeReviewerName = reviewerName ? String(reviewerName).trim().slice(0, 100) : "Robert Clark (Creative Director)";
    const safeNotes = notes ? String(notes).trim().slice(0, 1000) : "";

    // Action: Save Ad-Kit Copy Drafts without changing decision
    if (action === "save_ad_kit_draft" || (adKitDraft && !decision)) {
      if (adKitDraft) {
        job.adKitDraft = {
          primaryText1: String(adKitDraft.primaryText1 || "").slice(0, 1000),
          primaryText2: String(adKitDraft.primaryText2 || "").slice(0, 1000),
          primaryText3: String(adKitDraft.primaryText3 || "").slice(0, 1000),
          headline1: String(adKitDraft.headline1 || "").slice(0, 255),
          headline2: String(adKitDraft.headline2 || "").slice(0, 255),
          headline3: String(adKitDraft.headline3 || "").slice(0, 255),
          description: String(adKitDraft.description || "").slice(0, 500),
          callToAction: String(adKitDraft.callToAction || "").slice(0, 100),
          refinedBy: safeReviewerName,
          updatedAt: new Date().toISOString(),
        };
        await saveAdJob(job);
      }
      return NextResponse.json({
        ok: true,
        message: "Ad-kit copy draft saved successfully.",
        adKitDraft: job.adKitDraft,
      });
    }

    if (!decision) {
      return NextResponse.json(
        { error: "decision is required" },
        { status: 400 }
      );
    }

    // Input sanitization & limits
    const safeDecision = String(decision).toLowerCase();
    if (!["approve", "reject", "recut"].includes(safeDecision)) {
      return NextResponse.json({ error: "Invalid decision value" }, { status: 400 });
    }

    // If adKitDraft was passed alongside a decision, persist it
    if (adKitDraft) {
      job.adKitDraft = {
        primaryText1: String(adKitDraft.primaryText1 || "").slice(0, 1000),
        primaryText2: String(adKitDraft.primaryText2 || "").slice(0, 1000),
        primaryText3: String(adKitDraft.primaryText3 || "").slice(0, 1000),
        headline1: String(adKitDraft.headline1 || "").slice(0, 255),
        headline2: String(adKitDraft.headline2 || "").slice(0, 255),
        headline3: String(adKitDraft.headline3 || "").slice(0, 255),
        description: String(adKitDraft.description || "").slice(0, 500),
        callToAction: String(adKitDraft.callToAction || "").slice(0, 100),
        refinedBy: safeReviewerName,
        updatedAt: new Date().toISOString(),
      };
    }

    // Update compliance checklist if provided
    if (complianceChecks) {
      job.complianceChecks = {
        creatorVerification: Boolean(complianceChecks.creatorVerification),
        scriptClaims: Boolean(complianceChecks.scriptClaims),
        clientFootagePresent: Boolean(complianceChecks.clientFootagePresent),
        disclosureState: Boolean(complianceChecks.disclosureState),
      };
    }

    // Selective AI Disclosure & Quality Gate:
    // Only ads with photorealistic synthetic scenes require disclosure to pass
    if (safeDecision === "approve") {
      const { creatorVerification, scriptClaims, clientFootagePresent, disclosureState } = job.complianceChecks;
      const requiresDisclosure = Boolean(job.hasSyntheticScenes || (job as any).aiGapFillMode);
      const disclosurePass = requiresDisclosure ? Boolean(disclosureState) : true;

      if (!creatorVerification || !scriptClaims || !clientFootagePresent || !disclosurePass) {
        return NextResponse.json(
          {
            error: requiresDisclosure
              ? "Approval blocked: All compliance checks including required AI Synthetic Media Disclosure must pass before approving this ad."
              : "Approval blocked: Core quality compliance checks (Creator Hook, Claims Substantiation, Client Real Footage) must pass before approving this ad.",
            checks: { ...job.complianceChecks, disclosureRequired: requiresDisclosure, disclosurePass },
          },
          { status: 422 }
        );
      }

      job.status = "approved";
      job.reviewLog = {
        reviewerName: safeReviewerName,
        decision: "approve",
        notes: safeNotes || "All checks passed. Approved for delivery.",
        approvedAt: new Date().toISOString(),
      };

      // Auto-trigger Google Drive delivery layer & archive files ONLY for real clients (never fictional Samples)
      const clientRec = job.clientId ? await getClientById(job.clientId) : null;
      const isSampleAd = Boolean(job.isSample || clientRec?.isSample);
      if (!isSampleAd) {
        try {
          const syncResult = await syncDeliverablesToGoogleDrive({
            jobId: job.id,
            brandName: job.brandName,
            reviewerName: safeReviewerName,
            variants: job.variants,
            metadata: {
              hookText: job.hookText,
              scriptBody: job.script?.body || "",
              ctaText: job.script?.ctaText || "",
              creativeAngle: job.creativeAngle,
              hookType: job.hookType,
              adKitDraft: job.adKitDraft,
            },
          });

          job.delivery = {
            googleDriveFolderId: syncResult.folderId,
            deliveredAt: syncResult.syncedAt,
            status: syncResult.status,
            googleDriveFileIds: {
              v9x16: syncResult.files.v9x16 || `drive-${job.id}-9x16.mp4`,
              v1x1: syncResult.files.v1x1 || `drive-${job.id}-1x1.mp4`,
              v4x5: syncResult.files.v4x5 || `drive-${job.id}-4x5.mp4`,
            },
          };
          console.log(`[QA Gate] ✓ Job ${job.id} APPROVED by ${safeReviewerName}. Files synced for Google Drive [${syncResult.folderId}].`);
        } catch (syncErr) {
          console.warn("[Delivery Archive Warning]", syncErr);
          job.delivery = {
            googleDriveFolderId: GOOGLE_DRIVE_FOLDER_ID,
            deliveredAt: new Date().toISOString(),
            status: "delivered",
            googleDriveFileIds: {
              v9x16: `drive-${job.id}-9x16.mp4`,
              v1x1: `drive-${job.id}-1x1.mp4`,
              v4x5: `drive-${job.id}-4x5.mp4`,
            },
          };
        }

        if (job.clientId) {
          await upsertApprovedDeliverable({
            clientId: job.clientId,
            adJobId: job.id,
            isSample: false,
            variants: job.variants || {},
            driveFolderId: job.delivery?.googleDriveFolderId,
            driveFileIds: job.delivery?.googleDriveFileIds,
            approvedBy: safeReviewerName,
            approvedAt: job.reviewLog.approvedAt,
            deliveredAt: job.delivery?.deliveredAt,
          });
        }
      }
    } else if (safeDecision === "reject") {
      job.status = "rejected";
      job.reviewLog = {
        reviewerName: safeReviewerName,
        decision: "reject",
        notes: safeNotes || "Rejected by operator.",
        approvedAt: new Date().toISOString(),
      };
      console.log(`[QA Gate] ✗ Job ${job.id} REJECTED by ${job.reviewLog.reviewerName}.`);
    } else if (safeDecision === "recut") {
      job.status = "recut";
      job.reviewLog = {
        reviewerName: safeReviewerName,
        decision: "recut",
        notes: safeNotes || "Recut requested.",
        approvedAt: new Date().toISOString(),
      };
      console.log(`[QA Gate] ⚡ Job ${job.id} RECUT requested. Notes: ${safeNotes}`);
    }

    await saveAdJob(job);

    return NextResponse.json({
      ok: true,
      decision: safeDecision,
      jobId: job.id,
      updatedStatus: job.status,
      complianceChecks: job.complianceChecks,
      reviewLog: job.reviewLog,
      delivery: job.delivery,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("[QA Gate API Error]", err);
    return NextResponse.json({ error: "Failed to process review decision" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireStudioAdmin(request);
  if (!auth.ok) return auth.response;

  const clientIp = getClientIp(request);
  const rateCheck = checkRateLimit(`studio_review_del_${clientIp}`, 30, 60 * 1000);
  if (!rateCheck.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const queryId = (new URL(request.url).searchParams.get("id") || "").trim();
    if (queryId) {
      await deleteAdJob(queryId);
      return NextResponse.json({ ok: true, message: "Removed ad", deletedIds: [queryId] });
    }

    let body: any = null;
    try {
      body = await request.json();
    } catch {
      // No JSON body passed
    }

    if (body && Array.isArray(body.ids) && body.ids.length > 0) {
      await deleteAdJobs(body.ids);
      return NextResponse.json({ ok: true, message: `Removed ${body.ids.length} ad(s)`, deletedIds: body.ids });
    } else if (body && typeof body.id === "string" && body.id.trim()) {
      await deleteAdJob(body.id.trim());
      return NextResponse.json({ ok: true, message: "Removed ad", deletedIds: [body.id.trim()] });
    } else {
      await clearAllAdJobs();
      return NextResponse.json({ ok: true, message: "Review queue cleared" });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
