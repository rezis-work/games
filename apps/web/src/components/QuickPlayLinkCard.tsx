"use client";

import { type CreatePlayLinkResponse, type PlayLinkGame, playLinksApi } from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@casino/game-sdk";
import Link from "next/link";
import { useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";

const ALL_LINK_GAMES: readonly PlayLinkGame[] = [
  "checkers",
  "word-battle",
  "feud",
  "billiards",
  "domino",
  "bura",
  "chess",
  "joker",
  "durak",
  "backgammon",
];

function buildAbsoluteShareUrl(sharePath: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${sharePath}`;
  }
  return `https://rezis-games.vercel.app${sharePath}`;
}

interface QuickPlayLinkCardProps {
  /** If omitted, lets user pick from all 6 PvP games (Homepage Hub mode). If set, locked to that arena. */
  readonly fixedGame?: PlayLinkGame;
  readonly variant?: string;
  readonly targetScore?: number;
  readonly teamMode?: "solo" | "pairs";
  readonly wager?: number;
  readonly onCreated?: (created: CreatePlayLinkResponse) => void;
  readonly compact?: boolean;
}

export function QuickPlayLinkCard({
  fixedGame,
  variant,
  targetScore,
  teamMode,
  wager = 5000,
  onCreated,
  compact = false,
}: QuickPlayLinkCardProps) {
  const { user, loginAsGuest } = useCasino();
  const { t } = useI18n();
  const [selectedGame, setSelectedGame] = useState<PlayLinkGame>(fixedGame ?? "domino");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatePlayLinkResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gameLabel = (g: PlayLinkGame): string => {
    switch (g) {
      case "checkers":
        return t.common.checkersShort;
      case "word-battle":
        return t.common.wordBattleShort;
      case "feud":
        return t.common.feudShort;
      case "billiards":
        return t.common.billiardsShort;
      case "domino":
        return t.common.dominoShort;
      case "bura":
        return t.common.buraShort;
      case "chess":
        return t.common.chessShort;
      case "joker":
        return t.common.jokerShort;
      case "durak":
        return t.common.durakShort;
      case "backgammon":
        return t.common.backgammonShort;
    }
  };

  const activeGame = fixedGame ?? selectedGame;

  const handleGenerate = async (overrideGame?: PlayLinkGame) => {
    if (creating) return;
    const g = overrideGame ?? activeGame;
    setCreating(true);
    setError(null);
    try {
      if (!user) {
        await loginAsGuest();
      }
      const res = await playLinksApi.create({
        game: g,
        wager,
        variant,
        targetScore,
        teamMode,
      });
      setCreated(res);
      onCreated?.(res);
      const url = buildAbsoluteShareUrl(res.sharePath);
      try {
        await navigator.clipboard?.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2400);
      } catch {
        // clipboard may be blocked in non-HTTPS or mobile webview
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create play link");
    } finally {
      setCreating(false);
    }
  };

  const fullUrl = created ? buildAbsoluteShareUrl(created.sharePath) : "";

  const handleCopy = async () => {
    if (!fullUrl) return;
    try {
      await navigator.clipboard?.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    if (!fullUrl || !created) return;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `Play ${gameLabel(created.game)} with me on Neon Vault!`,
          text: `Click to join my live ${gameLabel(created.game)} match instantly (free $1,000 Demo balance included):`,
          url: fullUrl,
        });
        return;
      } catch {
        // user cancelled share
      }
    }
    void handleCopy();
  };

  return (
    <div
      id="play-link-hub"
      className={`relative overflow-hidden rounded-3xl border border-cyan-400/35 bg-gradient-to-br from-[#0b1f33] via-[#10172b] to-[#0a1f1c] shadow-2xl ${
        compact ? "p-4 sm:p-5" : "p-6 sm:p-7"
      }`}
    >
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-400/15 blur-3xl animate-nv-aurora" />
      <div className="pointer-events-none absolute -bottom-20 left-1/4 h-48 w-48 rounded-full bg-emerald-500/10 blur-3xl" />

      <div className="relative space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-cyan-200">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {t.playLink.hubBadge}
            </span>
            <h2
              className={`${compact ? "text-base sm:text-lg" : "text-xl sm:text-2xl"} font-black text-white`}
            >
              {t.playLink.hubTitle}
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300">{t.playLink.hubDesc}</p>
          </div>
          {!created && fixedGame && (
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleGenerate(fixedGame)}
              className="shrink-0 cursor-pointer rounded-xl bg-gradient-to-r from-cyan-400 via-emerald-400 to-teal-300 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110 disabled:opacity-60"
            >
              {creating ? t.playLink.generatingBtn : t.playLink.generateBtn}
            </button>
          )}
        </div>

        {/* Game Picker Pills (shown on Homepage Hub when fixedGame is not set) */}
        {!fixedGame && (
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {t.playLink.pickGame}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4">
              {ALL_LINK_GAMES.map((g) => {
                const isSel = selectedGame === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      setSelectedGame(g);
                      if (created && created.game !== g) setCreated(null);
                    }}
                    className={`flex cursor-pointer items-center gap-2 rounded-2xl border px-3 py-2.5 text-left transition ${
                      isSel
                        ? "border-cyan-400 bg-cyan-500/20 text-white shadow-lg shadow-cyan-500/15"
                        : "border-slate-800 bg-slate-950/65 text-slate-300 hover:border-slate-700 hover:bg-slate-900"
                    }`}
                  >
                    <GameIcon slug={g} className="h-7 w-7 shrink-0" />
                    <span className="truncate text-xs font-black">{gameLabel(g)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200">
            ⚠️ {error}
          </div>
        )}

        {/* Action or Generated Share Link Box */}
        {!created ? (
          !fixedGame && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-[11px] text-slate-400">
                {t.playLink.stakeLabel}:{" "}
                <span className="font-mono font-bold text-emerald-400">{formatMoney(wager)}</span> •
                0% Rake
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleGenerate()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-cyan-400 via-emerald-400 to-teal-300 px-5 py-3 text-xs font-black text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:scale-[1.02] hover:brightness-110 disabled:opacity-60"
              >
                {creating ? t.playLink.generatingBtn : t.playLink.generateBtn}
              </button>
            </div>
          )
        ) : (
          <div className="animate-nv-fade-slide space-y-3 rounded-2xl border border-emerald-400/45 bg-slate-950/85 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-300">
                <GameIcon slug={created.game} className="h-5 w-5" />
                <span>
                  {gameLabel(created.game)} • {t.playLink.waitingShareTip}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCreated(null)}
                className="cursor-pointer text-[11px] font-bold text-slate-400 hover:text-white"
              >
                {t.playLink.createAnother}
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                readOnly
                value={fullUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 font-mono text-xs font-bold text-cyan-200 focus:border-cyan-400 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="cursor-pointer rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-md transition hover:bg-emerald-300"
                >
                  {copied ? t.playLink.copied : t.playLink.copyLink}
                </button>
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="cursor-pointer rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-2.5 text-xs font-black text-cyan-200 transition hover:bg-cyan-500/25"
                >
                  {t.playLink.shareNative}
                </button>
                <Link
                  href={created.roomPath}
                  className="inline-flex items-center rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2.5 text-xs font-black text-amber-200 transition hover:bg-amber-500/25"
                >
                  {t.playLink.openRoom}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Compact inline share bar shown inside an arena's waiting room when opponent seat is open */
export function WaitingShareLinkBar({
  game,
  matchId,
}: {
  readonly game: PlayLinkGame;
  readonly matchId: string;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const url = buildAbsoluteShareUrl(`/join/${game}/${matchId}`);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto mt-4 max-w-lg rounded-2xl border border-cyan-400/40 bg-slate-950/85 p-3.5 text-left">
      <div className="text-[11px] font-bold text-cyan-300">{t.playLink.waitingShareTip}</div>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-[11px] font-bold text-cyan-200"
        />
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="shrink-0 cursor-pointer rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300"
        >
          {copied ? t.playLink.copied : t.playLink.copyLink}
        </button>
      </div>
    </div>
  );
}
