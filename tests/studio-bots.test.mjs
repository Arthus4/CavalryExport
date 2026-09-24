import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { studioBots } from '../server/studio-bots.mjs';
import { nodeProjects } from '../server/byoc/projects.mjs';
import { migrate } from '../server/byoc/postgres.mjs';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
test('bots are owner-managed, scoped, revision-checked and revocable', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-bots-test-'));
  try {
    const owner = 'owner@example.com',
      client = 'client@example.com',
      active = new Set([owner, client]);
    const auth = {
      user: (req) => (active.has(req.headers.cookie) ? req.headers.cookie : null),
      isActive: (email) => active.has(email),
      accountVersion: (email) => (active.has(email) ? 'version-1' : null),
    };
    const service = await studioBots({ dir, auth, ownerEmail: owner });
    async function call(path, body = {}, user = '', token = '', method = 'POST', bearer = true) {
      const req = Readable.from([Buffer.from(JSON.stringify(body))]);
      Object.assign(req, {
        method,
        headers: {
          host: 'localhost',
          origin: 'http://localhost',
          'content-type': 'application/json',
          cookie: user,
          authorization: token ? (bearer ? 'Bearer ' + token : token) : '',
        },
      });
      let status, result;
      await service.handle(
        req,
        {
          writeHead: (code) => {
            status = code;
            return { end: () => {} };
          },
          end: (text) => {
            result = JSON.parse(text);
          },
        },
        path,
      );
      return { status, result };
    }
    assert.equal((await call('/api/admin/bots', {}, client, '', 'GET')).status, 403);
    const created = await call(
      '/api/admin/bots',
      {
        action: 'create',
        name: 'Assistant',
        owner: client,
        permission: 'edit',
      },
      owner,
    );
    assert.equal(created.status, 201);
    const token = created.result.token;
    const reader = (
      await call(
        '/api/admin/bots',
        { action: 'create', name: 'Reader', owner: client, permission: 'read' },
        owner,
      )
    ).result.token;
    const list = await call('/api/admin/bots', {}, owner, '', 'GET');
    assert.equal(JSON.stringify(list.result).includes(token), false);
    assert.equal('tokenHash' in list.result.bots[0], false);
    assert.equal(
      (await call('/api/hermes/mcp', { id: 0, method: 'ping' }, '', token, 'POST', false)).status,
      401,
    );
    await call(
      '/api/hermes/studio',
      {
        clientId: 'tab',
        snapshot: { id: 'project', revision: '1', name: 'Private' },
      },
      client,
    );
    const read = await call(
      '/api/hermes/mcp',
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'read_montage' },
      },
      '',
      token,
    );
    assert.match(read.result.result.content[0].text, /Private/);
    const tools = await call(
      '/api/hermes/mcp',
      { jsonrpc: '2.0', id: 11, method: 'tools/list' },
      '',
      reader,
    );
    assert.equal(
      tools.result.result.tools.some((t) => t.name === 'edit_montage'),
      false,
    );
    const denied = await call(
      '/api/hermes/mcp',
      {
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: {
          name: 'edit_montage',
          arguments: {
            projectId: 'project',
            revision: '1',
            action: 'rename',
            name: 'Changed',
          },
        },
      },
      '',
      reader,
    );
    assert.equal(denied.result.result.isError, true);
    const malformed = await call(
      '/api/hermes/mcp',
      {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: {
          name: 'edit_montage',
          arguments: {
            projectId: 'project',
            revision: '1',
            action: 'rename',
            name: 'Changed',
            unexpected: true,
          },
        },
      },
      '',
      token,
    );
    assert.equal(malformed.result.result.isError, true);
    const stale = await call(
      '/api/hermes/mcp',
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'edit_montage',
          arguments: {
            projectId: 'project',
            revision: 'old',
            action: 'rename',
            name: 'Changed',
          },
        },
      },
      '',
      token,
    );
    assert.equal(stale.result.result.isError, true);
    const task = call(
      '/api/hermes/mcp',
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'edit_montage',
          arguments: {
            projectId: 'project',
            revision: '1',
            action: 'rename',
            name: 'Changed',
          },
        },
      },
      '',
      token,
    );
    await new Promise(setImmediate);
    const poll = await call(
      '/api/hermes/studio',
      { clientId: 'tab', snapshot: { id: 'project', revision: '1' } },
      client,
    );
    assert.equal(poll.result.command.args.name, 'Changed');
    await call(
      '/api/hermes/studio',
      {
        clientId: 'tab',
        snapshot: { id: 'project', revision: '2' },
        result: { id: poll.result.command.id, ok: true },
      },
      client,
    );
    assert.equal((await task).result.result.isError, false);
    await call(
      '/api/admin/bots',
      {
        action: 'revoke',
        id: list.result.bots.find((b) => b.name === 'Assistant').id,
      },
      owner,
    );
    assert.equal((await call('/api/hermes/mcp', { id: 4, method: 'ping' }, '', token)).status, 401);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('MCP exposes autonomous projects and scopes editing tools to the managed editor', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-autonomous-mcp-')),
    db = new PGlite();
  try {
    await migrate(db);
    const owner = 'owner@example.test',
      auth = {
        user: () => null,
        isActive: (email) => email === owner,
        accountVersion: () => 'v1',
      },
      jobs = new Map();
    const projects = await nodeProjects({
      db,
      dir,
      auth,
      templatesFor: () => new Map(),
      renderer: { outputDir: join(dir, 'exports') },
      jobs,
    });
    const service = await studioBots({
      dir,
      auth,
      ownerEmail: owner,
      projects,
    });
    const call = async (token, method, params) => {
      const req = Readable.from([
        Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })),
      ]);
      Object.assign(req, {
        method: 'POST',
        headers: {
          host: 'localhost',
          'content-type': 'application/json',
          authorization: 'Bearer ' + token,
        },
      });
      let result;
      await service.handle(
        req,
        {
          writeHead: () => {},
          end: (text) => {
            result = JSON.parse(text);
          },
        },
        '/api/hermes/mcp',
      );
      return result.result;
    };
    const reader = await service.createManaged(owner, 'read');
    const readTools = (await call(reader, 'tools/list')).tools.map((t) => t.name);
    assert.ok(readTools.includes('team_status'));
    for (const name of ['submit_request', 'team_message', 'update_request']) {
      assert.ok(!readTools.includes(name));
      assert.equal((await call(reader, 'tools/call', { name, arguments: {} })).isError, true);
    }
    assert.ok(readTools.includes('list_templates'));
    assert.ok(!readTools.includes('create_project'));
    const args = { projectId: randomUUID(), name: 'Telegram project' };
    assert.equal(
      (
        await call(reader, 'tools/call', {
          name: 'create_project',
          arguments: args,
        })
      ).isError,
      true,
    );
    const editor = await service.createManaged(owner, 'edit');
    const editTools = (await call(editor, 'tools/list')).tools.map((t) => t.name);
    for (const name of [
      'create_project',
      'edit_project',
      'render_project',
      'render_template_variants',
      'create_export_zip',
    ])
      assert.ok(editTools.includes(name));
    const created = JSON.parse(
      (
        await call(editor, 'tools/call', {
          name: 'create_project',
          arguments: args,
        })
      ).content[0].text,
    );
    assert.equal(created.id, args.projectId);
    assert.equal((await projects.repo.get(owner, args.projectId)).name, args.name);
    for (const name of ['read_template', 'list_project_media']) assert.ok(readTools.includes(name));
    for (const name of ['edit_project_batch', 'edit_composition'])
      assert.ok(!readTools.includes(name));
    const invoke = async (name, arguments_) => {
      const result = await call(editor, 'tools/call', { name, arguments: arguments_ });
      assert.ok(!result.isError, result.content[0].text);
      return JSON.parse(result.content[0].text);
    };
    const compatibleRead = await invoke('read_project', {
      projectId: created.id,
      revision: 'older-revision',
    });
    assert.equal(compatibleRead.revision, created.revision);
    assert.equal(compatibleRead.id, created.id);
    const media = await invoke('list_project_media', { projectId: created.id });
    assert.deepEqual(media.sources, []);
    let project = await invoke('edit_project_batch', {
      projectId: created.id,
      revision: created.revision,
      commands: [
        { action: 'rename', name: 'Batch name' },
        { action: 'set_format', format: 'portrait' },
      ],
    });
    assert.equal(project.name, 'Batch name');
    assert.equal(project.resolution, 'portrait');
    const invalid = await call(editor, 'tools/call', {
      name: 'edit_project_batch',
      arguments: {
        projectId: project.id,
        revision: project.revision,
        commands: [
          { action: 'rename', name: 'Must roll back' },
          { action: 'remove', blockId: 'missing' },
        ],
      },
    });
    assert.equal(invalid.isError, true);
    assert.equal((await projects.repo.get(owner, project.id)).revision, project.revision);
    const stale = await call(editor, 'tools/call', {
      name: 'edit_project_batch',
      arguments: {
        projectId: project.id,
        revision: created.revision,
        commands: [{ action: 'rename', name: 'Stale' }],
      },
    });
    assert.equal(stale.isError, true);
    project = await invoke('edit_composition', {
      projectId: project.id,
      revision: project.revision,
      action: 'create',
      name: 'Lower third',
    });
    assert.equal(project.compositions.length, 2);
    const newComposition = project.activeCompositionId;
    project = await invoke('edit_composition', {
      projectId: project.id,
      revision: project.revision,
      action: 'rename',
      compositionId: newComposition,
      name: 'Title',
    });
    assert.equal(project.compositions.find((c) => c.id === newComposition).name, 'Title');
    project = await invoke('edit_composition', {
      projectId: project.id,
      revision: project.revision,
      action: 'duplicate',
      compositionId: newComposition,
      name: 'Title copy',
    });
    assert.equal(project.compositions.length, 3);
    project = await invoke('edit_composition', {
      projectId: project.id,
      revision: project.revision,
      action: 'delete',
      compositionId: project.activeCompositionId,
    });
    assert.equal(project.compositions.length, 2);
    project = await invoke('edit_composition', {
      projectId: project.id,
      revision: project.revision,
      action: 'select',
      compositionId: newComposition,
    });
    assert.equal(project.activeCompositionId, newComposition);
    project = await invoke('edit_composition', {
      projectId: project.id,
      revision: project.revision,
      action: 'delete',
      compositionId: newComposition,
    });
    assert.equal(project.compositions.length, 1);
    const last = await call(editor, 'tools/call', {
      name: 'edit_composition',
      arguments: {
        projectId: project.id,
        revision: project.revision,
        action: 'delete',
        compositionId: project.activeCompositionId,
      },
    });
    assert.equal(last.isError, true);
    project = await invoke('edit_project', {
      projectId: project.id,
      revision: project.revision,
      action: 'undo',
    });
    assert.equal(project.compositions.length, 2);
    assert.equal(project.activeCompositionId, newComposition);
    await assert.rejects(
      projects.call({ owner: 'other@example.com', permission: 'edit' }, 'list_project_media', {
        projectId: project.id,
      }),
      { status: 404 },
    );
    await assert.rejects(
      projects.call({ owner, permission: 'read' }, 'edit_composition', {
        projectId: project.id,
        revision: project.revision,
        action: 'delete',
        compositionId: newComposition,
      }),
      { status: 403 },
    );
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
