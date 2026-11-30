"use client";

import { ApiCasinoTransport, type AuthUser, casinoApi } from "@/lib/apiTransport";
import type { MinorUnits } from "@casino/game-sdk";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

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
  refreshUser: () => Promise<void>;
  loginAsGuest: () => Promise<void>;
  logout: () => Promise<void>;
  claimFaucet: () => Promise<void>;
  setBalance: (balance: MinorUnits) => void;
  setSession: (user: AuthUser, balance: MinorUnits) => void;
}

const CasinoContext = createContext<CasinoContextValue | null>(null);

export function CasinoProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [balance, setBalance] = useState<MinorUnits>(0);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [muted, setMuted] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [faucetMessage, setFaucetMessage] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const data = await casinoApi.getMe();
      setUser(data.user);
      setBalance(data.balance);
    } catch {
      setUser(null);
      setBalance(0);
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const setSession = useCallback((nextUser: AuthUser, nextBalance: MinorUnits) => {
    setUser(nextUser);
    setBalance(nextBalance);
    setAuthModalOpen(false);
  }, []);

  const loginAsGuest = useCallback(async () => {
    const data = await casinoApi.loginGuest();
    setSession(data.user, data.balance);
  }, [setSession]);

  const logout = useCallback(async () => {
    await casinoApi.logout();
    setUser(null);
    setBalance(0);
  }, []);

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
  }, [user, loginAsGuest]);

  const transport = useMemo(
    () =>
      new ApiCasinoTransport({
        onBalanceChange: (next) => setBalance(next),
        onUnauthorized: () => setAuthModalOpen(true),
      }),
    [],
  );

  const toggleMuted = useCallback(() => setMuted((m) => !m), []);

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
    refreshUser,
    loginAsGuest,
    logout,
    claimFaucet,
    setBalance,
    setSession,
  };

  return <CasinoContext.Provider value={value}>{children}</CasinoContext.Provider>;
}

export function useCasino(): CasinoContextValue {
  const ctx = useContext(CasinoContext);
  if (!ctx) throw new Error("useCasino must be used within CasinoProvider");
  return ctx;
}
