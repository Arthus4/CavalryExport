import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { teamWorkspace } from '../server/team-workspace.mjs';
import { templatesForAccount } from '../server/templates.mjs';
test('client templates and offline team requests remain isolated', async () => {
  const templates = new Map([
    ['a', { account: 'a@example.com' }],
    ['b', { account: 'b@example.com' }],
    ['legacy', {}],
  ]);
  assert.deepEqual(
    [...templatesForAccount(templates, 'a@example.com', 'admin@example.com').keys()],
    ['a'],
  );
  assert.equal(templatesForAccount(templates, null, 'admin@example.com').size, 0);
  assert.equal(templatesForAccount(templates, 'admin@example.com', 'admin@example.com').size, 3);
  const dir = await mkdtemp(join(tmpdir(), 'studio-teams-'));
  try {
    const bots = [
      {
        id: 'manager',
        name: 'Manager',
        owner: 'a@example.com',
        accountVersion: 'v1',
        permission: 'edit',
      },
      {
        id: 'worker',
        name: 'Worker',
        owner: 'a@example.com',
        accountVersion: 'v1',
        permission: 'edit',
      },
      {
        id: 'other',
        name: 'Other',
        owner: 'b@example.com',
        accountVersion: 'v1',
        permission: 'edit',
      },
    ];
    const auth = { isActive: () => true, accountVersion: () => 'v1' };
    const teams = await teamWorkspace({ dir, auth, getBots: () => bots });
    await assert.rejects(
      teams.configure({
        name: 'Bad',
        owner: 'a@example.com',
        members: ['manager', 'other'],
        manager: 'manager',
        instructions: 'Work',
      }),
    );
    await teams.configure({
      name: 'Edit',
      owner: 'a@example.com',
      members: ['manager', 'worker'],
      manager: 'manager',
      instructions: 'Manager reviews edits.',
    });
    const brief = {
      title: 'Portrait cut',
      brief: 'Make a short portrait edit',
      requestKey: 'slack-thread-1',
    };
    const reader = { ...bots[0], permission: 'read' };
    for (const [name, args] of [
      ['submit_request', brief],
      ['team_message', { message: 'Denied' }],
      ['update_request', { requestId: 'fixture', status: 'done' }],
    ])
      await assert.rejects(teams.call(reader, name, args), /Edit permission required/);
    assert.equal((await teams.call(reader, 'team_status')).requests.length, 0);
    await assert.rejects(
      teams.call(bots[0], 'submit_request', {
        ...brief,
        owner: 'b@example.com',
      }),
      /Invalid properties/,
    );
    await assert.rejects(teams.call(bots[0], 'team_status', null), /Invalid properties/);
    const request = await teams.call(bots[0], 'submit_request', brief);
    assert.equal((await teams.call(bots[0], 'submit_request', brief)).id, request.id);
    assert.equal((await teams.call(bots[2], 'team_status')).requests.length, 0);
    await assert.rejects(
      teams.call(bots[2], 'update_request', {
        requestId: request.id,
        status: 'done',
      }),
    );
    await teams.call(bots[0], 'update_request', {
      requestId: request.id,
      status: 'in_progress',
      assignee: 'worker',
    });
    await teams.call(bots[1], 'update_request', {
      requestId: request.id,
      status: 'review',
    });
    await teams.call(bots[1], 'team_message', {
      message: 'Ready for manager review.',
    });
    assert.equal((await teams.call(bots[0], 'team_status')).messages.length, 1);
    const reloaded = await teamWorkspace({ dir, auth, getBots: () => bots });
    assert.equal((await reloaded.call(bots[0], 'team_status')).requests[0].status, 'review');
    bots[1].revoked = true;
    await assert.rejects(reloaded.call(bots[1], 'team_status'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
