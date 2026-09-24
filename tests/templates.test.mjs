import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/index.mjs';
import { importTemplate, publicTemplate, customize } from '../server/templates.mjs';
const fixture = (await readFile(new URL('./fixtures/text-animation.cv', import.meta.url))).toString(
  'base64',
);
const input = () => ({
  name: 'Test',
  filename: 'Test.cv',
  source: fixture,
  duration: 5,
  inputs: [
    {
      id: 'title',
      label: 'Titre',
      node: 'textShape#1',
      attribute: 'text',
      default: 'Corporate',
    },
  ],
});
test('public catalogue excludes original scene and graphics mappings', () => {
  const p = publicTemplate(importTemplate(input()));
  assert.deepEqual(p.fields, [{ id: 'title', label: 'Titre', type: 'text', value: 'Corporate' }]);
  assert.equal('source' in p, false);
  assert.equal('inputs' in p, false);
});
test('only exposed text changes; script-like input stays inert', () => {
  const t = importTemplate(input());
  const text = '"}); api.set("textShape#1", {fontSize:999}); //\n🎉';
  const result = customize(t, { values: { title: text } });
  const scene = {
    text: 'Corporate',
    fontSize: 210,
    position: [10, 20],
    animation: { easing: 'linear' },
  };
  vm.runInNewContext(result.script, {
    api: {
      get: (id, attr) => scene[attr],
      set: (id, values) => {
        assert.equal(id, 'textShape#1');
        Object.assign(scene, values);
      },
    },
  });
  assert.deepEqual(scene, {
    text,
    fontSize: 210,
    position: [10, 20],
    animation: { easing: 'linear' },
  });
});
test('unknown fields, mappings, invalid types and excessive values rejected', () => {
  const t = importTemplate(input());
  for (const body of [
    { values: { fontSize: 999 } },
    { values: { title: 'OK' }, node: 'textShape#1' },
    { values: { title: 7 } },
    { values: { title: 'x'.repeat(5001) } },
    { values: { 'textShape#1.text': 'hack' } },
    JSON.parse('{"values":{"__proto__":{}}}'),
  ])
    assert.throws(() => customize(t, body));
});
test('author cannot accidentally expose graphics; duplicate mappings rejected', () => {
  const body = input();
  body.inputs[0].attribute = 'fontSize';
  assert.throws(() => importTemplate(body));
  const dup = input();
  dup.inputs.push({ ...dup.inputs[0], id: 'other' });
  assert.throws(() => importTemplate(dup));
  assert.throws(() => importTemplate({ ...input(), duration: NaN }));
  assert.throws(() => importTemplate({ ...input(), source: '' }));
});
test('customizations are independent and preserve immutable template', () => {
  const t = importTemplate(input());
  assert.equal(customize(t, { values: { title: 'A' } }).values.title, 'A');
  assert.equal(customize(t, { values: {} }).values.title, 'Corporate');
  assert.equal(t.inputs[0].default, 'Corporate');
});
test('all target attributes checked before first write', () => {
  const t = importTemplate(input());
  t.inputs.push({
    id: 'subtitle',
    label: 'Sous-titre',
    node: 'textShape#6',
    attribute: 'text',
    default: '',
  });
  let writes = 0;
  assert.throws(() =>
    vm.runInNewContext(customize(t, { values: {} }).script, {
      api: {
        get: (id) => (id === 'textShape#1' ? 'Corporate' : undefined),
        set: () => writes++,
      },
    }),
  );
  assert.equal(writes, 0);
});
test('HTTP author import → public catalogue → client export → restart persistence', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cavalry-test-'));
  const owner = 'owner@example.com',
    auth = {
      handle: async () => false,
      user: (req) => (req.headers.cookie === owner ? owner : null),
      isActive: (email) => email === owner,
      accountVersion: () => 'v1',
    };
  let server;
  const start = async () => {
    server = await createApp({ dataDir, auth, ownerEmail: owner });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const close = () => new Promise((resolve) => server.close(resolve));
  try {
    let url = await start();
    const request = (path, options = {}) =>
      fetch(url + path, {
        ...options,
        headers: { Cookie: owner, ...options.headers },
      });
    const post = (path, body, headers = {}) =>
      request(path, {
        method: 'POST',
        headers: {
          Origin: url,
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(body),
      });
    assert.equal(
      (await post('/api/templates', input(), { Origin: 'http://evil.example' })).status,
      403,
    );
    const imported = await post('/api/templates', input());
    assert.equal(imported.status, 201);
    const t = await imported.json();
    const catalogue = await (await request('/api/templates')).json();
    assert.equal(catalogue.length, 1);
    assert.equal(catalogue[0].source, undefined);
    assert.equal(
      (
        await post(`/api/templates/${t.id}/customize`, {
          values: { fontSize: 500 },
        })
      ).status,
      400,
    );
    const output = await post(`/api/templates/${t.id}/customize`, {
      values: { title: 'Bonjour' },
    });
    assert.equal(output.status, 200);
    assert.equal((await output.json()).values.title, 'Bonjour');
    assert.equal((await request('/data/' + t.id + '.json')).status, 404);

    const updated = await post('/api/templates', input());
    assert.equal(updated.status, 201);
    const replacement = await updated.json();
    assert.equal(replacement.id, t.id);
    assert.equal((await request('/api/templates/' + t.id + '/scene')).status, 200);
    const invalid = await post('/api/templates', { ...input(), source: 'bad' });
    assert.equal(invalid.status, 400);
    assert.deepEqual(
      (await (await request('/api/templates')).json()).map((c) => c.id),
      [replacement.id],
    );
    await close();
    url = await start();
    assert.deepEqual(
      (await (await request('/api/templates')).json()).map((c) => c.id),
      [replacement.id],
    );
  } finally {
    if (server?.listening) await close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('asset folders retain order and compositions expose only their own approved text', async () => {
  const { sceneCompositions } = await import('../server/templates.mjs');
  const t = importTemplate(input()),
    scene = JSON.parse(Buffer.from(t.source, 'base64'));
  const active = scene.activeComp;
  scene.nodes.push(
    { nodeId: 'asset#999', nodeType: 'asset' },
    {
      nodeId: 'assetGroup#999',
      nodeType: 'assetGroup',
      attributes: { niceName: { value: 'Title' } },
    },
    {
      nodeId: 'compNode#999',
      nodeType: 'compNode',
      attributes: { niceName: { value: 'Title_02' } },
    },
  );
  scene.nodeMeta = scene.nodeMeta.filter((n) => !n.nodeId.startsWith('asset'));
  scene.nodes = scene.nodes.filter(
    (n) => !n.nodeId.startsWith('asset') || n.nodeId.endsWith('#999'),
  );
  scene.nodeMeta.push(
    { nodeId: 'asset#999', children: ['assetGroup#999'] },
    {
      nodeId: 'assetGroup#999',
      children: [active, 'compNode#999'],
    },
  );
  t.source = Buffer.from(JSON.stringify(scene)).toString('base64');
  const entries = sceneCompositions(t);
  assert.deepEqual(
    entries.map((c) => c.folder),
    ['Title', 'Title'],
  );
  assert.equal(entries[0].id, t.id);
  assert.equal(entries[1].name, 'Title_02');
  assert.equal(entries[0].inputs.length, 1);
  assert.equal(entries[1].inputs.length, 0);
  assert.throws(() => customize(entries[1], { values: { title: 'forbidden' } }));
});

test('Cavalry Control Centre exposes text per composition without executing scripts or exposing graphics', async () => {
  const { sceneCompositions } = await import('../server/templates.mjs');
  const t = importTemplate({ ...input(), inputs: [] });
  const scene = JSON.parse(Buffer.from(t.source, 'base64'));
  scene.controlCenter = {
    [scene.activeComp]: {
      attributes: [
        { path: 'textShape#1.text' },
        { path: 'textShape#1.fontSize' },
        { path: 'textShape#999.text' },
      ],
      headerScript: 'throw new Error("must not execute")',
    },
  };
  t.source = Buffer.from(JSON.stringify(scene)).toString('base64');
  const c = sceneCompositions(t)[0];
  assert.equal(c.inputs.length, 1);
  assert.equal(c.inputs[0].node, 'textShape#1');
  assert.equal(
    customize(c, { values: { [c.inputs[0].id]: 'Bonjour' } }).values[c.inputs[0].id],
    'Bonjour',
  );
  assert.throws(() => customize(c, { values: { fontSize: 999 } }));
});
