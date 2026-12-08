"use client";

import { useCasino } from "@/components/CasinoProvider";
import { GameIcon } from "@/components/GameIcon";
import { type PlayLinkGame, type PlayLinkInfo, playLinksApi } from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import { formatMoney } from "@casino/game-sdk";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const VALID_GAMES = new Set<PlayLinkGame>([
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
]);

export default function JoinPlayLinkPage() {
  const params = useParams<{ game: string; matchId: string }>();
  const router = useRouter();
  const { user, loadingAuth, loginAsGuest, setAuthModalOpen } = useCasino();
  const { t } = useI18n();

  const game = VALID_GAMES.has(params.game as PlayLinkGame) ? (params.game as PlayLinkGame) : null;
  const matchId = params.matchId;

  const [info, setInfo] = useState<PlayLinkInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const viewerId = user?.id ?? null;

  useEffect(() => {
    void viewerId;
    if (!game || !matchId) {
      setError(t.playLink.notFound);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const res = await playLinksApi.get(game, matchId);
        if (!cancelled) {
          setInfo(res.link);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t.playLink.notFound);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [game, matchId, viewerId, t.playLink.notFound]);

  const gameTitle = (g: PlayLinkGame): string => {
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
        return t.common.dominoPvp;
      case "bura":
        return t.common.buraPvp;
      case "chess":
        return t.common.chessPvp;
      case "joker":
        return t.common.jokerPvp;
      case "durak":
        return t.common.durakPvp;
      case "backgammon":
        return t.common.backgammonPvp;
    }
  };

  const handleInstantJoin = async () => {
    if (!game || !matchId || joining) return;
    setJoining(true);
    setError(null);
    try {
      // Zero-friction: if visitor isn't signed in yet, create a $1,000 Demo account automatically!
      if (!user) {
        await loginAsGuest();
      }
      const res = await playLinksApi.join(game, matchId);
      router.replace(res.roomPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join match");
      setJoining(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[72vh] max-w-xl items-center justify-center px-4 py-10">
      <div className="relative w-full overflow-hidden rounded-3xl border border-cyan-400/40 bg-gradient-to-br from-[#0e1e36] via-[#0d1424] to-[#0a1d19] p-7 text-center shadow-2xl sm:p-9">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-emerald-500/20 blur-3xl animate-nv-aurora" />
        <div className="pointer-events-none absolute -bottom-16 -left-16 h-56 w-56 rounded-full bg-cyan-500/15 blur-3xl" />

        <div className="relative space-y-5">
          {loading || loadingAuth ? (
            <div className="py-12 text-sm font-bold text-slate-300">{t.common.loading}</div>
          ) : !info ? (
            <div className="space-y-4 py-6">
              <div className="text-4xl">🔗</div>
              <h1 className="text-xl font-black text-white">{error ?? t.playLink.notFound}</h1>
              <Link
                href="/"
                className="inline-flex rounded-xl bg-emerald-400 px-5 py-3 text-xs font-black text-slate-950 hover:bg-emerald-300"
              >
                {t.playLink.backHome}
              </Link>
            </div>
          ) : (
            <>
              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-3xl border border-cyan-400/45 bg-slate-950/80 p-2 shadow-2xl animate-nv-float">
                <GameIcon slug={info.game} className="h-20 w-20" />
              </div>

              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  {t.playLink.joinEyebrow}
                </span>
                <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                  {formatTemplate(t.playLink.joinTitle, {
                    host: info.hostUsername,
                    game: gameTitle(info.game),
                  })}
                </h1>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-300 sm:text-sm">
                  {t.playLink.joinDemoSub}
                </p>
              </div>

              {/* Match Info Pills */}
              <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-white/10 bg-slate-950/70 p-3.5 text-left">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {t.playLink.stakeLabel}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-black text-emerald-400">
                    {formatMoney(info.wager)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Mode</div>
                  <div className="mt-0.5 truncate text-xs font-black text-amber-200">
                    {info.meta}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {t.playLink.openSeatsLabel}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-black text-cyan-300">
                    {info.openSeats} / {info.maxPlayers}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs text-slate-300">
                <span
                  className={`h-2 w-2 rounded-full ${
                    info.hostOnline ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                  }`}
                />
                <span>{info.hostOnline ? t.playLink.hostOnline : t.playLink.hostWaiting}</span>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/45 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
                  ⚠️ {error}
                </div>
              )}

              {/* Primary 1-Click Join Action */}
              <div className="space-y-3 pt-1">
                {info.alreadyJoined ? (
                  <Link
                    href={info.roomPath}
                    className="block w-full rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 px-6 py-4 text-sm font-black text-slate-950 shadow-xl shadow-emerald-500/25 transition hover:scale-[1.01] hover:brightness-110"
                  >
                    {t.playLink.enterRoomCta}
                  </Link>
                ) : info.canJoin ? (
                  <>
                    <button
                      type="button"
                      disabled={joining}
                      onClick={() => void handleInstantJoin()}
                      className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 px-6 py-4 text-sm font-black text-slate-950 shadow-xl shadow-emerald-500/25 transition hover:scale-[1.02] hover:brightness-110 disabled:opacity-60"
                    >
                      {joining
                        ? t.playLink.joining
                        : user
                          ? t.playLink.joinSignedInCta
                          : t.playLink.joinDemoCta}
                    </button>
                    {!user && (
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen(true)}
                        className="cursor-pointer text-xs font-bold text-slate-400 underline hover:text-white"
                      >
                        {t.playLink.orSignIn}
                      </button>
                    )}
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-200">
                      {t.playLink.roomFull}
                    </div>
                    <Link
                      href={`/${info.game}`}
                      className="inline-flex rounded-xl bg-emerald-400 px-5 py-3 text-xs font-black text-slate-950 hover:bg-emerald-300"
                    >
                      {t.playLink.backHome}
                    </Link>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
