import { DominoArena } from "@/components/DominoArena";
import { Suspense } from "react";

export default function DominoPage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 text-center text-sm text-slate-400">Loading Dominoes Arena...</div>
      }
    >
      <DominoArena />
    </Suspense>
  );
}
