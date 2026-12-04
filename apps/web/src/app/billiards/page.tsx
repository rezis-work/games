import { BilliardsArena } from "@/components/BilliardsArena";
import { Suspense } from "react";

export const metadata = {
  title: "Billiards & Pool (8-Ball, 9-Ball & Russian Pyramid) | Neon Vault",
  description:
    "Play official WPA 8-Ball Pool, 9-Ball Rotation Pool & Russian Free Pyramid Billiards with realistic physics, spin control, ghost-ball aiming & 3-tier AI bots.",
};

export default function BilliardsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center font-mono text-xs text-emerald-300">
          Loading Championship Billiards Hall...
        </div>
      }
    >
      <BilliardsArena />
    </Suspense>
  );
}
