import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { achievement, ragOf, scoreOf } from './scoring.ts';

const t = JSON.parse(readFileSync(new URL('../../../../tests/scoring-cases.json', import.meta.url), 'utf8'));
for (const c of t.cases)
  test(c.name, () => {
    const a = achievement(c.dir, c.actual, c.target, c.low, c.high, t.rules);
    assert.deepEqual([a, ragOf(a, t.rules), scoreOf(a, t.rules)], [c.ach, c.rag, c.score]);
  });
