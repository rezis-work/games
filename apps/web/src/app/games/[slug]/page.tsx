import { GameStageClient } from "@/components/GameStageClient";
import { getCatalogGame } from "@/lib/catalog";
import { notFound } from "next/navigation";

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
