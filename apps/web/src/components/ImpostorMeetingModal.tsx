"use client";

import {
  BEAN_COLOR_MAP,
  BEAN_HAT_MAP,
  type PublicImpostorState,
} from "@casino/game-impostor/logic";
import { useEffect, useRef, useState } from "react";

interface ImpostorMeetingModalProps {
  state: PublicImpostorState;
  onVote: (targetId: string) => void;
  onSendChat: (text: string) => void;
}

const QUICK_CHATS = [
  "Where?",
  "Self report! 👀",
  "Skip?",
  "I was on Cams",
  "Trust me!",
  "Saw them vent!",
] as const;

export function ImpostorMeetingModal({ state, onVote, onSendChat }: ImpostorMeetingModalProps) {
  const [chatInput, setChatInput] = useState("");
  const chatBoxRef = useRef<HTMLDivElement | null>(null);
  const meeting = state.meeting;

  const chatCount = state.chat.length;

  useEffect(() => {
    const box = chatBoxRef.current;
    if (box && chatCount >= 0) {
      box.scrollTop = box.scrollHeight;
    }
  }, [chatCount]);

  if (!meeting) return null;

  const canVote = state.myAlive && !meeting.myVote && !meeting.revealedVotes;

  const votesForTarget = (targetId: string) => {
    if (!meeting.revealedVotes) return [];
    return Object.entries(meeting.revealedVotes)
      .filter(([, chosen]) => chosen === targetId)
      .map(([voterId]) => state.players.find((p) => p.id === voterId))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2.5 backdrop-blur-md sm:p-5">
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-rose-500/50 bg-gradient-to-b from-[#11182c] to-[#0a0f1f] shadow-[0_0_80px_rgba(244,63,94,0.22)]">
        {/* Dramatic Top Alarm Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-rose-950/90 via-[#1d1233] to-slate-900 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-400/40 bg-rose-500/25 text-2xl shadow-lg">
              {meeting.reason === "body" ? "☠️" : "🚨"}
            </span>
            <div>
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-rose-300">
                {meeting.reason === "body" ? "DEAD BODY REPORTED" : "EMERGENCY MEETING"}
              </div>
              <div className="text-sm font-black text-white sm:text-base">
                {meeting.reason === "body" && meeting.victimName
                  ? `${meeting.callerName} found ${meeting.victimName} in ${meeting.roomName}`
                  : `${meeting.callerName} slammed the Cafeteria Red Button!`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-amber-400/45 bg-amber-950/45 px-4 py-1.5 font-mono text-sm font-black text-amber-300">
            <span>⏱</span>
            <span>{meeting.remainingSec}s</span>
          </div>
        </div>

        {/* Body: Left = Crewmate Voting Grid, Right = Live Sidemen Chat */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_350px]">
          {/* Voting Grid */}
          <div className="space-y-3 p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {!state.myAlive
                  ? "👻 Ghosts cannot vote — watch the chaos unfold!"
                  : meeting.myVote
                    ? "✓ Vote locked! Waiting for remaining crewmates..."
                    : "Tap a suspect to vote them out, or Skip Vote."}
              </span>
              <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-[11px] font-black text-cyan-300">
                {meeting.votedIds.length}/{state.players.filter((p) => p.alive).length} VOTED
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {state.players.map((p) => {
                const col = BEAN_COLOR_MAP.get(p.color);
                const hat = BEAN_HAT_MAP.get(p.hat);
                const hasVoted = meeting.votedIds.includes(p.id);
                const isMyChoice = meeting.myVote === p.id;
                const voters = votesForTarget(p.id);
                const isRedName = p.role === "impostor";

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canVote || !p.alive}
                    onClick={() => onVote(p.id)}
                    className={`flex flex-col gap-1.5 rounded-2xl border p-3 text-left transition ${
                      !p.alive
                        ? "border-slate-800/70 bg-slate-950/60 opacity-45"
                        : isMyChoice
                          ? "border-rose-400 bg-rose-500/20 ring-1 ring-rose-400"
                          : canVote
                            ? "cursor-pointer border-white/10 bg-slate-900/90 hover:-translate-y-0.5 hover:border-amber-400/60 hover:bg-slate-800"
                            : "border-white/10 bg-slate-900/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-slate-950 shadow"
                          style={{ backgroundColor: col?.cssHex ?? "#ef4444" }}
                        >
                          <span className="h-2.5 w-4 translate-x-0.5 rounded-full bg-sky-200/90" />
                          {hat && hat.id !== "none" && (
                            <span className="absolute -top-2.5 text-xs">{hat.icon}</span>
                          )}
                          {!p.alive && (
                            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/65 text-xs">
                              ☠
                            </span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`truncate text-xs font-black ${
                              isRedName ? "text-rose-400" : "text-white"
                            }`}
                          >
                            {p.username} {p.id === state.myPlayerId && "(You)"}
                          </div>
                          <div className="text-[10px] font-bold text-slate-400">
                            {col?.name} {p.isBot ? "• Bot" : ""}
                            {!p.alive ? " • DEAD" : ""}
                          </div>
                        </div>
                      </div>

                      {p.alive && hasVoted && (
                        <span className="shrink-0 rounded-lg bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-300">
                          ✓ VOTED
                        </span>
                      )}
                    </div>

                    {voters.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        {voters.map((v) => (
                          <span
                            key={v.id}
                            title={v.username}
                            className="h-4 w-4 rounded-full border border-white/70 shadow"
                            style={{
                              backgroundColor: BEAN_COLOR_MAP.get(v.color)?.cssHex ?? "#94a3b8",
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Skip Vote Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={!canVote}
                onClick={() => onVote("skip")}
                className={`cursor-pointer rounded-xl border px-5 py-2.5 text-xs font-black uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  meeting.myVote === "skip"
                    ? "border-amber-400 bg-amber-500/25 text-amber-200"
                    : "border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                ⏭ Skip Vote
              </button>

              {votesForTarget("skip").length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  <span className="font-bold text-slate-400">Skipped:</span>
                  {votesForTarget("skip").map((v) => (
                    <span
                      key={v.id}
                      title={v.username}
                      className="h-4 w-4 rounded-full border border-white/70"
                      style={{
                        backgroundColor: BEAN_COLOR_MAP.get(v.color)?.cssHex ?? "#94a3b8",
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Chat Panel + Quick Chat Chips */}
          <div className="flex h-[300px] flex-col border-t border-white/10 bg-slate-950/75 lg:h-auto lg:border-l lg:border-t-0">
            <div className="border-b border-white/10 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-cyan-300">
              💬 Discussion Chat {!state.myAlive && "(Ghost Mode)"}
            </div>
            <div ref={chatBoxRef} className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
              {state.chat.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3 py-2 ${
                    m.isSystem
                      ? "border border-amber-400/30 bg-amber-950/35 text-amber-200"
                      : m.isGhostOnly
                        ? "border border-slate-700/60 bg-slate-900/50 text-slate-400 italic"
                        : "bg-slate-900/90 text-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-black">
                    {m.senderColor && (
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{
                          backgroundColor: BEAN_COLOR_MAP.get(m.senderColor)?.cssHex ?? "#fff",
                        }}
                      />
                    )}
                    <span className={m.isSystem ? "text-amber-300" : "text-cyan-300"}>
                      {m.senderName}
                    </span>
                  </div>
                  <p className="mt-0.5 leading-snug">{m.text}</p>
                </div>
              ))}
            </div>

            {/* 1-Tap Quick Chat Pills */}
            <div className="flex flex-wrap gap-1 border-t border-white/[0.06] px-2.5 pt-2">
              {QUICK_CHATS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSendChat(q)}
                  className="cursor-pointer rounded-full border border-white/10 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmitChat} className="flex items-center gap-2 p-2.5">
              <input
                type="text"
                maxLength={180}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Who is sus? Type here..."
                className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-cyan-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
