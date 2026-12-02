import { ChessArena } from "@/components/ChessArena";
import { Suspense } from "react";

export const metadata = {
  title: "Chess PvP & NPC Arena — Neon Vault",
  description:
    "Play 8×8 FIDE Chess with drag-and-drop Staunton pieces — challenge friends 1v1 or play Beginner, Professional & Guru NPC bots!",
};

export default function ChessPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-center font-mono text-sm text-slate-400">
          Loading Chess Arena...
        </div>
      }
    >
      <ChessArena />
    </Suspense>
  );
}
