import { FeudArena } from "@/components/FeudArena";
import { Suspense } from "react";

export default function FamilyFeudPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center font-mono text-xs text-amber-300">
          Loading Family Feud Studio...
        </div>
      }
    >
      <FeudArena />
    </Suspense>
  );
}
