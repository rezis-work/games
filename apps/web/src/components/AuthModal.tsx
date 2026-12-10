"use client";

import { casinoApi } from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { type FormEvent, useState } from "react";
import { NeonVaultMark } from "./BrandLogo";
import { useCasino } from "./CasinoProvider";
import { GlassSegmentedTabs, TweakButton } from "./TweakUi";

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, setSession, loginAsGuest } = useCasino();
  const { t } = useI18n();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") {
        const res = await casinoApi.login({ identifier, password });
        setSession(res.user, res.balance, res.token ?? null);
      } else {
        const res = await casinoApi.register({ username, email, password });
        setSession(res.user, res.balance, res.token ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    setError(null);
    setBusy(true);
    try {
      await loginAsGuest();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Guest login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] backdrop-blur-sm">
      <div className="animate-tk-menu w-full max-w-md rounded-2xl border border-white/15 bg-[#0d1527]/95 p-6 shadow-2xl shadow-black/75 backdrop-blur-xl">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <NeonVaultMark className="h-10 w-10 shrink-0 drop-shadow-[0_0_12px_rgba(16,185,129,0.4)]" />
            <div>
              <h2 className="text-lg font-black text-white">{t.auth.welcomeTitle}</h2>
              <p className="text-xs text-slate-400">{t.auth.welcomeSub}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            className="tk-glass-press cursor-pointer rounded-lg border border-white/10 px-2.5 py-1 text-sm text-slate-400 hover:text-white"
          >
            ✕
          </button>
        </div>

        <TweakButton
          variant="electric"
          status={busy ? "loading" : "idle"}
          loadingLabel={t.auth.pleaseWait}
          onClick={() => void handleGuest()}
          className="mb-5 w-full rounded-xl py-3 text-sm uppercase tracking-wider"
        >
          {t.auth.guestCta}
        </TweakButton>

        <GlassSegmentedTabs
          value={mode}
          onChange={(next) => {
            setMode(next);
            setError(null);
          }}
          className="mb-4 flex w-full [&>button]:flex-1 [&>button]:justify-center"
          options={[
            { id: "login", label: t.auth.signInTab, accent: "emerald" },
            { id: "register", label: t.auth.registerTab, accent: "cyan" },
          ]}
        />

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {mode === "login" ? (
            <div>
              <label htmlFor="auth-id" className="mb-1 block text-xs font-semibold text-slate-300">
                {t.auth.usernameOrEmail}
              </label>
              <input
                id="auth-id"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base text-white outline-none focus:border-emerald-500 sm:text-sm"
                placeholder="player_one"
              />
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="auth-user"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  {t.auth.username}
                </label>
                <input
                  id="auth-user"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base text-white outline-none focus:border-emerald-500 sm:text-sm"
                  placeholder="high_roller"
                />
              </div>
              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  {t.auth.email}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base text-white outline-none focus:border-emerald-500 sm:text-sm"
                  placeholder="you@example.com"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-pass" className="mb-1 block text-xs font-semibold text-slate-300">
              {t.auth.password}
            </label>
            <input
              id="auth-pass"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base text-white outline-none focus:border-emerald-500 sm:text-sm"
              placeholder="••••••"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <TweakButton
            type="submit"
            variant="spark"
            status={busy ? "loading" : "idle"}
            loadingLabel={t.auth.pleaseWait}
            className="w-full rounded-xl py-2.5 text-sm"
          >
            {mode === "login" ? t.auth.signInTab : t.auth.createAccountBonus}
          </TweakButton>
        </form>
      </div>
    </div>
  );
}
