"use client";

import { useCasino } from "@/components/CasinoProvider";
import { GameNavigatorBar } from "@/components/GameNavigatorBar";
import { MatchChat } from "@/components/MatchChat";
import { QuickPlayLinkCard } from "@/components/QuickPlayLinkCard";
import {
  type WordBattleMatchView,
  type WordBattleOverviewResponse,
  wordBattleApi,
} from "@/lib/apiTransport";
import { wordBattleAudio } from "@casino/game-word-battle/audio";
import {
  type BotDifficulty,
  COIN_HINT_COST_MINOR,
  type HintType,
  MODE_DESCRIPTIONS,
  type PublicPlayerView,
  type TileStatus,
  WORD_BATTLE_ACHIEVEMENTS,
  type WordBattleMode,
} from "@casino/game-word-battle/logic";
import {
  LANGUAGE_CONFIGS,
  type WordBattleCategory,
  type WordBattleDifficulty,
  type WordBattleLang,
  normalizeWord,
  splitChars,
} from "@casino/game-word-battle/words";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type HubTab = "play" | "live" | "leaderboard" | "profile";

interface FloatingReaction {
  readonly id: string;
  readonly username: string;
  readonly emoji: string;
}

const ALL_MODES: readonly WordBattleMode[] = [
  "classic",
  "head_to_head",
  "speed",
  "hint_battle",
  "daily",
  "survival",
  "team",
  "sudden_death",
];

const ALL_LANGS: readonly WordBattleLang[] = ["en", "ka", "ru", "es"];

const ALL_CATEGORIES: readonly { id: WordBattleCategory; label: string; icon: string }[] = [
  { id: "all", label: "All Topics", icon: "🌐" },
  { id: "animals", label: "Animals", icon: "🐯" },
  { id: "food", label: "Food", icon: "🍕" },
  { id: "countries", label: "Countries", icon: "🗺️" },
  { id: "sports", label: "Sports", icon: "⚽" },
  { id: "technology", label: "Technology", icon: "💻" },
  { id: "movies", label: "Movies", icon: "🎬" },
  { id: "nature", label: "Nature", icon: "🌋" },
  { id: "general", label: "General", icon: "✨" },
];

const ALL_DIFFICULTIES: readonly { id: WordBattleDifficulty; label: string }[] = [
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
  { id: "expert", label: "Expert" },
];

const ALL_HINTS: readonly { type: HintType; label: string; short: string; icon: string }[] = [
  { type: "first_letter", label: "First Letter", short: "1st", icon: "1️⃣" },
  { type: "last_letter", label: "Last Letter", short: "Last", icon: "🔚" },
  { type: "random_letter", label: "Random Letter", short: "Letter", icon: "🎲" },
  { type: "category", label: "Category", short: "Topic", icon: "🏷️" },
  { type: "definition", label: "Definition", short: "Clue", icon: "📖" },
  { type: "vowel_count", label: "Vowel Count", short: "Vowels", icon: "🔤" },
];

const QUICK_EMOJIS = ["🔥", "🎯", "🤯", "👏", "😂", "⚡", "💀", "🏆"] as const;

function tileClass(status: TileStatus): string {
  if (status === "correct") {
    return "border-emerald-400 bg-emerald-500 text-slate-950 shadow-[0_0_14px_rgba(16,185,129,0.45)]";
  }
  if (status === "present") {
    return "border-amber-400 bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.35)]";
  }
  return "border-slate-600/80 bg-slate-700/85 text-slate-200";
}

function miniTileClass(status: TileStatus): string {
  if (status === "correct") return "bg-emerald-400";
  if (status === "present") return "bg-amber-400";
  return "bg-slate-600";
}

function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  return `${(ms / 1000).toFixed(1)}s`;
}

function buildShareUrl(matchId: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/join/word-battle/${matchId}`;
  }
  return `https://rezis-games.vercel.app/join/word-battle/${matchId}`;
}

