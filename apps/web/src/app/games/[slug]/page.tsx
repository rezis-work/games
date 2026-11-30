import { GameStageClient } from "@/components/GameStageClient";
import { getCatalogGame } from "@/lib/catalog";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const game = getCatalogGame(slug);
  if (!game) {
    return { title: "Game Not Found" };
  }
  return {
    title: game.name,
    description: `${game.tagline} — Play ${game.name} (${(game.rtp * 100).toFixed(2)}% RTP) at Neon Vault Casino.`,
  };
}

export default async function GamePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const game = getCatalogGame(slug);
  if (!game) {
    notFound();
  }
  return <GameStageClient game={game} />;
}
