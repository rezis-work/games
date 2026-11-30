/**
 * Integer minor-unit money utilities (100 minor units = $1.00).
 * Eliminates floating-point drift in wallets, ledgers, and payouts.
 */

export type MinorUnits = number;

export const MINOR_UNITS_PER_MAJOR = 100;

export function assertMinorUnits(value: number, label = "amount"): MinorUnits {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer in minor units (got ${value})`);
  }
  return value;
}

export function toMinorUnits(major: number): MinorUnits {
  if (!Number.isFinite(major) || major < 0) {
    throw new Error(`Invalid major currency amount: ${major}`);
  }
  return Math.round(major * MINOR_UNITS_PER_MAJOR);
}

export function toMajorUnits(minor: MinorUnits): number {
  assertMinorUnits(minor);
  return minor / MINOR_UNITS_PER_MAJOR;
}

export function formatMoney(minor: MinorUnits, symbol = "$"): string {
  const negative = minor < 0;
  const abs = Math.abs(Math.trunc(minor));
  const major = Math.floor(abs / MINOR_UNITS_PER_MAJOR);
  const cents = abs % MINOR_UNITS_PER_MAJOR;
  const formattedMajor = major.toLocaleString("en-US");
  return `${negative ? "-" : ""}${symbol}${formattedMajor}.${cents.toString().padStart(2, "0")}`;
}

/**
 * Safely compute integer payout from integer wager and decimal multiplier.
 * Uses a tiny epsilon (1e-9) before flooring so exact binary-float representations
 * like `100 * 1.15 = 114.99999999999999` resolve to 115 without ever overpaying.
 */
export function calculatePayout(wager: MinorUnits, multiplier: number): MinorUnits {
  assertMinorUnits(wager, "wager");
  if (!Number.isFinite(multiplier) || multiplier < 0) {
    throw new Error(`Invalid payout multiplier: ${multiplier}`);
  }
  if (wager === 0 || multiplier === 0) {
    return 0;
  }
  return Math.floor(wager * multiplier + 1e-9);
}

export function assertValidWager(
  wager: MinorUnits,
  minBet: MinorUnits,
  maxBet: MinorUnits,
): MinorUnits {
  assertMinorUnits(wager, "wager");
  if (wager < minBet || wager > maxBet) {
    throw new Error(
      `Wager ${formatMoney(wager)} out of allowed range [${formatMoney(minBet)}, ${formatMoney(maxBet)}]`,
    );
  }
  return wager;
}
