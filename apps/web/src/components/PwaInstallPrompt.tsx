"use client";

import { useI18n } from "@/lib/i18n";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { NeonVaultMark } from "./BrandLogo";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type InstallPlatform = "native" | "ios-safari" | "ios-other" | "macos-safari" | "generic";

interface PwaContextValue {
  isStandalone: boolean;
  canPromptNative: boolean;
  openInstallPrompt: () => void;
}

const PwaContext = createContext<PwaContextValue>({
  isStandalone: false,
  canPromptNative: false,
  openInstallPrompt: () => {},
});

const DISMISS_STORAGE_KEY = "nv_pwa_dismissed_at";
const DISMISS_COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 hours

function detectPlatform(hasNativePrompt: boolean): InstallPlatform {
  if (hasNativePrompt) return "native";
  if (typeof navigator === "undefined") return "generic";

  const ua = navigator.userAgent || "";
  const isTouchMac = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || isTouchMac;
  const isSafari =
    /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Android/i.test(ua);

  if (isIos) {
    return isSafari ? "ios-safari" : "ios-other";
  }
  if (/Macintosh/i.test(ua) && isSafari) {
    return "macos-safari";
  }
  return "generic";
}

function checkIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    nav.standalone === true
  );
}

function AppleShareIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  );
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [isStandalone, setIsStandalone] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("generic");

  // Register Service Worker so Chrome/Android/Edge qualify for native install
  useEffect(() => {
    const standalone = checkIsStandalone();
    setIsStandalone(standalone);
    setPlatform(detectPlatform(false));

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // ignore SW registration failure in restricted environments
      });
    }

    if (standalone) return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      setDeferredPrompt(promptEvent);
      setPlatform("native");
    };

    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
      setVisible(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);

    // Ask EVERY non-installed device (including iOS Safari!) gently after 1.6s
    let dismissedRecently = false;
    try {
      const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
      if (raw) {
        const ts = Number(raw);
        if (Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS) {
          dismissedRecently = true;
        }
      }
    } catch {
      // ignore storage issues
    }

    let timer: number | undefined;
    if (!dismissedRecently) {
      timer = window.setTimeout(() => {
        if (!checkIsStandalone()) {
          setVisible(true);
        }
      }, 1600);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const dismissPrompt = useCallback(() => {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  }, []);

  const triggerNativeInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsStandalone(true);
      }
      setDeferredPrompt(null);
      setVisible(false);
    } catch {
      setVisible(false);
    }
  }, [deferredPrompt]);

  const openInstallPrompt = useCallback(() => {
    if (deferredPrompt) {
      void triggerNativeInstall();
      return;
    }
    setPlatform(detectPlatform(false));
    setVisible(true);
  }, [deferredPrompt, triggerNativeInstall]);

  const ctxValue = useMemo<PwaContextValue>(
    () => ({
      isStandalone,
      canPromptNative: deferredPrompt !== null,
      openInstallPrompt,
    }),
    [isStandalone, deferredPrompt, openInstallPrompt],
  );

  return (
    <PwaContext.Provider value={ctxValue}>
      {children}

      {!isStandalone && visible && (
        <aside
          aria-label={t.pwa.title}
          className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-50 mx-auto max-w-md rounded-3xl border border-emerald-400/40 bg-[#0d1424]/98 p-4 shadow-2xl shadow-emerald-950/70 backdrop-blur-xl sm:bottom-5 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/35 bg-slate-950 p-1.5 shadow-lg">
              <NeonVaultMark className="h-9 w-9" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                <span>📲</span>
                <span>{t.pwa.badge}</span>
              </div>
              <h2 className="mt-1 text-sm font-black text-white">{t.pwa.title}</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{t.pwa.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={dismissPrompt}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900 text-xs font-bold text-slate-400 hover:text-white"
            >
              ✕
            </button>
          </div>

          {platform === "native" && deferredPrompt ? (
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void triggerNativeInstall()}
                className="min-h-[44px] flex-1 cursor-pointer rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400"
              >
                📲 {t.pwa.installNow}
              </button>
              <button
                type="button"
                onClick={dismissPrompt}
                className="min-h-[44px] cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
              >
                {t.pwa.notNow}
              </button>
            </div>
          ) : (
            <div className="mt-3.5 space-y-2.5">
              <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950/80 p-3 text-xs text-slate-200">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[11px] font-black text-emerald-300">
                    1
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 leading-snug">
                    {platform === "ios-safari" ? (
                      <>
                        <span>{t.pwa.iosStep1}</span>
                        <span className="inline-flex items-center justify-center rounded-md border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-sky-300">
                          <AppleShareIcon className="h-3.5 w-3.5" />
                        </span>
                        <span>{t.pwa.iosStep1Suffix}</span>
                      </>
                    ) : platform === "ios-other" ? (
                      <>
                        <span>{t.pwa.iosOtherStep1}</span>
                        <span className="inline-flex items-center justify-center rounded-md border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-sky-300">
                          <AppleShareIcon className="h-3.5 w-3.5" />
                        </span>
                        <span>{t.pwa.iosOtherStep1Suffix}</span>
                      </>
                    ) : platform === "macos-safari" ? (
                      <span>{t.pwa.macSafariStep1}</span>
                    ) : (
                      <span>{t.pwa.genericStep1}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[11px] font-black text-emerald-300">
                    2
                  </span>
                  <div className="leading-snug">
                    {platform === "ios-safari"
                      ? t.pwa.iosStep2
                      : platform === "ios-other"
                        ? t.pwa.iosOtherStep2
                        : platform === "macos-safari"
                          ? t.pwa.macSafariStep2
                          : t.pwa.genericStep2}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={dismissPrompt}
                className="min-h-[42px] w-full cursor-pointer rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-slate-950 transition hover:bg-emerald-400"
              >
                {t.pwa.gotIt}
              </button>
            </div>
          )}
        </aside>
      )}
    </PwaContext.Provider>
  );
}

export function usePwa(): PwaContextValue {
  return useContext(PwaContext);
}
