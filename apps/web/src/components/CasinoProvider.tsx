"use client";

import {
  ApiCasinoTransport,
  ApiError,
  type AuthUser,
  type BackgammonMatchView,
  type BilliardsMatchView,
  type BuraMatchView,
  type CheckersMatchView,
  type ChessMatchView,
  type DominoMatchView,
  type DurakMatchView,
  type FeudMatchView,
  type JokerMatchView,
  type MatchChatMessage,
  type PlayLinkGame,
  type WordBattleMatchView,
  backgammonApi,
  buraApi,
  casinoApi,
  chessApi,
  dominoApi,
  durakApi,
  friendsApi,
  jokerApi,
} from "@/lib/apiTransport";
import type {
  BackgammonBoardState,
  BackgammonColor,
  BackgammonMove,
} from "@casino/game-backgammon/logic";
import type { PublicImpostorState } from "@casino/game-impostor/logic";
import type { MinorUnits } from "@casino/game-sdk";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type RealtimeEvent =
  | { readonly type: "bg:invite"; readonly match: BackgammonMatchView }
  | { readonly type: "bg:match"; readonly match: BackgammonMatchView }
  | {
      readonly type: "bg:preview";
      readonly matchId: string;
      readonly baseSeq: number;
      readonly actor: BackgammonColor;
      readonly action: "move" | "undo" | "clear";
      readonly boardState: BackgammonBoardState | null;
      readonly undoneMove?: BackgammonMove | null;
    }
  | { readonly type: "billiards:update"; readonly match: BilliardsMatchView }
  | { readonly type: "bura:invite"; readonly match: BuraMatchView }
  | { readonly type: "bura:update"; readonly match: BuraMatchView }
  | { readonly type: "chess:invite"; readonly match: ChessMatchView }
  | { readonly type: "chess:match"; readonly match: ChessMatchView }
  | { readonly type: "domino:invite"; readonly match: DominoMatchView }
  | { readonly type: "domino:update"; readonly match: DominoMatchView }
  | { readonly type: "durak:invite"; readonly match: DurakMatchView }
  | { readonly type: "durak:update"; readonly match: DurakMatchView }
  | { readonly type: "feud:update"; readonly match: FeudMatchView }
  | { readonly type: "wb:update"; readonly match: WordBattleMatchView }
  | { readonly type: "ck:update"; readonly match: CheckersMatchView }
  | {
      readonly type: "ck:react";
      readonly matchId: string;
      readonly userId: string;
      readonly username: string;
      readonly emoji: string;
      readonly createdAt: number;
    }
  | {
      readonly type: "wb:react";
      readonly matchId: string;
      readonly userId: string;
      readonly username: string;
      readonly emoji: string;
      readonly createdAt: number;
    }
  | { readonly type: "joker:invite"; readonly match: JokerMatchView }
  | { readonly type: "joker:update"; readonly match: JokerMatchView }
  | {
      readonly type: "playlink:joined";
      readonly game: PlayLinkGame;
      readonly matchId: string;
      readonly username: string;
    }
  | { readonly type: "match:chat"; readonly message: MatchChatMessage }
  | {
      readonly type: "friend:request";
      readonly friendshipId: string;
      readonly fromUserId: string;
      readonly fromUsername: string;
    }
  | { readonly type: "friend:updated"; readonly kind?: string; readonly fromUsername?: string }
  | { readonly type: "presence:update"; readonly userId: string; readonly online: boolean }
  | { readonly type: "wallet:update"; readonly balance: MinorUnits }
  | {
      readonly type: "sports:settled";
      readonly betId: string;
      readonly status: "won" | "lost" | "void";
      readonly payout: MinorUnits;
    }
  | {
      readonly type: "sports:prediction";
      readonly predictionId: string;
      readonly eventId: string;
      readonly status: string;
      readonly stage: string;
      readonly progress: number;
      readonly errorMessage?: string | null;
    }
  | {
      readonly type: "sports:ai_improved";
      readonly reviewedCount: number;
      readonly playbookVersion: number;
      readonly matchesReviewed: number;
    }
  | { readonly type: "au:state"; readonly state: PublicImpostorState }
  | { readonly type: "auth:ok"; readonly userId: string; readonly onlineUserIds: string[] };

export type RealtimeListener = (event: RealtimeEvent) => void;

function resolveWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }
  if (typeof window !== "undefined" && window.location.protocol === "https:") {
    return "wss://neon-vault-api.fly.dev/ws";
  }
  return "ws://localhost:4000/ws";
}

