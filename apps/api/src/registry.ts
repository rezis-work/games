import { baccaratGameLogic } from "@casino/game-baccarat/logic";
import { blackjackGameLogic } from "@casino/game-blackjack/logic";
import { coinFlipGameLogic } from "@casino/game-coin-flip/logic";
import { crashGameLogic } from "@casino/game-crash/logic";
import { diceGameLogic } from "@casino/game-dice/logic";
import { dragonTigerGameLogic } from "@casino/game-dragon-tiger/logic";
import { dragonTowerGameLogic } from "@casino/game-dragon-tower/logic";
import { gemCascadeGameLogic } from "@casino/game-gem-cascade/logic";
import { hiloGameLogic } from "@casino/game-hilo/logic";
import { kenoGameLogic } from "@casino/game-keno/logic";
import { limboGameLogic } from "@casino/game-limbo/logic";
import { minesGameLogic } from "@casino/game-mines/logic";
import { plinkoGameLogic } from "@casino/game-plinko/logic";
import { rouletteGameLogic } from "@casino/game-roulette/logic";
import { scratchCardGameLogic } from "@casino/game-scratch-card/logic";
import { type AnyGameLogic, GameRegistry } from "@casino/game-sdk";
import { sicBoGameLogic } from "@casino/game-sic-bo/logic";
import { slideGameLogic } from "@casino/game-slide/logic";
import { slotsGameLogic } from "@casino/game-slots/logic";
import { triple777GameLogic } from "@casino/game-triple-777/logic";
import { videoPokerGameLogic } from "@casino/game-video-poker/logic";
import { wheelGameLogic } from "@casino/game-wheel/logic";

export function createCasinoGameRegistry(): GameRegistry {
  const registry = new GameRegistry();
  registry
    .register(diceGameLogic as AnyGameLogic)
    .register(minesGameLogic as AnyGameLogic)
    .register(crashGameLogic as AnyGameLogic)
    .register(plinkoGameLogic as AnyGameLogic)
    .register(wheelGameLogic as AnyGameLogic)
    .register(slotsGameLogic as AnyGameLogic)
    .register(kenoGameLogic as AnyGameLogic)
    .register(rouletteGameLogic as AnyGameLogic)
    .register(blackjackGameLogic as AnyGameLogic)
    .register(videoPokerGameLogic as AnyGameLogic)
    .register(dragonTowerGameLogic as AnyGameLogic)
    .register(coinFlipGameLogic as AnyGameLogic)
    .register(limboGameLogic as AnyGameLogic)
    .register(slideGameLogic as AnyGameLogic)
    .register(scratchCardGameLogic as AnyGameLogic)
    .register(baccaratGameLogic as AnyGameLogic)
    .register(hiloGameLogic as AnyGameLogic)
    .register(sicBoGameLogic as AnyGameLogic)
    .register(dragonTigerGameLogic as AnyGameLogic)
    .register(gemCascadeGameLogic as AnyGameLogic)
    .register(triple777GameLogic as AnyGameLogic);
  return registry;
}
