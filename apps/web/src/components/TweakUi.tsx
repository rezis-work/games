"use client";

import Link from "next/link";
import {
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

interface RippleItem {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

function usePointerMotion(magnetic: boolean, strength = 0.14) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const nextRippleId = useRef(1);

  const onMouseMove = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      e.currentTarget.style.setProperty("--mx", `${Math.round(relX)}px`);
      e.currentTarget.style.setProperty("--my", `${Math.round(relY)}px`);
      if (magnetic) {
        const dx = (relX - rect.width / 2) * strength;
        const dy = (relY - rect.height / 2) * strength;
        const clampedX = Math.max(-5, Math.min(5, dx));
        const clampedY = Math.max(-4, Math.min(4, dy));
        setOffset({ x: clampedX, y: clampedY });
      }
    },
    [magnetic, strength],
  );

  const onMouseLeave = useCallback(() => {
    if (magnetic) {
      setOffset({ x: 0, y: 0 });
    }
  }, [magnetic]);

  const spawnRipple = useCallback((e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const id = nextRippleId.current++;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setRipples((prev) => [...prev.slice(-2), { id, x, y }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 620);
  }, []);

  return { offset, ripples, onMouseMove, onMouseLeave, spawnRipple };
}

export type TweakButtonVariant = "electric" | "spark" | "glass" | "sweep";

export interface TweakButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: TweakButtonVariant;
  readonly magnetic?: boolean;
  readonly ripple?: boolean;
  readonly status?: "idle" | "loading" | "success";
  readonly loadingLabel?: string;
  readonly successLabel?: string;
  readonly rollLabel?: string;
}

const VARIANT_BASE: Record<TweakButtonVariant, string> = {
  electric:
    "tk-electric-btn bg-gradient-to-r from-cyan-400 via-emerald-400 to-teal-300 text-slate-950 font-black",
  spark: "tk-spark-btn text-white font-black",
  glass:
    "tk-glass-press border border-white/15 bg-slate-900/75 text-slate-100 font-bold hover:border-cyan-400/45 hover:text-white",
  sweep: "tk-sweep-btn bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black",
};

/**
 * Tweakit-inspired interactive button supporting:
 * - #23 Electric Arc / #50 Spark Generate / #10 Glass Press / #59 Sweep
 * - #70 Magnetic cursor pull (hitbox remains stationary while visual surface glides)
 * - #22 Ripple Pond click wave
 * - #12 Save Morph async states (idle -> loading spinner -> emerald checkmark pop)
 * - #64 Labelroll vertical glide on hover
 */
export function TweakButton({
  variant = "glass",
  magnetic = true,
  ripple = true,
  status = "idle",
  loadingLabel,
  successLabel,
  rollLabel,
  className = "",
  children,
  onClick,
  onMouseMove: userMouseMove,
  onMouseLeave: userMouseLeave,
  disabled,
  type = "button",
  ...rest
}: TweakButtonProps) {
  const isBusy = status === "loading";
  const isSuccess = status === "success";
  const { offset, ripples, onMouseMove, onMouseLeave, spawnRipple } = usePointerMotion(
    magnetic && !disabled,
  );

  return (
    <button
      type={type}
      disabled={disabled || isBusy}
      data-loading={isBusy ? "true" : undefined}
      onMouseMove={(e) => {
        onMouseMove(e);
        userMouseMove?.(e);
      }}
      onMouseLeave={(e) => {
        onMouseLeave();
        userMouseLeave?.(e);
      }}
      onClick={(e) => {
        if (ripple && !disabled && !isBusy) {
          spawnRipple(e);
        }
        onClick?.(e);
      }}
      style={
        magnetic && (offset.x !== 0 || offset.y !== 0)
          ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }
          : undefined
      }
      className={`group inline-flex cursor-pointer items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_BASE[variant]} ${className}`}
      {...rest}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          className="tk-ripple-wave"
          style={{ left: r.x, top: r.y }}
          aria-hidden="true"
        />
      ))}

      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {isBusy ? (
          <>
            <span
              className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
              aria-hidden="true"
            />
            <span>{loadingLabel ?? children}</span>
          </>
        ) : isSuccess ? (
          <>
            <span
              className="animate-tk-check inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-[10px] font-black text-slate-950 shadow"
              aria-hidden="true"
            >
              ✓
            </span>
            <span>{successLabel ?? children}</span>
          </>
        ) : rollLabel ? (
          <span className="tk-label-roll">
            <span>{rollLabel}</span>
            <span aria-hidden="true">{rollLabel}</span>
          </span>
        ) : (
          children
        )}
      </span>
    </button>
  );
}

