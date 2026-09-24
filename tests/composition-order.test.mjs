import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveCompositionsBefore } from '../src/editor/compositionOrder.ts';

test('composition ordering preserves selection order and never drops compositions', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveCompositionsBefore(ids, ['c'], 'a'), ['c', 'a', 'b', 'd']);
  assert.deepEqual(moveCompositionsBefore(ids, ['a'], 'c'), ['b', 'a', 'c', 'd']);
  assert.deepEqual(moveCompositionsBefore(ids, ['c', 'a'], null), ['b', 'd', 'a', 'c']);
  assert.deepEqual(moveCompositionsBefore(ids, ['b', 'c'], 'c'), ids);
  assert.deepEqual(moveCompositionsBefore(ids, ['a'], 'missing'), ids);
  assert.deepEqual(moveCompositionsBefore(ids, ['missing'], null), ids);
  assert.deepEqual(ids, ['a', 'b', 'c', 'd']);
});
