"use client";

import { type MatchChatMessage, matchChatApi } from "@/lib/apiTransport";
import { formatTemplate, useI18n } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";

interface MatchChatProps {
  readonly game:
    | "backgammon"
    | "billiards"
    | "bura"
    | "checkers"
    | "chess"
    | "domino"
    | "durak"
    | "feud"
    | "joker"
    | "word-battle";
  readonly matchId: string;
  readonly opponentUsername: string;
  readonly opponentOnline: boolean;
  readonly accent?: "amber" | "rose" | "purple";
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function MatchChat({
  game,
  matchId,
  opponentUsername,
  opponentOnline,
  accent = "amber",
}: MatchChatProps) {
  const { user, subscribeRealtime } = useCasino();
  const { t } = useI18n();
  const [messages, setMessages] = useState<MatchChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastPreview, setLastPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileOpenRef = useRef(false);
  mobileOpenRef.current = mobileOpen;

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      if (desktopScrollRef.current) {
        desktopScrollRef.current.scrollTop = desktopScrollRef.current.scrollHeight;
      }
      if (mobileScrollRef.current) {
        mobileScrollRef.current.scrollTop = mobileScrollRef.current.scrollHeight;
      }
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setUnreadCount(0);
    setLastPreview(null);
    setError(null);

    void (async () => {
      try {
        const res = await matchChatApi.list(game, matchId);
        if (!cancelled) {
          setMessages(res.messages);
          scrollToBottom();
        }
      } catch {
        // ignore if match is not ready
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [game, matchId, scrollToBottom]);

  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type !== "match:chat") return;
      const msg = event.message;
      if (msg.gameSlug !== game || msg.matchId !== matchId) return;

      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      scrollToBottom();

      if (msg.senderUserId !== user?.id && !mobileOpenRef.current) {
        setUnreadCount((c) => c + 1);
        setLastPreview(`${msg.senderUsername}: ${msg.body}`);
        window.setTimeout(() => {
          setLastPreview((prev) => (prev === `${msg.senderUsername}: ${msg.body}` ? null : prev));
        }, 4000);
      }
    });
  }, [subscribeRealtime, game, matchId, user?.id, scrollToBottom]);

  useEffect(() => {
    if (mobileOpen) {
      setUnreadCount(0);
      setLastPreview(null);
      scrollToBottom();
    }
  }, [mobileOpen, scrollToBottom]);

  const sendText = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    try {
      const res = await matchChatApi.send(game, matchId, trimmed);
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      setDraft("");
      scrollToBottom();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendText(draft);
  };

  const accentBtn =
    accent === "rose"
      ? "bg-rose-500 text-white hover:bg-rose-400"
      : accent === "purple"
        ? "bg-purple-500 text-white hover:bg-purple-400"
        : "bg-amber-400 text-slate-950 hover:bg-amber-300";
  const accentBubble =
    accent === "rose"
      ? "bg-rose-500/20 border-rose-400/35 text-rose-50"
      : accent === "purple"
        ? "bg-purple-500/20 border-purple-400/35 text-purple-50"
        : "bg-emerald-500/20 border-emerald-400/35 text-emerald-50";
  const accentRing =
    accent === "rose"
      ? "focus:border-rose-400"
      : accent === "purple"
        ? "focus:border-purple-400"
        : "focus:border-amber-400";

  const renderChatBody = (scrollRef: React.RefObject<HTMLDivElement | null>, isMobile: boolean) => (
    <>
      <div
        ref={scrollRef}
        className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 overscroll-contain"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-8 text-center">
            <div className="text-2xl">💬</div>
            <div className="mt-1.5 text-xs font-bold text-slate-300">{t.chat.emptyTitle}</div>
            <p className="mt-0.5 max-w-[210px] text-[11px] text-slate-500">
              {formatTemplate(t.chat.emptySub, { name: opponentUsername })}
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.senderUserId === user?.id;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <div className="mb-0.5 flex items-center gap-1.5 px-1 text-[10px]">
                  <span
                    className={mine ? "font-bold text-emerald-400" : "font-bold text-slate-400"}
                  >
                    {mine ? t.common.you : m.senderUsername}
                  </span>
                  <span className="font-mono text-slate-600">{formatTime(m.createdAt)}</span>
                </div>
                <div
                  className={`max-w-[85%] break-words rounded-2xl border px-3 py-2 text-xs leading-relaxed ${
                    mine
                      ? `${accentBubble} rounded-tr-sm`
                      : "rounded-tl-sm border-slate-700/80 bg-slate-900/90 text-slate-100"
                  }`}
                >
                  {m.body}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 border-t border-slate-800/80 px-3 py-2">
        {t.chat.quickChips.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={sending}
            onClick={() => void sendText(chip)}
            className="shrink-0 cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:border-slate-500 hover:bg-slate-800 hover:text-white active:scale-95"
          >
            {chip}
          </button>
        ))}
      </div>

      {error && <div className="px-3 pb-1 text-[11px] font-semibold text-rose-400">{error}</div>}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-800 bg-slate-950/70 p-2.5"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={300}
          placeholder={formatTemplate(t.chat.placeholder, { name: opponentUsername })}
          aria-label={t.chat.title}
          className={`min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white outline-none transition ${accentRing} ${
            isMobile ? "text-base" : "text-xs"
          }`}
        />
        <button
          type="submit"
          disabled={sending || draft.trim().length === 0}
          className={`min-h-[38px] shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-black transition disabled:opacity-40 ${accentBtn}`}
        >
          {t.chat.send}
        </button>
      </form>
    </>
  );

  return (
    <>
      <aside className="hidden h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1424] shadow-xl lg:flex">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm">💬</span>
            <div>
              <div className="text-xs font-black text-white">{t.chat.title}</div>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    opponentOnline ? "bg-emerald-400" : "bg-slate-600"
                  }`}
                />
                <span>
                  {opponentUsername} • {opponentOnline ? t.common.online : t.common.offline}
                </span>
              </div>
            </div>
          </div>
          <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-400">
            {messages.length}
          </span>
        </div>

        {renderChatBody(desktopScrollRef, false)}
      </aside>

      <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-40 flex flex-col items-end gap-2 lg:hidden">
        {lastPreview && !mobileOpen && (
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="max-w-[260px] cursor-pointer truncate rounded-2xl border border-slate-700 bg-[#0f172a]/95 px-3.5 py-2 text-xs font-semibold text-white shadow-2xl backdrop-blur-md"
          >
            {lastPreview}
          </button>
        )}

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label={t.chat.title}
          className={`flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-xs font-black shadow-2xl transition active:scale-95 ${accentBtn}`}
        >
          <span className="text-base">💬</span>
          <span>{t.chat.chatBtn}</span>
          {unreadCount > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-950 px-1.5 font-mono text-[10px] font-black text-emerald-400">
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/70 backdrop-blur-xs lg:hidden">
          <button
            type="button"
            aria-label="Close"
            onClick={() => setMobileOpen(false)}
            className="flex-1 cursor-default"
          />
          <div className="flex h-[72dvh] max-h-[560px] flex-col overflow-hidden rounded-t-3xl border-t border-slate-700 bg-[#0d1424] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/80 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="text-base">💬</span>
                <div>
                  <div className="text-sm font-black text-white">
                    {t.chat.chatWith} {opponentUsername}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        opponentOnline ? "bg-emerald-400" : "bg-slate-600"
                      }`}
                    />
                    <span>{opponentOnline ? t.chat.onlineInMatch : t.common.offline}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-bold text-slate-300 hover:text-white"
              >
                ✕
              </button>
            </div>

            {renderChatBody(mobileScrollRef, true)}
          </div>
        </div>
      )}
    </>
  );
}
