import { crashGameLogic } from "@casino/game-crash";
import { diceGameLogic } from "@casino/game-dice";
import { minesGameLogic } from "@casino/game-mines";
import {
  type AnyGameLogic,
  type FairnessState,
  GameRegistry,
  type RoundOutcome,
  formatMoney,
} from "@casino/game-sdk";
import { verifyServerSeed } from "@casino/rng";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type DemoSceneHandle, mountDemoScene } from "./demoScene.js";
import { CrashPanel } from "./games/CrashPanel.js";
import { DicePanel } from "./games/DicePanel.js";
import { MinesPanel } from "./games/MinesPanel.js";
import { MockCasinoTransport } from "./mockTransport.js";

type ActiveTab = "showcase" | "dice" | "mines" | "crash";

const PLAYABLE_GAMES: Array<{ slug: ActiveTab; name: string; rtp: string; badge: string }> = [
  { slug: "dice", name: "1. Dice", rtp: "99.0%", badge: "LIVE" },
  { slug: "mines", name: "2. Mines", rtp: "99.0%", badge: "LIVE" },
  { slug: "crash", name: "3. Crash", rtp: "99.0%", badge: "LIVE" },
];

const UPCOMING_GAMES = [
  { slug: "plinko", name: "4. Plinko", phase: "Phase 2" },
  { slug: "wheel", name: "5. Wheel", phase: "Phase 2" },
  { slug: "slots", name: "6. 5×3 Video Slot", phase: "Phase 3" },
  { slug: "keno", name: "7. Keno", phase: "Phase 3" },
  { slug: "roulette", name: "8. European Roulette", phase: "Phase 4" },
  { slug: "blackjack", name: "9. Blackjack", phase: "Phase 4" },
  { slug: "video-poker", name: "10. Video Poker", phase: "Phase 4" },
] as const;

function ShowcaseView({ muted }: { muted: boolean }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DemoSceneHandle | null>(null);
  const mutedRef = useRef(muted);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountDemoScene(host, controller.signal).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      sceneRef.current = handle;
      handle.setMuted(mutedRef.current);
    });

    return () => {
      controller.abort();
      sceneRef.current?.destroy();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
    sceneRef.current?.setMuted(muted);
  }, [muted]);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[440px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-800/80 bg-[#0f172a] p-4">
        <span className="mr-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Engine FX Triggers:
        </span>
        <button
          type="button"
          onClick={() => sceneRef.current?.triggerCardDeal()}
          className="cursor-pointer rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
        >
          Deal Cards
        </button>
        <button
          type="button"
          onClick={() => sceneRef.current?.triggerGemStep()}
          className="cursor-pointer rounded-lg bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/40 hover:bg-cyan-500/30"
        >
          Gem Chime + Spark
        </button>
        <button
          type="button"
          onClick={() => sceneRef.current?.triggerWinCelebration()}
          className="cursor-pointer rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/30"
        >
          Big Win Coin Shower
        </button>
        <button
          type="button"
          onClick={() => sceneRef.current?.triggerBoom()}
          className="cursor-pointer rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
        >
          Mine Explosion
        </button>
      </div>
    </div>
  );
}

