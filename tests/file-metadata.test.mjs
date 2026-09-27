import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileSize, updated } from '../src/workspace/fileMetadata.ts';

test('file metadata stays readable for small files and recent dates', () => {
  for (const [bytes, label] of [
    [0, '0 B'],
    [512, '512 B'],
    [1500, '1.5 KB'],
    [100000, '100 KB'],
    [1500000, '1.5 MB'],
    [2000000000, '2 GB'],
  ]) {
    assert.equal(fileSize(bytes), label);
  }
  const now = new Date(2026, 8, 26, 1, 30).getTime();
  for (const [age, label] of [
    [0, 'Just now'],
    [60_000, '1 min ago'],
    [3_600_000, '1 h ago'],
    [3 * 3_600_000, '3 h ago'], // Across midnight still uses elapsed hours.
    [86_399_999, '23 h ago'],
    [86_400_000, 'Yesterday'],
  ])
    assert.equal(updated(now - age, now), label);
  assert.equal(updated(new Date(2001, 0, 2).getTime(), now), '2 Jan 2001');
});