interface CasinoContextValue {
  user: AuthUser | null;
  balance: MinorUnits;
  loadingAuth: boolean;
  muted: boolean;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  faucetMessage: string | null;
  transport: ApiCasinoTransport;
  pendingNoticeCount: number;
  pendingBuraCount: number;
  pendingChessCount: number;
  pendingDominoCount: number;
  pendingDurakCount: number;
  pendingJokerCount: number;
  incomingInvite: BackgammonMatchView | null;
  dismissIncomingInvite: () => void;
  incomingBuraInvite: BuraMatchView | null;
  dismissIncomingBuraInvite: () => void;
  incomingChessInvite: ChessMatchView | null;
  dismissIncomingChessInvite: () => void;
  incomingDominoInvite: DominoMatchView | null;
  dismissIncomingDominoInvite: () => void;
  incomingDurakInvite: DurakMatchView | null;
  dismissIncomingDurakInvite: () => void;
  incomingJokerInvite: JokerMatchView | null;
  dismissIncomingJokerInvite: () => void;
  incomingFriendNotice: { friendshipId: string; fromUsername: string } | null;
  dismissIncomingFriendNotice: () => void;
  subscribeRealtime: (listener: RealtimeListener) => () => void;
  sendRealtime: (payload: Record<string, unknown>) => boolean;
  refreshPendingCounts: () => Promise<void>;
  refreshUser: () => Promise<void>;
  loginAsGuest: () => Promise<void>;
  logout: () => Promise<void>;
  claimFaucet: () => Promise<void>;
  setBalance: (balance: MinorUnits) => void;
  commitRoundPayout: (roundId: string) => void;
  flushPendingPayouts: () => void;
  setSession: (user: AuthUser, balance: MinorUnits, token?: string | null) => void;
}

const CasinoContext = createContext<CasinoContextValue | null>(null);

