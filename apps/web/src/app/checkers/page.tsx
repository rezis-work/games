import { CheckersArena } from "@/components/CheckersArena";
import { Suspense } from "react";

export default function CheckersPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm font-bold text-slate-400">
          Loading Checkers &amp; Draughts Arena…
        </div>
      }
    >
      <CheckersArena />
    </Suspense>
  );
}
