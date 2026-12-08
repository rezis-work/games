import { WordBattleArena } from "@/components/WordBattleArena";
import { Suspense } from "react";

export default function WordBattlePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm font-bold text-slate-400">
          Loading Word Battle Arena…
        </div>
      }
    >
      <WordBattleArena />
    </Suspense>
  );
}
