"use client";

import {
  type FootballStreamsHubPayload,
  type FootballYouTubeVideo,
  sportsApi,
} from "@/lib/apiTransport";
import { useCallback, useEffect, useMemo, useState } from "react";

function formatAge(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function SportsLiveTvPanel({ locale }: { readonly locale: string }) {
  const [hub, setHub] = useState<FootballStreamsHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedChannelId, setSelectedChannelId] = useState<string>("ALL");
  const [activeVideo, setActiveVideo] = useState<FootballYouTubeVideo | null>(null);
  const [autoplay, setAutoplay] = useState(false);

  const loadStreams = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await sportsApi.getStreams(forceRefresh);
      setHub(data);
      setActiveVideo((prev) => {
        if (prev) return prev;
        return data.liveStreams[0] ?? data.officialVideos[0] ?? null;
      });
    } catch {
      // keep previous state on transient failure
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadStreams(false);
  }, [loadStreams]);

  const setantaChannelIds = useMemo(
    () =>
      new Set([
        "UCBFe_1BsDBtUhf1vkp0z5Bg", // Setanta Sports Premier League
        "UCRoKzN3kelfU_hvfvT6XgNA", // Setanta Sports Football
        "UCCoEHKzDLZLrLtwsdL2X-BQ", // Setanta Sports Georgia
      ]),
    [],
  );

  const setantaVideos = useMemo(() => {
    if (!hub) return [];
    return hub.officialVideos.filter((v) => setantaChannelIds.has(v.channelId)).slice(0, 9);
  }, [hub, setantaChannelIds]);

  const filteredVideos = useMemo(() => {
    if (!hub) return [];
    const list = hub.officialVideos;
    if (selectedChannelId === "ALL") return list;
    if (selectedChannelId === "SETANTA_ALL") {
      return list.filter((v) => setantaChannelIds.has(v.channelId));
    }
    return list.filter((v) => v.channelId === selectedChannelId);
  }, [hub, selectedChannelId, setantaChannelIds]);

  const handleSelectVideo = (vid: FootballYouTubeVideo) => {
    setActiveVideo(vid);
    setAutoplay(true);
  };

  if (loading && !hub) {
    return (
      <div className="space-y-4">
        <div className="aspect-video w-full animate-pulse rounded-3xl border border-white/[0.08] bg-slate-900/70" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-2xl border border-white/[0.06] bg-slate-900/60"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* CINEMA THEATER PLAYER */}
      {activeVideo && (
        <div className="overflow-hidden rounded-3xl border border-emerald-400/35 bg-[#091121] shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-slate-950/75 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              {activeVideo.isLive ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-500/20 px-2.5 py-0.5 font-mono text-[10px] font-black text-rose-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                  LIVE
                </span>
              ) : (
                <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-black text-emerald-300">
                  OFFICIAL
                </span>
              )}
              <span className="text-sm">{activeVideo.flag}</span>
              <span className="truncate text-xs font-black text-white sm:text-sm">
                {activeVideo.title}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden rounded-lg bg-white/[0.06] px-2 py-1 text-[10px] font-bold text-slate-300 sm:inline">
                {activeVideo.channelName}
              </span>
              <a
                href={activeVideo.watchUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-[10px] font-black text-slate-200 transition hover:border-emerald-400/50 hover:text-emerald-300"
              >
                YouTube ↗
              </a>
            </div>
          </div>

          <div className="relative aspect-video w-full bg-black">
            <iframe
              key={`${activeVideo.videoId}-${autoplay ? "1" : "0"}`}
              src={`${activeVideo.embedUrl}${autoplay ? "&autoplay=1" : ""}`}
              title={activeVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 px-4 py-2 text-[11px] text-slate-400">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                <span>📺</span>
                <span>
                  {hub?.apiMode === "youtube-data-api-v3"
                    ? "YouTube Data API v3 • Official Embeddable Feed"
                    : "Official League YouTube Channels • 100% Legal Embeds"}
                </span>
              </span>
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadStreams(true)}
              className="cursor-pointer rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-black text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              🔄 {refreshing ? "Checking Live..." : "Check Live Streams"}
            </button>
          </div>
        </div>
      )}

      {/* LIVE NOW BROADCASTS RAIL */}
      <div className="rounded-2xl border border-rose-500/25 bg-gradient-to-br from-[#1b0e1e]/80 via-[#0c1324] to-[#0c1324] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white sm:text-sm">
              {locale === "ka"
                ? "ოფიციალური ლაივ ტრანსლაციები (YouTube)"
                : "Live Official Match Broadcasts (YouTube)"}
            </h3>
            <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-black text-rose-300">
              {hub?.liveStreams.length ?? 0} LIVE
            </span>
          </div>
          <span className="text-[10px] font-semibold text-slate-400">
            🇬🇪 Erovnuli Liga • 🇯🇵 J.League • 🇺🇸 USL • 🌎 Concacaf • 🌏 AFC • 🌍 FIFA
          </span>
        </div>

        {hub && hub.liveStreams.length > 0 ? (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {hub.liveStreams.map((vid) => {
              const isPlaying = activeVideo?.videoId === vid.videoId;
              return (
                <button
                  key={vid.videoId}
                  type="button"
                  onClick={() => handleSelectVideo(vid)}
                  className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border text-left transition ${
                    isPlaying
                      ? "border-rose-400 bg-rose-950/30 ring-1 ring-rose-400/50"
                      : "border-white/[0.08] bg-slate-900/80 hover:border-rose-400/50"
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                    <img
                      src={vid.thumbnail}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-rose-600/95 px-2 py-0.5 font-mono text-[9px] font-black text-white shadow">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                      LIVE
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="line-clamp-2 text-xs font-black text-white">{vid.title}</div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        {vid.flag} {vid.channelName}
                      </span>
                      <span className="font-bold text-rose-300">Watch ▶</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-white/[0.06] bg-slate-950/55 px-4 py-3 text-xs text-slate-300">
            {locale === "ka"
              ? "ამ წუთას ოფიციალურ არხებზე ლაივ მატჩი არ მიმდინარეობს — ქვემოთ შეგიძლია უყურო ბოლო მატჩების მიმოხილვებს და სრულ ჩანაწერებს!"
              : "No official league channel is broadcasting live right this minute — watch official full-match replays & latest highlights below!"}
          </div>
        )}
      </div>

      {/* FEATURED: SETANTA SPORTS & PREMIER LEAGUE REVIEWS */}
      {setantaVideos.length > 0 && (
        <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#1f1608]/85 via-[#0c1324] to-[#0c1324] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-base">🎬</span>
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-200 sm:text-sm">
                {locale === "ka"
                  ? "Setanta Sports • პრემიერ ლიგის და ფეხბურთის მიმოხილვები"
                  : "Setanta Sports • Premier League & Football Reviews"}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedChannelId("SETANTA_ALL")}
              className="cursor-pointer text-[11px] font-black text-amber-300 hover:text-amber-200"
            >
              {locale === "ka" ? "ყველა Setanta →" : "All Setanta →"}
            </button>
          </div>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {setantaVideos.map((vid) => {
              const isPlaying = activeVideo?.videoId === vid.videoId;
              return (
                <button
                  key={`setanta-${vid.videoId}`}
                  type="button"
                  onClick={() => handleSelectVideo(vid)}
                  className={`group flex w-[230px] shrink-0 cursor-pointer flex-col overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 ${
                    isPlaying
                      ? "border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/50"
                      : "border-white/[0.08] bg-slate-900/85 hover:border-amber-400/50"
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                    <img
                      src={vid.thumbnail}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <span className="absolute left-2 top-2 rounded bg-amber-400/95 px-1.5 py-0.5 font-mono text-[9px] font-black text-slate-950 shadow">
                      SETANTA
                    </span>
                  </div>
                  <div className="p-2.5">
                    <div className="line-clamp-2 text-[11px] font-black leading-snug text-white group-hover:text-amber-200">
                      {vid.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="truncate">
                        {vid.flag} {vid.channelName.replace("Setanta Sports ", "")}
                      </span>
                      <span className="shrink-0 font-mono text-slate-500">
                        {formatAge(vid.publishedAt)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* CHANNEL FILTER PILLS */}
      {hub && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setSelectedChannelId("ALL")}
            className={`shrink-0 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-black transition ${
              selectedChannelId === "ALL"
                ? "bg-emerald-400 text-slate-950"
                : "border border-white/[0.08] bg-slate-900/80 text-slate-300 hover:bg-slate-800"
            }`}
          >
            📺 All Official Channels
          </button>
          <button
            type="button"
            onClick={() => setSelectedChannelId("SETANTA_ALL")}
            className={`shrink-0 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-black transition ${
              selectedChannelId === "SETANTA_ALL"
                ? "bg-amber-400 text-slate-950"
                : "border border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
            }`}
          >
            🎬 Setanta Sports
          </button>
          {hub.channels.map((ch) => {
            const active = selectedChannelId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelectedChannelId(ch.id)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60"
                    : "border border-white/[0.08] bg-slate-900/80 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {ch.isLiveNow && (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                )}
                <span>{ch.flag}</span>
                <span>{ch.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* OFFICIAL LEAGUE HIGHLIGHTS & REPLAYS GRID */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filteredVideos.map((vid) => {
          const isPlaying = activeVideo?.videoId === vid.videoId;
          return (
            <button
              key={vid.videoId}
              type="button"
              onClick={() => handleSelectVideo(vid)}
              className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 ${
                isPlaying
                  ? "border-emerald-400 bg-emerald-950/25 ring-1 ring-emerald-400/50"
                  : "border-white/[0.08] bg-[#0c1324] hover:border-emerald-400/50"
              }`}
            >
              <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                <img
                  src={vid.thumbnail}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-400/95 text-base font-black text-slate-950 shadow-xl">
                    ▶
                  </span>
                </div>
                {isPlaying && (
                  <span className="absolute left-2 top-2 rounded-md bg-emerald-500 px-2 py-0.5 font-mono text-[9px] font-black text-slate-950">
                    NOW PLAYING
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col justify-between p-3">
                <div className="line-clamp-2 text-xs font-black leading-snug text-white group-hover:text-emerald-300">
                  {vid.title}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span className="truncate font-semibold">
                    {vid.flag} {vid.channelName}
                  </span>
                  <span className="shrink-0 font-mono text-slate-500">
                    {formatAge(vid.publishedAt)}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
