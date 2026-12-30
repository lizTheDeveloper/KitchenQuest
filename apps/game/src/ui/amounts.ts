import { unitOf, type Amount } from '@kitchenquest/core/engine';

const FRACTIONS: readonly [number, string][] = [[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']];

/**
 * A quantity as a cook reads it off a measuring spoon: "¼", "1½", in spoons, cups and counts. Weights and anything
 * that isn't a common kitchen fraction stay decimal ("1.5 kg", "0.4").
 */
export function kitchenQuantity(quantity: number, unit: string | null): string {
  const family = unit === null ? 'count' : unitOf(unit)?.family;
  if (family === 'count' || family === 'tsp' || family === 'cup') {
    const whole = Math.floor(quantity);
    const hit = FRACTIONS.find(([v]) => Math.abs(quantity - whole - v) < 0.006);
    if (hit !== undefined) return `${whole === 0 ? '' : String(whole)}${hit[1]}`;
  }
  return String(Math.round(quantity * 100) / 100);
}

/** One of core's list amounts with its number written that way: "0.5 cups" → "½ cup", "0.25 tsp" → "¼ tsp". */
export function kitchenAmount({ quantity, unit, text }: Amount): string {
  if (quantity === null) return text;
  const q = kitchenQuantity(quantity, unit);
  // Core writes a tiny amount so it is never "0"; its own text stands whenever nothing here reads better.
  if (!/[⅛¼⅓½⅔¾]$/.test(q)) return text;
  return text.replace(/^\d+(?:\.\d+)?/, q).replace(/^([⅛¼⅓½⅔¾]) cups\b/, '$1 cup');
}
