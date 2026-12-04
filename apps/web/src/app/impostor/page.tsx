import { ImpostorArena } from "@/components/ImpostorArena";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Among Us: Sidemen Chaos • Neon Vault",
  description:
    "4–12 Player real-time PixiJS Among Us Sidemen Edition with Sheriff, Jester, Engineer, Detective, Vents, Sabotages, and smart talking NPC Bots.",
};

export default function ImpostorPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-6 py-12 text-center font-mono text-sm text-cyan-300">
          Loading Starship Lobby...
        </div>
      }
    >
      <ImpostorArena />
    </Suspense>
  );
}
