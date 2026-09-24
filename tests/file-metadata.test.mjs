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
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  assert.equal(updated(today.getTime()), 'Today');
  assert.equal(updated(yesterday.getTime()), 'Yesterday');
  assert.equal(updated(new Date(2001, 0, 2).getTime()), '2 Jan 2001');
});