export function WordBattleArena() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, muted, toggleMuted, loginAsGuest, subscribeRealtime } = useCasino();

  const [hubTab, setHubTab] = useState<HubTab>("play");
  const [lbScope, setLbScope] = useState<"global" | "weekly" | "friends">("global");
  const [overview, setOverview] = useState<WordBattleOverviewResponse | null>(null);
  const [match, setMatch] = useState<WordBattleMatchView | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Room builder settings
  const [mode, setMode] = useState<WordBattleMode>("classic");
  const [language, setLanguage] = useState<WordBattleLang>("en");
  const [difficulty, setDifficulty] = useState<WordBattleDifficulty>("medium");
  const [category, setCategory] = useState<WordBattleCategory>("all");
  const [wordLength, setWordLength] = useState<number>(5);
  const [maxAttempts, setMaxAttempts] = useState<number>(6);
  const [roundDurationSec, setRoundDurationSec] = useState<number>(120);
  const [hintsPerPlayer, setHintsPerPlayer] = useState<number>(2);
  const [maxPlayers, setMaxPlayers] = useState<number>(4);
  const [totalRounds, setTotalRounds] = useState<number>(3);
  const [isPublic, setIsPublic] = useState<boolean>(true);
  const [botCount, setBotCount] = useState<number>(1);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>("medium");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Active gameplay UI state
  const [draft, setDraft] = useState("");
  const [shakeRow, setShakeRow] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [showChatMobile, setShowChatMobile] = useState(false);
  const [unlockNotice, setUnlockNotice] = useState<{
    achievements: readonly string[];
    xp: number;
  } | null>(null);

  const lastTickSecRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevRoundRef = useRef<number>(0);

  useEffect(() => {
    wordBattleAudio.muted = muted;
  }, [muted]);

  const showToastMsg = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2600);
  }, []);

  const ensureSignedIn = useCallback(async () => {
    if (user) return true;
    try {
      await loginAsGuest();
      return true;
    } catch {
      setError("Please sign in or tap Instant Play to enter Word Battle");
      return false;
    }
  }, [user, loginAsGuest]);

  const loadOverview = useCallback(
    async (scope: "global" | "weekly" | "friends" = lbScope) => {
      try {
        const res = await wordBattleApi.overview(scope);
        setOverview(res);
      } catch {
        // ignore transient errors
      }
    },
    [lbScope],
  );

  // Sync URL query (?tab=leaderboard or ?match=<uuid>)
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "leaderboard") setHubTab("leaderboard");
    else if (tabParam === "live") setHubTab("live");
    else if (tabParam === "profile") setHubTab("profile");

    const matchParam = searchParams.get("match");
    if (matchParam && match?.id !== matchParam) {
      setLoading(true);
      void wordBattleApi
        .getMatch(matchParam)
        .then((res) => {
          setMatch(res.match);
          setClockOffsetMs(res.match.view.serverNowMs - Date.now());
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : "Could not load room");
        })
        .finally(() => setLoading(false));
    }
  }, [searchParams, match?.id]);

  const viewerUid = user?.id ?? null;
  useEffect(() => {
    void viewerUid;
    void loadOverview(lbScope);
  }, [loadOverview, lbScope, viewerUid]);

  // Real-time WebSocket subscription for match updates & emoji reactions!
  useEffect(() => {
    return subscribeRealtime((event) => {
      if (event.type === "wb:update") {
        setMatch((cur) => {
          if (!cur) return cur;
          if (cur.id === event.match.id) {
            setClockOffsetMs(event.match.view.serverNowMs - Date.now());
            return event.match;
          }
          // Auto-follow rematch if we were in the finished match and are a player in the new one!
          if (
            cur.view.phase === "finished" &&
            event.match.isPlayer &&
            event.match.createdAt > cur.createdAt
          ) {
            router.replace(`/word-battle?match=${event.match.id}`);
            setClockOffsetMs(event.match.view.serverNowMs - Date.now());
            return event.match;
          }
          return cur;
        });
      } else if (event.type === "wb:react") {
        if (!match || event.matchId !== match.id) return;
        wordBattleAudio.playEmojiPop();
        const item: FloatingReaction = {
          id: `${event.createdAt}-${event.userId}-${Math.random()}`,
          username: event.username,
          emoji: event.emoji,
        };
        setReactions((prev) => [...prev.slice(-4), item]);
        window.setTimeout(() => {
          setReactions((prev) => prev.filter((r) => r.id !== item.id));
        }, 2800);
      }
    });
  }, [subscribeRealtime, match, router]);

  // Clear draft on new round + play victory/defeat audio when round/match completes
  useEffect(() => {
    if (!match) {
      prevPhaseRef.current = null;
      prevRoundRef.current = 0;
      return;
    }
    const { phase, roundNumber } = match.view;
    if (roundNumber !== prevRoundRef.current) {
      setDraft("");
      lastTickSecRef.current = null;
      prevRoundRef.current = roundNumber;
    }
    if (prevPhaseRef.current === "playing" && (phase === "round_over" || phase === "finished")) {
      const me = user ? match.view.players.find((p) => p.id === user.id) : undefined;
      const didWin =
        match.mode === "team"
          ? me?.team && me.team === (match.view.matchWinnerTeam ?? match.view.roundWinnerTeam)
          : (match.view.matchWinnerId ?? match.view.roundWinnerId) === user?.id ||
            Boolean(me?.solved);
      if (didWin) wordBattleAudio.playVictory();
      else wordBattleAudio.playDefeat();
      if (phase === "finished") {
        void loadOverview(lbScope);
      }
    }
    prevPhaseRef.current = phase;
  }, [match, user, loadOverview, lbScope]);

  // Live 250ms countdown clock + 2.2s server tick heartbeat (advances AI bots & timeouts!)
  useEffect(() => {
    if (!match || match.view.phase !== "playing") return;
    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    const tickTimer = window.setInterval(() => {
      void wordBattleApi
        .tick(match.id)
        .then((res) => {
          setMatch(res.match);
          setClockOffsetMs(res.match.view.serverNowMs - Date.now());
          if (res.match.xpAwarded || res.match.newlyUnlockedAchievements?.length) {
            setUnlockNotice({
              achievements: res.match.newlyUnlockedAchievements ?? [],
              xp: res.match.xpAwarded ?? 0,
            });
          }
        })
        .catch(() => {});
    }, 2200);
    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(tickTimer);
    };
  }, [match]);

  const activeLang: WordBattleLang = match?.language ?? language;
  const langConfig = LANGUAGE_CONFIGS[activeLang];

  const myPlayer: PublicPlayerView | undefined = useMemo(() => {
    if (!match || !user) return undefined;
    return match.view.players.find((p) => p.id === user.id);
  }, [match, user]);

  const otherPlayers: PublicPlayerView[] = useMemo(() => {
    if (!match) return [];
    return match.view.players.filter((p) => p.id !== user?.id);
  }, [match, user?.id]);

  const remainingSec = useMemo(() => {
    if (!match || match.view.phase !== "playing") return 0;
    const syncedNow = nowMs + clockOffsetMs;
    return Math.max(0, Math.ceil((match.view.roundEndsAtMs - syncedNow) / 1000));
  }, [match, nowMs, clockOffsetMs]);

  // Countdown urgent ticks in last 10s
  useEffect(() => {
    if (!match || match.view.phase !== "playing") return;
    if (!myPlayer || myPlayer.solved || myPlayer.eliminated) return;
    if (remainingSec > 0 && remainingSec <= 10 && lastTickSecRef.current !== remainingSec) {
      lastTickSecRef.current = remainingSec;
      wordBattleAudio.playCountdownTick(remainingSec <= 5);
    }
  }, [remainingSec, match, myPlayer]);

  // Keyboard letter status coloring (correct > present > absent)
  const keyStates = useMemo(() => {
    const map = new Map<string, TileStatus>();
    if (!myPlayer) return map;
    const priority: Record<TileStatus, number> = { absent: 1, present: 2, correct: 3 };
    for (const g of myPlayer.guesses) {
      const chars = splitChars(g.word);
      g.tiles.forEach((tile, idx) => {
        const ch = chars[idx];
        if (!ch) return;
        const prev = map.get(ch);
        if (!prev || priority[tile] > priority[prev]) {
          map.set(ch, tile);
        }
      });
    }
    return map;
  }, [myPlayer]);

  // Position hints revealed to current player (ghost letter placeholders on active row!)
  const hintedPositions = useMemo(() => {
    const map = new Map<number, string>();
    if (!myPlayer) return map;
    for (const h of myPlayer.hints) {
      if (h.position !== undefined && h.letter) {
        map.set(h.position, h.letter);
      }
    }
    return map;
  }, [myPlayer]);

  const canTypeNow = Boolean(
    match &&
      match.view.phase === "playing" &&
      myPlayer &&
      !myPlayer.solved &&
      !myPlayer.eliminated &&
      !busyAction,
  );

  const handleSubmitGuess = useCallback(async () => {
    if (!match || !canTypeNow) return;
    const expectedLen = match.view.settings.wordLength;
    const chars = splitChars(draft);
    if (chars.length < expectedLen) {
      wordBattleAudio.playInvalid();
      setShakeRow(true);
      window.setTimeout(() => setShakeRow(false), 450);
      showToastMsg(`Type all ${expectedLen} letters first!`);
      return;
    }

    setBusyAction("guess");
    setError(null);
    try {
      const res = await wordBattleApi.guess(match.id, draft);
      wordBattleAudio.playTileReveal(res.tiles);
      setDraft("");
      setMatch(res.match);
      setClockOffsetMs(res.match.view.serverNowMs - Date.now());
      if (res.match.xpAwarded || res.match.newlyUnlockedAchievements?.length) {
        setUnlockNotice({
          achievements: res.match.newlyUnlockedAchievements ?? [],
          xp: res.match.xpAwarded ?? 0,
        });
      }
      if (res.solved) {
        showToastMsg("🎉 CRACKED IT!");
      }
    } catch (err) {
      wordBattleAudio.playInvalid();
      setShakeRow(true);
      window.setTimeout(() => setShakeRow(false), 450);
      showToastMsg(err instanceof Error ? err.message : "Invalid word");
    } finally {
      setBusyAction(null);
    }
  }, [match, canTypeNow, draft, showToastMsg]);

  const handleVirtualKey = useCallback(
    (key: string) => {
      if (!canTypeNow || !match) return;
      if (key === "ENTER") {
        void handleSubmitGuess();
        return;
      }
      if (key === "BACKSPACE") {
        setDraft((prev) => {
          const chars = splitChars(prev);
          if (chars.length === 0) return prev;
          wordBattleAudio.playBackspace();
          return chars.slice(0, -1).join("");
        });
        return;
      }
      const norm = normalizeWord(key, match.language);
      if (!langConfig.alphabet.has(norm)) return;
      setDraft((prev) => {
        const chars = splitChars(prev);
        if (chars.length >= match.view.settings.wordLength) return prev;
        wordBattleAudio.playKeyTap();
        return [...chars, norm].join("");
      });
    },
    [canTypeNow, match, langConfig.alphabet, handleSubmitGuess],
  );

  // Full physical keyboard support (English, Georgian, Russian, Spanish Unicode!)
  useEffect(() => {
    if (!canTypeNow || !match) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "Enter") {
        e.preventDefault();
        void handleSubmitGuess();
        return;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        handleVirtualKey("BACKSPACE");
        return;
      }
      if (splitChars(e.key).length === 1) {
        const norm = normalizeWord(e.key, match.language);
        if (langConfig.alphabet.has(norm)) {
          e.preventDefault();
          handleVirtualKey(norm);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canTypeNow, match, langConfig.alphabet, handleVirtualKey, handleSubmitGuess]);

  // ── Hub Actions ──────────────────────────────────────────────────────────

  const enterMatch = useCallback(
    (m: WordBattleMatchView) => {
      setMatch(m);
      setUnlockNotice(null);
      setDraft("");
      setError(null);
      setClockOffsetMs(m.view.serverNowMs - Date.now());
      router.replace(`/word-battle?match=${m.id}`);
    },
    [router],
  );

  const handleLeaveMatch = () => {
    setMatch(null);
    setUnlockNotice(null);
    setDraft("");
    router.replace("/word-battle");
    void loadOverview(lbScope);
  };

  const handleQuickMatch = async () => {
    if (!(await ensureSignedIn())) return;
    setBusyAction("quick");
    setError(null);
    try {
      const res = await wordBattleApi.quickMatch({
        mode: mode === "daily" ? "classic" : mode,
        language,
      });
      enterMatch(res.match);
      showToastMsg(
        res.joinedExisting
          ? "⚡ Joined an open Word Battle room!"
          : "🏟️ Opened a public room — invite friends or add AI bots!",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quick Match failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDailyChallenge = async (lang: WordBattleLang = language) => {
    if (!(await ensureSignedIn())) return;
    setBusyAction("daily");
    setError(null);
    try {
      const res = await wordBattleApi.daily(lang);
      enterMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Daily Challenge");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateCustom = async (autoStartNow: boolean, overridePublic?: boolean) => {
    if (!(await ensureSignedIn())) return;
    setBusyAction("create");
    setError(null);
    try {
      const res = await wordBattleApi.createMatch({
        mode,
        language,
        difficulty,
        category,
        wordLength,
        maxAttempts: mode === "sudden_death" ? 1 : maxAttempts,
        roundDurationSec: mode === "speed" ? 30 : roundDurationSec,
        hintsPerPlayer: mode === "hint_battle" ? Math.max(4, hintsPerPlayer) : hintsPerPlayer,
        maxPlayers: mode === "head_to_head" ? 2 : maxPlayers,
        totalRounds: mode === "head_to_head" || mode === "team" ? totalRounds : 1,
        isPublic: overridePublic ?? isPublic,
        botCount:
          autoStartNow && mode !== "survival" && mode !== "daily"
            ? Math.max(1, botCount)
            : botCount,
        botDifficulty,
        autoStart: autoStartNow,
      });
      enterMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room");
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    if (!(await ensureSignedIn())) return;
    setBusyAction("code");
    setError(null);
    try {
      const res = await wordBattleApi.joinCode(cleaned);
      setJoinCodeInput("");
      enterMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Room code not found");
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinRoom = async (roomId: string, spectateOnly = false) => {
    if (!(await ensureSignedIn())) return;
    setBusyAction(`room-${roomId}`);
    setError(null);
    try {
      const res = spectateOnly
        ? await wordBattleApi.spectate(roomId)
        : await wordBattleApi.join(roomId);
      enterMatch(res.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not enter room");
    } finally {
      setBusyAction(null);
    }
  };

  const handleUseHint = async (hintType: HintType) => {
    if (!match || !myPlayer || busyAction) return;
    const outOfFree = myPlayer.freeHintsUsed >= match.view.settings.hintsPerPlayer;
    setBusyAction(`hint-${hintType}`);
    setError(null);
    try {
      const res = await wordBattleApi.hint(match.id, hintType, outOfFree);
      wordBattleAudio.playHintUnlock();
      setMatch(res.match);
      showToastMsg(`💡 ${res.hint.label}: ${res.hint.value}`);
    } catch (err) {
      wordBattleAudio.playInvalid();
      showToastMsg(err instanceof Error ? err.message : "Could not unlock hint");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyText = async (text: string, kind: "code" | "link") => {
    try {
      await navigator.clipboard?.writeText(text);
      if (kind === "code") {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      }
      showToastMsg(kind === "code" ? `Copied code ${text}!` : "Invite link copied!");
    } catch {
      showToastMsg("Select & copy manually");
    }
  };

  // ── Render: Active Match Room (Lobby / Playing / Round Over / Finished) ─
  if (match) {
    const gs = match.view;
    const maxRows = gs.isTiebreaker ? 1 : gs.settings.maxAttempts;
    const wordLen = gs.settings.wordLength;
    const modeInfo = MODE_DESCRIPTIONS[match.mode];
    const progressPct =
      gs.phase === "playing" && gs.settings.roundDurationSec > 0
        ? Math.max(0, Math.min(100, (remainingSec / gs.settings.roundDurationSec) * 100))
        : 0;
    const freeHintsLeft = myPlayer
      ? Math.max(0, gs.settings.hintsPerPlayer - myPlayer.freeHintsUsed)
      : 0;
    const usedHintTypes = new Set(myPlayer?.hints.map((h) => h.type) ?? []);

    return (
      <div className="mx-auto max-w-6xl space-y-3 px-2.5 pb-10 pt-2 sm:space-y-4 sm:px-4">
        <GameNavigatorBar mode="pvp" currentSlug="word-battle" />

        {/* Floating Toast */}
        {toast && (
          <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2 animate-feud-pop rounded-full border border-emerald-400/60 bg-slate-950/95 px-4 py-2 text-xs font-black text-emerald-200 shadow-2xl sm:text-sm">
            {toast}
          </div>
        )}

        {/* Floating Live Emoji Reactions */}
        {reactions.length > 0 && (
          <div className="pointer-events-none fixed bottom-24 right-4 z-40 flex flex-col items-end gap-1.5">
            {reactions.map((r) => (
              <div
                key={r.id}
                className="animate-feud-pop flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-900/90 px-3 py-1 text-xs font-bold text-white shadow-xl"
              >
                <span className="text-lg">{r.emoji}</span>
                <span>{r.username}</span>
              </div>
            ))}
          </div>
        )}

        {/* Compact Top Match HUD */}
        <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-r from-[#081c24] via-[#0d1629] to-[#0b1c1f] p-3 shadow-xl sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLeaveMatch}
                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-white/10"
              >
                ← Hub
              </button>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-black text-emerald-200">
                {modeInfo.icon} {modeInfo.name}
              </span>
              <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[11px] font-bold text-cyan-200">
                {langConfig.flag} {langConfig.nativeName} • {wordLen}L
              </span>
              {gs.roundNumber > 0 && (
                <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-black text-amber-200">
                  {gs.isTiebreaker
                    ? "⚡ SUDDEN DEATH TIEBREAKER"
                    : match.mode === "survival"
                      ? `🔥 Word #${gs.roundNumber}`
                      : `Round ${gs.roundNumber}/${gs.settings.totalRounds}`}
                </span>
              )}
              {match.isSpectator && (
                <span className="rounded-full border border-purple-400/50 bg-purple-500/20 px-2.5 py-1 text-[11px] font-black text-purple-200">
                  👁️ SPECTATING
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyText(match.roomCode, "code")}
                className="rounded-lg border border-white/15 bg-slate-900/70 px-2.5 py-1.5 font-mono text-xs font-black tracking-wider text-amber-300 hover:border-amber-400/60"
                title="Copy Room Code"
              >
                {copiedCode ? "✓ COPIED" : `CODE: ${match.roomCode}`}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyText(buildShareUrl(match.id), "link")}
                className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
              >
                {copiedLink ? "✓ Link" : "🔗 Invite"}
              </button>
              {match.spectatorCount > 0 && (
                <span className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs font-bold text-slate-300">
                  👁️ {match.spectatorCount}
                </span>
              )}
              <button
                type="button"
                onClick={toggleMuted}
                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
                title={muted ? "Unmute SFX" : "Mute SFX"}
              >
                {muted ? "🔇" : "🔊"}
              </button>
            </div>
          </div>

          {/* Live Countdown Timer Bar during Playing phase */}
          {gs.phase === "playing" && (
            <div className="mt-3 flex items-center gap-3">
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    remainingSec <= 10
                      ? "bg-gradient-to-r from-rose-500 to-red-400"
                      : remainingSec <= 30
                        ? "bg-gradient-to-r from-amber-500 to-yellow-400"
                        : "bg-gradient-to-r from-emerald-400 to-cyan-400"
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span
                className={`min-w-[54px] text-right font-mono text-sm font-black ${
                  remainingSec <= 10 ? "animate-pulse text-rose-400" : "text-emerald-300"
                }`}
              >
                ⏱ {Math.floor(remainingSec / 60)}:{String(remainingSec % 60).padStart(2, "0")}
              </span>
            </div>
          )}

          {/* Team Battle Scoreboard Bar */}
          {match.mode === "team" && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2">
                <span className="text-xs font-black uppercase tracking-wide text-cyan-200">
                  🛡️ Team Cyan
                </span>
                <span className="font-mono text-lg font-black text-white">{gs.teamScores.A}</span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2">
                <span className="text-xs font-black uppercase tracking-wide text-amber-200">
                  ⚔️ Team Gold
                </span>
                <span className="font-mono text-lg font-black text-white">{gs.teamScores.B}</span>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
            {error}
          </div>
        )}

        {/* ── LOBBY PHASE ─────────────────────────────────────────────────── */}
        {gs.phase === "lobby" && (
          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-white sm:text-xl">
                    Waiting Room ({gs.players.length}/{gs.settings.maxPlayers} Players)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Share code{" "}
                    <span className="font-mono font-bold text-amber-300">{match.roomCode}</span> or
                    the invite link so friends can join immediately!
                  </p>
                </div>
                {match.isHost && gs.players.length < gs.settings.maxPlayers && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["easy", "medium", "hard"] as const).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        disabled={busyAction !== null}
                        onClick={async () => {
                          setBusyAction(`add-bot-${diff}`);
                          try {
                            const res = await wordBattleApi.manageBot(match.id, "add", diff);
                            setMatch(res.match);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not add bot");
                          } finally {
                            setBusyAction(null);
                          }
                        }}
                        className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                      >
                        + AI ({diff})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Settings summary chips */}
              <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300">
                  Topic: {gs.settings.category}
                </span>
                <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300">
                  Difficulty: {gs.settings.difficulty}
                </span>
                <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300">
                  {gs.settings.wordLength} Letters • {gs.settings.maxAttempts} Tries
                </span>
                <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300">
                  ⏱ {gs.settings.roundDurationSec}s • 💡 {gs.settings.hintsPerPlayer} Hints
                </span>
                <span className="rounded-lg bg-white/5 px-2.5 py-1 text-slate-300">
                  {match.isPublic ? "🌍 Public Room" : "🔒 Private Room"}
                </span>
              </div>

              {/* Player Roster */}
              <div className="grid gap-2 sm:grid-cols-2">
                {gs.players.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${
                      p.team === "A"
                        ? "border-cyan-400/40 bg-cyan-500/10"
                        : p.team === "B"
                          ? "border-amber-400/40 bg-amber-500/10"
                          : "border-white/10 bg-slate-900/70"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base">{p.isBot ? "🤖" : "🧑"}</span>
                      <div>
                        <div className="text-sm font-black text-white">
                          {p.username}
                          {p.id === match.hostUserId && (
                            <span className="ml-1.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                              HOST
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.team
                            ? `Team ${p.team === "A" ? "Cyan" : "Gold"}`
                            : p.isBot
                              ? `AI • ${p.botDifficulty}`
                              : "Ready"}
                        </div>
                      </div>
                    </div>
                    {match.isHost && p.isBot && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await wordBattleApi.manageBot(
                            match.id,
                            "remove",
                            "medium",
                            p.id,
                          );
                          setMatch(res.match);
                        }}
                        className="rounded-md bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/35"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Team Switcher in Team Battle */}
              {match.mode === "team" && match.isPlayer && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await wordBattleApi.switchTeam(match.id, "A");
                      setMatch(res.match);
                    }}
                    className="flex-1 rounded-xl border border-cyan-400/50 bg-cyan-500/15 py-2 text-xs font-black text-cyan-200 hover:bg-cyan-500/25"
                  >
                    🛡️ Join Team Cyan
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await wordBattleApi.switchTeam(match.id, "B");
                      setMatch(res.match);
                    }}
                    className="flex-1 rounded-xl border border-amber-400/50 bg-amber-500/15 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/25"
                  >
                    ⚔️ Join Team Gold
                  </button>
                </div>
              )}

              {/* Join or Start Button */}
              <div className="pt-2">
                {match.isHost ? (
                  <button
                    type="button"
                    disabled={!match.canStart || busyAction !== null}
                    onClick={async () => {
                      setBusyAction("start");
                      setError(null);
                      try {
                        const res = await wordBattleApi.start(match.id);
                        setMatch(res.match);
                        setClockOffsetMs(res.match.view.serverNowMs - Date.now());
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "Could not start");
                      } finally {
                        setBusyAction(null);
                      }
                    }}
                    className="w-full rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {match.canStart ? "🚀 Start Word Battle" : "Add a Friend or AI Bot to Start"}
                  </button>
                ) : !match.isPlayer ? (
                  <button
                    type="button"
                    onClick={() => void handleJoinRoom(match.id, false)}
                    className="w-full rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 py-3.5 text-sm font-black text-slate-950"
                  >
                    ⚔️ Take a Seat & Join Match
                  </button>
                ) : (
                  <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 py-3 text-center text-xs font-bold text-cyan-200">
                    Waiting for {match.hostUsername} to launch the round…
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4">
              <MatchChat
                game="word-battle"
                matchId={match.id}
                opponentUsername={`Room ${match.roomCode}`}
                opponentOnline
                accent="amber"
              />
            </div>
          </div>
        )}

        {/* ── ACTIVE GAME / ROUND OVER / FINISHED ─────────────────────────── */}
        {gs.phase !== "lobby" && (
          <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
            {/* Left Column: Primary Interactive Word Grid + Hints + Keyboard */}
            <div className="space-y-3">
              {/* Round Over / Match Finished Victory Banner */}
              {(gs.phase === "round_over" || gs.phase === "finished") && (
                <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-br from-[#1b1b0a] via-[#11192e] to-[#08221e] p-4 shadow-2xl sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-black uppercase tracking-widest text-amber-300">
                        {gs.phase === "finished"
                          ? "🏆 Match Complete"
                          : match.needsTiebreaker
                            ? "⚡ Tied! Sudden Death Next!"
                            : `Round ${gs.roundNumber} Complete`}
                      </div>
                      <h3 className="mt-1 text-xl font-black text-white sm:text-2xl">
                        Secret Word:{" "}
                        <span className="tracking-[0.18em] text-emerald-300">
                          {gs.secretWord ?? "—"}
                        </span>
                      </h3>
                      {gs.wordDefinition && (
                        <p className="mt-1 text-xs text-slate-300">
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-cyan-200">
                            {gs.wordCategory}
                          </span>{" "}
                          {gs.wordDefinition}
                        </p>
                      )}
                      {gs.winReason && (
                        <p className="mt-1.5 text-xs font-bold text-amber-200">{gs.winReason}</p>
                      )}
                    </div>

                    {/* Action buttons: Next Round / Tiebreaker / Rematch */}
                    <div className="flex flex-wrap gap-2">
                      {gs.phase === "round_over" && match.isPlayer && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={async () => {
                            setBusyAction("next");
                            try {
                              const res = await wordBattleApi.nextRound(match.id);
                              setMatch(res.match);
                              setClockOffsetMs(res.match.view.serverNowMs - Date.now());
                            } catch (err) {
                              setError(err instanceof Error ? err.message : "Could not advance");
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          className="rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg hover:brightness-110"
                        >
                          {match.needsTiebreaker
                            ? "⚡ Launch Sudden Death!"
                            : match.mode === "survival"
                              ? "🔥 Next Survival Word →"
                              : `Next Round (${gs.roundNumber + 1}/${gs.settings.totalRounds}) →`}
                        </button>
                      )}
                      {gs.phase === "finished" && match.isPlayer && match.mode !== "daily" && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={async () => {
                            setBusyAction("rematch");
                            try {
                              const res = await wordBattleApi.rematch(match.id);
                              enterMatch(res.match);
                            } catch (err) {
                              setError(err instanceof Error ? err.message : "Rematch failed");
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          className="rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg hover:brightness-110"
                        >
                          🔁 Rematch
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleLeaveMatch}
                        className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/15"
                      >
                        Back to Hub
                      </button>
                    </div>
                  </div>

                  {/* XP & Newly Unlocked Achievements Banner */}
                  {unlockNotice &&
                    (unlockNotice.xp > 0 || unlockNotice.achievements.length > 0) && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2">
                        {unlockNotice.xp > 0 && (
                          <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 text-xs font-black text-slate-950">
                            +{unlockNotice.xp} XP
                          </span>
                        )}
                        {unlockNotice.achievements.map((achId) => {
                          const def = WORD_BATTLE_ACHIEVEMENTS.find((a) => a.id === achId);
                          if (!def) return null;
                          return (
                            <span
                              key={achId}
                              className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-xs font-black text-amber-200"
                            >
                              {def.icon} Unlocked: {def.title}!
                            </span>
                          );
                        })}
                      </div>
                    )}

                  {/* Player Standings Breakdown */}
                  <div className="mt-3 space-y-1.5">
                    {[...gs.players]
                      .sort(
                        (a, b) =>
                          b.totalScore - a.totalScore ||
                          (a.solveTimeMs ?? 999999) - (b.solveTimeMs ?? 999999),
                      )
                      .map((p, idx) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/65 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-amber-300">#{idx + 1}</span>
                            <span className="font-bold text-white">{p.username}</span>
                            {p.solved ? (
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                ✓ Try #{p.solveAttempt} ({formatMs(p.solveTimeMs)})
                              </span>
                            ) : p.eliminated ? (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                                ✕ Missed
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2 font-mono">
                            <span className="text-[11px] text-slate-400">
                              +{p.basePoints} base
                              {p.timeBonus > 0 ? ` +${p.timeBonus} time` : ""}
                              {p.hintPenalty > 0 ? ` -${p.hintPenalty} hints` : ""}
                            </span>
                            <span className="rounded-lg bg-emerald-500/20 px-2 py-0.5 font-black text-emerald-300">
                              {p.totalScore} pts
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Player's Own Board (or Spectator Broadcast Notice) */}
              {myPlayer ? (
                <div className="rounded-2xl border border-white/10 bg-[#0b1222]/95 p-3 shadow-xl sm:p-5">
                  {/* Active Hints Revealed Strip */}
                  {myPlayer.hints.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {myPlayer.hints.map((h, i) => (
                        <span
                          key={`${h.type}-${i}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200"
                        >
                          💡 {h.label}: <strong className="text-white">{h.value}</strong>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Word Grid */}
                  <div className="mx-auto flex w-full max-w-[360px] flex-col gap-1.5 sm:max-w-[400px] sm:gap-2">
                    {Array.from({ length: maxRows }, (_, idx) => idx).map((rowIdx) => {
                      const submitted = myPlayer.guesses[rowIdx];
                      const isActiveRow =
                        !submitted &&
                        rowIdx === myPlayer.guesses.length &&
                        gs.phase === "playing" &&
                        !myPlayer.solved &&
                        !myPlayer.eliminated;
                      const draftChars = isActiveRow ? splitChars(draft) : [];
                      const rowWon = submitted?.tiles.every((t) => t === "correct");

                      return (
                        <div
                          key={`grid-row-${rowIdx}`}
                          className={`grid gap-1.5 sm:gap-2 ${
                            isActiveRow && shakeRow ? "animate-feud-shake" : ""
                          }`}
                          style={{ gridTemplateColumns: `repeat(${wordLen}, minmax(0, 1fr))` }}
                        >
                          {Array.from({ length: wordLen }, (_, idx) => idx).map((colIdx) => {
                            if (submitted) {
                              const ch = splitChars(submitted.word)[colIdx] ?? "";
                              const status = submitted.tiles[colIdx] ?? "absent";
                              return (
                                <div
                                  key={`tile-${rowIdx}-${colIdx}`}
                                  style={{ animationDelay: `${colIdx * 75}ms` }}
                                  className={`flex aspect-square items-center justify-center rounded-xl border-2 text-xl font-black uppercase sm:text-2xl ${tileClass(
                                    status,
                                  )} ${rowWon ? "animate-wb-bounce" : "animate-wb-flip"}`}
                                >
                                  {ch}
                                </div>
                              );
                            }

                            const typed = draftChars[colIdx] ?? "";
                            const hintGhost = isActiveRow ? hintedPositions.get(colIdx) : undefined;
                            return (
                              <div
                                key={`tile-${rowIdx}-${colIdx}`}
                                className={`flex aspect-square items-center justify-center rounded-xl border-2 text-xl font-black uppercase transition sm:text-2xl ${
                                  typed
                                    ? "animate-wb-pop border-cyan-400 bg-slate-800/95 text-white shadow-[0_0_10px_rgba(34,211,238,0.28)]"
                                    : isActiveRow
                                      ? "border-slate-600 bg-slate-900/90 text-slate-500"
                                      : "border-slate-800/90 bg-slate-950/60 text-slate-700"
                                }`}
                              >
                                {typed ||
                                  (hintGhost ? (
                                    <span className="text-amber-400/50">{hintGhost}</span>
                                  ) : (
                                    ""
                                  ))}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {/* 6-Hint Bar (Only while actively guessing) */}
                  {gs.phase === "playing" && !myPlayer.solved && !myPlayer.eliminated && (
                    <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/60 p-2.5">
                      <div className="mb-2 flex items-center justify-between text-[11px]">
                        <span className="font-black uppercase tracking-wide text-amber-300">
                          💡 Tactical Hints (-10 pts)
                        </span>
                        <span className="font-bold text-slate-400">
                          {freeHintsLeft > 0
                            ? `${freeHintsLeft} free left`
                            : `Extra clue: $${(COIN_HINT_COST_MINOR / 100).toFixed(2)} coins`}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                        {ALL_HINTS.map((h) => {
                          const alreadyUsed =
                            h.type !== "random_letter" && usedHintTypes.has(h.type);
                          return (
                            <button
                              key={h.type}
                              type="button"
                              disabled={alreadyUsed || busyAction !== null}
                              onClick={() => void handleUseHint(h.type)}
                              className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 text-[10px] font-bold transition ${
                                alreadyUsed
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 opacity-60"
                                  : freeHintsLeft > 0
                                    ? "border-amber-400/35 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20"
                                    : "border-cyan-400/35 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/20"
                              }`}
                              title={h.label}
                            >
                              <span className="text-sm">{h.icon}</span>
                              <span>{h.short}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Multi-Language On-Screen Keyboard */}
                  {gs.phase === "playing" && (
                    <div className="mt-3 space-y-1.5 select-none">
                      {langConfig.keyboardRows.map((row, rowIndex) => (
                        <div key={`kb-${row.join("")}`} className="flex justify-center gap-1">
                          {rowIndex === langConfig.keyboardRows.length - 1 && (
                            <button
                              type="button"
                              disabled={!canTypeNow}
                              onClick={() => handleVirtualKey("ENTER")}
                              className="flex h-11 min-w-[48px] items-center justify-center rounded-lg bg-gradient-to-r from-emerald-400 to-cyan-400 px-2 text-[11px] font-black text-slate-950 shadow active:scale-95 disabled:opacity-40 sm:h-12 sm:min-w-[64px] sm:text-xs"
                            >
                              ENTER
                            </button>
                          )}
                          {row.map((letter) => {
                            const st = keyStates.get(letter);
                            const cls =
                              st === "correct"
                                ? "bg-emerald-500 text-slate-950 border-emerald-300"
                                : st === "present"
                                  ? "bg-amber-400 text-slate-950 border-amber-300"
                                  : st === "absent"
                                    ? "bg-slate-800/80 text-slate-500 border-slate-700/70"
                                    : "bg-slate-700/85 text-white border-slate-600/80 hover:bg-slate-600";
                            return (
                              <button
                                key={letter}
                                type="button"
                                disabled={!canTypeNow}
                                onClick={() => handleVirtualKey(letter)}
                                className={`flex h-11 flex-1 max-w-[40px] items-center justify-center rounded-lg border text-sm font-black transition active:scale-95 disabled:opacity-50 sm:h-12 sm:text-base ${cls}`}
                              >
                                {letter}
                              </button>
                            );
                          })}
                          {rowIndex === langConfig.keyboardRows.length - 1 && (
                            <button
                              type="button"
                              disabled={!canTypeNow}
                              onClick={() => handleVirtualKey("BACKSPACE")}
                              className="flex h-11 min-w-[42px] items-center justify-center rounded-lg border border-rose-400/40 bg-rose-500/20 px-2 text-sm font-black text-rose-200 active:scale-95 disabled:opacity-40 sm:h-12 sm:min-w-[54px]"
                            >
                              ⌫
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Spectator View: Show All Players' Live Grids Side-by-Side */
                <div className="rounded-2xl border border-purple-400/35 bg-[#0d1424]/95 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-black uppercase tracking-wider text-purple-200">
                      👁️ Spectator Live Broadcast ({gs.players.length} Players)
                    </h3>
                    <span className="text-xs text-slate-400">
                      Live color tiles — words reveal at round end
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {gs.players.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl border border-white/10 bg-slate-950/75 p-3"
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-black text-white">
                            {p.isBot ? "🤖 " : ""}
                            {p.username}
                          </span>
                          <span className="font-mono text-xs font-black text-emerald-300">
                            {p.totalScore + (gs.phase === "playing" ? p.roundScore : 0)} pts
                          </span>
                        </div>
                        <div className="space-y-1">
                          {Array.from({ length: maxRows }, (_, idx) => idx).map((rIdx) => {
                            const g = p.guesses[rIdx];
                            return (
                              <div
                                key={`spec-${p.id}-r-${rIdx}`}
                                className="grid gap-1"
                                style={{
                                  gridTemplateColumns: `repeat(${wordLen}, minmax(0, 1fr))`,
                                }}
                              >
                                {Array.from({ length: wordLen }, (_, idx) => idx).map((cIdx) => (
                                  <div
                                    key={`spec-${p.id}-${rIdx}-${cIdx}`}
                                    className={`flex h-6 items-center justify-center rounded text-[11px] font-black ${
                                      g ? tileClass(g.tiles[cIdx] ?? "absent") : "bg-slate-800/80"
                                    }`}
                                  >
                                    {g?.word ? splitChars(g.word)[cIdx] : ""}
                                  </div>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Live Opponents Strip + Emoji Bar + Chat */}
            <div className="space-y-3">
              {/* Live Opponents Mini-Boards */}
              {otherPlayers.length > 0 && myPlayer && (
                <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-3 sm:p-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="text-xs font-black uppercase tracking-wider text-cyan-200">
                      ⚔️ Live Opponents ({otherPlayers.length})
                    </h3>
                    <span className="text-[11px] text-slate-400">Real-time progress</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-2">
                    {otherPlayers.map((op) => (
                      <div
                        key={op.id}
                        className={`rounded-xl border p-2.5 ${
                          op.solved
                            ? "border-emerald-400/50 bg-emerald-500/10"
                            : op.eliminated
                              ? "border-rose-500/40 bg-rose-500/10"
                              : "border-white/10 bg-slate-950/70"
                        }`}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-black text-white">
                            {op.isBot ? "🤖 " : ""}
                            {op.username}
                          </span>
                          <span className="font-mono text-[11px] font-bold text-amber-300">
                            {op.totalScore + (gs.phase === "playing" ? op.roundScore : 0)}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {Array.from({ length: Math.min(maxRows, 6) }, (_, idx) => idx).map(
                            (rIdx) => {
                              const g = op.guesses[rIdx];
                              return (
                                <div
                                  key={`op-${op.id}-r-${rIdx}`}
                                  className="grid gap-1"
                                  style={{
                                    gridTemplateColumns: `repeat(${wordLen}, minmax(0, 1fr))`,
                                  }}
                                >
                                  {Array.from({ length: wordLen }, (_, idx) => idx).map((cIdx) => (
                                    <div
                                      key={`op-${op.id}-${rIdx}-${cIdx}`}
                                      className={`h-2.5 rounded-sm ${
                                        g
                                          ? miniTileClass(g.tiles[cIdx] ?? "absent")
                                          : "bg-slate-800"
                                      }`}
                                    />
                                  ))}
                                </div>
                              );
                            },
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[10px] font-bold">
                          {op.solved ? (
                            <span className="text-emerald-300">
                              ✓ Solved ({formatMs(op.solveTimeMs)})
                            </span>
                          ) : op.eliminated ? (
                            <span className="text-rose-300">💀 Eliminated</span>
                          ) : (
                            <span className="text-slate-400">
                              {op.guesses.length}/{maxRows} tries
                            </span>
                          )}
                          {op.team && (
                            <span className={op.team === "A" ? "text-cyan-300" : "text-amber-300"}>
                              {op.team === "A" ? "Cyan" : "Gold"}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Emoji Reactions Bar */}
              <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-3">
                <div className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Quick Reactions
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={async () => {
                        if (!(await ensureSignedIn())) return;
                        wordBattleAudio.playEmojiPop();
                        void wordBattleApi.react(match.id, emoji).catch(() => {});
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-lg transition hover:scale-110 hover:border-emerald-400/50 active:scale-95"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              {/* Match Chat (Collapsible on mobile, expanded on desktop) */}
              <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-3">
                <button
                  type="button"
                  onClick={() => setShowChatMobile((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-black uppercase tracking-wider text-slate-200 lg:hidden"
                >
                  <span>💬 Room Chat</span>
                  <span>{showChatMobile ? "▲ Hide" : "▼ Open"}</span>
                </button>
                <div className={`${showChatMobile ? "mt-3 block" : "hidden"} lg:block`}>
                  <MatchChat
                    game="word-battle"
                    matchId={match.id}
                    opponentUsername={`Room ${match.roomCode}`}
                    opponentOnline
                    accent="amber"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Render: Main Word Battle Hub (Play / Live / Leaderboard / Profile) ───
  const profile = overview?.profile ?? null;
  const xpProgressPct = profile?.rank.nextXp
    ? Math.min(
        100,
        Math.round(
          ((profile.xp - profile.rank.minXp) / (profile.rank.nextXp - profile.rank.minXp)) * 100,
        ),
      )
    : 100;

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 pb-12 pt-2 sm:px-4">
      <GameNavigatorBar mode="pvp" currentSlug="word-battle" />

      {/* Hero Header Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-emerald-400/35 bg-gradient-to-br from-[#062426] via-[#0d172b] to-[#131129] p-5 shadow-2xl sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-14 left-12 h-44 w-44 rounded-full bg-cyan-400/15 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-emerald-200">
              ⚔️ 2–8 Players • 4 Languages • 8 Modes
            </div>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">
              Word Battle{" "}
              <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-amber-300 bg-clip-text text-transparent">
                Arena
              </span>
            </h1>
            <p className="mt-1 max-w-xl text-xs text-slate-300 sm:text-sm">
              Crack the secret word faster than your rivals! Play Classic, 30s Speed Round, Team
              Battle, Survival, Sudden Death, or today&apos;s global Daily Challenge in English,
              Georgian, Russian &amp; Spanish.
            </p>
          </div>

          {/* Player Rank & XP Mini-Card */}
          {profile && (
            <div className="min-w-[230px] rounded-2xl border border-white/15 bg-slate-950/75 p-3.5 backdrop-blur">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{profile.rank.icon}</span>
                  <div>
                    <div className="text-xs font-black text-white">{profile.rank.name}</div>
                    <div className="text-[11px] font-bold text-emerald-300">
                      ELO {profile.elo} • {profile.xp} XP
                    </div>
                  </div>
                </div>
                {profile.winStreak > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-black text-amber-300">
                    🔥 {profile.winStreak}
                  </span>
                )}
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                  style={{ width: `${xpProgressPct}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[10px] font-bold text-slate-400">
                <span>
                  {profile.wins}W – {profile.losses}L
                </span>
                <span>
                  {profile.rank.nextXp ? `Next rank: ${profile.rank.nextXp} XP` : "MAX RANK"}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Hub Navigation Tabs */}
        <div className="relative mt-5 flex flex-wrap gap-2">
          {(
            [
              { id: "play", label: "⚔️ Play & Create" },
              {
                id: "live",
                label: `👁️ Live & Open (${(overview?.openRooms.length ?? 0) + (overview?.liveRooms.length ?? 0)})`,
              },
              { id: "leaderboard", label: "🏆 Leaderboard" },
              { id: "profile", label: "🎖️ Profile & History" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setHubTab(tab.id)}
              className={`rounded-xl px-4 py-2 text-xs font-black transition sm:text-sm ${
                hubTab === tab.id
                  ? "bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 shadow-lg"
                  : "border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="py-12 text-center text-sm font-bold text-slate-300">Loading room…</div>
      )}

      {/* ── TAB 1: PLAY & CREATE ─────────────────────────────────────────── */}
      {!loading && hubTab === "play" && (
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          {/* Left: Mode Selector & Custom Room Builder */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
            {/* Language Picker */}
            <div>
              <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
                1. Choose Language
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ALL_LANGS.map((code) => {
                  const cfg = LANGUAGE_CONFIGS[code];
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLanguage(code)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-black transition ${
                        language === code
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "border-white/10 bg-slate-900/70 text-slate-300 hover:border-white/25"
                      }`}
                    >
                      <span className="text-base">{cfg.flag}</span>
                      <span>{cfg.nativeName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 8 Game Modes Grid */}
            <div>
              <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
                2. Choose Game Mode
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ALL_MODES.map((m) => {
                  const info = MODE_DESCRIPTIONS[m];
                  const active = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setMode(m);
                        if (m === "speed") setRoundDurationSec(30);
                        else if (roundDurationSec === 30) setRoundDurationSec(120);
                        if (m === "sudden_death") setMaxAttempts(1);
                        else if (maxAttempts === 1) setMaxAttempts(6);
                        if (m === "hint_battle") setHintsPerPlayer(4);
                      }}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        active
                          ? "border-cyan-400 bg-cyan-500/20 text-white shadow-[0_0_12px_rgba(34,211,238,0.25)]"
                          : "border-white/10 bg-slate-900/70 text-slate-300 hover:border-white/25"
                      }`}
                    >
                      <div className="text-base">{info.icon}</div>
                      <div className="mt-0.5 text-xs font-black">{info.name}</div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-300">
                {MODE_DESCRIPTIONS[mode].icon} <strong>{MODE_DESCRIPTIONS[mode].name}:</strong>{" "}
                {MODE_DESCRIPTIONS[mode].short}
              </p>
            </div>

            {/* Difficulty + Category + AI Opponents */}
            {mode !== "daily" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 block text-[11px] font-black uppercase text-slate-400">
                    Difficulty
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {ALL_DIFFICULTIES.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDifficulty(d.id)}
                        className={`rounded-lg border py-1.5 text-[11px] font-bold ${
                          difficulty === d.id
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-white/10 bg-slate-900 text-slate-400"
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="wb-category"
                    className="mb-1 block text-[11px] font-black uppercase text-slate-400"
                  >
                    Word Category
                  </label>
                  <select
                    id="wb-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as WordBattleCategory)}
                    className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                  >
                    {ALL_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* AI Opponents & Custom Settings Toggle */}
            {mode !== "daily" && (
              <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-white">
                    🤖 AI Bots: {botCount} ({botDifficulty})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="text-xs font-bold text-cyan-300 hover:underline"
                  >
                    {showAdvanced
                      ? "Hide Custom Settings ▲"
                      : "Custom Word Length / Timer / Rules ▼"}
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400">Bots:</span>
                    {[0, 1, 2, 3, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setBotCount(n)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-black ${
                          botCount === n
                            ? "bg-emerald-400 text-slate-950"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-400">AI Skill:</span>
                    {(["easy", "medium", "hard"] as const).map((bd) => (
                      <button
                        key={bd}
                        type="button"
                        onClick={() => setBotDifficulty(bd)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-black capitalize ${
                          botDifficulty === bd
                            ? "bg-cyan-400 text-slate-950"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {bd}
                      </button>
                    ))}
                  </div>
                </div>

                {showAdvanced && (
                  <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3 sm:grid-cols-3">
                    <div>
                      <div className="text-[11px] font-bold text-slate-400">
                        Word Length: {wordLength}
                      </div>
                      <div className="mt-1 flex gap-1">
                        {[4, 5, 6, 7].map((len) => (
                          <button
                            key={len}
                            type="button"
                            onClick={() => setWordLength(len)}
                            className={`flex-1 rounded py-1 text-xs font-black ${
                              wordLength === len
                                ? "bg-emerald-400 text-slate-950"
                                : "bg-white/10 text-slate-300"
                            }`}
                          >
                            {len}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="wb-attempts" className="text-[11px] font-bold text-slate-400">
                        Attempts: {mode === "sudden_death" ? 1 : maxAttempts}
                      </label>
                      <input
                        id="wb-attempts"
                        type="range"
                        min={3}
                        max={8}
                        disabled={mode === "sudden_death"}
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(Number(e.target.value))}
                        className="mt-1.5 w-full accent-emerald-400"
                      />
                    </div>

                    <div>
                      <label htmlFor="wb-timer" className="text-[11px] font-bold text-slate-400">
                        Timer: {mode === "speed" ? 30 : roundDurationSec}s
                      </label>
                      <input
                        id="wb-timer"
                        type="range"
                        min={30}
                        max={240}
                        step={15}
                        disabled={mode === "speed"}
                        value={roundDurationSec}
                        onChange={(e) => setRoundDurationSec(Number(e.target.value))}
                        className="mt-1.5 w-full accent-cyan-400"
                      />
                    </div>

                    <div>
                      <label htmlFor="wb-hints" className="text-[11px] font-bold text-slate-400">
                        Hints / Player: {hintsPerPlayer}
                      </label>
                      <input
                        id="wb-hints"
                        type="range"
                        min={0}
                        max={6}
                        value={hintsPerPlayer}
                        onChange={(e) => setHintsPerPlayer(Number(e.target.value))}
                        className="mt-1.5 w-full accent-amber-400"
                      />
                    </div>

                    <div>
                      <label htmlFor="wb-max-p" className="text-[11px] font-bold text-slate-400">
                        Max Players: {maxPlayers}
                      </label>
                      <input
                        id="wb-max-p"
                        type="range"
                        min={2}
                        max={8}
                        value={maxPlayers}
                        onChange={(e) => setMaxPlayers(Number(e.target.value))}
                        className="mt-1.5 w-full accent-emerald-400"
                      />
                    </div>

                    <div>
                      <label htmlFor="wb-rounds" className="text-[11px] font-bold text-slate-400">
                        Rounds: {totalRounds}
                      </label>
                      <input
                        id="wb-rounds"
                        type="range"
                        min={1}
                        max={5}
                        value={totalRounds}
                        onChange={(e) => setTotalRounds(Number(e.target.value))}
                        className="mt-1.5 w-full accent-purple-400"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Primary Launch CTA Buttons */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              {mode === "daily" ? (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleDailyChallenge(language)}
                  className="sm:col-span-3 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 py-3.5 text-sm font-black text-slate-950 shadow-lg hover:brightness-110"
                >
                  📅 Play Today&apos;s Daily Challenge ({langConfig.flag} {langConfig.nativeName})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleCreateCustom(true, false)}
                    className="rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-300 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 sm:text-sm"
                  >
                    ⚡ Instant Play vs AI
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleQuickMatch()}
                    className="rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:brightness-110 sm:text-sm"
                  >
                    🌐 Quick Match
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setIsPublic(false);
                      void handleCreateCustom(false, false);
                    }}
                    className="rounded-2xl border border-amber-400/50 bg-amber-500/15 py-3.5 text-xs font-black uppercase tracking-wider text-amber-200 hover:bg-amber-500/25 sm:text-sm"
                  >
                    🔒 Private Room
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Right Column: Daily Challenge Card + Join by Code + Instant Share Link */}
          <div className="space-y-4">
            {/* Daily Challenge Quick Card */}
            <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#241b09] via-[#131829] to-[#0a1c24] p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                    📅 Daily Challenge
                  </div>
                  <h3 className="text-base font-black text-white">
                    Global Word • {overview?.todayDateKey ?? "Today"}
                  </h3>
                </div>
                <span className="text-2xl">🌍</span>
              </div>
              <p className="mt-1 text-xs text-slate-300">
                Same 5-letter word for every player worldwide! Solve it in all 4 languages for bonus
                XP &amp; the Daily Champion badge.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {ALL_LANGS.map((code) => {
                  const cfg = LANGUAGE_CONFIGS[code];
                  const solvedToday = profile?.dailySolvedToday.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleDailyChallenge(code)}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-black transition ${
                        solvedToday
                          ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                          : "border-amber-400/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25"
                      }`}
                    >
                      <span>
                        {cfg.flag} {cfg.nativeName}
                      </span>
                      <span>{solvedToday ? "✓" : "Play →"}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Join Private Room by 6-Char Code */}
            <form
              onSubmit={handleJoinByCode}
              className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4"
            >
              <div className="text-xs font-black uppercase tracking-wider text-cyan-300">
                🔑 Join Private Room by Code
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Enter 6-char code (e.g. WB7K9P)"
                  maxLength={8}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-950 px-3 py-2.5 font-mono text-base font-black uppercase tracking-widest text-white placeholder:text-xs placeholder:tracking-normal placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={!joinCodeInput.trim() || busyAction !== null}
                  className="rounded-xl bg-cyan-400 px-4 py-2.5 text-xs font-black text-slate-950 disabled:opacity-40"
                >
                  Join
                </button>
              </div>
            </form>

            {/* Instant 1-Click Shareable Play Link Card */}
            <QuickPlayLinkCard
              fixedGame="word-battle"
              variant={mode === "daily" ? "classic" : mode}
              wager={0}
              compact
            />
          </div>
        </div>
      )}

      {/* ── TAB 2: LIVE & OPEN ROOMS (MULTIPLAYER + SPECTATOR MODE) ─────── */}
      {!loading && hubTab === "live" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Open Public Lobbies */}
          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-emerald-300">
                🏟️ Open Multiplayer Lobbies
              </h2>
              <button
                type="button"
                onClick={() => void loadOverview(lbScope)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-white/15"
              >
                ↻ Refresh
              </button>
            </div>
            {overview?.openRooms.length ? (
              <div className="space-y-2">
                {overview.openRooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/75 p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-black text-white">
                        <span>{MODE_DESCRIPTIONS[r.mode]?.icon}</span>
                        <span>{r.hostUsername}&apos;s Room</span>
                        <span className="font-mono text-xs text-amber-300">{r.roomCode}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {LANGUAGE_CONFIGS[r.language]?.flag}{" "}
                        {LANGUAGE_CONFIGS[r.language]?.nativeName} • {r.wordLength}L •{" "}
                        {r.difficulty} • {r.playerCount}/{r.maxPlayers} players
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleJoinRoom(r.id, false)}
                      className="rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-black text-slate-950"
                    >
                      Join Seat
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 py-8 text-center text-xs text-slate-400">
                No open lobbies right now — tap Quick Match on the Play tab to open one!
              </div>
            )}
          </div>

          {/* Live Ongoing Matches — Spectator Mode! */}
          <div className="rounded-2xl border border-purple-400/30 bg-[#0d1424]/95 p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-black uppercase tracking-wider text-purple-300">
              👁️ Spectator Mode — Watch Live Matches
            </h2>
            {overview?.liveRooms.length ? (
              <div className="space-y-2">
                {overview.liveRooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-400/25 bg-slate-950/75 p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-black text-white">
                        <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                        <span>{r.hostUsername}</span>
                        <span className="text-xs text-purple-300">Round {r.roundNumber}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {MODE_DESCRIPTIONS[r.mode]?.name} • {LANGUAGE_CONFIGS[r.language]?.flag} •{" "}
                        {r.playerCount} players • 👁️ {r.spectatorCount} watching
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleJoinRoom(r.id, true)}
                      className="rounded-xl border border-purple-400/60 bg-purple-500/20 px-3.5 py-2 text-xs font-black text-purple-200 hover:bg-purple-500/35"
                    >
                      👁️ Spectate Live
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 py-8 text-center text-xs text-slate-400">
                No public live matches running at this second — start a Public Battle so others can
                spectate!
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 3: LEADERBOARD (GLOBAL / WEEKLY / FRIENDS) ──────────────── */}
      {!loading && hubTab === "leaderboard" && (
        <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-white sm:text-lg">
                🏆 Word Battle Rankings
              </h2>
              <p className="text-xs text-slate-400">
                Climb from Word Novice to Word Legend • Week {overview?.weekKey}
              </p>
            </div>
            <div className="flex gap-1.5">
              {(
                [
                  { id: "global", label: "🌍 Global" },
                  { id: "weekly", label: "📅 Weekly" },
                  { id: "friends", label: "👥 Friends" },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setLbScope(s.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-black ${
                    lbScope === s.id
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/15 bg-white/5 text-slate-300"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {overview?.leaderboard.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Rank</th>
                    <th className="py-2 pr-3">ELO</th>
                    <th className="py-2 pr-3">{lbScope === "weekly" ? "Weekly Pts" : "XP"}</th>
                    <th className="py-2 pr-3">W / L</th>
                    <th className="py-2 pr-3">Best Streak</th>
                    <th className="py-2">Fastest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {overview.leaderboard.map((row, idx) => (
                    <tr
                      key={row.userId}
                      className={row.userId === user?.id ? "bg-emerald-500/10" : ""}
                    >
                      <td className="py-2.5 pr-3 font-mono font-black text-amber-300">
                        {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-white">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              row.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          {row.username}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {row.rank.icon} {row.rank.name}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-black text-cyan-300">{row.elo}</td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-emerald-300">
                        {lbScope === "weekly" ? row.weeklyScore : row.xp}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-300">
                        {row.wins} / {row.losses}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-amber-300">🔥 {row.bestStreak}</td>
                      <td className="py-2.5 font-mono text-slate-300">
                        {formatMs(row.fastestSolveMs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">
              No ranked matches in this view yet — finish your first Word Battle to claim #1!
            </div>
          )}
        </div>
      )}

      {/* ── TAB 4: PROFILE, ACHIEVEMENTS & MATCH HISTORY ────────────────── */}
      {!loading && hubTab === "profile" && (
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          {/* Stats & Achievements */}
          <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
            <h2 className="text-base font-black text-white">🎖️ Player Profile &amp; Achievements</h2>
            {profile ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    { label: "ELO Rating", val: String(profile.elo), color: "text-cyan-300" },
                    { label: "Total XP", val: String(profile.xp), color: "text-emerald-300" },
                    {
                      label: "Wins / Losses",
                      val: `${profile.wins} / ${profile.losses}`,
                      color: "text-white",
                    },
                    {
                      label: "Words Solved",
                      val: String(profile.wordsSolved),
                      color: "text-amber-300",
                    },
                    {
                      label: "Best Streak",
                      val: `🔥 ${profile.bestStreak}`,
                      color: "text-amber-300",
                    },
                    {
                      label: "Survival Best",
                      val: `${profile.bestSurvivalStreak} words`,
                      color: "text-rose-300",
                    },
                    {
                      label: "Fastest Solve",
                      val: formatMs(profile.fastestSolveMs),
                      color: "text-cyan-300",
                    },
                    {
                      label: "1-Shot Solves",
                      val: String(profile.firstAttemptSolves),
                      color: "text-emerald-300",
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl border border-white/10 bg-slate-950/70 p-2.5"
                    >
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {stat.label}
                      </div>
                      <div className={`mt-0.5 font-mono text-sm font-black ${stat.color}`}>
                        {stat.val}
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="mb-2 text-xs font-black uppercase tracking-wider text-amber-300">
                    Achievements ({profile.achievements.length}/{WORD_BATTLE_ACHIEVEMENTS.length})
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {WORD_BATTLE_ACHIEVEMENTS.map((ach) => {
                      const unlocked = profile.achievements.includes(ach.id);
                      return (
                        <div
                          key={ach.id}
                          className={`flex items-start gap-2.5 rounded-xl border p-2.5 ${
                            unlocked
                              ? "border-amber-400/50 bg-amber-500/10"
                              : "border-white/10 bg-slate-950/60 opacity-55"
                          }`}
                        >
                          <span className="text-xl">{ach.icon}</span>
                          <div>
                            <div className="text-xs font-black text-white">
                              {ach.title} {unlocked && <span className="text-emerald-300">✓</span>}
                            </div>
                            <div className="text-[11px] text-slate-400">{ach.description}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                Sign in or start a match to track your XP, Rank &amp; Achievements!
              </div>
            )}
          </div>

          {/* Match History */}
          <div className="rounded-2xl border border-white/10 bg-[#0d1424]/95 p-4 sm:p-6">
            <h2 className="mb-3 text-base font-black text-white">📜 Match History</h2>
            {overview?.matchHistory.length ? (
              <div className="space-y-2">
                {overview.matchHistory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await wordBattleApi.getMatch(item.id);
                        enterMatch(res.match);
                      } catch {
                        // ignore
                      }
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/70 p-3 text-left transition hover:border-cyan-400/40"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs font-black text-white">
                        <span>{MODE_DESCRIPTIONS[item.mode as WordBattleMode]?.icon}</span>
                        <span>{MODE_DESCRIPTIONS[item.mode as WordBattleMode]?.name}</span>
                        <span className="text-[10px] uppercase text-slate-400">
                          {LANGUAGE_CONFIGS[item.language as WordBattleLang]?.flag}{" "}
                          {item.wordLength}L
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {item.secretWords.length > 0
                          ? `Words: ${item.secretWords.join(", ")}`
                          : `Status: ${item.status}`}
                      </div>
                    </div>
                    <div className="text-right">
                      <div
                        className={`text-xs font-black ${
                          item.status !== "finished"
                            ? "text-cyan-300"
                            : item.won
                              ? "text-emerald-300"
                              : "text-rose-300"
                        }`}
                      >
                        {item.status !== "finished" ? "RESUME →" : item.won ? "VICTORY" : "DEFEAT"}
                      </div>
                      <div className="font-mono text-[11px] font-bold text-amber-300">
                        {item.myScore} pts
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-400">
                Your finished and ongoing Word Battles will appear here so you can review past words
                and scores!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
