"use client";

import {
  type ClubSquadMember,
  type FootballMarket,
  type FootballSelection,
  type FootballYouTubeVideo,
  type MatchLineupPlayer,
  type OfficialFootballChannel,
  type SportsEventView,
  type SportsMatchDetails,
  sportsApi,
} from "@/lib/apiTransport";
import { useEffect, useMemo, useState } from "react";

type ModalTab = "squads" | "stats" | "timeline" | "form" | "watch" | "markets";

interface SportsMatchModalProps {
  readonly event: SportsEventView;
  readonly locale: string;
  readonly isPickSelected: (
    eventId: string,
    market: FootballMarket,
    selection: FootballSelection,
  ) => boolean;
  readonly onTogglePick: (
    ev: SportsEventView,
    market: FootballMarket,
    selection: FootballSelection,
    odds: number,
  ) => void;
  readonly onClose: () => void;
}

function formatCountdown(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "Starting soon";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Kickoff in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return `Kickoff in ${hrs}h ${remMins}m`;
  const days = Math.floor(hrs / 24);
  return `Kickoff in ${days}d ${hrs % 24}h`;
}

function FormPills({ form }: { form: string | null }) {
  if (!form) return null;
  const chars = form
    .toUpperCase()
    .replace(/[^WDL]/g, "")
    .slice(-5)
    .split("");
  if (chars.length === 0) return null;
  const items = chars.map((ch, pos) => ({ ch, slot: `f${pos + 1}` }));
  return (
    <div className="flex items-center justify-center gap-1">
      {items.map((item) => (
        <span
          key={`${item.slot}-${item.ch}`}
          className={`flex h-4 w-4 items-center justify-center rounded font-mono text-[9px] font-black ${
            item.ch === "W"
              ? "bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/40"
              : item.ch === "L"
                ? "bg-rose-500/25 text-rose-300 ring-1 ring-rose-400/40"
                : "bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40"
          }`}
        >
          {item.ch}
        </span>
      ))}
    </div>
  );
}