export interface TweakLinkProps {
  readonly href: string;
  readonly variant?: TweakButtonVariant;
  readonly magnetic?: boolean;
  readonly arrowBloom?: boolean;
  readonly rollLabel?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly title?: string;
}

/** Magnetic + Specular + Arrowbloom (#65) animated Next.js Link CTA */
export function TweakLink({
  href,
  variant = "sweep",
  magnetic = true,
  arrowBloom = false,
  rollLabel,
  className = "",
  children,
  title,
}: TweakLinkProps) {
  const { offset, onMouseMove, onMouseLeave } = usePointerMotion(magnetic);

  return (
    <Link
      href={href}
      title={title}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
      style={
        magnetic && (offset.x !== 0 || offset.y !== 0)
          ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }
          : undefined
      }
      className={`group inline-flex cursor-pointer items-center justify-center gap-2 ${VARIANT_BASE[variant]} ${className}`}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {rollLabel ? (
          <span className="tk-label-roll">
            <span>{rollLabel}</span>
            <span aria-hidden="true">{rollLabel}</span>
          </span>
        ) : (
          children
        )}
        {arrowBloom && (
          <span
            className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-950/20 text-[11px] font-black transition-all duration-300 group-hover:translate-x-0.5 group-hover:scale-110 group-hover:bg-slate-950/35"
            aria-hidden="true"
          >
            →
          </span>
        )}
      </span>
    </Link>
  );
}

/**
 * #9 Glass Tabs & #15 View Morph:
 * Frosted glass segmented bar with a physically gliding specular pill lens behind the active tab.
 */
export interface GlassTabOption<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly icon?: string;
  readonly badge?: number;
  readonly badgePulse?: boolean;
  readonly accent?: "emerald" | "violet" | "rose" | "cyan";
}

export interface GlassSegmentedTabsProps<T extends string> {
  readonly options: ReadonlyArray<GlassTabOption<T>>;
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly className?: string;
  readonly size?: "sm" | "md";
}

