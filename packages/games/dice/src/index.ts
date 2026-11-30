export {
  DICE_HOUSE_EDGE,
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  type DiceConfig,
  type DiceDirection,
  type DiceOutcome,
  calculateDiceMultiplier,
  calculateDiceWinChance,
  diceGameLogic,
  resolveDiceRound,
  validateDiceConfig,
} from "./logic.js";
export { DICE_MANIFEST } from "./manifest.js";
export { type DiceRendererHandle, mountDiceRenderer } from "./renderer.js";
