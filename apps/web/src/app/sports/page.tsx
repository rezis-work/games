import { SportsbookClient } from "@/components/SportsbookClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Football Sportsbook • Neon Vault",
  description:
    "Live Football Bookmaker with real Champions League, Premier League, La Liga, Serie A, Bundesliga & Ligue 1 odds, Express Parlays, and automatic score settlement.",
};

export default function SportsPage() {
  return <SportsbookClient />;
}