export function CasinoProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [wsToken, setWsToken] = useState<string | null>(null);
  const [balance, setBalanceState] = useState<MinorUnits>(0);
  const serverBalanceRef = useRef<MinorUnits>(0);
  const pendingPayoutsRef = useRef<Map<string, MinorUnits>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);

  const sendRealtime = useCallback((payload: Record<string, unknown>): boolean => {
    const sock = wsRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN) return false;
    try {
      sock.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const syncDisplayedBalance = useCallback(() => {
    let held = 0;
    for (const amt of pendingPayoutsRef.current.values()) {
      held += amt;
    }
    setBalanceState(Math.max(0, serverBalanceRef.current - held));
  }, []);

  const setBalance = useCallback((next: MinorUnits) => {
    pendingPayoutsRef.current.clear();
    serverBalanceRef.current = next;
    setBalanceState(next);
  }, []);

  const commitRoundPayout = useCallback(
    (roundId: string) => {
      if (pendingPayoutsRef.current.delete(roundId)) {
        syncDisplayedBalance();
      }
    },
    [syncDisplayedBalance],
  );

  const flushPendingPayouts = useCallback(() => {
    if (pendingPayoutsRef.current.size > 0) {
      pendingPayoutsRef.current.clear();
      setBalanceState(serverBalanceRef.current);
    }
  }, []);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [muted, setMuted] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [faucetMessage, setFaucetMessage] = useState<string | null>(null);
  const [pendingNoticeCount, setPendingNoticeCount] = useState(0);
  const [pendingBuraCount, setPendingBuraCount] = useState(0);
  const [pendingChessCount, setPendingChessCount] = useState(0);
  const [pendingDominoCount, setPendingDominoCount] = useState(0);
  const [pendingDurakCount, setPendingDurakCount] = useState(0);
  const [pendingJokerCount, setPendingJokerCount] = useState(0);
  const [incomingInvite, setIncomingInvite] = useState<BackgammonMatchView | null>(null);
  const [incomingBuraInvite, setIncomingBuraInvite] = useState<BuraMatchView | null>(null);
  const [incomingChessInvite, setIncomingChessInvite] = useState<ChessMatchView | null>(null);
  const [incomingDominoInvite, setIncomingDominoInvite] = useState<DominoMatchView | null>(null);
  const [incomingDurakInvite, setIncomingDurakInvite] = useState<DurakMatchView | null>(null);
  const [incomingJokerInvite, setIncomingJokerInvite] = useState<JokerMatchView | null>(null);
  const [incomingFriendNotice, setIncomingFriendNotice] = useState<{
    friendshipId: string;
    fromUsername: string;
  } | null>(null);

  const listenersRef = useRef<Set<RealtimeListener>>(new Set());

  const subscribeRealtime = useCallback((listener: RealtimeListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const refreshPendingCounts = useCallback(async () => {
    try {
      const [fr, bg, br, ch, dm, dk, jk] = await Promise.all([
        friendsApi.list(),
        backgammonApi.listMatches(),
        buraApi.listMatches(),
        chessApi.listMatches(),
        dominoApi.listMatches(),
        durakApi.listMatches(),
        jokerApi.listMatches(),
      ]);
      const pendingBg = bg.matches.filter((m) => m.status === "invited" && m.black.id === user?.id);
      const pendingBr = br.matches.filter(
        (m) => m.status === "pending_invite" && m.p2.userId === user?.id,
      );
      const pendingCh = ch.matches.filter((m) => m.status === "invited" && m.black.id === user?.id);
      const pendingDm = dm.matches.filter(
        (m) => m.status === "pending_invite" && m.p2.userId === user?.id,
      );
      const pendingDk = dk.matches.filter(
        (m) => m.status === "pending_invite" && m.p2.userId === user?.id,
      );
      const pendingJk = jk.matches.filter(
        (m) =>
          m.status === "lobby" &&
          m.seats.some((s) => s.type === "invited" && s.userId === user?.id),
      );
      setPendingNoticeCount(fr.incoming.length + pendingBg.length);
      setPendingBuraCount(fr.incoming.length + pendingBr.length);
      setPendingChessCount(fr.incoming.length + pendingCh.length);
      setPendingDominoCount(fr.incoming.length + pendingDm.length);
      setPendingDurakCount(fr.incoming.length + pendingDk.length);
      setPendingJokerCount(fr.incoming.length + pendingJk.length);
    } catch {
      // ignore if signed out
    }
  }, [user?.id]);

  const refreshUser = useCallback(async () => {
    try {
      const data = await casinoApi.getMe();
      setUser(data.user);
      setBalance(data.balance);
      setWsToken(data.wsToken ?? null);
    } catch (err) {
      // Only clear the session on an explicit 401 Unauthorized — never log out on 429 or transient network blips!
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setWsToken(null);
        setBalance(0);
      }
    } finally {
      setLoadingAuth(false);
    }
  }, [setBalance]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (user) {
      void refreshPendingCounts();
    } else {
      setPendingNoticeCount(0);
      setPendingBuraCount(0);
      setPendingChessCount(0);
      setPendingDominoCount(0);
      setPendingDurakCount(0);
      setPendingJokerCount(0);
      setIncomingInvite(null);
      setIncomingBuraInvite(null);
      setIncomingChessInvite(null);
      setIncomingDominoInvite(null);
      setIncomingDurakInvite(null);
      setIncomingJokerInvite(null);
      setIncomingFriendNotice(null);
    }
  }, [user, refreshPendingCounts]);

  // Persistent authenticated WebSocket for instant friend invites, match state & wallet sync
  useEffect(() => {
    if (!user || !wsToken) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByCleanup = false;

    const connect = () => {
      if (closedByCleanup) return;
      try {
        ws = new WebSocket(resolveWsUrl());
        wsRef.current = ws;
        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: "auth", token: wsToken }));
        };
        ws.onmessage = (event) => {
          try {
            const parsed = JSON.parse(String(event.data)) as RealtimeEvent;
            if (!parsed || typeof parsed.type !== "string") return;

            if (parsed.type === "wallet:update") {
              setBalance(parsed.balance);
            } else if (parsed.type === "bg:invite") {
              setIncomingInvite(parsed.match);
              void refreshPendingCounts();
            } else if (parsed.type === "bura:invite") {
              if (parsed.match.p2.userId === user.id) {
                setIncomingBuraInvite(parsed.match);
              }
              void refreshPendingCounts();
            } else if (parsed.type === "chess:invite") {
              if (parsed.match.black.id === user.id) {
                setIncomingChessInvite(parsed.match);
              }
              void refreshPendingCounts();
            } else if (parsed.type === "domino:invite") {
              if (parsed.match.p2.userId === user.id) {
                setIncomingDominoInvite(parsed.match);
              }
              void refreshPendingCounts();
            } else if (parsed.type === "durak:invite") {
              if (parsed.match.p2.userId === user.id) {
                setIncomingDurakInvite(parsed.match);
              }
              void refreshPendingCounts();
            } else if (parsed.type === "joker:invite") {
              if (parsed.match.seats.some((s) => s.type === "invited" && s.userId === user.id)) {
                setIncomingJokerInvite(parsed.match);
              }
              void refreshPendingCounts();
            } else if (parsed.type === "friend:request") {
              setIncomingFriendNotice({
                friendshipId: parsed.friendshipId,
                fromUsername: parsed.fromUsername,
              });
              void refreshPendingCounts();
            } else if (parsed.type === "friend:updated") {
              void refreshPendingCounts();
            } else if (
              (parsed.type === "bg:match" && parsed.match.status !== "playing") ||
              (parsed.type === "bura:update" && parsed.match.status !== "playing") ||
              (parsed.type === "chess:match" && parsed.match.status !== "playing") ||
              (parsed.type === "domino:update" && parsed.match.status !== "playing") ||
              (parsed.type === "durak:update" && parsed.match.status !== "playing") ||
              (parsed.type === "joker:update" && parsed.match.status !== "playing")
            ) {
              void refreshPendingCounts();
            }

            for (const listener of listenersRef.current) {
              listener(parsed);
            }
          } catch {
            // ignore non-JSON frames
          }
        };
        ws.onclose = () => {
          if (!closedByCleanup) {
            reconnectTimer = setTimeout(connect, 2500);
          }
        };
      } catch {
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      }
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current === ws) wsRef.current = null;
      ws?.close();
    };
  }, [user, wsToken, refreshPendingCounts, setBalance]);

  const setSession = useCallback(
    (nextUser: AuthUser, nextBalance: MinorUnits, token?: string | null) => {
      setUser(nextUser);
      setBalance(nextBalance);
      if (token !== undefined) setWsToken(token);
      setAuthModalOpen(false);
    },
    [setBalance],
  );

  const loginAsGuest = useCallback(async () => {
    const data = await casinoApi.loginGuest();
    setSession(data.user, data.balance, data.token ?? null);
  }, [setSession]);

  const logout = useCallback(async () => {
    await casinoApi.logout();
    setUser(null);
    setWsToken(null);
    setBalance(0);
  }, [setBalance]);

  const claimFaucet = useCallback(async () => {
    if (!user) {
      await loginAsGuest();
      return;
    }
    try {
      const res = await casinoApi.faucet();
      setBalance(res.balance);
      setFaucetMessage("+$1,000.00 credited!");
      window.setTimeout(() => setFaucetMessage(null), 2600);
    } catch (err) {
      setFaucetMessage(err instanceof Error ? err.message : "Faucet unavailable");
      window.setTimeout(() => setFaucetMessage(null), 3200);
    }
  }, [user, loginAsGuest, setBalance]);

  const transport = useMemo(
    () =>
      new ApiCasinoTransport({
        onBalanceChange: (next) => setBalance(next),
        onRoundBalance: ({ roundId, status, payout, balance: nextServerBalance }) => {
          serverBalanceRef.current = nextServerBalance;
          if (status !== "active" && payout > 0) {
            // Hold the win payout until the game's spin/drop/flight/reveal animation finishes so
            // the Navbar shows wager deduction on bet and credits the win LIVE at the moment of win!
            pendingPayoutsRef.current.set(roundId, payout);
            syncDisplayedBalance();
          } else {
            pendingPayoutsRef.current.delete(roundId);
            syncDisplayedBalance();
          }
        },
        onUnauthorized: () => setAuthModalOpen(true),
      }),
    [setBalance, syncDisplayedBalance],
  );

  const toggleMuted = useCallback(() => setMuted((m) => !m), []);
  const dismissIncomingInvite = useCallback(() => setIncomingInvite(null), []);
  const dismissIncomingBuraInvite = useCallback(() => setIncomingBuraInvite(null), []);
  const dismissIncomingChessInvite = useCallback(() => setIncomingChessInvite(null), []);
  const dismissIncomingDominoInvite = useCallback(() => setIncomingDominoInvite(null), []);
  const dismissIncomingDurakInvite = useCallback(() => setIncomingDurakInvite(null), []);
  const dismissIncomingJokerInvite = useCallback(() => setIncomingJokerInvite(null), []);
  const dismissIncomingFriendNotice = useCallback(() => setIncomingFriendNotice(null), []);

  const value: CasinoContextValue = {
    user,
    balance,
    loadingAuth,
    muted,
    setMuted,
    toggleMuted,
    authModalOpen,
    setAuthModalOpen,
    faucetMessage,
    transport,
    pendingNoticeCount,
    pendingBuraCount,
    pendingChessCount,
    pendingDominoCount,
    pendingDurakCount,
    pendingJokerCount,
    incomingInvite,
    dismissIncomingInvite,
    incomingBuraInvite,
    dismissIncomingBuraInvite,
    incomingChessInvite,
    dismissIncomingChessInvite,
    incomingDominoInvite,
    dismissIncomingDominoInvite,
    incomingDurakInvite,
    dismissIncomingDurakInvite,
    incomingJokerInvite,
    dismissIncomingJokerInvite,
    incomingFriendNotice,
    dismissIncomingFriendNotice,
    subscribeRealtime,
    sendRealtime,
    refreshPendingCounts,
    refreshUser,
    loginAsGuest,
    logout,
    claimFaucet,
    setBalance,
    commitRoundPayout,
    flushPendingPayouts,
    setSession,
  };

  return <CasinoContext.Provider value={value}>{children}</CasinoContext.Provider>;
}

export function useCasino(): CasinoContextValue {
  const ctx = useContext(CasinoContext);
  if (!ctx) throw new Error("useCasino must be used within CasinoProvider");
  return ctx;
}
