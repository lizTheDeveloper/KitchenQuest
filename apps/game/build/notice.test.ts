import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { VISIT_COUNTS_NOTICE } from '../src/count/notice';

test('the draft terms say exactly what Settings says', () => {
  const doc = readFileSync(new URL('../../../docs/compliance/terms-visit-counts.md', import.meta.url), 'utf8');
  const text = /<!-- notice:start -->\n\n([\s\S]+?)\n\n<!-- notice:end -->/.exec(doc)?.[1];
  expect(text?.split('\n\n')).toEqual([...VISIT_COUNTS_NOTICE]);
});
