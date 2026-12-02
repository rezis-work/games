"use client";

import { useI18n } from "@/lib/i18n";
import { useId } from "react";

interface BrandMarkProps {
  className?: string;
}

export function NeonVaultMark({ className = "h-10 w-10" }: BrandMarkProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `nv-bg-${uid}`;
  const rimId = `nv-rim-${uid}`;
  const gemId = `nv-gem-${uid}`;
  const goldId = `nv-gold-${uid}`;

  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={bgId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f1c36" />
          <stop offset="100%" stopColor="#060b16" />
        </linearGradient>
        <linearGradient id={rimId} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="50%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
        <linearGradient id={gemId} x1="20" y1="16" x2="44" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6ee7b7" />
          <stop offset="48%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#0891b2" />
        </linearGradient>
        <linearGradient id={goldId} x1="24" y1="22" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
      <polygon
        points="22,7 42,7 57,22 57,42 42,57 22,57 7,42 7,22"
        fill="#0b1326"
        stroke={`url(#${rimId})`}
        strokeWidth="2.8"
      />
      <polygon
        points="24,13 40,13 51,24 51,40 40,51 24,51 13,40 13,24"
        fill="none"
        stroke="#1e293b"
        strokeWidth="1.2"
      />
      <line
        x1="32"
        y1="8"
        x2="32"
        y2="14"
        stroke="#34d399"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <line
        x1="32"
        y1="50"
        x2="32"
        y2="56"
        stroke="#f59e0b"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <line
        x1="8"
        y1="32"
        x2="14"
        y2="32"
        stroke="#22d3ee"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <line
        x1="50"
        y1="32"
        x2="56"
        y2="32"
        stroke="#22d3ee"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <polygon points="32,16 46,32 32,48 18,32" fill={`url(#${gemId})`} />
      <polygon points="32,16 46,32 32,32" fill="#a7f3d0" fillOpacity="0.45" />
      <polygon points="32,23 39,32 32,41 25,32" fill={`url(#${goldId})`} />
      <polygon points="32,23 39,32 32,32" fill="#ffffff" fillOpacity="0.45" />
    </svg>
  );
}

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
}

export function NeonVaultLogo({ size = "md", showSubtitle = true }: BrandLogoProps) {
  const { t } = useI18n();
  const iconClass =
    size === "sm"
      ? "h-8 w-8 drop-shadow-[0_0_10px_rgba(16,185,129,0.35)]"
      : size === "lg"
        ? "h-12 w-12 drop-shadow-[0_0_16px_rgba(16,185,129,0.45)]"
        : "h-10 w-10 drop-shadow-[0_0_12px_rgba(16,185,129,0.38)]";

  const titleClass =
    size === "sm"
      ? "text-xs font-black tracking-[0.18em]"
      : size === "lg"
        ? "text-lg font-black tracking-[0.18em]"
        : "text-sm font-black tracking-[0.16em]";

  return (
    <span className="inline-flex items-center gap-2.5">
      <NeonVaultMark className={iconClass} />
      <span className="leading-tight">
        <span
          className={`block bg-gradient-to-r from-white via-slate-100 to-emerald-300 bg-clip-text text-transparent ${titleClass}`}
        >
          NEON VAULT
        </span>
        {showSubtitle && (
          <span className="block text-[9.5px] font-bold tracking-[0.2em] text-emerald-400/90">
            {t.common.brandSub}
          </span>
        )}
      </span>
    </span>
  );
}
