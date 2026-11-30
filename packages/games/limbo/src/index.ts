export {
  LIMBO_HOUSE_EDGE,
  LIMBO_MAX_TARGET,
  LIMBO_MIN_TARGET,
  type LimboConfig,
  type LimboOutcome,
  calculateLimboWinChance,
  limboGameLogic,
  resolveLimboRound,
  validateLimboConfig,
} from "./logic.js";
export { LIMBO_MANIFEST } from "./manifest.js";
export { type LimboRendererHandle, mountLimboRenderer } from "./renderer.js";