function ModalCrest({
  src,
  name,
  size = "md",
}: { src: string | null; name: string; size?: "sm" | "md" | "lg" }) {
  const [failed, setFailed] = useState(false);
  const dim = size === "lg" ? "h-12 w-12" : size === "sm" ? "h-5 w-5" : "h-8 w-8";
  if (!src || failed) {
    return (
      <span
        className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full border border-white/15 bg-slate-800 font-mono text-xs font-black text-emerald-300`}
      >
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className={`${dim} shrink-0 object-contain drop-shadow-md`}
    />
  );
}

/** Splits 11 starters into tactical formation lines (e.g. "4-2-3-1" -> [1, 4, 2, 3, 1]). */
function buildFormationRows(
  starters: MatchLineupPlayer[],
  formation: string | null,
): MatchLineupPlayer[][] {
  if (starters.length === 0) return [];
  const parsedNums = (formation ?? "")
    .split("-")
    .map((n) => Number.parseInt(n.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  const sumOutfield = parsedNums.reduce((a, b) => a + b, 0);

  const rowSizes =
    parsedNums.length >= 2 && sumOutfield === starters.length - 1
      ? [1, ...parsedNums]
      : starters.length === 11
        ? [1, 4, 3, 3]
        : [1, Math.max(1, starters.length - 1)];

  const rows: MatchLineupPlayer[][] = [];
  let cursor = 0;
  for (const size of rowSizes) {
    const slice = starters.slice(cursor, cursor + size);
    if (slice.length > 0) rows.push(slice);
    cursor += size;
  }
  if (cursor < starters.length) {
    rows.push(starters.slice(cursor));
  }
  return rows;
}

function PitchTeamHalf({
  starters,
  formation,
  accent,
  reverse,
}: {
  starters: MatchLineupPlayer[];
  formation: string | null;
  accent: "emerald" | "cyan";
  reverse?: boolean;
}) {
  const rows = useMemo(() => {
    const built = buildFormationRows(starters, formation);
    return reverse ? [...built].reverse() : built;
  }, [starters, formation, reverse]);

  const badgeCls =
    accent === "emerald"
      ? "border-emerald-300/80 bg-emerald-600 text-white shadow-emerald-950/80"
      : "border-cyan-300/80 bg-sky-600 text-white shadow-sky-950/80";

  return (
    <div className="flex flex-1 flex-col justify-between gap-2 py-2">
      {rows.map((row) => (
        <div
          key={row.map((p) => p.id).join("-")}
          className="flex items-center justify-around gap-1 px-1"
        >
          {row.map((p) => {
            const lastName = p.shortName.split(" ").slice(-1)[0] ?? p.shortName;
            return (
              <div key={p.id} className="flex min-w-0 max-w-[74px] flex-col items-center">
                <div className="relative">
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 font-mono text-[11px] font-black shadow-md ${badgeCls}`}
                  >
                    {p.jersey}
                  </div>
                  {p.goals > 0 && (
                    <span className="absolute -right-2 -top-1.5 rounded-full bg-amber-400 px-1 text-[8px] font-black text-slate-950 shadow">
                      ⚽{p.goals > 1 ? p.goals : ""}
                    </span>
                  )}
                  {p.redCard ? (
                    <span className="absolute -left-1.5 -top-1 h-3 w-2 rounded-[2px] bg-rose-500 ring-1 ring-slate-950" />
                  ) : p.yellowCard ? (
                    <span className="absolute -left-1.5 -top-1 h-3 w-2 rounded-[2px] bg-amber-400 ring-1 ring-slate-950" />
                  ) : null}
                  {p.subbedOut && (
                    <span className="absolute -bottom-1 -right-1.5 rounded-full bg-slate-950 px-1 text-[8px] text-rose-400">
                      ↓
                    </span>
                  )}
                </div>
                <span className="mt-0.5 max-w-full truncate rounded bg-slate-950/75 px-1 text-[9px] font-bold text-white">
                  {lastName}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function SquadListPanel({
  title,
  logo,
  coach,
  squad,
  accent,
}: {
  title: string;
  logo: string | null;
  coach?: string | null;
  squad: ClubSquadMember[];
  accent: "emerald" | "cyan";
}) {
  const groups: Array<{ id: ClubSquadMember["positionGroup"]; label: string }> = [
    { id: "GK", label: "Goalkeepers" },
    { id: "DEF", label: "Defenders" },
    { id: "MID", label: "Midfielders" },
    { id: "FWD", label: "Forwards" },
  ];

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3">
      <div className="mb-3 flex items-center gap-2 border-b border-white/[0.07] pb-2">
        <ModalCrest src={logo} name={title} size="sm" />
        <div className="min-w-0">
          <div className="truncate text-xs font-black text-white">{title}</div>
          {coach && <div className="truncate text-[10px] text-slate-400">Coach: {coach}</div>}
        </div>
        <span className="ml-auto rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
          {squad.length}
        </span>
      </div>
      {squad.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          Squad list unavailable for this fixture.
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((grp) => {
            const members = squad.filter((m) => m.positionGroup === grp.id);
            if (members.length === 0) return null;
            return (
              <div key={grp.id}>
                <div
                  className={`mb-1 text-[10px] font-black uppercase tracking-wider ${
                    accent === "emerald" ? "text-emerald-300/90" : "text-cyan-300/90"
                  }`}
                >
                  {grp.label} ({members.length})
                </div>
                <div className="space-y-1">
                  {members.map((m) => (
                    <div
                      key={m.id || `${m.jersey}-${m.name}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-6 shrink-0 text-center font-mono text-[11px] font-black text-amber-300">
                          {m.jersey}
                        </span>
                        <span className="truncate font-semibold text-slate-100">{m.name}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
                        {m.nationality && <span className="hidden sm:inline">{m.nationality}</span>}
                        {m.age && <span className="font-mono text-slate-500">{m.age}y</span>}
                        <span className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                          {m.position}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SportsMatchModal({
  event,
  locale,
  isPickSelected,
  onTogglePick,
  onClose,
}: SportsMatchModalProps) {
  const [details, setDetails] = useState<SportsMatchDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [matchVideos, setMatchVideos] = useState<FootballYouTubeVideo[]>([]);
  const [videoChannel, setVideoChannel] = useState<OfficialFootballChannel | null>(null);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [activeVideo, setActiveVideo] = useState<FootballYouTubeVideo | null>(null);
  const [tab, setTab] = useState<ModalTab>(
    event.status === "live" || event.status === "finished" ? "stats" : "squads",
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    sportsApi
      .getEventDetails(event.id)
      .then((res) => {
        if (!active) return;
        setDetails(res.details);
        // Smart default tab: if live/finished has stats/timeline keep stats, else squads
        if (
          (event.status === "live" || event.status === "finished") &&
          res.details.stats.length === 0 &&
          res.details.home.lineupConfirmed
        ) {
          setTab("squads");
        }
      })
      .catch(() => {
        if (active) setDetails(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [event.id, event.status]);

  // Fetch official YouTube live stream / highlights for this match
  useEffect(() => {
    let active = true;
    setLoadingVideos(true);
    sportsApi
      .getEventVideos(event.id)
      .then((res) => {
        if (!active) return;
        setMatchVideos(res.videos);
        setVideoChannel(res.officialChannel);
        setActiveVideo(res.videos[0] ?? null);
      })
      .catch(() => {
        if (active) setMatchVideos([]);
      })
      .finally(() => {
        if (active) setLoadingVideos(false);
      });
    return () => {
      active = false;
    };
  }, [event.id]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isLive = (details?.status ?? event.status) === "live";
  const isFinished = (details?.status ?? event.status) === "finished";
  const displayClock = details?.liveClock ?? event.liveClock;
  const homeScore = details?.homeScore ?? event.homeScore;
  const awayScore = details?.awayScore ?? event.awayScore;
  const odds = event.odds;

  const tabs: Array<{ id: ModalTab; label: string; icon: string; badge?: number }> = [
    {
      id: "squads",
      label: details?.home.lineupConfirmed ? "Lineups" : "Squads",
      icon: "👕",
    },
    { id: "stats", label: "Stats", icon: "📊", badge: details?.stats.length },
    { id: "timeline", label: "Timeline", icon: "⏱️", badge: details?.timeline.length },
    { id: "form", label: "Form & Table", icon: "🔥" },
    { id: "watch", label: "Watch TV", icon: "📺", badge: matchVideos.length },
    { id: "markets", label: "All Markets", icon: "🎯" },
  ];

  const renderOddBtn = (
    market: FootballMarket,
    selection: FootballSelection,
    label: string,
    price: number,
  ) => {
    const picked = isPickSelected(event.id, market, selection);
    return (
      <button
        key={`${market}:${selection}`}
        type="button"
        disabled={!event.canBet}
        onClick={() => onTogglePick(event, market, selection, price)}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2 transition disabled:cursor-not-allowed disabled:opacity-45 ${
          picked
            ? "border-emerald-300 bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25"
            : "border-white/[0.08] bg-slate-900/90 text-white hover:border-emerald-400/55 hover:bg-slate-800"
        }`}
      >
        <span
          className={`text-[10px] font-bold ${picked ? "text-slate-950/75" : "text-slate-400"}`}
        >
          {label}
        </span>
        <span className="font-mono text-xs font-black">{price.toFixed(2)}</span>
      </button>
    );
  };

  return (
    <dialog
      open
      aria-label={`${event.homeShortName} vs ${event.awayShortName} Match Center`}
      className="fixed inset-0 z-[70] m-0 flex h-[100dvh] w-screen max-h-none max-w-none items-center justify-center border-0 bg-transparent px-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] text-inherit sm:p-4"
    >
      <button
        type="button"
        aria-label="Close match center"
        onClick={onClose}
        className="fixed inset-0 cursor-default bg-slate-950/85 backdrop-blur-md"
      />

      <div className="relative z-10 flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-emerald-400/35 bg-[#0a1222] shadow-2xl shadow-black/80">
        {/* TOP BROADCAST MATCH HEADER */}
        <div className="relative shrink-0 border-b border-white/[0.08] bg-gradient-to-br from-[#0c231c] via-[#0b1528] to-[#0f172a] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-base">{event.leagueFlag}</span>
              <span className="font-black uppercase tracking-wider text-emerald-300">
                {details?.leagueName ?? event.leagueName}
              </span>
              {details?.venue && (
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  • 🏟️ {details.venue}
                </span>
              )}
              {details?.referee && (
                <span className="hidden text-[11px] text-slate-400 md:inline">
                  • 🟨 {details.referee}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-white/10 bg-slate-900/90 px-2.5 py-1 text-xs font-black text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              ✕
            </button>
          </div>

          {/* Scoreboard Center Row */}
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            {/* Home */}
            <div className="flex flex-col items-center gap-1.5 text-center">
              <ModalCrest
                src={details?.home.logo ?? event.homeCrest}
                name={event.homeShortName}
                size="lg"
              />
              <div className="text-sm font-black text-white sm:text-base">
                {event.homeShortName}
              </div>
              {details?.home.record && (
                <span className="font-mono text-[10px] text-slate-400">
                  W-D-L: {details.home.record}
                </span>
              )}
              <FormPills form={details?.home.form ?? null} />
            </div>

            {/* Center Score / Clock */}
            <div className="flex flex-col items-center justify-center gap-1.5 px-2">
              {isLive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-500/20 px-3 py-0.5 font-mono text-xs font-black text-rose-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                  {displayClock ?? "LIVE"}
                </span>
              ) : isFinished ? (
                <span className="rounded-full border border-slate-600/60 bg-slate-800/90 px-3 py-0.5 font-mono text-[11px] font-black text-slate-200">
                  {displayClock ?? "FT"}
                </span>
              ) : (
                <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 font-mono text-[10px] font-black text-emerald-300">
                  {formatCountdown(event.commenceTime)}
                </span>
              )}

              {isLive || isFinished ? (
                <div className="flex items-center gap-2 font-mono text-3xl font-black tracking-tight text-white sm:text-4xl">
                  <span>{homeScore ?? 0}</span>
                  <span className="text-slate-600">:</span>
                  <span>{awayScore ?? 0}</span>
                </div>
              ) : (
                <div className="text-center">
                  <div className="font-mono text-lg font-black text-white sm:text-xl">
                    {new Date(event.commenceTime).toLocaleTimeString(
                      locale === "ka" ? "ka-GE" : "en-US",
                      { hour: "2-digit", minute: "2-digit", hour12: false },
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(event.commenceTime).toLocaleDateString(
                      locale === "ka" ? "ka-GE" : "en-US",
                      { weekday: "short", month: "short", day: "numeric" },
                    )}
                  </div>
                </div>
              )}

              {event.halfTimeHome !== null && event.halfTimeAway !== null && (
                <span className="font-mono text-[10px] text-slate-400">
                  HT {event.halfTimeHome} – {event.halfTimeAway}
                </span>
              )}
            </div>

            {/* Away */}
            <div className="flex flex-col items-center gap-1.5 text-center">
              <ModalCrest
                src={details?.away.logo ?? event.awayCrest}
                name={event.awayShortName}
                size="lg"
              />
              <div className="text-sm font-black text-white sm:text-base">
                {event.awayShortName}
              </div>
              {details?.away.record && (
                <span className="font-mono text-[10px] text-slate-400">
                  W-D-L: {details.away.record}
                </span>
              )}
              <FormPills form={details?.away.form ?? null} />
            </div>
          </div>

          {/* Modal Navigation Tabs */}
          <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                    active
                      ? "bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/20"
                      : "border border-white/[0.08] bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-black ${
                        active ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* MODAL SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="space-y-3 py-6">
              <div className="h-32 animate-pulse rounded-2xl bg-slate-900/80" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-44 animate-pulse rounded-2xl bg-slate-900/80" />
                <div className="h-44 animate-pulse rounded-2xl bg-slate-900/80" />
              </div>
            </div>
          ) : tab === "squads" ? (
            <div className="space-y-4">
              {details?.home.lineupConfirmed || details?.away.lineupConfirmed ? (
                <>
                  {/* 2D EMERALD TACTICAL FORMATION PITCH */}
                  <div className="overflow-hidden rounded-2xl border border-emerald-400/35 bg-gradient-to-b from-[#0b4a2b] via-[#0e5a34] to-[#0b4a2b] shadow-inner">
                    <div className="flex items-center justify-between border-b border-white/15 bg-slate-950/45 px-4 py-2 text-xs font-black">
                      <span className="text-emerald-300">
                        {event.homeShortName} • {details.home.formation ?? "XI"}
                      </span>
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-emerald-200">
                        Confirmed Lineups
                      </span>
                      <span className="text-cyan-300">
                        {details.away.formation ?? "XI"} • {event.awayShortName}
                      </span>
                    </div>

                    <div className="relative flex min-h-[430px] flex-col justify-between p-2">
                      {/* Center halfway line & circle */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/25"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/25"
                      />

                      <PitchTeamHalf
                        starters={details.home.starters}
                        formation={details.home.formation}
                        accent="emerald"
                      />
                      <PitchTeamHalf
                        starters={details.away.starters}
                        formation={details.away.formation}
                        accent="cyan"
                        reverse
                      />
                    </div>
                  </div>

                  {/* Substitutes Bench */}
                  {(details.home.substitutes.length > 0 || details.away.substitutes.length > 0) && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {[
                        {
                          title: `${event.homeShortName} Bench`,
                          subs: details.home.substitutes,
                          accent: "text-emerald-300",
                        },
                        {
                          title: `${event.awayShortName} Bench`,
                          subs: details.away.substitutes,
                          accent: "text-cyan-300",
                        },
                      ].map((side) => (
                        <div
                          key={side.title}
                          className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3"
                        >
                          <div className={`mb-2 text-[11px] font-black uppercase ${side.accent}`}>
                            {side.title}
                          </div>
                          <div className="space-y-1">
                            {side.subs.map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center justify-between rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="w-6 font-mono text-[11px] font-black text-amber-300">
                                    {p.jersey}
                                  </span>
                                  <span className="truncate font-semibold text-slate-200">
                                    {p.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[10px]">
                                  {p.subbedIn && <span className="text-emerald-400">↑ IN</span>}
                                  {p.goals > 0 && <span>⚽</span>}
                                  {p.yellowCard && <span>🟨</span>}
                                  {p.redCard && <span>🟥</span>}
                                  <span className="font-mono text-slate-400">{p.position}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-2.5 text-xs text-emerald-200">
                    👕 Official Starting XIs publish ~60 minutes before kickoff. Here are both
                    clubs&apos; full active squads:
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <SquadListPanel
                      title={event.homeShortName}
                      logo={details?.home.logo ?? event.homeCrest}
                      coach={details?.home.coach}
                      squad={details?.home.squad ?? []}
                      accent="emerald"
                    />
                    <SquadListPanel
                      title={event.awayShortName}
                      logo={details?.away.logo ?? event.awayCrest}
                      coach={details?.away.coach}
                      squad={details?.away.squad ?? []}
                      accent="cyan"
                    />
                  </div>
                </>
              )}
            </div>
          ) : tab === "stats" ? (
            details && details.stats.length > 0 ? (
              <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-slate-950/65 p-4">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="text-emerald-300">{event.homeShortName}</span>
                  <span className="text-[10px] uppercase tracking-widest text-slate-500">
                    Match Statistics
                  </span>
                  <span className="text-cyan-300">{event.awayShortName}</span>
                </div>
                <div className="space-y-3.5 pt-1">
                  {details.stats.map((st) => {
                    const sum = st.homeValue + st.awayValue;
                    const homePct = sum > 0 ? Math.round((st.homeValue / sum) * 100) : 50;
                    const awayPct = 100 - homePct;
                    return (
                      <div key={st.key} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-black text-emerald-300">
                            {st.homeDisplay}
                          </span>
                          <span className="text-[11px] font-bold text-slate-300">{st.label}</span>
                          <span className="font-mono font-black text-cyan-300">
                            {st.awayDisplay}
                          </span>
                        </div>
                        <div className="flex h-2 overflow-hidden rounded-full bg-slate-800">
                          <div
                            style={{ width: `${homePct}%` }}
                            className="bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                          />
                          <div
                            style={{ width: `${awayPct}%` }}
                            className="bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-500"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 p-8 text-center">
                <div className="text-3xl">📊</div>
                <p className="mt-2 text-sm font-black text-white">
                  Live match stats unlock at kickoff
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Check the Squads or Form &amp; Table tabs for pre-match team intelligence!
                </p>
              </div>
            )
          ) : tab === "timeline" ? (
            details && details.timeline.length > 0 ? (
              <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-slate-950/65 p-4">
                {details.timeline.map((ev) => {
                  const icon =
                    ev.kind === "goal" || ev.kind === "penalty"
                      ? "⚽"
                      : ev.kind === "own_goal"
                        ? "⚽ (OG)"
                        : ev.kind === "red"
                          ? "🟥"
                          : ev.kind === "yellow"
                            ? "🟨"
                            : "🔄";
                  const alignRight = ev.teamSide === "away";
                  return (
                    <div
                      key={ev.id}
                      className={`flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-slate-900/80 p-2.5 text-xs ${
                        alignRight ? "flex-row-reverse text-right" : ""
                      }`}
                    >
                      <span className="shrink-0 rounded-lg bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-black text-emerald-300">
                        {ev.minute}
                      </span>
                      <span className="shrink-0 text-sm">{icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-black text-white">{ev.player}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">{ev.detail}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 p-8 text-center">
                <div className="text-3xl">⏱️</div>
                <p className="mt-2 text-sm font-black text-white">No match events yet</p>
                <p className="mt-1 text-xs text-slate-400">
                  Goals, cards, and substitutions appear here live once the match kicks off.
                </p>
              </div>
            )
          ) : tab === "form" ? (
            <div className="space-y-4">
              {/* Last 5 Matches */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    name: event.homeShortName,
                    logo: details?.home.logo ?? event.homeCrest,
                    games: details?.lastFive.home ?? [],
                  },
                  {
                    name: event.awayShortName,
                    logo: details?.away.logo ?? event.awayCrest,
                    games: details?.lastFive.away ?? [],
                  },
                ].map((side) => (
                  <div
                    key={side.name}
                    className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3"
                  >
                    <div className="mb-2.5 flex items-center gap-2 border-b border-white/[0.07] pb-2">
                      <ModalCrest src={side.logo} name={side.name} size="sm" />
                      <span className="text-xs font-black text-white">{side.name} • Last 5</span>
                    </div>
                    {side.games.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-500">
                        Recent form unavailable.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {side.games.map((g) => (
                          <div
                            key={g.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-black ${
                                  g.result === "W"
                                    ? "bg-emerald-500/25 text-emerald-300"
                                    : g.result === "L"
                                      ? "bg-rose-500/25 text-rose-300"
                                      : "bg-amber-500/25 text-amber-200"
                                }`}
                              >
                                {g.result}
                              </span>
                              <ModalCrest src={g.opponentLogo} name={g.opponentName} size="sm" />
                              <span className="truncate text-slate-200">
                                {g.isHome ? "vs" : "@"} {g.opponentName}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-xs font-black text-white">
                              {g.score}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Standings Table Snippet */}
              {details && details.standings.length > 0 && (
                <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-slate-950/65">
                  <div className="border-b border-white/[0.07] px-4 py-2.5 text-xs font-black uppercase tracking-wider text-emerald-300">
                    🏆 {details.leagueName} Standings
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/[0.06] bg-slate-900/60 font-mono text-[10px] text-slate-400">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Club</th>
                          <th className="px-2 py-2 text-center">P</th>
                          <th className="px-2 py-2 text-center">W</th>
                          <th className="px-2 py-2 text-center">D</th>
                          <th className="px-2 py-2 text-center">L</th>
                          <th className="px-2 py-2 text-center">GD</th>
                          <th className="px-3 py-2 text-right">PTS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {details.standings.map((row) => (
                          <tr
                            key={`${row.rank}-${row.teamName}`}
                            className={
                              row.isHome
                                ? "bg-emerald-500/15 font-black text-emerald-200"
                                : row.isAway
                                  ? "bg-cyan-500/15 font-black text-cyan-200"
                                  : "text-slate-300"
                            }
                          >
                            <td className="px-3 py-2 font-mono text-[11px]">{row.rank}</td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2">
                                <ModalCrest src={row.teamLogo} name={row.teamName} size="sm" />
                                <span className="truncate">{row.teamName}</span>
                              </div>
                            </td>
                            <td className="px-2 py-2 text-center font-mono">{row.played}</td>
                            <td className="px-2 py-2 text-center font-mono">{row.won}</td>
                            <td className="px-2 py-2 text-center font-mono">{row.drawn}</td>
                            <td className="px-2 py-2 text-center font-mono">{row.lost}</td>
                            <td className="px-2 py-2 text-center font-mono">
                              {row.gd > 0 ? `+${row.gd}` : row.gd}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-black text-white">
                              {row.points}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : tab === "watch" ? (
            <div className="space-y-4">
              {loadingVideos ? (
                <div className="aspect-video w-full animate-pulse rounded-2xl bg-slate-900/80" />
              ) : activeVideo ? (
                <>
                  <div className="overflow-hidden rounded-2xl border border-emerald-400/35 bg-black shadow-xl">
                    <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-slate-950/90 px-3.5 py-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        {activeVideo.isLive ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[9px] font-black text-white">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                            LIVE
                          </span>
                        ) : activeVideo.matchRelevance === "exact" ? (
                          <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-black text-emerald-300">
                            MATCH VIDEO
                          </span>
                        ) : (
                          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                            OFFICIAL LEAGUE
                          </span>
                        )}
                        <span className="truncate font-bold text-white">{activeVideo.title}</span>
                      </div>
                      <a
                        href={activeVideo.watchUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-[10px] font-black text-emerald-300 hover:underline"
                      >
                        YouTube ↗
                      </a>
                    </div>
                    <div className="aspect-video w-full">
                      <iframe
                        key={activeVideo.videoId}
                        src={activeVideo.embedUrl}
                        title={activeVideo.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        className="h-full w-full border-0"
                      />
                    </div>
                  </div>

                  {matchVideos.length > 1 && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {matchVideos.map((vid) => {
                        const selected = activeVideo.videoId === vid.videoId;
                        return (
                          <button
                            key={vid.videoId}
                            type="button"
                            onClick={() => setActiveVideo(vid)}
                            className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                              selected
                                ? "border-emerald-400 bg-emerald-500/15"
                                : "border-white/[0.07] bg-slate-900/80 hover:border-white/20"
                            }`}
                          >
                            <img
                              src={vid.thumbnail}
                              alt=""
                              loading="lazy"
                              className="h-14 w-24 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="line-clamp-2 text-[11px] font-black text-white">
                                {vid.title}
                              </div>
                              <div className="mt-1 text-[10px] text-slate-400">
                                {vid.flag} {vid.channelName}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 p-8 text-center">
                  <div className="text-3xl">📺</div>
                  <p className="mt-2 text-sm font-black text-white">
                    No official YouTube broadcast found for this fixture yet
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {videoChannel
                      ? `Check the Live TV tab to browse official broadcasts from ${videoChannel.name} and 13 other league channels!`
                      : "Open the Live TV tab on the Sportsbook board to watch official live league streams & highlights."}
                  </p>
                </div>
              )}
            </div>
          ) : (
            /* ALL BETTING MARKETS TAB */
            <div className="space-y-4">
              {!event.canBet && (
                <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200">
                  Pre-match betting closed after kickoff. Viewing reference lines.
                </div>
              )}

              {/* 1X2 */}
              <div className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3.5">
                <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Match Result (1X2)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {renderOddBtn("h2h", "home", `1 • ${event.homeShortName}`, odds.h2h.home)}
                  {renderOddBtn("h2h", "draw", "X • Draw", odds.h2h.draw)}
                  {renderOddBtn("h2h", "away", `2 • ${event.awayShortName}`, odds.h2h.away)}
                </div>
              </div>

              {/* Double Chance + Draw No Bet */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3.5">
                  <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Double Chance
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {renderOddBtn("double_chance", "1x", "1X", odds.doubleChance.homeDraw)}
                    {renderOddBtn("double_chance", "x2", "X2", odds.doubleChance.drawAway)}
                    {renderOddBtn("double_chance", "12", "12", odds.doubleChance.homeAway)}
                  </div>
                </div>

                {odds.dnb && (
                  <div className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3.5">
                    <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                      Draw No Bet (Refund on Draw)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {renderOddBtn("dnb", "dnb_home", `DNB ${event.homeShortName}`, odds.dnb.home)}
                      {renderOddBtn("dnb", "dnb_away", `DNB ${event.awayShortName}`, odds.dnb.away)}
                    </div>
                  </div>
                )}
              </div>

              {/* Total Goals (1.5, 2.5, 3.5) + BTTS */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3.5">
                  <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Total Goals (Over / Under)
                  </div>
                  <div className="space-y-2">
                    {odds.totalsAlt && (
                      <div className="grid grid-cols-2 gap-2">
                        {renderOddBtn("totals", "over_1.5", "Over 1.5", odds.totalsAlt.over15)}
                        {renderOddBtn("totals", "under_1.5", "Under 1.5", odds.totalsAlt.under15)}
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      {renderOddBtn("totals", "over_2.5", "Over 2.5", odds.totals.over)}
                      {renderOddBtn("totals", "under_2.5", "Under 2.5", odds.totals.under)}
                    </div>
                    {odds.totalsAlt && (
                      <div className="grid grid-cols-2 gap-2">
                        {renderOddBtn("totals", "over_3.5", "Over 3.5", odds.totalsAlt.over35)}
                        {renderOddBtn("totals", "under_3.5", "Under 3.5", odds.totalsAlt.under35)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-slate-950/65 p-3.5">
                  <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Both Teams To Score (BTTS)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {renderOddBtn("btts", "yes", "BTTS Yes", odds.btts.yes)}
                    {renderOddBtn("btts", "no", "BTTS No", odds.btts.no)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
