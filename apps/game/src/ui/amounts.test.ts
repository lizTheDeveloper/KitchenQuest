import { listAmounts } from '@kitchenquest/core/engine';
import { expect, test } from 'vitest';
import { kitchenAmount, kitchenQuantity } from './amounts';

test.each([
  [0.25, 'tsp', '¼'], [0.75, 'tsp', '¾'], [1.5, 'tbsp', '1½'], [0.33, 'cup', '⅓'], [0.5, null, '½'], [2, 'tsp', '2'],
  [0.4, 'tsp', '0.4'], [1.5, 'kg', '1.5'], [0.5, 'g', '0.5'], [0.5, 'cloves', '0.5'],
] as const)('kitchenQuantity: %s %s → %s', (q, unit, want) => {
  expect(kitchenQuantity(q, unit)).toBe(want);
});

test.each([
  [0.5, 'cup', '½ cup'], [1.5, 'cups', '1½ cups'], [2, 'cups', '2 cups'], [0.25, 'tsp', '¼ tsp'], [0.001, 'g', '0.001 g'],
  [100, 'g', '100 g'], [3, null, '3'], [null, 'a handful', 'a handful'],
] as const)('kitchenAmount: core’s %s %s → %s', (quantity, unit, want) => {
  expect(listAmounts([{ quantity, unit, servingsFactor: 1 }]).map(kitchenAmount)).toEqual([want]);
});
