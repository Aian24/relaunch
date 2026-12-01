"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Smartphone,
  Square,
  Maximize2,
  Minimize2,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Check,
  FileText,
  Download,
  ShieldCheck,
  Trash2,
  Sparkles,
  FolderOpen,
  Info,
  CheckCheck,
  Share2,
  Folder,
  ExternalLink,
  AlertTriangle,
  ShieldAlert,
  X,
  Eye,
  Users,
  Zap,
  Film,
  FolderDown,
  Video,
  Music,
} from "lucide-react";

interface VariantItem {
  id: string;
  clientId?: string;
  isSample?: boolean;
  clientName: string;
  batchName: string;
  angle: string;
  framework: string;
  targetPersona: string;
  hookText: string;
  video9x16: string;
  video1x1: string;
  video4x5: string;
  thumbnail: string;
  status: "needs_review" | "approved" | "rejected" | "recut";
  reviewNotes?: string;
  reviewDecision?: string;
  disclosureApplied: boolean;
  audioLufs: number;
  scriptBody: string;
  ctaText: string;
  forbiddenClaims: string[];
  createdAt: string;
  clientFootageSource?: string;
  creatorActor?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  auditId?: string;
  variants?: { v9x16: string; v1x1: string; v4x5: string; v4k?: string; vClean?: string };
  complianceChecks?: {
    creatorVerification: boolean;
    scriptClaims: boolean;
    clientFootagePresent: boolean;
    disclosureState: boolean;
    creativeDirectorSignOff?: boolean;
  };
  v4k?: string;
  vClean?: string;
  stems?: { voiceover?: string; music?: string };
  ctaTemplate?: string;
  captionStyle?: string;
  musicTrack?: string;
  isRealFootageDominant?: boolean;
  hasSyntheticScenes?: boolean;
  adKitDraft?: {
    primaryText1?: string;
    primaryText2?: string;
    primaryText3?: string;
    headline1?: string;
    headline2?: string;
    headline3?: string;
    description?: string;
    callToAction?: string;
  };
  creatorHookClip?: string;
  voiceoverUrl?: string;
  wordTimestamps?: Array<{ word: string; start: number; end: number }>;
  aiSceneUrl?: string;
  delivery?: {
    googleDriveFolderId?: string;
    deliveredAt?: string;
    status: 'pending' | 'delivered' | 'failed';
  };
}

