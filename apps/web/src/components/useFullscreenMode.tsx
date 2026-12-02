"use client";

import { useCallback, useEffect, useState } from "react";

interface FullscreenDoc extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenEl extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

/**
 * Hybrid Desktop + Mobile Fullscreen Mode hook.
 * - Uses native Fullscreen API where supported (Desktop Chrome/Firefox/Safari/Edge, Android Chrome).
 * - Always layers a fixed `100dvh` viewport overlay so iOS Safari (which blocks native Fullscreen API)
 *   gets a true, edge-to-edge full-screen playing experience too!
 */
export function useFullscreenMode() {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);
    try {
      const el = document.documentElement as FullscreenEl;
      if (el.requestFullscreen) {
        void el.requestFullscreen().catch(() => {});
      } else if (el.webkitRequestFullscreen) {
        void el.webkitRequestFullscreen();
      }
    } catch {
      // iOS Safari fallback: CSS viewport overlay handles fullscreen cleanly
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    try {
      const doc = document as FullscreenDoc;
      if (doc.fullscreenElement && doc.exitFullscreen) {
        void doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
        void doc.webkitExitFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  // Sync if user exits native fullscreen via browser controls / Esc
  useEffect(() => {
    const onNativeChange = () => {
      const doc = document as FullscreenDoc;
      const nativeActive = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
      if (!nativeActive) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onNativeChange);
    document.addEventListener("webkitfullscreenchange", onNativeChange);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onNativeChange);
      document.removeEventListener("webkitfullscreenchange", onNativeChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Lock background page scroll while in fullscreen mode
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  // Exit native fullscreen cleanly if the component unmounts while active
  useEffect(() => {
    return () => {
      try {
        const doc = document as FullscreenDoc;
        if (doc.fullscreenElement && doc.exitFullscreen) {
          void doc.exitFullscreen().catch(() => {});
        }
      } catch {
        // ignore
      }
    };
  }, []);

  return { isFullscreen, enterFullscreen, exitFullscreen, toggleFullscreen };
}

interface FullscreenButtonProps {
  readonly isFullscreen: boolean;
  readonly onToggle: () => void;
  readonly enterLabel: string;
  readonly exitLabel: string;
  readonly compact?: boolean;
}

export function FullscreenButton({
  isFullscreen,
  onToggle,
  enterLabel,
  exitLabel,
  compact = false,
}: FullscreenButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={isFullscreen ? exitLabel : enterLabel}
      aria-label={isFullscreen ? exitLabel : enterLabel}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border font-bold transition ${
        isFullscreen
          ? "border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
          : "border-slate-700 bg-slate-800/90 text-slate-200 hover:border-slate-500 hover:text-white"
      } ${compact ? "px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs" : "px-2.5 py-1.5 text-xs"}`}
    >
      {isFullscreen ? (
        <svg
          className="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 3v3a2 2 0 0 1-2 2H3" />
          <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
          <path d="M3 16h3a2 2 0 0 1 2 2v3" />
          <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
        </svg>
      ) : (
        <svg
          className="h-3.5 w-3.5 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 3H5a2 2 0 0 0-2 2v3" />
          <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
          <path d="M3 16v3a2 2 0 0 0 2 2h3" />
          <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
        </svg>
      )}
      <span className="hidden sm:inline">{isFullscreen ? exitLabel : enterLabel}</span>
    </button>
  );
}
