"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  X,
  PlayCircle,
  ExternalLink,
  Building2,
  Scissors,
  Sparkles,
  ShieldCheck,
  FolderCheck,
  CheckCircle2,
  Activity,
  Database,
  HardDrive,
} from "lucide-react";

const TUTORIAL_VIEW_URL =
  "https://drive.google.com/file/d/1Jzt7F-ZTGJU0N1BhFPhLm47X7470WQ7f/view?usp=sharing";
const TUTORIAL_EMBED_URL =
  "https://drive.google.com/file/d/1Jzt7F-ZTGJU0N1BhFPhLm47X7470WQ7f/preview";

interface HealthPayload {
  ok: boolean;
  services?: {
    postgres?: { reachable: boolean; mode: string; latencyMs?: number };
    redis?: { reachable: boolean; latencyMs?: number };
    ffmpeg?: { ready: boolean };
    r2?: { configured: boolean; mode: string };
  };
}

const WORKFLOW_STEPS = [
  {
    step: "1. Clients & Brand Profile",
    desc: "Onboard clients, set offers, target audience, brand voice & compliance rules.",
    href: "/studio/clients",
    icon: Building2,
  },
  {
    step: "2. Raw Footage & Trimmer",
    desc: "Drop raw MP4/MOV clips and cut virtual 0.1s scene clips inside Client Workspace.",
    href: "/studio/clients",
    icon: Scissors,
  },
  {
    step: "3. Ad Generator",
    desc: "Assemble 4-scene commercials using real client clips, creator hooks & voiceover.",
    href: "/studio/generate",
    icon: Sparkles,
  },
  {
    step: "4. Review Queue & Sign-Off",
    desc: "Verify all 5 compliance gates or share white-label client review links.",
    href: "/studio/review",
    icon: ShieldCheck,
  },
  {
    step: "5. Approved Vault & Exports",
    desc: "Download 4K/9:16/1:1/4:5 masters, NLE Premiere XML, Meta/TikTok kits & Drive sync.",
    href: "/studio/approved",
    icon: FolderCheck,
  },
];

export default function StudioTutorialModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [health, setHealth] = useState<HealthPayload | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/studio/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.ok) setHealth(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const pgOk = health?.services?.postgres?.reachable;
  const redisOk = health?.services?.redis?.reachable;
  const ffmpegOk = health?.services?.ffmpeg?.ready;
  const r2Ok = health?.services?.r2?.configured;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#090D16]/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-zinc-200 max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#7F48ED] text-white flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <PlayCircle className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black truncate">
                ReLaunch Studio Portal — Full Walkthrough &amp; Launch Checklist
              </h2>
              <p className="text-[11px] text-purple-100 truncate">
                1080p step-by-step video guide covering Clients, Trimmer, Generator, Review &amp; Exports
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={TUTORIAL_VIEW_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#FF6700] hover:bg-[#E55C00] text-white text-xs font-bold inline-flex items-center gap-1 transition"
            >
              <span>Open Video</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/80 hover:text-white cursor-pointer"
              aria-label="Close walkthrough modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Embedded 1080p Tutorial Player */}
          <div className="rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-100 aspect-video w-full">
            <iframe
              src={TUTORIAL_EMBED_URL}
              title="ReLaunch Studio Portal Video Walkthrough"
              className="w-full h-full border-0"
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          </div>

          {/* 5-Step Production Workflow */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-zinc-700">
              Studio Production Workflow
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {WORKFLOW_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.step}
                    href={item.href}
                    onClick={onClose}
                    className="p-3 rounded-xl border border-zinc-200 hover:border-[#7F48ED] bg-zinc-50 hover:bg-purple-50/50 transition flex flex-col gap-1.5"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#7F48ED]">
                      <Icon className="w-3.5 h-3.5 text-[#FF6700] shrink-0" />
                      <span className="truncate">{item.step}</span>
                    </div>
                    <p className="text-[11px] text-zinc-600 leading-snug">{item.desc}</p>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Live System Readiness */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-zinc-800">
              <Activity className="w-4 h-4 text-[#7F48ED]" />
              <span>Engine &amp; Infrastructure Status</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 ${
                  pgOk
                    ? "bg-purple-50 text-[#7F48ED] border-[#7F48ED]/30"
                    : "bg-orange-50 text-[#FF6700] border-[#FF6700]/30"
                }`}
              >
                <Database className="w-3 h-3" />
                <span>{pgOk ? "Postgres 16 Online" : "JSON Local Mode"}</span>
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 ${
                  redisOk
                    ? "bg-purple-50 text-[#7F48ED] border-[#7F48ED]/30"
                    : "bg-zinc-100 text-zinc-600 border-zinc-200"
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>{redisOk ? "Redis Online" : "Redis Offline"}</span>
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 ${
                  ffmpegOk
                    ? "bg-purple-50 text-[#7F48ED] border-[#7F48ED]/30"
                    : "bg-orange-50 text-[#FF6700] border-[#FF6700]/30"
                }`}
              >
                <Scissors className="w-3 h-3" />
                <span>{ffmpegOk ? "FFmpeg Ready" : "Checking FFmpeg"}</span>
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1 ${
                  r2Ok
                    ? "bg-purple-50 text-[#7F48ED] border-[#7F48ED]/30"
                    : "bg-orange-50 text-[#FF6700] border-[#FF6700]/30"
                }`}
              >
                <HardDrive className="w-3 h-3" />
                <span>{r2Ok ? "Cloudflare R2 Active" : "R2 Local Fallback"}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

