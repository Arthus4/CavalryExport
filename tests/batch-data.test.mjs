import test from 'node:test';
import assert from 'node:assert/strict';
import { importVariants } from '../src/batch/data.ts';

const fields = [
  { id: 'person', label: 'Full name', value: 'Default name' },
  { id: 'title', label: 'Role', value: 'Default role' },
];

test('batch imports CSV, TSV and semicolon data without evaluating cell contents', () => {
  const csv = '\uFEFF_filename,Full name,Role\r\nAlice,"Alice, Smith","Lead ""Design""\nParis"';
  assert.deepEqual(importVariants(csv, fields), [
    {
      name: 'Alice',
      values: { person: 'Alice, Smith', title: 'Lead "Design"\nParis' },
    },
  ]);
  assert.equal(
    importVariants('person\tRole\nAlice\tDesigner\n', fields)[0].values.title,
    'Designer',
  );
  assert.equal(importVariants('person;title\nAlice;Director', fields)[0].values.person, 'Alice');
  assert.equal(importVariants('person\n=1+1', fields)[0].values.person, '=1+1');
  assert.equal(importVariants('person\nAlice', fields)[0].values.title, 'Default role');
});

test('batch import rejects ambiguous data instead of silently changing fields', () => {
  for (const data of [
    'person,person\nA,B',
    'Unknown\nA',
    'person,title\nA',
    'person\n"A',
    'person\n"A"B',
  ])
    assert.throws(() => importVariants(data, fields));
  assert.throws(() =>
    importVariants('Role\nA', [...fields, { id: 'another', label: 'Role', value: '' }]),
  );
  assert.throws(() => importVariants('_filename,person\n,A', fields));
  assert.throws(() => importVariants('person\n' + 'x'.repeat(5001), fields));
  assert.throws(() => importVariants('person\n' + Array(51).fill('A').join('\n'), fields));
  assert.equal(importVariants('person\n' + Array(50).fill('A').join('\n'), fields).length, 50);
});
