import { BuraArena } from "@/components/BuraArena";
import { Suspense } from "react";

export default function BuraPage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 text-center text-sm text-slate-400">Loading 3-Card Bura Arena...</div>
      }
    >
      <BuraArena />
    </Suspense>
  );
}