export function GlassSegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  className = "",
  size = "md",
}: GlassSegmentedTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const activeBtn = itemRefs.current[value];
    if (!container || !activeBtn) return;
    setPill({
      left: activeBtn.offsetLeft,
      top: activeBtn.offsetTop,
      width: activeBtn.offsetWidth,
      height: activeBtn.offsetHeight,
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measure]);

  const activeOpt = options.find((o) => o.id === value);
  const lensGradient =
    activeOpt?.accent === "violet"
      ? "from-violet-500/35 via-fuchsia-500/25 to-cyan-500/35 border-violet-400/55 shadow-[0_0_20px_rgba(139,92,246,0.32)]"
      : activeOpt?.accent === "rose"
        ? "from-rose-500/35 to-orange-500/25 border-rose-400/55 shadow-[0_0_20px_rgba(244,63,94,0.32)]"
        : activeOpt?.accent === "cyan"
          ? "from-cyan-500/30 to-emerald-500/25 border-cyan-400/50 shadow-[0_0_18px_rgba(34,211,238,0.28)]"
          : "from-emerald-400/30 via-teal-400/25 to-cyan-400/25 border-emerald-400/55 shadow-[0_0_20px_rgba(16,185,129,0.28)]";

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex flex-wrap items-center gap-1 rounded-2xl border border-white/10 bg-slate-950/75 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl ${className}`}
    >
      {/* Gliding refractive glass lens */}
      {pill && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-xl border bg-gradient-to-r transition-all duration-300 ease-[cubic-bezier(0.34,1.4,0.64,1)] ${lensGradient}`}
          style={{
            left: pill.left,
            top: pill.top,
            width: pill.width,
            height: pill.height,
          }}
        />
      )}

      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              itemRefs.current[opt.id] = el;
            }}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-xl font-black transition-colors ${
              size === "sm" ? "px-2.5 py-1.5 text-[11px]" : "px-3.5 py-2 text-xs"
            } ${active ? "text-white" : "text-slate-400 hover:text-slate-100"}`}
          >
            {opt.icon && <span>{opt.icon}</span>}
            <span>{opt.label}</span>
            {opt.badge !== undefined && opt.badge > 0 && (
              <span
                className={`inline-flex min-w-4 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black ${
                  opt.badgePulse
                    ? "bg-rose-500 text-white"
                    : active
                      ? "bg-white/20 text-white"
                      : "bg-white/10 text-slate-300"
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * #53 Copy Slip:
 * Tactile pill button that slips smoothly into a mint-emerald circular checkmark badge when copied.
 */
export interface CopySlipButtonProps {
  readonly copied: boolean;
  readonly label: string;
  readonly copiedLabel: string;
  readonly onClick: () => void;
  readonly className?: string;
}

export function CopySlipButton({
  copied,
  label,
  copiedLabel,
  onClick,
  className = "",
}: CopySlipButtonProps) {
  const { ripples, onMouseMove, spawnRipple } = usePointerMotion(false);
  return (
    <button
      type="button"
      onMouseMove={onMouseMove}
      onClick={(e) => {
        spawnRipple(e);
        onClick();
      }}
      className={`tk-glass-press relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-black transition-all ${
        copied
          ? "border-emerald-300/80 bg-emerald-500/25 text-emerald-200 shadow-[0_0_24px_rgba(16,185,129,0.35)]"
          : "border-cyan-400/45 bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-md shadow-emerald-500/20 hover:brightness-110"
      } ${className}`}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          className="tk-ripple-wave"
          style={{ left: r.x, top: r.y }}
          aria-hidden="true"
        />
      ))}
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {copied ? (
          <>
            <span className="animate-tk-check inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-[10px] font-black text-slate-950">
              ✓
            </span>
            <span>{copiedLabel}</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">📋</span>
            <span>{label}</span>
          </>
        )}
      </span>
    </button>
  );
}

/**
 * Cursor-tracking Refractive Spotlight Card:
 * Updates --mx / --my CSS variables on mouse move for subtle specular glass sheen.
 */
export interface SpotlightCardProps {
  readonly className?: string;
  readonly children: ReactNode;
  readonly id?: string;
}

export function SpotlightCard({ className = "", children, id }: SpotlightCardProps) {
  const handleMove = useCallback((e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${Math.round(e.clientX - rect.left)}px`);
    e.currentTarget.style.setProperty("--my", `${Math.round(e.clientY - rect.top)}px`);
  }, []);

  return (
    <div id={id} onMouseMove={handleMove} className={`tk-card-spotlight ${className}`}>
      {children}
    </div>
  );
}

const CIPHER_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789⚡✦";

/**
 * #67 Cipherbutton text shimmer:
 * Briefly scrambles and decodes left-to-right on hover for cyber/AI badges.
 */
export function CipherText({
  text,
  className = "",
}: { readonly text: string; readonly className?: string }) {
  const [display, setDisplay] = useState(text);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setDisplay(text);
  }, [text]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const triggerDecode = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    let step = 0;
    timerRef.current = window.setInterval(() => {
      step += 1;
      const revealed = Math.floor(step / 2);
      const next = text
        .split("")
        .map((ch, idx) => {
          if (ch === " " || idx < revealed) return ch;
          return CIPHER_CHARS[Math.floor(Math.random() * CIPHER_CHARS.length)] ?? ch;
        })
        .join("");
      setDisplay(next);
      if (revealed >= text.length && timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
        setDisplay(text);
      }
    }, 24);
  }, [text]);

  return (
    <span onMouseEnter={triggerDecode} className={className}>
      {display}
    </span>
  );
}