export function App() {
  const registry = useMemo(() => {
    const r = new GameRegistry();
    r.register(diceGameLogic as AnyGameLogic);
    r.register(minesGameLogic as AnyGameLogic);
    r.register(crashGameLogic as AnyGameLogic);
    return r;
  }, []);

  const transport = useMemo(() => new MockCasinoTransport(registry), [registry]);

  const [activeTab, setActiveTab] = useState<ActiveTab>("dice");
  const [balance, setBalance] = useState<number>(100_000);
  const [muted, setMuted] = useState<boolean>(false);
  const [fairness, setFairness] = useState<FairnessState | null>(null);
  const [clientSeedInput, setClientSeedInput] = useState<string>("player-sandbox-seed");
  const [recentBets, setRecentBets] = useState<RoundOutcome[]>([]);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [revealedSeed, setRevealedSeed] = useState<{
    serverSeed: string;
    hash: string;
    verified: boolean;
  } | null>(null);

  const refreshMeta = useCallback(async () => {
    const [bal, fair] = await Promise.all([transport.getBalance(), transport.getFairnessState()]);
    setBalance(bal);
    setFairness(fair);
  }, [transport]);

  useEffect(() => {
    void refreshMeta().then(() => {
      void transport.getFairnessState().then((f) => setClientSeedInput(f.clientSeed));
    });
  }, [refreshMeta, transport]);

  const handleRoundEvent = useCallback(
    (round: RoundOutcome) => {
      void refreshMeta();
      if (round.status !== "active") {
        setRecentBets((prev) => [round, ...prev].slice(0, 8));
      }
    },
    [refreshMeta],
  );

  const handleFaucet = async () => {
    const next = await transport.refillFaucet();
    setBalance(next);
  };

  const handleApplyClientSeed = async () => {
    setSeedError(null);
    try {
      const next = await transport.setClientSeed(clientSeedInput);
      setFairness(next);
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : "Invalid client seed");
    }
  };

  const handleRotateSeeds = async () => {
    setSeedError(null);
    try {
      const res = await transport.rotateSeeds();
      setFairness(res.next);
      setRevealedSeed({
        serverSeed: res.previousServerSeed,
        hash: res.previousServerSeedHash,
        verified: verifyServerSeed(res.previousServerSeed, res.previousServerSeedHash),
      });
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : "Cannot rotate seeds");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0f19] text-slate-100">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-800/80 bg-[#0f172a]/90 px-6 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 font-black text-slate-950 shadow-lg shadow-emerald-500/20">
            NV
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-wider text-white">NEON VAULT SANDBOX</h1>
            <p className="text-xs text-slate-400">Phase 1 • Originals: Dice, Mines & Crash</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-1.5">
            <span className="text-xs uppercase tracking-wider text-slate-400">Balance</span>
            <span className="font-mono text-sm font-bold text-emerald-400">
              {formatMoney(balance)}
            </span>
          </div>
          <button
            type="button"
            onClick={handleFaucet}
            className="cursor-pointer rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            +$1,000 Faucet
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
          >
            {muted ? "Sound: Off" : "Sound: On"}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[250px_1fr_320px]">
        {/* Sidebar */}
        <aside className="border-r border-slate-800/80 bg-[#0d1424] p-4">
          <div className="mb-2.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            Playable Games (3/10)
          </div>
          <div className="mb-5 space-y-1.5">
            {PLAYABLE_GAMES.map((g) => (
              <button
                key={g.slug}
                type="button"
                onClick={() => setActiveTab(g.slug)}
                className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                  activeTab === g.slug
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-800 bg-slate-900/60 text-slate-200 hover:border-slate-700 hover:bg-slate-800/70"
                }`}
              >
                <span>{g.name}</span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  {g.rtp}
                </span>
              </button>
            ))}
          </div>

          <div className="mb-2.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">
            Upcoming Games
          </div>
          <ul className="mb-5 space-y-1.5">
            {UPCOMING_GAMES.map((g) => (
              <li
                key={g.slug}
                className="flex items-center justify-between rounded-lg border border-slate-800/60 bg-slate-900/30 px-3 py-2 text-xs text-slate-500"
              >
                <span>{g.name}</span>
                <span className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px]">
                  {g.phase}
                </span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => setActiveTab("showcase")}
            className={`w-full cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
              activeTab === "showcase"
                ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                : "border-slate-800 bg-slate-900/40 text-slate-400 hover:text-slate-200"
            }`}
          >
            Engine FX Showcase
          </button>
        </aside>

        {/* Center Stage */}
        <main className="p-5">
          {activeTab === "dice" && (
            <DicePanel transport={transport} muted={muted} onRoundComplete={handleRoundEvent} />
          )}
          {activeTab === "mines" && (
            <MinesPanel transport={transport} muted={muted} onRoundUpdate={handleRoundEvent} />
          )}
          {activeTab === "crash" && (
            <CrashPanel transport={transport} muted={muted} onRoundComplete={handleRoundEvent} />
          )}
          {activeTab === "showcase" && <ShowcaseView muted={muted} />}
        </main>

        {/* Right Panel: Provably Fair & Recent Bets */}
        <aside className="flex flex-col gap-4 border-l border-slate-800/80 bg-[#0d1424] p-4">
          <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
            Provably Fair RNG
          </div>

          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs">
            <div>
              <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-400">
                Server Seed Hash (SHA-256)
              </div>
              <div className="break-all rounded bg-slate-950 p-2 font-mono text-[10px] text-emerald-300">
                {fairness?.serverSeedHash ?? "..."}
              </div>
            </div>

            <div>
              <label
                htmlFor="client-seed"
                className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400"
              >
                Client Seed
              </label>
              <div className="flex gap-1.5">
                <input
                  id="client-seed"
                  value={clientSeedInput}
                  onChange={(e) => setClientSeedInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleApplyClientSeed}
                  className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Set
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
              <span className="text-slate-400">Nonce</span>
              <span className="font-mono font-bold text-white">{fairness?.nonce ?? 0}</span>
            </div>

            <button
              type="button"
              onClick={handleRotateSeeds}
              className="w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-800 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
            >
              Rotate & Reveal Server Seed
            </button>

            {seedError && <div className="text-[11px] text-rose-400">{seedError}</div>}
          </div>

          {revealedSeed && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-emerald-300">
                  Revealed Seed
                </span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  {revealedSeed.verified ? "VERIFIED ✓" : "MISMATCH ✗"}
                </span>
              </div>
              <div className="mt-1 break-all rounded bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
                {revealedSeed.serverSeed}
              </div>
            </div>
          )}

          <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
            Recent Bets
          </div>
          <div className="space-y-1.5">
            {recentBets.length === 0 ? (
              <div className="rounded-xl border border-slate-800/70 bg-slate-900/40 p-3 text-xs text-slate-500">
                Place a bet to inspect settled rounds & multipliers.
              </div>
            ) : (
              recentBets.map((b) => {
                const won = b.payout > 0;
                return (
                  <div
                    key={b.roundId}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold uppercase text-slate-200">{b.gameSlug}</div>
                      <div className="font-mono text-[10px] text-slate-400">
                        Nonce #{b.proof.nonce} • Bet {formatMoney(b.wager)}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className={won ? "font-bold text-emerald-400" : "text-rose-400"}>
                        {won ? `+${formatMoney(b.payout)}` : `-${formatMoney(b.wager)}`}
                      </div>
                      <div className="text-[10px] text-slate-400">{b.multiplier.toFixed(2)}x</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