export default function StudioReviewPortal() {
  const [variants, setVariants] = useState<VariantItem[]>([]);
  const [selectedVariant, setSelectedVariant] = useState<VariantItem | null>(null);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "1:1" | "4:5">("9:16");
  const [videoFit, setVideoFit] = useState<"contain" | "cover">("cover");
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [filterClient, setFilterClient] = useState("all");
  const [groupByClient, setGroupByClient] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [approvedCount, setApprovedCount] = useState(0);
  const [queueFilter, setQueueFilter] = useState<"pending" | "all">("pending");

  // Reviewer / QA Operator State & 5 Compliance Gates (4 Automated/Technical + 1 Human CD Taste Gate)
  const [operatorName, setOperatorName] = useState("Robert Clark (Creative Director)");
  const [checks, setChecks] = useState({
    creatorVerification: false,
    scriptClaims: false,
    clientFootagePresent: false,
    disclosureState: false,
    creativeDirectorSignOff: false,
  });

  const toggleCheck = (key: keyof typeof checks) => {
    if (selectedVariant?.status === "approved") return;
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const markAllPass = () => {
    if (selectedVariant?.status === "approved") return;
    setChecks({
      creatorVerification: true,
      scriptClaims: true,
      clientFootagePresent: true,
      disclosureState: true,
      creativeDirectorSignOff: true,
    });
  };

  // Selective AI Disclosure: Only ads with synthetic gap-fill scenes require disclosure label
  const isAiDisclosureRequired = Boolean(selectedVariant?.hasSyntheticScenes);
  const effectiveDisclosureState = isAiDisclosureRequired ? checks.disclosureState : true;
  const numPassed = (checks.creatorVerification ? 1 : 0) +
    (checks.scriptClaims ? 1 : 0) +
    (checks.clientFootagePresent ? 1 : 0) +
    (effectiveDisclosureState ? 1 : 0) +
    (checks.creativeDirectorSignOff ? 1 : 0);
  const allChecksPassed = numPassed === 5;

  // Ad-Kit Copy (Editable Draft) State
  const [copyDraftExpanded, setCopyDraftExpanded] = useState(true);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [copyDraft, setCopyDraft] = useState({
    primaryText1: "",
    primaryText2: "",
    primaryText3: "",
    headline1: "",
    headline2: "",
    headline3: "",
    description: "",
    callToAction: "Shop Now",
  });

  const [showRubric, setShowRubric] = useState(false);
  const [isClientMode, setIsClientMode] = useState(false);
  const [clientShareToken, setClientShareToken] = useState<string | null>(null);

  const copyClientReviewLink = async () => {
    if (!selectedVariant || typeof window === "undefined") return;
    let tokenQuery = "";
    try {
      const res = await fetch(`/api/studio/auth/share-token?variantId=${encodeURIComponent(selectedVariant.id)}`);
      const data = await res.json().catch(() => ({}));
      if (data?.shareToken) {
        tokenQuery = `&shareToken=${encodeURIComponent(data.shareToken)}`;
      }
    } catch { }

    const url = `${window.location.origin}/studio/review?variantId=${selectedVariant.id}&clientView=true${tokenQuery}`;
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        showToast("Signed Client Sign-Off link copied to clipboard!");
      }).catch(() => {
        showToast("Link: " + url);
      });
    } else {
      showToast("Link: " + url);
    }
  };

  // Sync compliance checks & Ad-Kit copy draft when active variant changes
  useEffect(() => {
    if (selectedVariant) {
      if (selectedVariant.status === "approved") {
        setChecks({
          creatorVerification: true,
          scriptClaims: true,
          clientFootagePresent: true,
          disclosureState: true,
          creativeDirectorSignOff: true,
        });
      } else if (selectedVariant.complianceChecks) {
        setChecks({
          creatorVerification: Boolean(selectedVariant.complianceChecks.creatorVerification),
          scriptClaims: Boolean(selectedVariant.complianceChecks.scriptClaims),
          clientFootagePresent: Boolean(selectedVariant.complianceChecks.clientFootagePresent),
          disclosureState: Boolean(selectedVariant.complianceChecks.disclosureState),
          creativeDirectorSignOff: Boolean(selectedVariant.complianceChecks.creativeDirectorSignOff),
        });
      } else {
        setChecks({
          creatorVerification: false,
          scriptClaims: false,
          clientFootagePresent: false,
          disclosureState: false,
          creativeDirectorSignOff: false,
        });
      }

      // Initialize or load Ad-Kit copy draft
      const draft = selectedVariant.adKitDraft || {};
      const hook = selectedVariant.hookText || "";
      const body = selectedVariant.scriptBody || "";
      const brand = selectedVariant.clientName || "Brand";
      setCopyDraft({
        primaryText1: draft.primaryText1 || (hook && body ? `${hook} — ${body}` : `${brand} performance commercial drop. Tap to learn more.`),
        primaryText2: draft.primaryText2 || `Stop struggling with generic low-converting ads. See why performance DTC teams scale with ${brand}.`,
        primaryText3: draft.primaryText3 || `Verified commercial clearance · Lab-tested formula · 30-day money-back guarantee. Experience ${brand} today.`,
        headline1: draft.headline1 || (hook.length > 40 ? hook.slice(0, 40) + "..." : hook) || `Shop ${brand}`,
        headline2: draft.headline2 || `Official ${brand} Promotion`,
        headline3: draft.headline3 || `Direct Response Creative Drop`,
        description: draft.description || `Official ${brand} Campaign Master`,
        callToAction: draft.callToAction || selectedVariant.ctaText || "Shop Now",
      });
    }
  }, [selectedVariant?.id, selectedVariant?.status]);

  const handleSaveCopyDraft = async () => {
    if (!selectedVariant) return;
    setIsSavingDraft(true);
    try {
      const res = await fetch("/api/studio/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_ad_kit_draft",
          variantId: selectedVariant.id,
          adKitDraft: copyDraft,
          reviewerName: operatorName || "Robert Clark (Creative Director)",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("✓ Ad-Kit copy draft saved for Meta/TikTok export!");
        if (selectedVariant) {
          selectedVariant.adKitDraft = data.adKitDraft;
        }
      } else {
        showToast(data.error || "Failed to save copy draft");
      }
    } catch {
      showToast("Error saving copy draft");
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Revision Modal State
  const [recutModalOpen, setRecutModalOpen] = useState(false);
  const [recutNotes, setRecutNotes] = useState("");
  const [showClearModal, setShowClearModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const handleToggleSelect = (id: string, e?: React.MouseEvent | React.ChangeEvent) => {
    e?.stopPropagation();
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.length === filteredVariants.length && filteredVariants.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredVariants.map((v) => v.id));
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    const countToDelete = selectedIds.length;
    const idsToDelete = [...selectedIds];
    try {
      await fetch("/api/studio/review", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: idsToDelete }),
      });
      const remaining = variants.filter((v) => !idsToDelete.includes(v.id));
      setVariants(remaining);
      setSelectedIds([]);
      if (selectedVariant && idsToDelete.includes(selectedVariant.id)) {
        setSelectedVariant(remaining[0] || null);
      }
      showToast(`Removed ${countToDelete} ad${countToDelete > 1 ? "s" : ""} from queue.`);
    } catch {
      showToast("Failed to delete selected ads.");
    }
  };

  const handleDeleteSingle = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await fetch("/api/studio/review", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const remaining = variants.filter((v) => v.id !== id);
      setVariants(remaining);
      setSelectedIds((prev) => prev.filter((i) => i !== id));
      if (selectedVariant?.id === id) {
        setSelectedVariant(remaining[0] || null);
      }
      showToast("Ad removed from queue.");
    } catch {
      showToast("Failed to delete ad.");
    }
  };
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [approvalStep, setApprovalStep] = useState<string>("Packaging campaign deliverables...");

  const videoRef = useRef<HTMLVideoElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);

  // Fullscreen change listener
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      if (videoContainerRef.current?.requestFullscreen) {
        videoContainerRef.current.requestFullscreen().catch(() => { });
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => { });
      }
    }
  };

  // Fetch variants from API (the single ground truth for rendered ad jobs)
  const loadVariants = () => {
    const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const targetId = searchParams?.get("variantId") || null;
    const shareToken = searchParams?.get("shareToken") || null;
    const qClientId = searchParams?.get("clientId") || null;
    if (shareToken) setClientShareToken(shareToken);
    if (qClientId) setFilterClient(qClientId);

    const apiUrl =
      targetId && shareToken
        ? `/api/studio/review?variantId=${encodeURIComponent(targetId)}&shareToken=${encodeURIComponent(shareToken)}`
        : qClientId && shareToken
          ? `/api/studio/review?clientId=${encodeURIComponent(qClientId)}&shareToken=${encodeURIComponent(shareToken)}`
          : "/api/studio/review";

    fetch(apiUrl)
      .then((res) => res.json())
      .then((data) => {
        const apiVariants: VariantItem[] = (data.variants || []).map((item: any) => ({
          ...item,
          clientName: item.clientName || item.brandName || "Brand Ad",
        }));

        setApprovedCount(data.approvedCount ?? apiVariants.filter((v: any) => v.status === "approved").length);

        if (apiVariants.length > 0) {
          setVariants(apiVariants);
          const match = targetId ? apiVariants.find((v: any) => v.id === targetId) : null;
          const firstPending = apiVariants.find((v: any) => v.status === "needs_review");
          setSelectedVariant(match || firstPending || apiVariants[0]);
          if (searchParams) {
            setIsClientMode(searchParams.get("clientView") === "true");
          }
        } else {
          setVariants([]);
          setSelectedVariant(null);
        }
      })
      .catch((err) => console.error("Failed to load review variants", err));
  };

  useEffect(() => {
    // Purge any stale mock items from old sessions
    try {
      localStorage.removeItem("relaunch_studio_generated_variants");
    } catch { }
    loadVariants();
  }, []);

  const handleClearQueue = async () => {
    try {
      await fetch("/api/studio/review", { method: "DELETE" });
      localStorage.removeItem("relaunch_studio_generated_variants");
      setVariants([]);
      setSelectedVariant(null);
      showToast("Review queue cleared successfully.");
    } catch {
      showToast("Failed to clear queue.");
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Switch video and maintain play state
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    }

  }, [selectedVariant?.id, aspectRatio]);

  const togglePlay = () => {
    if (isPlaying) {
      videoRef.current?.pause();
      setIsPlaying(false);
    } else {
      videoRef.current?.play().then(() => setIsPlaying(true)).catch(() => { });
      setIsPlaying(true);
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) videoRef.current.muted = nextMuted;

  };

  const handleDecision = async (decision: "approve" | "reject" | "recut") => {
    if (!selectedVariant) return;

    if (decision === "approve" && !allChecksPassed) {
      showToast("All 5 quality gates (including Creative Director Taste Gate) must pass before approving this ad.");
      return;
    }

    if (decision === "approve") {
      setIsApproving(true);
      setApprovalStep("Verifying CD taste gate & packaging 4K deliverables...");
    }
    setIsSubmitting(true);

    try {
      // Compliance sign-off audit stamp
      const verifiedMeta = decision === "approve" ? {
        verifiedBy: operatorName || "Robert Clark (Creative Director)",
        verifiedAt: new Date().toISOString(),
        auditId: `AUDIT-${selectedVariant.id.toUpperCase()}`,
        complianceChecks: checks,
        delivery: {
          googleDriveFolderId: "1HWnNVUDgq3d0uI5Fcd54aS3Iim7U97Vx",
          status: "delivered" as const,
          deliveredAt: new Date().toISOString(),
        },
      } : {};

      const updatedStatus = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "recut";

      // If it's a locally generated variant, update localStorage directly
      try {
        const localSaved = JSON.parse(localStorage.getItem("relaunch_studio_generated_variants") || "[]");
        const updatedLocal = localSaved.map((item: any) =>
          item.id === selectedVariant.id
            ? {
              ...item,
              status: updatedStatus,
              reviewNotes: decision === "recut" ? recutNotes : item.reviewNotes,
              ...verifiedMeta,
            }
            : item
        );
        localStorage.setItem("relaunch_studio_generated_variants", JSON.stringify(updatedLocal));
      } catch (e) {
        console.error("Local storage sync error", e);
      }

      const res = await fetch("/api/studio/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId: selectedVariant.id,
          decision,
          reviewerName: operatorName || "Robert Clark (QA Operator)",
          complianceChecks: checks,
          notes: decision === "recut" ? recutNotes : undefined,
          shareToken: clientShareToken || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Failed to update review decision");
        setIsSubmitting(false);
        return;
      }

      const updatedItem: VariantItem = {
        ...selectedVariant,
        status: updatedStatus,
        reviewNotes: decision === "recut" ? recutNotes : selectedVariant.reviewNotes,
        reviewDecision: decision,
        verifiedBy: operatorName || "Robert Clark (QA Operator)",
        verifiedAt: new Date().toISOString(),
        ...verifiedMeta,
      };

      // Update local state with audit stamp
      setVariants((prev) =>
        prev.map((v) =>
          v.id === selectedVariant.id
            ? updatedItem
            : v
        )
      );
      setSelectedVariant(updatedItem);

      if (decision === "approve") {
        setApprovedCount((prev) => prev + 1);
        showToast("Creator sign-off recorded! Ad verified & moved to Approved Vault.");
        // Auto advance to next pending ad
        const nextPending = variants.find(
          (v) => v.id !== selectedVariant.id && (v.status === "needs_review" || v.status === "recut")
        );
        if (nextPending) {
          setTimeout(() => setSelectedVariant(nextPending), 600);
        }
      } else if (decision === "reject") {
        showToast("Ad marked as declined.");
      } else if (decision === "recut") {
        showToast("✓ Change request recorded! Recut queued for this ad.");
        setRecutModalOpen(false);
      }
    } catch {
      showToast("Error recording response. Please try again.");
    } finally {
      setIsSubmitting(false);
      setIsApproving(false);
    }
  };

  const handleClientApprove = async () => {
    if (!selectedVariant || isSubmitting || isApproving) return;
    setIsApproving(true);
    setIsSubmitting(true);
    setApprovalStep("Verifying quality compliance & creator rights...");

    const timer1 = setTimeout(() => {
      setApprovalStep("Generating Meta Ads CSV & TikTok Launch Kits...");
    }, 600);

    const timer2 = setTimeout(() => {
      setApprovalStep("Packaging master videos & unlocking deliverables...");
    }, 1400);

    try {
      const res = await fetch("/api/studio/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId: selectedVariant.id,
          decision: "approve",
          reviewerName: `${selectedVariant.clientName} (Client Sign-Off)`,
          shareToken: clientShareToken || undefined,
          complianceChecks: {
            creatorVerification: true,
            scriptClaims: true,
            clientFootagePresent: true,
            disclosureState: true,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Failed to record approval");
        setIsSubmitting(false);
        setIsApproving(false);
        return;
      }
      const updated: VariantItem = {
        ...selectedVariant,
        status: "approved",
        verifiedBy: `${selectedVariant.clientName} (Client Sign-Off)`,
        verifiedAt: new Date().toISOString(),
      };
      setVariants((prev) => prev.map((v) => (v.id === selectedVariant.id ? updated : v)));
      setSelectedVariant(updated);
      setApprovedCount((c) => c + 1);
      showToast("✓ Deliverables approved! Campaign assets unlocked.");
    } catch {
      showToast("Error recording client approval.");
    } finally {
      clearTimeout(timer1);
      clearTimeout(timer2);
      setIsSubmitting(false);
      setIsApproving(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (recutModalOpen) return;
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "KeyM") {
        e.preventDefault();
        toggleMute();
      } else if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [recutModalOpen, isPlaying, isMuted]);

  const filteredVariants = variants.filter((v) => {
    if (queueFilter === "pending" && v.status === "approved") {
      const targetId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("variantId") : null;
      if (targetId && v.id === targetId) return true;
      return false;
    }
    if (filterClient === "all") return true;
    if (v.clientId && v.clientId === filterClient) return true;
    const name = v.clientName || (v as any).brandName || "";
    return name.toLowerCase().includes(filterClient.toLowerCase());
  });

  const sortedFilteredVariants = groupByClient
    ? [...filteredVariants].sort((a, b) => a.clientName.localeCompare(b.clientName))
    : filteredVariants;

  const uniqueReviewClients = Array.from(
    new Map(
      variants.map((v) => [
        v.clientId || v.clientName,
        { key: v.clientId || v.clientName, name: v.clientName, isSample: Boolean(v.isSample) },
      ])
    ).values()
  );

  const pendingCount = variants.filter((v) => v.status === "needs_review").length;
  const currentIndex = selectedVariant
    ? filteredVariants.findIndex((v) => v.id === selectedVariant.id)
    : -1;

  const goToPrev = () => {
    if (currentIndex > 0) {
      setSelectedVariant(filteredVariants[currentIndex - 1]);
    }
  };

  const goToNext = () => {
    if (currentIndex < filteredVariants.length - 1) {
      setSelectedVariant(filteredVariants[currentIndex + 1]);
    }
  };

  // Quick suggestion chips for revisions
  const revisionChips = [
    "Shorten opening hook",
    "Change call to action",
    "Tone down background music",
    "Speed up video pacing",
    "Use different product scene",
  ];

  const renderDecisionAndBrief = () => {
    if (!selectedVariant) {
      return (
        <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-sm text-center text-zinc-500 my-auto">
          <div className="w-12 h-12 rounded-xl bg-zinc-100 border border-zinc-200 flex items-center justify-center mx-auto mb-3">
            <FileText className="w-6 h-6 text-zinc-400" />
          </div>
          <p className="text-sm font-bold text-zinc-900 mb-1">No Ad Variant Selected</p>
          <p className="text-xs text-zinc-500 leading-relaxed max-w-xs mx-auto mb-4">
            Generate an ad variant in the Studio Generator to review compliance gates, audit logs, and trigger client delivery.
          </p>
          <Link
            href="/studio/generate"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF6700] hover:text-[#E55C00] hover:underline"
          >
            <span>Open Generator</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      );
    }

    return (
      <>
        {/* Decision Action Card */}
        <div className="bg-white rounded-2xl border border-zinc-200 p-4 sm:p-5 shadow-sm space-y-3.5 shrink-0">
          <div className="flex items-center justify-between gap-1 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-900 truncate">
              Review Decision &amp; QA Gate
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={copyClientReviewLink}
                className="h-7 px-2.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[10px] font-bold border border-zinc-200 transition cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                title="Copy shareable client review link"
              >
                <Share2 className="w-3 h-3 text-[#7F48ED]" />
                <span>Share</span>
              </button>
              {selectedVariant.status === "approved" ? (
                <span className="h-7 px-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold rounded-lg flex items-center gap-1 shrink-0">
                  <Check className="w-3 h-3 stroke-[3]" />
                  <span>Approved</span>
                </span>
              ) : selectedVariant.status === "rejected" ? (
                <span className="h-7 px-2.5 bg-zinc-100 text-zinc-600 border border-zinc-200 text-[11px] font-bold rounded-lg flex items-center shrink-0">
                  <span>Declined</span>
                </span>
              ) : selectedVariant.status === "recut" ? (
                <span className="h-7 px-2.5 bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold rounded-lg flex items-center gap-1.5 shrink-0">
                  <RefreshCw className="w-3 h-3 text-amber-600" />
                  <span>Changes Requested</span>
                </span>
              ) : (
                <span className="h-7 px-2.5 bg-orange-50 text-[#FF6700] border border-orange-200 text-[11px] font-bold rounded-lg flex items-center gap-1.5 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6700]" />
                  <span>Needs Decision</span>
                </span>
              )}
            </div>
          </div>

          {/* Operator/Reviewer Name Input */}
          <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-200 space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">
              Reviewer / QA Auditor
            </label>
            <input
              type="text"
              value={operatorName}
              disabled={selectedVariant.status === "approved"}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="Enter reviewer name"
              className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-900 focus:outline-none focus:border-[#7F48ED] font-medium"
            />
          </div>

          {/* Primary Action Button / Approval Seal / Changes Requested Box */}
          {selectedVariant.status === "recut" ? (
            <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                    <RefreshCw className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-amber-950">Changes Requested</h4>
                    <span className="text-[10px] text-amber-700 font-mono">Status: Recut Required</span>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200/60 text-amber-900 border border-amber-300">
                  In Revision
                </span>
              </div>

              {selectedVariant.reviewNotes ? (
                <div className="bg-white/95 border border-amber-200 rounded-xl p-3 text-xs space-y-1">
                  <div className="text-[10px] font-bold text-amber-700 uppercase tracking-wider flex items-center gap-1">
                    <span>Reviewer Feedback Note</span>
                  </div>
                  <p className="text-zinc-800 leading-relaxed font-medium italic">
                    &ldquo;{selectedVariant.reviewNotes}&rdquo;
                  </p>
                  <div className="text-[10px] text-zinc-400 font-mono pt-1 border-t border-zinc-100 flex items-center justify-between">
                    <span>By: {selectedVariant.verifiedBy || operatorName || "QA Reviewer"}</span>
                    <span>{selectedVariant.verifiedAt ? new Date(selectedVariant.verifiedAt).toLocaleDateString() : "Today"}</span>
                  </div>
                </div>
              ) : null}

              {/* Direct Link to Generator to Revise Ad */}
              <Link
                href={`/studio/generate?revisionId=${selectedVariant.id}&brand=${encodeURIComponent(selectedVariant.clientName)}&hook=${encodeURIComponent(selectedVariant.hookText)}&angle=${encodeURIComponent(selectedVariant.angle)}&script=${encodeURIComponent(selectedVariant.scriptBody)}&offer=${encodeURIComponent(selectedVariant.ctaText || "")}&notes=${encodeURIComponent(selectedVariant.reviewNotes || "")}${selectedVariant.creatorActor ? `&actor=${encodeURIComponent(selectedVariant.creatorActor)}` : ""}`}
                className="w-full py-2.5 px-3 bg-[#FF6700] hover:bg-[#E55C00] active:bg-[#CC5200] text-white text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Open in Generator to Revise</span>
              </Link>

              <div className="flex items-center gap-2 pt-1 border-t border-amber-200/60">
                <button
                  type="button"
                  onClick={() => {
                    setRecutNotes(selectedVariant.reviewNotes || "");
                    setRecutModalOpen(true);
                  }}
                  className="flex-1 py-1.5 px-2.5 bg-white hover:bg-zinc-50 border border-amber-200 text-zinc-700 rounded-xl text-[11px] font-semibold transition cursor-pointer text-center"
                >
                  Edit Feedback Notes
                </button>
                <button
                  type="button"
                  onClick={() => handleDecision("approve")}
                  disabled={!allChecksPassed}
                  className="py-1.5 px-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-[11px] font-bold transition cursor-pointer text-center"
                  title="Approve ad if changes were resolved"
                >
                  Approve Instead
                </button>
              </div>
            </div>
          ) : selectedVariant.status === "approved" ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3 stroke-[3]" />
                </div>
                <span className="text-xs font-bold text-emerald-800">
                  Human Compliance Sign-Off Recorded
                </span>
              </div>

              <div className="text-[11px] font-mono text-zinc-700 space-y-0.5 border-t border-emerald-200/60 pt-2">
                <div><strong className="text-zinc-900">Auditor:</strong> {selectedVariant.verifiedBy || operatorName}</div>
                <div><strong className="text-zinc-900">Audit ID:</strong> {selectedVariant.auditId || `AUDIT-${selectedVariant.id.toUpperCase()}`}</div>
                <div><strong className="text-zinc-900">Creative Director:</strong> Robert Clark (Taste Gate Signed Off)</div>
                <div><strong className="text-zinc-900">Approved At:</strong> {selectedVariant.verifiedAt ? new Date(selectedVariant.verifiedAt).toLocaleString() : new Date().toLocaleString()}</div>
                <div><strong className="text-zinc-900">Status:</strong> 5/5 Quality Gates Verified · Studio Master Approved</div>
              </div>

              {/* Google Drive Delivery layer badge */}
              <div className="mt-2 p-3 rounded-xl bg-white border border-emerald-200 flex items-center justify-between gap-2.5 text-[11px] text-emerald-800 shadow-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Folder className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="truncate">
                    <span className="font-bold text-zinc-900 block">Auto-Delivered to Google Drive:</span>
                    <span className="text-zinc-500 font-mono text-[10px] truncate block">
                      Folder: {selectedVariant.delivery?.googleDriveFolderId || "1HWnNVUDgq3d0uI5Fcd54aS3Iim7U97Vx"}
                    </span>
                  </div>
                </div>
                <a
                  href={`https://drive.google.com/drive/folders/${selectedVariant.delivery?.googleDriveFolderId || "1HWnNVUDgq3d0uI5Fcd54aS3Iim7U97Vx"}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 font-bold text-[10px] transition flex items-center gap-1 cursor-pointer"
                  title="Open folder in Google Drive"
                >
                  <span>Open Drive</span>
                  <ExternalLink className="w-3 h-3 text-emerald-600" />
                </a>
              </div>

              {/* View in Approved Vault Link */}
              <Link
                href="/studio/approved"
                className="w-full mt-2 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Folder className="w-3.5 h-3.5" />
                <span>View in Approved Vault</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-1.5">
              {!allChecksPassed && (
                <div className="bg-orange-50 border border-orange-200 text-orange-800 text-[11px] p-2 rounded-xl flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                  <span>Pass all 5 quality gates ({numPassed}/5 passed) including CD taste sign-off to enable approval.</span>
                </div>
              )}
              <button
                disabled={isSubmitting || isApproving || !allChecksPassed}
                onClick={() => handleDecision("approve")}
                className={`w-full py-3 px-4 rounded-xl text-sm font-bold text-white shadow-sm flex items-center justify-center gap-2 transition-all ${allChecksPassed && !isSubmitting && !isApproving
                    ? "bg-[#7F48ED] hover:bg-[#6C34DE] active:bg-[#5B25C7] cursor-pointer active:scale-[0.99]"
                    : "bg-zinc-200 text-zinc-400 border border-zinc-200 cursor-not-allowed"
                  }`}
              >
                {isApproving ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
                    <span>Packaging &amp; Approving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                    <span>{allChecksPassed ? "Approve Ad & Deliver to Drive" : "Approval Locked (Checks Required)"}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Secondary Actions: Solid Orange Button & Clean Decline */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              disabled={isSubmitting || isApproving}
              onClick={() => {
                if (selectedVariant?.reviewNotes) setRecutNotes(selectedVariant.reviewNotes);
                setRecutModalOpen(true);
              }}
              className="py-2.5 px-3 rounded-xl bg-[#FF6700] hover:bg-[#E55C00] active:bg-[#CC5200] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Request Changes</span>
            </button>

            <button
              disabled={isSubmitting || isApproving}
              onClick={() => handleDecision("reject")}
              className="py-2.5 px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Decline Ad</span>
            </button>
          </div>

          {/* Enforcement: Client Release Gate (Locked until approved) */}
          <div className="pt-2 border-t border-zinc-200">
            <div className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span>Client Delivery Status</span>
              {selectedVariant.status === "approved" ? (
                <span className="text-emerald-600 font-bold font-mono">UNLOCKED</span>
              ) : (
                <span className="text-[#FF6700] font-bold font-mono">LOCKED</span>
              )}
            </div>
            {selectedVariant.status === "approved" ? (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-emerald-900 font-bold">Studio Master Export Ready</span>
                  <a
                    href={aspectRatio === "9:16" ? selectedVariant.video9x16 : aspectRatio === "1:1" ? selectedVariant.video1x1 : selectedVariant.video4x5}
                    download={`${selectedVariant.id}-${aspectRatio}.mp4`}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP4</span>
                  </a>
                </div>

                {/* 4K Pro Master & Stems Deliverable Options */}
                <div className="flex items-center gap-2 pt-1.5 border-t border-emerald-200/60 flex-wrap">
                  {(selectedVariant.v4k || selectedVariant.variants?.v4k) && (
                    <a
                      href={selectedVariant.v4k || selectedVariant.variants?.v4k}
                      download={`${selectedVariant.id}-4k-master.mp4`}
                      className="px-2.5 py-1 rounded-md bg-purple-100 hover:bg-purple-200 border border-purple-300 text-purple-900 text-[10px] font-extrabold transition inline-flex items-center gap-1"
                      title="4K UHD Master (2160x3840, CRF 16) for Premiere / DaVinci finishing"
                    >
                      <Zap className="w-3 h-3 text-[#7F48ED]" />
                      <span>4K Pro Master</span>
                    </a>
                  )}

                  {(selectedVariant.vClean || selectedVariant.variants?.vClean) && (
                    <a
                      href={selectedVariant.vClean || selectedVariant.variants?.vClean}
                      download={`${selectedVariant.id}-clean-cut.mp4`}
                      className="px-2.5 py-1 rounded-md bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-800 text-[10px] font-bold transition inline-flex items-center gap-1"
                      title="Clean video cut with zero overlays or burned captions"
                    >
                      <span>Clean Master</span>
                    </a>
                  )}

                  {selectedVariant.stems?.voiceover && (
                    <a
                      href={selectedVariant.stems.voiceover}
                      download={`${selectedVariant.id}-stem-vo.wav`}
                      className="px-2 py-1 rounded-md bg-white hover:bg-zinc-50 border border-zinc-200 text-zinc-700 text-[10px] font-semibold transition"
                      title="Clean lossless voiceover stem"
                    >
                      <span>VO Stem</span>
                    </a>
                  )}

                  <a
                    href={`/api/studio/export/xml?jobId=${selectedVariant.id}&brand=${encodeURIComponent(selectedVariant.clientName || "Brand")}`}
                    download={`${selectedVariant.id}-timeline-premiere-davinci.xml`}
                    className="px-2.5 py-1 rounded-md bg-blue-100 hover:bg-blue-200 border border-blue-300 text-blue-900 text-[10px] font-extrabold transition inline-flex items-center gap-1"
                    title="Final Cut Pro / Premiere / DaVinci XML Timeline Project with cuts and stems"
                  >
                    <Film className="w-3 h-3 text-blue-600" />
                    <span>Timeline XML</span>
                  </a>

                  <a
                    href={`/api/studio/export/kit?jobId=${selectedVariant.id}`}
                    download={`${selectedVariant.id}-editor-kit.zip`}
                    className="px-2.5 py-1 rounded-md bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 text-emerald-900 text-[10px] font-extrabold transition inline-flex items-center gap-1"
                    title="Complete 80/20 Editor Finishing Package with 4K video, audio stems, and XML"
                  >
                    <FolderDown className="w-3 h-3 text-emerald-700" />
                    <span>Editor Kit (.ZIP)</span>
                  </a>
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-orange-50/50 border border-dashed border-orange-200 text-[11px] text-zinc-600 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#FF6700] shrink-0" />
                <span>Delivery locked. Pass all 5 quality gates (including CD Taste Gate) and approve to enable client delivery.</span>
              </div>
            )}
          </div>
        </div>

        {/* Creative Brief & Script Details Card */}
        <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-sm shrink-0">
          {/* Header */}
          <div
            onClick={() => setDetailsExpanded(!detailsExpanded)}
            className="p-4 flex items-center justify-between cursor-pointer sm:cursor-default border-b border-zinc-100"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#7F48ED]" />
              <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-900">
                Script &amp; Creative Brief
              </h3>
            </div>
            <button
              type="button"
              className="sm:hidden text-zinc-500 hover:text-zinc-900 p-1"
              aria-label="Toggle details"
            >
              {detailsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {/* Content Details */}
          <div className={`p-4 space-y-3.5 text-xs ${detailsExpanded ? "block" : "hidden sm:block"}`}>
            {/* Campaign Angle & Audience */}
            <div className="bg-zinc-50 p-3 rounded-xl border border-zinc-200">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block mb-0.5">
                Campaign Angle
              </span>
              <p className="font-semibold text-zinc-900 text-xs">{selectedVariant.angle}</p>
              <p className="text-[11px] text-zinc-500 mt-1">
                Audience: <span className="text-zinc-700 font-medium">{selectedVariant.targetPersona}</span>
              </p>
            </div>

            {/* Opening Hook Highlight */}
            <div className="bg-purple-50 border border-purple-200 p-3 rounded-xl">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7F48ED]">
                  Opening Hook (First 3s)
                </span>
                <span className="text-[10px] text-[#7F48ED] font-bold">High Retention</span>
              </div>
              <p className="text-zinc-900 font-medium italic">
                &ldquo;{selectedVariant.hookText}&rdquo;
              </p>
            </div>

            {/* Voiceover Script */}
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block mb-1">
                Voiceover Script
              </span>
              <p className="text-zinc-800 leading-relaxed bg-zinc-50 p-3 rounded-xl border border-zinc-200 font-normal">
                {selectedVariant.scriptBody}
              </p>
            </div>

            {/* Ending Offer / Call to Action */}
            <div className="bg-orange-50 border border-orange-200 p-3 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF6700] block mb-0.5">
                  Call to Action
                </span>
                <p className="text-zinc-900 font-bold">{selectedVariant.ctaText}</p>
              </div>
              <span className="text-[10px] font-bold text-[#FF6700] bg-white border border-orange-200 px-2 py-1 rounded-md">
                End Card
              </span>
            </div>

            {/* Hybrid Source Breakdown */}
            <div className="bg-zinc-50 p-3 rounded-xl border border-zinc-200 space-y-1.5 font-mono text-[11px]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block font-sans">
                Hybrid Composition Sources
              </span>
              <div className="flex items-center justify-between text-zinc-700">
                <span>Creator Hook:</span>
                <span className="text-[#7F48ED] font-semibold">{selectedVariant.creatorActor || "Emma Davis (@trendspotlight)"}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-700">
                <span>Client Footage:</span>
                <span className="text-[#FF6700] font-semibold truncate max-w-[170px]">{selectedVariant.clientFootageSource || "Raw Product Video Ingested"}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-700">
                <span>AI Model:</span>
                <span className="text-teal-700 font-semibold">Grok Imagine 1.5</span>
              </div>
            </div>

            {/* Google Drive Delivery & Client Archive Card */}
            {selectedVariant.status === "approved" && (
              <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl space-y-2.5 animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Client Archive &amp; Delivery
                  </span>
                  <span className="text-[10px] bg-emerald-200/80 text-emerald-900 font-bold px-2 py-0.5 rounded-full">
                    Ready for Client
                  </span>
                </div>
                <p className="text-xs text-emerald-950 font-medium leading-relaxed">
                  Approved 22s Ad Master &amp; all 3 ratios (9:16, 1:1, 4:5) are indexed for Google Drive folder <span className="font-mono font-bold text-emerald-800">1HWnNVUDgq3d0uI5Fcd54aS3Iim7U97Vx</span>.
                </p>
                <div className="pt-0.5 flex flex-col sm:flex-row gap-2">
                  <a
                    href="https://drive.google.com/drive/folders/1HWnNVUDgq3d0uI5Fcd54aS3Iim7U97Vx"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 text-center bg-[#7F48ED] hover:bg-[#6C3BD6] text-white py-2 px-3 rounded-lg text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Open Google Drive</span>
                    <ExternalLink className="w-3 h-3 ml-0.5" />
                  </a>
                  <a
                    href={selectedVariant.video9x16}
                    download={`${(selectedVariant?.clientName || (selectedVariant as any)?.brandName || "ad").toLowerCase().replace(/\s+/g, "-")}-9x16.mp4`}
                    className="bg-white hover:bg-zinc-50 border border-emerald-300 text-emerald-900 py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1 shadow-xs cursor-pointer"
                    title="Download 9:16 vertical master MP4"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>MP4</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Ad-Kit Copy (Editable Draft) Card */}
        <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-sm shrink-0">
          <div
            onClick={() => setCopyDraftExpanded(!copyDraftExpanded)}
            className="p-4 flex items-center justify-between cursor-pointer border-b border-zinc-100"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF6700]" />
              <div>
                <h3 className="font-bold text-xs uppercase tracking-wider text-zinc-900">
                  Ad-Kit Copy (Editable Draft)
                </h3>
                <p className="text-[10px] text-zinc-500">Refine primary text &amp; headlines before export</p>
              </div>
            </div>
            <button
              type="button"
              className="text-zinc-500 hover:text-zinc-900 p-1"
              aria-label="Toggle copy drafts"
            >
              {copyDraftExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {copyDraftExpanded && (
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block mb-1">
                  Primary Text 1 (Direct Hook Angle)
                </label>
                <textarea
                  rows={2}
                  value={copyDraft.primaryText1}
                  onChange={(e) => setCopyDraft({ ...copyDraft, primaryText1: e.target.value })}
                  placeholder="Primary text variation 1..."
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2.5 text-xs text-zinc-900 focus:outline-none focus:border-[#7F48ED]"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block mb-1">
                  Primary Text 2 (Problem / Curiosity Angle)
                </label>
                <textarea
                  rows={2}
                  value={copyDraft.primaryText2}
                  onChange={(e) => setCopyDraft({ ...copyDraft, primaryText2: e.target.value })}
                  placeholder="Primary text variation 2..."
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2.5 text-xs text-zinc-900 focus:outline-none focus:border-[#7F48ED]"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block mb-1">
                  Primary Text 3 (Substantiated Proof Angle)
                </label>
                <textarea
                  rows={2}
                  value={copyDraft.primaryText3}
                  onChange={(e) => setCopyDraft({ ...copyDraft, primaryText3: e.target.value })}
                  placeholder="Primary text variation 3..."
                  className="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2.5 text-xs text-zinc-900 focus:outline-none focus:border-[#7F48ED]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block mb-1">
                    Headline 1
                  </label>
                  <input
                    type="text"
                    value={copyDraft.headline1}
                    onChange={(e) => setCopyDraft({ ...copyDraft, headline1: e.target.value })}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-xs text-zinc-900 focus:outline-none focus:border-[#7F48ED]"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block mb-1">
                    Headline 2
                  </label>
                  <input
                    type="text"
                    value={copyDraft.headline2}
                    onChange={(e) => setCopyDraft({ ...copyDraft, headline2: e.target.value })}
                    className="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-2 text-xs text-zinc-900 focus:outline-none focus:border-[#7F48ED]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-zinc-500 italic">
                  Drafts will be included in Meta CSV &amp; TikTok kit.
                </span>
                <button
                  type="button"
                  onClick={handleSaveCopyDraft}
                  disabled={isSavingDraft}
                  className="px-3 py-1.5 bg-[#7F48ED] hover:bg-[#6C34DE] disabled:opacity-50 text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingDraft ? "Saving..." : "Save Draft"}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </>
    );
  };

  const renderClientReviewPortal = () => {
    if (!selectedVariant) {
      return (
        <div className="flex-1 w-full p-3 sm:p-4 lg:p-5 flex items-center justify-center text-center">
          <div className="bg-white rounded-2xl border border-zinc-200 p-8 max-w-md shadow-sm">
            <h3 className="text-base font-bold text-zinc-900 mb-1">Ad Deliverable Not Found</h3>
            <p className="text-xs text-zinc-500 mb-4">Please verify the link or check with the ReLaunch team.</p>
            <button
              onClick={() => setIsClientMode(false)}
              className="px-4 py-2 bg-[#7F48ED] text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              Open Studio Queue
            </button>
          </div>
        </div>
      );
    }

    const currentVideoSrc =
      aspectRatio === "9:16"
        ? selectedVariant.video9x16
        : aspectRatio === "1:1"
          ? selectedVariant.video1x1
          : selectedVariant.video4x5;

    return (
      <div className="flex-1 w-full p-3 sm:p-4 lg:p-5 space-y-4 sm:space-y-5 overflow-y-auto">
        {/* Client Top Header Banner — Edge-to-Edge Matching Studio Workstations */}
        <div className="bg-white rounded-2xl border border-zinc-200 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-[#7F48ED]/10 text-[#7F48ED] border border-[#7F48ED]/20 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#7F48ED]" />
                Client Deliverable Review
              </span>
              <span className="text-zinc-300 text-xs hidden sm:inline">•</span>
              <span className="text-xs font-bold text-zinc-700 bg-zinc-100 px-2.5 py-0.5 rounded-full border border-zinc-200">
                {selectedVariant.clientName}
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black text-zinc-900 tracking-tight">
              {selectedVariant.hookText || "Commercial Video Ad Campaign"}
            </h1>
            <p className="text-xs sm:text-sm text-zinc-500 max-w-4xl">
              Review your ad creative across vertical, square, and portrait formats. Once approved, all master files and Google Drive links unlock immediately.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedVariant.status === "approved" ? (
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 shadow-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Deliverables Approved</span>
              </span>
            ) : selectedVariant.status === "recut" ? (
              <span className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-1.5 shadow-xs">
                <RefreshCw className="w-4 h-4 text-amber-600" />
                <span>Revisions in Progress</span>
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-xl bg-orange-50 text-[#FF6700] border border-orange-200 text-xs font-bold flex items-center gap-1.5 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-[#FF6700] animate-pulse" />
                <span>Ready for Client Sign-Off</span>
              </span>
            )}
            {!clientShareToken && (
              <button
                onClick={() => setIsClientMode(false)}
                className="px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-600 text-xs font-semibold transition cursor-pointer"
                title="Switch to internal operator mode"
              >
                Operator View
              </button>
            )}
          </div>
        </div>

        {/* Multi-Ad Portal Switcher (shown when reviewing multiple ads in a client portal link) */}
        {variants.length > 1 && (
          <div className="bg-white rounded-2xl border border-zinc-200 p-3 shadow-xs flex items-center gap-2 overflow-x-auto">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#7F48ED] shrink-0 px-1.5">
              Campaign Ads ({variants.length}):
            </span>
            {variants.map((v, i) => {
              const isCurrent = selectedVariant.id === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariant(v)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition cursor-pointer shrink-0 ${isCurrent
                      ? "bg-[#7F48ED] text-white border-[#7F48ED] shadow-xs"
                      : "bg-zinc-50 hover:bg-purple-50 text-zinc-700 border-zinc-200"
                    }`}
                >
                  <span>#{i + 1} · {v.angle}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[9px] uppercase ${isCurrent
                        ? "bg-white/20 text-white"
                        : v.status === "approved"
                          ? "bg-emerald-100 text-emerald-700"
                          : v.status === "recut"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-orange-100 text-[#FF6700]"
                      }`}
                  >
                    {v.status === "needs_review" ? "Pending" : v.status}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Client Dual-Column Review Stage — Full Width 12-Column Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 lg:gap-5 items-start">
          {/* Left Column: Video Viewport & Ratio Controls */}
          <div className="xl:col-span-7 2xl:col-span-7 bg-white rounded-2xl border border-zinc-200 p-4 sm:p-5 shadow-sm flex flex-col items-center gap-3.5">
            {/* Format Ratio Selector */}
            <div className="flex items-center justify-between w-full max-w-md bg-zinc-100 p-1 rounded-2xl border border-zinc-200">
              {(["9:16", "1:1", "4:5"] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setAspectRatio(r)}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${aspectRatio === r
                      ? "bg-white text-zinc-950 shadow-sm"
                      : "text-zinc-600 hover:text-zinc-950"
                    }`}
                >
                  {r === "9:16" ? <Smartphone className="w-3.5 h-3.5 text-[#7F48ED]" /> : <Square className="w-3.5 h-3.5 text-[#FF6700]" />}
                  <span>{r === "9:16" ? "9:16 Reel" : r === "1:1" ? "1:1 Feed" : "4:5 Portrait"}</span>
                </button>
              ))}
            </div>

            {/* Video Player Display */}
            <div
              ref={videoContainerRef}
              onClick={togglePlay}
              className={`relative bg-[#090D16] rounded-2xl overflow-hidden border border-zinc-300 shadow-xl cursor-pointer flex items-center justify-center select-none group ${aspectRatio === "9:16"
                  ? "h-[500px] sm:h-[560px] xl:h-[620px] aspect-[9/16] w-auto max-w-full"
                  : aspectRatio === "1:1"
                    ? "h-[380px] sm:h-[460px] xl:h-[520px] aspect-square w-auto max-w-full"
                    : "h-[440px] sm:h-[520px] xl:h-[580px] aspect-[4/5] w-auto max-w-full"
                }`}
            >
              <video
                ref={videoRef}
                src={currentVideoSrc}
                loop
                autoPlay
                muted={isMuted}
                playsInline
                className="w-full h-full object-cover transition-all"
              />

              {!isPlaying && (
                <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center transition-all z-20">
                  <div className="w-16 h-16 rounded-full bg-[#7F48ED] text-white flex items-center justify-center shadow-xl shadow-[#7F48ED]/50">
                    <Play className="w-7 h-7 fill-white ml-0.5" />
                  </div>
                </div>
              )}

              {/* In-Video Badges */}
              <div className="absolute top-3 left-3 z-20 bg-white/95 text-zinc-900 text-[10px] font-bold px-2.5 py-1 rounded-lg border border-zinc-200 shadow-xs flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>{aspectRatio} · 1080p · 60 FPS</span>
              </div>

              {/* Floating Controls */}
              <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMute();
                  }}
                  className="w-8 h-8 rounded-full bg-white/95 text-zinc-900 border border-zinc-200 flex items-center justify-center shadow-sm hover:scale-105 transition cursor-pointer"
                  title={isMuted ? "Unmute" : "Mute"}
                >
                  {isMuted ? <VolumeX className="w-4 h-4 text-[#FF6700]" /> : <Volume2 className="w-4 h-4 text-emerald-600" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFullscreen();
                  }}
                  className="w-8 h-8 rounded-full bg-white/95 text-zinc-900 border border-zinc-200 flex items-center justify-center shadow-sm hover:scale-105 transition cursor-pointer"
                  title="Fullscreen"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500 font-medium text-center">
              Tap anywhere on video to play/pause · Sound is muted by default for browser safety
            </p>
          </div>

          {/* Right Column: Sign-Off Actions, Brief & Quality Guarantee */}
          <div className="xl:col-span-5 2xl:col-span-5 flex flex-col gap-4">
            {/* Primary Action Card */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                  Campaign Approval
                </span>
                <span className="text-xs font-mono font-bold text-zinc-500">
                  Job #{selectedVariant.id}
                </span>
              </div>

              {selectedVariant.status === "approved" ? (
                <div className="space-y-3">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                      <span className="text-sm font-bold text-emerald-900">
                        Campaign Approved &amp; Unlocked!
                      </span>
                    </div>
                    <p className="text-xs text-emerald-800 leading-relaxed">
                      All deliverables have been packaged for Meta &amp; TikTok. You can download the video files or open the Google Drive folder below.
                    </p>
                  </div>

                  {/* 1-Click ZIP Download */}
                  <a
                    href={
                      clientShareToken
                        ? `/api/studio/deliveries/${selectedVariant.id}/zip?shareToken=${encodeURIComponent(clientShareToken)}`
                        : `/api/studio/deliveries/${selectedVariant.id}/zip`
                    }
                    download={`${selectedVariant.clientName.toLowerCase().replace(/\s+/g, "-")}-${selectedVariant.id}-campaign-kit.zip`}
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#7F48ED] to-indigo-600 hover:from-[#713be2] hover:to-indigo-700 text-white text-xs font-bold transition shadow-sm cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Full Campaign Kit (.ZIP)</span>
                  </a>

                  {/* Individual Format Downloads */}
                  <div className="grid grid-cols-3 gap-2">
                    <a
                      href={selectedVariant.video9x16}
                      download={`${selectedVariant.id}-9x16.mp4`}
                      className="py-2 px-2 rounded-lg bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-zinc-800 text-xs font-bold text-center transition cursor-pointer"
                    >
                      9:16 Reel
                    </a>
                    <a
                      href={selectedVariant.video1x1}
                      download={`${selectedVariant.id}-1x1.mp4`}
                      className="py-2 px-2 rounded-lg bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-zinc-800 text-xs font-bold text-center transition cursor-pointer"
                    >
                      1:1 Square
                    </a>
                    <a
                      href={selectedVariant.video4x5}
                      download={`${selectedVariant.id}-4x5.mp4`}
                      className="py-2 px-2 rounded-lg bg-zinc-50 hover:bg-zinc-100 border border-zinc-200 text-zinc-800 text-xs font-bold text-center transition cursor-pointer"
                    >
                      4:5 Portrait
                    </a>
                  </div>

                  {/* Google Drive Link */}
                  <a
                    href={`https://drive.google.com/drive/folders/${selectedVariant.delivery?.googleDriveFolderId || "1HWnNVUDgq3d0uI5Fcd54aS3Iim7U97Vx"}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4 text-emerald-600" />
                    <span>Open in Google Drive</span>
                    <ExternalLink className="w-3 h-3 text-emerald-600" />
                  </a>
                </div>
              ) : selectedVariant.status === "recut" ? (
                <div className="space-y-3">
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-amber-700 animate-spin" />
                      <span className="text-sm font-bold text-amber-900">
                        Revision Request Received
                      </span>
                    </div>
                    {selectedVariant.reviewNotes && (
                      <p className="text-xs text-amber-800 italic bg-white/70 p-2.5 rounded-lg border border-amber-200">
                        &ldquo;{selectedVariant.reviewNotes}&rdquo;
                      </p>
                    )}
                    <p className="text-xs text-amber-700">
                      Our production team is applying your updates and will notify you as soon as the revised cut is ready.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleClientApprove}
                    disabled={isSubmitting || isApproving}
                    className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {isApproving ? (
                      <>
                        <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
                        <span>Approving Current Cut...</span>
                      </>
                    ) : (
                      <span>Approve Current Cut Instead</span>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={isSubmitting || isApproving}
                    onClick={handleClientApprove}
                    className="w-full py-3.5 px-4 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 transition shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isApproving ? (
                      <>
                        <div className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
                        <span>Approving &amp; Packaging Deliverables...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                        <span>Approve Ad Deliverables</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting || isApproving}
                    onClick={() => {
                      if (selectedVariant?.reviewNotes) setRecutNotes(selectedVariant.reviewNotes);
                      setRecutModalOpen(true);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-700 hover:text-zinc-950 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#FF6700]" />
                    <span>Request Quick Revisions</span>
                  </button>
                </div>
              )}
            </div>

            {/* Script & Brief Summary Card */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-zinc-100">
                <FileText className="w-4 h-4 text-[#7F48ED]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                  Script &amp; Messaging Overview
                </h3>
              </div>

              <div className="space-y-2 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">Opening Hook</span>
                  <p className="text-zinc-900 font-bold mt-0.5">&ldquo;{selectedVariant.hookText}&rdquo;</p>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">Full Voiceover Script</span>
                  <p className="text-zinc-700 mt-0.5 leading-relaxed bg-zinc-50 p-2.5 rounded-xl border border-zinc-100">
                    {selectedVariant.scriptBody}
                  </p>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">Call to Action</span>
                  <p className="text-emerald-700 font-bold mt-0.5">{selectedVariant.ctaText || "Learn More"}</p>
                </div>
              </div>
            </div>

            {/* Quality Standard Guarantee Card */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-sm space-y-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
                  Verified Production Standards
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-600">
                <div className="p-2 rounded-xl bg-zinc-50 border border-zinc-100">
                  <strong className="text-zinc-900 block font-semibold">Audio Standard:</strong>
                  <span>-14 LUFS Broadcast Normalized</span>
                </div>
                <div className="p-2 rounded-xl bg-zinc-50 border border-zinc-100">
                  <strong className="text-zinc-900 block font-semibold">Captions:</strong>
                  <span>Dynamic Animated Word Sync</span>
                </div>
                <div className="p-2 rounded-xl bg-zinc-50 border border-zinc-100">
                  <strong className="text-zinc-900 block font-semibold">Safe Zones:</strong>
                  <span>Reels &amp; TikTok Compliant</span>
                </div>
                <div className="p-2 rounded-xl bg-zinc-50 border border-zinc-100">
                  <strong className="text-zinc-900 block font-semibold">Resolution:</strong>
                  <span>1080p Crystal Clear Multi-Format</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#090D16] flex flex-col font-sans selection:bg-[#7F48ED]/20 selection:text-[#7F48ED]">
      {/* 1. Top Header Bar — Clean White with Orange & Purple Accents */}
      <header className={`h-14 border-b border-zinc-200 bg-white px-3 sm:px-6 flex items-center justify-between sticky shrink-0 shadow-xs ${clientShareToken ? "top-0 z-40" : "top-14 z-30"}`}>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs sm:text-sm font-black tracking-tight text-[#090D16] uppercase whitespace-nowrap truncate">
              <span className="hidden xs:inline">Relaunch Studio </span>
              <span className="text-[#FF6700]">Review</span>
              <span className="text-[#FF6700] hidden sm:inline"> Portal</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#FF6700]/10 text-[#FF6700] rounded-xl text-xs font-bold border border-[#FF6700]/20 shrink-0 shadow-xs">
            <span
              className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${pendingCount > 0 ? "bg-[#FF6700] animate-pulse" : "bg-emerald-500"
                }`}
            />
            <span className="hidden sm:inline">Review Queue</span>
            <span className="bg-[#FF6700] text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
              {pendingCount}
            </span>
          </div>
        </div>

        {/* Contextual Review Actions */}
        {!clientShareToken && (
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={copyClientReviewLink}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-[#7F48ED] rounded-xl text-xs font-bold transition-all border border-purple-200 cursor-pointer shrink-0"
              title="Copy signed shareable client sign-off link"
            >
              <Share2 className="w-3.5 h-3.5 text-[#7F48ED]" />
              <span>Share Client Link</span>
            </button>

            <button
              type="button"
              onClick={() => setIsClientMode(!isClientMode)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer shrink-0 ${isClientMode
                  ? "bg-[#7F48ED] text-white border-[#7F48ED]"
                  : "bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border-zinc-200"
                }`}
              title="Toggle between Client Review and Operator QA mode"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isClientMode ? "Operator Mode" : "Client View"}</span>
              <span className="sm:hidden">{isClientMode ? "Operator" : "Client"}</span>
            </button>
          </div>
        )}
      </header>

      {/* 2. Main Studio Workstation — Spacious Light Workspace */}
      {isClientMode ? (
        renderClientReviewPortal()
      ) : (
        <div className={`flex-1 w-full p-3 sm:p-4 lg:p-5 flex flex-col lg:flex-row gap-4 lg:gap-5 lg:overflow-hidden ${clientShareToken ? "lg:h-[calc(100vh-3.5rem)]" : "lg:h-[calc(100vh-7rem)]"}`}>
          {/* Left Panel: Ad Queue (Clean White Cards) */}
          <aside className="hidden lg:flex lg:w-[320px] xl:w-[360px] 2xl:w-[400px] shrink-0 bg-white rounded-2xl border border-zinc-200 p-4 flex-col h-full overflow-hidden shadow-sm">
            <div className="flex flex-col gap-2.5 pb-2.5 border-b border-zinc-200 shrink-0">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900">Ad Queue</h2>
                  <div className="flex items-center gap-1 mt-1">
                    <button
                      type="button"
                      onClick={() => setQueueFilter("pending")}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition cursor-pointer ${queueFilter === "pending"
                          ? "bg-[#FF6700] text-white"
                          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                        }`}
                    >
                      Pending ({pendingCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueFilter("all")}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition cursor-pointer ${queueFilter === "all"
                          ? "bg-[#7F48ED] text-white"
                          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                        }`}
                    >
                      All ({variants.length})
                    </button>
                    <Link
                      href="/studio/deleted"
                      className="text-[10px] font-bold px-2 py-0.5 rounded-md transition bg-zinc-100 hover:bg-red-50 text-zinc-600 hover:text-red-600 flex items-center gap-1"
                      title="View deleted ads"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                      <span>Trash</span>
                    </Link>
                  </div>
                  {/* Client Filter + Grouping Controls */}
                  <div className="flex items-center gap-1.5 mt-2">
                    <select
                      value={filterClient}
                      onChange={(e) => setFilterClient(e.target.value)}
                      className="flex-1 bg-zinc-50 border border-zinc-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-800 focus:outline-none focus:border-[#7F48ED]"
                    >
                      <option value="all">All Clients ({variants.length})</option>
                      {uniqueReviewClients.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.name}{c.isSample ? " (Sample)" : ""}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setGroupByClient(!groupByClient)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer shrink-0 ${groupByClient
                          ? "bg-purple-50 text-[#7F48ED] border-purple-200"
                          : "bg-zinc-50 text-zinc-600 border-zinc-200"
                        }`}
                      title="Group queue by client"
                    >
                      Group
                    </button>
                  </div>
                </div>
                <div>
                  {selectedIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="flex items-center gap-1 text-[10px] font-bold text-white bg-red-600 hover:bg-red-700 px-2.5 py-1.5 rounded-lg transition cursor-pointer shadow-xs"
                      title="Delete checked ads"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete ({selectedIds.length})</span>
                    </button>
                  ) : (
                    variants.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowClearModal(true)}
                        className="flex items-center gap-1 text-[10px] font-semibold text-zinc-500 hover:text-red-600 hover:bg-red-50 px-2 py-1 rounded-lg border border-zinc-200 hover:border-red-200 transition cursor-pointer"
                        title="Clear all ads in queue"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear All</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Select All Checkbox Bar */}
              {filteredVariants.length > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-zinc-100 text-[11px] text-zinc-600">
                  <label className="flex items-center gap-1.5 cursor-pointer select-none font-semibold hover:text-zinc-900">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredVariants.length && filteredVariants.length > 0}
                      onChange={handleToggleSelectAll}
                      className="w-3.5 h-3.5 rounded border-zinc-300 text-[#7F48ED] focus:ring-[#7F48ED] cursor-pointer"
                    />
                    <span>Select All ({filteredVariants.length})</span>
                  </label>
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="text-[10px] font-bold text-zinc-400 hover:text-zinc-700 cursor-pointer"
                    >
                      Deselect ({selectedIds.length})
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pt-3 pr-1 scrollbar-thin">
              {filteredVariants.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-6 text-center text-zinc-500 h-64 border border-dashed border-zinc-200 rounded-xl my-4 bg-zinc-50/60">
                  <Sparkles className="w-8 h-8 text-[#FF6700] mb-2 opacity-80" />
                  <p className="text-xs font-bold text-zinc-800">Queue is Empty</p>
                  <p className="text-[11px] text-zinc-500 mt-1 max-w-[200px]">
                    All sample videos cleared. Generate a new video ad to test the real engine!
                  </p>
                  <Link
                    href="/studio/generate"
                    className="mt-3 text-xs bg-[#FF6700] hover:bg-[#E55C00] text-white font-bold px-3.5 py-1.5 rounded-xl transition shadow-xs"
                  >
                    + Generate Ad
                  </Link>
                </div>
              ) : null}
              {sortedFilteredVariants.map((item, index) => {
                const isSelected = selectedVariant?.id === item.id;
                const isChecked = selectedIds.includes(item.id);
                const isApproved = item.status === "approved";
                const isRejected = item.status === "rejected";

                return (
                  <div
                    role="button"
                    tabIndex={0}
                    key={item.id}
                    onClick={() => setSelectedVariant(item)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelectedVariant(item); }}
                    className={`w-full text-left p-3 rounded-xl border transition-all flex flex-col gap-2 cursor-pointer relative group ${isSelected
                        ? "bg-purple-50/70 border-2 border-[#7F48ED] shadow-sm"
                        : isChecked
                          ? "bg-purple-50/30 border-purple-300"
                          : "bg-white border-zinc-200 hover:bg-zinc-50 hover:border-zinc-300"
                      }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-2 truncate">
                        {/* Checkbox for Multi-Select */}
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => handleToggleSelect(item.id, e)}
                          onClick={(e) => e.stopPropagation()}
                          className="w-4 h-4 rounded border-zinc-300 text-[#7F48ED] focus:ring-[#7F48ED] cursor-pointer shrink-0"
                          title="Select ad"
                        />
                        <span className="w-5 h-5 rounded-md bg-[#7F48ED]/10 text-[#7F48ED] font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                          #{index + 1}
                        </span>
                        <span className="text-xs font-bold text-zinc-900 truncate">
                          {item.clientName}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isApproved ? (
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                            Approved
                          </span>
                        ) : isRejected ? (
                          <span className="bg-zinc-100 text-zinc-600 border border-zinc-200 text-[10px] font-bold px-1.5 py-0.5 rounded">
                            Declined
                          </span>
                        ) : (
                          <span className="bg-orange-50 text-[#FF6700] border border-orange-200 text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#FF6700]" />
                            Review
                          </span>
                        )}

                        {/* Single Item Delete Trash Button */}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSingle(item.id, e)}
                          className="w-6 h-6 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition cursor-pointer opacity-60 group-hover:opacity-100"
                          title="Delete this ad"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs font-semibold text-zinc-900 line-clamp-2 leading-snug">
                      &ldquo;{item.hookText}&rdquo;
                    </p>

                    <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1.5 border-t border-zinc-100">
                      <span className="truncate max-w-[200px] font-medium">{item.angle}</span>
                      <span className="text-[#7F48ED] text-[10px] font-bold shrink-0">Multi-Format</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Center Panel: Stage Video Player (Clean Light Surface, Crisp Bezel) */}
          <main className="flex-1 flex flex-col items-center justify-start bg-white rounded-2xl border border-zinc-200 p-3 sm:p-4 lg:p-5 lg:h-full min-w-0 shadow-sm overflow-y-auto">
            {/* Sticky Video Section on Mobile (< 1024px), Static Stage on Desktop (>= 1024px) */}
            <div className="w-full lg:flex-1 flex flex-col items-center lg:justify-between sticky lg:static top-14 sm:top-16 z-30 bg-white lg:bg-transparent -mx-3 -mt-3 sm:-mx-4 sm:-mt-4 lg:mx-0 lg:mt-0 p-3 lg:p-0 border-b border-zinc-200 lg:border-none shadow-sm lg:shadow-none shrink-0">
              {/* Mobile Dropdown Toolbar (< 1024px) */}
              <div className="lg:hidden w-full flex flex-col gap-2 mb-2 shrink-0">
                {/* Row 1: Ad Navigation Dropdown + Prev/Next */}
                <div className="flex items-center gap-1.5 w-full">
                  <button
                    onClick={goToPrev}
                    disabled={currentIndex <= 0}
                    className="p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-700 disabled:opacity-30 transition-all cursor-pointer shrink-0"
                    title="Previous ad"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="relative flex-1 min-w-0">
                    <select
                      value={selectedVariant?.id || ""}
                      onChange={(e) => {
                        const match = filteredVariants.find((v) => v.id === e.target.value);
                        if (match) setSelectedVariant(match);
                      }}
                      className="w-full bg-zinc-50 text-zinc-900 border border-zinc-200 rounded-xl px-3 pr-8 py-2 text-xs font-bold truncate appearance-none focus:outline-none focus:border-[#7F48ED] cursor-pointer"
                    >
                      {filteredVariants.map((item, index) => (
                        <option key={item.id} value={item.id}>
                          Ad #{index + 1}: {item.clientName} ({item.status === "approved" ? "Approved" : item.status === "recut" ? "Recut" : "Review"})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <button
                    onClick={goToNext}
                    disabled={currentIndex >= filteredVariants.length - 1}
                    className="p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 text-zinc-700 disabled:opacity-30 transition-all cursor-pointer shrink-0"
                    title="Next ad"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  {selectedVariant && (
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSingle(selectedVariant.id, e)}
                      className="p-2 rounded-xl bg-zinc-100 hover:bg-red-50 hover:text-red-600 border border-zinc-200 text-zinc-500 transition-all cursor-pointer shrink-0"
                      title="Delete this ad"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Row 2: Format & Fit Segmented Controls + Fullscreen */}
                <div className="flex items-center justify-between gap-1.5 w-full">
                  {/* Ratio Pills */}
                  <div className="flex items-center bg-zinc-100 p-0.5 sm:p-1 rounded-xl border border-zinc-200 shrink-0">
                    {(["9:16", "1:1", "4:5"] as const).map((r) => (
                      <button
                        key={r}
                        onClick={() => setAspectRatio(r)}
                        className={`px-2 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${aspectRatio === r
                            ? "bg-[#7F48ED] text-white shadow-xs"
                            : "text-zinc-600 hover:text-zinc-900"
                          }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  {/* Fit Pills */}
                  <div className="flex items-center bg-zinc-100 p-0.5 sm:p-1 rounded-xl border border-zinc-200 shrink-0">
                    <button
                      onClick={() => setVideoFit("cover")}
                      className={`px-2 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${videoFit === "cover" ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-500"
                        }`}
                    >
                      Fill
                    </button>
                    <button
                      onClick={() => setVideoFit("contain")}
                      className={`px-2 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${videoFit === "contain" ? "bg-white text-zinc-900 shadow-xs" : "text-zinc-500"
                        }`}
                    >
                      Fit
                    </button>
                  </div>

                  {/* Fullscreen Button */}
                  <button
                    onClick={toggleFullscreen}
                    className="p-1.5 sm:p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 hover:text-zinc-900 border border-zinc-200 transition cursor-pointer shrink-0"
                    title="Fullscreen"
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4 text-[#FF6700]" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Desktop Toolbar (≥ 1024px) — Studio Stepper + Ratio Tabs + Fit Toggle */}
              <div className="hidden lg:flex w-full items-center justify-between gap-2 mb-2 shrink-0 flex-wrap">
                {/* Stepper Navigation */}
                <div className="flex items-center gap-1 shrink-0 whitespace-nowrap bg-zinc-100 p-1 rounded-xl border border-zinc-200">
                  <button
                    onClick={goToPrev}
                    disabled={currentIndex <= 0}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white text-zinc-700 hover:text-zinc-950 disabled:opacity-30 disabled:hover:bg-transparent transition-all cursor-pointer text-xs font-bold"
                    title="Previous ad"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>

                  <span className="text-[11px] font-mono font-bold text-zinc-600 px-2 whitespace-nowrap">
                    Ad <span className="text-[#090D16]">{currentIndex + 1}</span> of{" "}
                    <span className="text-[#090D16]">{filteredVariants.length}</span>
                  </span>

                  <button
                    onClick={goToNext}
                    disabled={currentIndex >= filteredVariants.length - 1}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-white text-zinc-700 hover:text-zinc-950 disabled:opacity-30 disabled:hover:bg-transparent transition-all cursor-pointer text-xs font-bold"
                    title="Next ad"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Right: Format Ratio Tabs + Fit Toggle + Fullscreen */}
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {/* Ratio Tabs */}
                  <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl border border-zinc-200 shrink-0">
                    <button
                      onClick={() => setAspectRatio("9:16")}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${aspectRatio === "9:16"
                          ? "bg-[#7F48ED] text-white shadow-xs"
                          : "text-zinc-600 hover:text-zinc-950"
                        }`}
                      title="9:16 Vertical Reel (TikTok, Reels, Shorts)"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>9:16</span>
                    </button>

                    <button
                      onClick={() => setAspectRatio("1:1")}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${aspectRatio === "1:1"
                          ? "bg-[#7F48ED] text-white shadow-xs"
                          : "text-zinc-600 hover:text-zinc-950"
                        }`}
                      title="1:1 Square (Feed)"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>1:1</span>
                    </button>

                    <button
                      onClick={() => setAspectRatio("4:5")}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${aspectRatio === "4:5"
                          ? "bg-[#7F48ED] text-white shadow-xs"
                          : "text-zinc-600 hover:text-zinc-950"
                        }`}
                      title="4:5 Portrait (Meta Feed)"
                    >
                      <span className="text-xs font-mono font-bold">4:5</span>
                    </button>
                  </div>

                  {/* View Fit Toggle (Fill vs Fit) */}
                  <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl border border-zinc-200 shrink-0">
                    <button
                      type="button"
                      onClick={() => setVideoFit("cover")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${videoFit === "cover"
                          ? "bg-[#7F48ED] text-white shadow-xs"
                          : "text-zinc-600 hover:text-zinc-950"
                        }`}
                      title="Fill container (full-bleed crop)"
                    >
                      Fill
                    </button>
                    <button
                      type="button"
                      onClick={() => setVideoFit("contain")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${videoFit === "contain"
                          ? "bg-[#7F48ED] text-white shadow-xs"
                          : "text-zinc-600 hover:text-zinc-950"
                        }`}
                      title="Fit entire video without cutting off"
                    >
                      Fit
                    </button>
                  </div>

                  {/* Fullscreen Button */}
                  <button
                    onClick={toggleFullscreen}
                    className="p-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 hover:text-zinc-950 border border-zinc-200 transition-colors cursor-pointer shrink-0"
                    title="Fullscreen View"
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4 text-[#FF6700]" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Active Video Player Viewport */}
              <div className="relative w-full flex-1 min-h-0 flex items-center justify-center py-1">
                {selectedVariant ? (
                  <div
                    ref={videoContainerRef}
                    onClick={togglePlay}
                    className={`relative bg-[#090D16] rounded-xl lg:rounded-2xl overflow-hidden border border-zinc-300 shadow-lg lg:shadow-xl transition-all duration-300 flex items-center justify-center cursor-pointer select-none group ${aspectRatio === "9:16"
                        ? "h-[32vh] max-h-[290px] lg:h-full lg:max-h-[74vh] xl:max-h-[78vh] 2xl:max-h-[82vh] aspect-[9/16] w-auto"
                        : aspectRatio === "1:1"
                          ? "h-[28vh] max-h-[260px] lg:h-full lg:max-h-[68vh] xl:max-h-[72vh] 2xl:max-h-[76vh] aspect-square w-auto"
                          : "h-[30vh] max-h-[280px] lg:h-full lg:max-h-[70vh] xl:max-h-[75vh] 2xl:max-h-[79vh] aspect-[4/5] w-auto"
                      }`}
                  >
                    {/* Safe Frame Guides in Square / Portrait when in Fit Mode */}
                    {aspectRatio !== "9:16" && videoFit === "contain" && (
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="h-full aspect-[9/16] border-x border-dashed border-white/20 bg-white/[0.02]" />
                      </div>
                    )}

                    <video
                      ref={videoRef}
                      src={
                        aspectRatio === "9:16"
                          ? selectedVariant.video9x16
                          : aspectRatio === "1:1"
                            ? selectedVariant.video1x1
                            : selectedVariant.video4x5
                      }
                      loop
                      autoPlay
                      muted={isMuted}
                      playsInline
                      className={`w-full h-full relative z-10 transition-all duration-200 ${videoFit === "cover" ? "object-cover" : "object-contain"
                        }`}
                    />

                    {/* Big Center Play Indicator (when paused) */}
                    {!isPlaying && (
                      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center transition-all z-20">
                        <div className="w-16 h-16 rounded-full bg-[#7F48ED] text-white flex items-center justify-center shadow-xl shadow-[#7F48ED]/50 transform scale-100 hover:scale-105 transition-transform">
                          <Play className="w-7 h-7 fill-white ml-0.5" />
                        </div>
                      </div>
                    )}

                    {/* Floating Aspect Indicator */}
                    <div className="absolute top-3 left-3 z-20 bg-white/90 text-zinc-900 backdrop-blur-md border border-zinc-200 text-[10px] font-bold px-2 py-0.5 rounded-md shadow-xs">
                      {aspectRatio}
                    </div>

                    {/* Top Right Quick Controls */}
                    <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMute();
                        }}
                        className="w-8 h-8 rounded-full bg-white/90 hover:bg-white text-zinc-900 backdrop-blur-md border border-zinc-200 flex items-center justify-center transition-all cursor-pointer shadow-xs"
                        title={isMuted ? "Unmute Audio" : "Mute Audio"}
                      >
                        {isMuted ? <VolumeX className="w-3.5 h-3.5 text-[#FF6700]" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-600" />}
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePlay();
                        }}
                        className="w-8 h-8 rounded-full bg-white/90 hover:bg-white text-zinc-900 backdrop-blur-md border border-zinc-200 flex items-center justify-center transition-all cursor-pointer shadow-xs"
                        title={isPlaying ? "Pause" : "Play"}
                      >
                        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                      </button>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFullscreen();
                        }}
                        className="w-8 h-8 rounded-full bg-white/90 hover:bg-white text-zinc-900 hover:text-[#FF6700] backdrop-blur-md border border-zinc-200 flex items-center justify-center transition-all cursor-pointer shadow-xs"
                        title="Fullscreen"
                      >
                        {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="h-[460px] w-full max-w-md flex flex-col items-center justify-center text-center p-8 bg-zinc-50 border border-dashed border-zinc-200 rounded-2xl my-auto">
                    <div className="w-16 h-16 rounded-2xl bg-[#FF6700]/10 border border-[#FF6700]/20 flex items-center justify-center mb-4">
                      <Sparkles className="w-8 h-8 text-[#FF6700]" />
                    </div>
                    <h3 className="text-base font-bold text-zinc-900 mb-1.5">Review Queue is Clear</h3>
                    <p className="text-xs text-zinc-500 max-w-xs leading-relaxed mb-5">
                      All example videos have been cleared. Head over to the Generator to test building a real hybrid ad from scratch!
                    </p>
                    <div className="flex items-center justify-center">
                      <Link
                        href="/studio/generate"
                        className="flex items-center gap-2 bg-[#FF6700] hover:bg-[#E55C00] text-white text-xs font-bold px-5 py-2.5 rounded-xl transition shadow-xs"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Generate Real AI Ad</span>
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Bar: 5 Interactive Quality Compliance Gates */}
            {selectedVariant && (
              <div className="w-full flex flex-col items-center justify-center pt-2.5 sm:pt-3 border-t border-zinc-200 shrink-0 gap-2">
                <div className="flex items-center justify-between w-full max-w-4xl px-1 sm:px-2 text-[11px] sm:text-xs">
                  <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-wrap">
                    <ShieldCheck className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${allChecksPassed ? "text-emerald-600" : "text-[#FF6700]"}`} />
                    <span className="text-zinc-700 font-bold uppercase tracking-wider text-[10px] sm:text-[11px] whitespace-nowrap">
                      Quality Gate:
                    </span>
                    <span className={`font-bold whitespace-nowrap text-[10px] sm:text-[11px] ${allChecksPassed ? "text-emerald-600" : "text-[#FF6700]"}`}>
                      {numPassed}/5 Passed
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRubric(true)}
                      className="ml-1 text-[10px] font-bold text-[#7F48ED] bg-purple-50 hover:bg-purple-100 border border-purple-200 px-2 py-0.5 rounded cursor-pointer transition whitespace-nowrap inline-flex items-center gap-1"
                      title="View QA Quality Standard & Shipping Bar"
                    >
                      <Info className="w-3 h-3" />
                      <span>Quality Bar</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={markAllPass}
                    disabled={selectedVariant?.status === "approved"}
                    className="text-[10px] sm:text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2 sm:px-2.5 py-1 rounded-lg border border-emerald-200 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark All Pass</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 w-full max-w-4xl px-1 sm:px-2 text-[11px]">
                  {/* Check 1: Creator UGC */}
                  <button
                    type="button"
                    disabled={selectedVariant?.status === "approved"}
                    onClick={() => toggleCheck("creatorVerification")}
                    className={`flex items-center justify-between p-2 sm:p-2.5 rounded-xl border transition-all cursor-pointer ${checks.creatorVerification
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs"
                        : "bg-orange-50/60 border-orange-200 text-orange-800 hover:bg-orange-100/60"
                      }`}
                    title="Creator Verification: Authentic UGC hook verified (0–3s)"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${checks.creatorVerification ? "bg-emerald-500" : "bg-[#FF6700]"}`} />
                      <span className="font-semibold truncate">1. Creator UGC</span>
                    </div>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${checks.creatorVerification ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                      {checks.creatorVerification ? "PASS" : "CHECK"}
                    </span>
                  </button>

                  {/* Check 2: Script Claims */}
                  <button
                    type="button"
                    disabled={selectedVariant?.status === "approved"}
                    onClick={() => toggleCheck("scriptClaims")}
                    className={`flex items-center justify-between p-2 sm:p-2.5 rounded-xl border transition-all cursor-pointer ${checks.scriptClaims
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs"
                        : "bg-orange-50/60 border-orange-200 text-orange-800 hover:bg-orange-100/60"
                      }`}
                    title="Script Claims: No deceptive or misleading claims"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${checks.scriptClaims ? "bg-emerald-500" : "bg-[#FF6700]"}`} />
                      <span className="font-semibold truncate">2. Ad Claims</span>
                    </div>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${checks.scriptClaims ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                      {checks.scriptClaims ? "PASS" : "CHECK"}
                    </span>
                  </button>

                  {/* Check 3: Client Video */}
                  <button
                    type="button"
                    disabled={selectedVariant?.status === "approved"}
                    onClick={() => toggleCheck("clientFootagePresent")}
                    className={`flex items-center justify-between p-2 sm:p-2.5 rounded-xl border transition-all cursor-pointer ${checks.clientFootagePresent
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs"
                        : "bg-orange-50/60 border-orange-200 text-orange-800 hover:bg-orange-100/60"
                      }`}
                    title="Client Footage: Authentic product or location video ingested (3–15s)"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${checks.clientFootagePresent ? "bg-emerald-500" : "bg-[#FF6700]"}`} />
                      <span className="font-semibold truncate">3. Client Video</span>
                    </div>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${checks.clientFootagePresent ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                      {checks.clientFootagePresent ? "PASS" : "CHECK"}
                    </span>
                  </button>

                  {/* Check 4: AI Watermark (Selective Disclosure) */}
                  <button
                    type="button"
                    disabled={selectedVariant?.status === "approved" || !isAiDisclosureRequired}
                    onClick={() => toggleCheck("disclosureState")}
                    className={`flex items-center justify-between p-2 sm:p-2.5 rounded-xl border transition-all ${selectedVariant?.status === "approved" || !isAiDisclosureRequired ? "cursor-default" : "cursor-pointer"
                      } ${!isAiDisclosureRequired
                        ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
                        : checks.disclosureState
                          ? "bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs"
                          : "bg-orange-50/60 border-orange-200 text-orange-800 hover:bg-orange-100/60"
                      }`}
                    title={
                      !isAiDisclosureRequired
                        ? "Selective Disclosure: 100% Real Footage dominant. AI disclosure label not required."
                        : "Disclosure State: AI-Generated Media watermark confirmed visible on synthetic gap-fill"
                    }
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${!isAiDisclosureRequired || checks.disclosureState ? "bg-emerald-500" : "bg-[#FF6700]"}`} />
                      <span className="font-semibold truncate">4. AI Label</span>
                    </div>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${!isAiDisclosureRequired ? "bg-emerald-100 text-emerald-800 font-mono" : checks.disclosureState ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                      {!isAiDisclosureRequired ? "NOT REQ" : checks.disclosureState ? "PASS" : "CHECK"}
                    </span>
                  </button>

                  {/* Check 5: Human Creative Director Taste Sign-Off */}
                  <button
                    type="button"
                    disabled={selectedVariant?.status === "approved"}
                    onClick={() => toggleCheck("creativeDirectorSignOff")}
                    className={`flex items-center justify-between p-2 sm:p-2.5 rounded-xl border transition-all cursor-pointer ${checks.creativeDirectorSignOff
                        ? "bg-purple-50 border-purple-300 text-purple-900 shadow-xs ring-1 ring-purple-300"
                        : "bg-purple-50/40 border-purple-200 text-purple-800 hover:bg-purple-100/60"
                      }`}
                    title="Creative Director Taste Gate: Verified 0–3s hook pacing, audio ducking mix, visual rhythm, & brand craft by Robert Clark"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${checks.creativeDirectorSignOff ? "bg-[#7F48ED]" : "bg-purple-300"}`} />
                      <span className="font-bold truncate text-[10px] sm:text-[11px]">5. CD Taste Gate</span>
                    </div>
                    <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${checks.creativeDirectorSignOff ? "bg-purple-200 text-purple-950" : "bg-purple-100 text-purple-800"}`}>
                      {checks.creativeDirectorSignOff ? "PASS" : "SIGN"}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Mobile-Only Decision Hub & Creative Brief (< 1024px) */}
            <div className="lg:hidden w-full flex flex-col gap-4 mt-4 pt-4 border-t border-zinc-200">
              {renderDecisionAndBrief()}
            </div>
          </main>

          {/* Desktop-Only Right Panel: Decision Hub & Creative Brief (>= 1024px) */}
          <aside className="hidden lg:flex w-full lg:w-[340px] xl:w-[400px] 2xl:w-[440px] shrink-0 flex flex-col gap-4 lg:h-full lg:overflow-y-auto scrollbar-thin">
            {renderDecisionAndBrief()}
          </aside>
        </div>
      )}

      {/* 3. Change Request Notes Modal (Clean Light Card) */}
      {recutModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-[#FF6700]" />
                <h3 className="font-bold text-sm sm:text-base text-zinc-900">
                  Request Changes on this Ad
                </h3>
              </div>
              <button
                onClick={() => setRecutModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 p-1.5 rounded-lg hover:bg-zinc-100 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-600">
              Select a quick adjustment or type your feedback below. Our team will revise and update the ad within 24 hours.
            </p>

            {/* Quick Suggestion Chips */}
            <div className="flex flex-wrap gap-1.5">
              {revisionChips.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setRecutNotes((prev) =>
                      prev ? `${prev}. ${chip}` : `Please ${chip.toLowerCase()}.`
                    );
                  }}
                  className="text-[11px] bg-zinc-100 hover:bg-purple-50 hover:border-purple-200 border border-zinc-200 px-2.5 py-1 rounded-lg text-zinc-700 hover:text-[#7F48ED] transition-all cursor-pointer font-medium"
                >
                  + {chip}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              value={recutNotes}
              onChange={(e) => setRecutNotes(e.target.value)}
              placeholder="e.g. Can we make the first text larger, or update the discount from 15% to 20%?"
              className="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-3 text-xs text-zinc-900 focus:outline-none focus:border-[#7F48ED] placeholder-zinc-400"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setRecutModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:text-zinc-900 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={!recutNotes.trim() || isSubmitting}
                onClick={() => handleDecision("recut")}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-[#7F48ED] hover:bg-[#6C34DE] text-white transition-all disabled:opacity-40 cursor-pointer shadow-xs"
              >
                Submit Change Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Clear Queue Confirmation Modal */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white border border-zinc-200 rounded-2xl p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-zinc-900">Clear Review Queue?</h3>
                <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                  Are you sure you want to clear all ads from the review queue? This will remove all variants currently loaded.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-200 mt-1">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border border-zinc-200 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowClearModal(false);
                  await handleClearQueue();
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-500 text-white shadow-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Yes, Clear Queue</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QA Quality Standard Rubric Modal */}
      {showRubric && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl border border-zinc-200">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#7F48ED]" />
                <h3 className="text-sm font-black uppercase text-zinc-900">
                  QA Quality Bar — &ldquo;Good Enough to Ship&rdquo;
                </h3>
              </div>
              <button
                onClick={() => setShowRubric(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 text-zinc-500 cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-zinc-700 max-h-[70vh] overflow-y-auto pr-1">
              <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
                <div className="font-bold text-zinc-900 flex items-center justify-between">
                  <span>1. Creator UGC Hook (0–3s)</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-mono font-bold">Energy ≥ 8/10</span>
                </div>
                <p className="text-[11px] text-zinc-600 leading-relaxed">
                  Real creator face, authentic delivery, natural lighting, clear voiceover audio (-14 LUFS). Core customer hook or pain point MUST be articulated in under 1.5 seconds. Zero dead air.
                </p>
              </div>

              <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
                <div className="font-bold text-zinc-900 flex items-center justify-between">
                  <span>2. Script Claims &amp; Legal Policy</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-mono font-bold">100% Policy Pass</span>
                </div>
                <p className="text-[11px] text-zinc-600 leading-relaxed">
                  Zero unsubstantiated medical, health, or guaranteed ROI claims. Strict FTC compliance. Brand name stated and shown on-screen before second 4. Promotional terms match client offer exactly.
                </p>
              </div>

              <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
                <div className="font-bold text-zinc-900 flex items-center justify-between">
                  <span>3. Client Product &amp; Footage Quality</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-mono font-bold">1080p Crisp Focus</span>
                </div>
                <p className="text-[11px] text-zinc-600 leading-relaxed">
                  True 1080p full-bleed clarity. Product in sharp macro focus, vibrant true-to-life color grading, minimum 2 distinct product action cuts in the 3–15s body segment.
                </p>
              </div>

              <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
                <div className="font-bold text-zinc-900 flex items-center justify-between">
                  <span>4. Platform Disclosure &amp; Safe Zones</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-mono font-bold">Meta &amp; TikTok Safe</span>
                </div>
                <p className="text-[11px] text-zinc-600 leading-relaxed">
                  Visible AI disclosure watermark placed during synthetic scenes. Captions and primary visual CTA placed strictly inside Meta Reels &amp; TikTok Safe Zones (no obstruction by platform like/comment icons).
                </p>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setShowRubric(false)}
                className="px-4 py-2 bg-[#7F48ED] text-white rounded-xl text-xs font-bold hover:bg-[#6b35d6] transition cursor-pointer"
              >
                Understood, Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4.5. Approval Processing Overlay Modal */}
      {isApproving && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl border border-zinc-200 p-6 sm:p-8 max-w-md w-full shadow-2xl text-center space-y-5 animate-in zoom-in-95 duration-200">
            {/* Animated Circular Spinner (Pure Circle Loader Only) */}
            <div className="relative w-16 h-16 mx-auto flex items-center justify-center my-1">
              <div className="w-16 h-16 rounded-full border-4 border-zinc-100 border-t-[#7F48ED] border-r-[#FF6700] animate-spin" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-zinc-900 tracking-tight">
                Approving Ad Deliverables
              </h3>
              <p className="text-xs text-zinc-500 font-medium leading-relaxed">
                Packaging campaign deliverables, generating ad launch kits, and unlocking Google Drive files.
              </p>
            </div>

            {/* Live Step Progress Box */}
            <div className="bg-zinc-50 rounded-2xl p-4 border border-zinc-200/80 text-left space-y-2.5 font-medium text-xs">
              <div className="flex items-center gap-2.5 text-emerald-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Quality &amp; safe zone compliance verified</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-900 font-bold">
                <div className="w-4 h-4 rounded-full border-2 border-zinc-200 border-t-[#7F48ED] animate-spin shrink-0" />
                <span>{approvalStep}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-400">
                <span className="w-4 h-4 rounded-full border-2 border-zinc-300 flex items-center justify-center text-[9px] shrink-0 font-bold">3</span>
                <span>Unlocking 1-click ZIP &amp; Drive deliveries</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-500 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6700] animate-ping shrink-0" />
              <span>Please wait a moment while assets are finalized</span>
            </div>
          </div>
        </div>
      )}

      {/* 5. Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 bg-zinc-900 text-white border border-[#7F48ED] font-bold text-xs px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 z-50 animate-in slide-in-from-bottom-3 duration-200">
          <div className="w-5 h-5 rounded-full bg-[#7F48ED] flex items-center justify-center shrink-0">
            <Check className="w-3 h-3 text-white stroke-[3]" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
