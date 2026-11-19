import assert from 'node:assert/strict';
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { TeamStore } from '../team-store.mjs';

const fixturePassword = 'fixture-choice-438!';
const bootstrap = { username: 'admin', name: '管理员', password: fixturePassword };

async function add(store, admin, role, username, name) {
  await store.changeMember(admin.id, { type: 'create', role, username, name, password: fixturePassword });
  return store.authenticate(await store.signIn({ username, password: fixturePassword }));
}

test('only one administrator can bootstrap, and session logout revokes access', async (t) => {
  const store = new TeamStore(':memory:');
  t.after(() => store.close());
  assert.deepEqual(store.view(null), { configured: false, user: null });
  const attempts = await Promise.allSettled([store.setup(bootstrap), store.setup(bootstrap)]);
  const accepted = attempts.find((attempt) => attempt.status === 'fulfilled');
  assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1);
  assert.equal(attempts.find((attempt) => attempt.status === 'rejected').reason.status, 409);
  assert.equal(store.authenticate(accepted.value).role, 'admin');
  await assert.rejects(store.signIn({ username: 'admin', password: 'wrong-value!' }), { status: 401 });
  store.signOut(accepted.value);
  assert.equal(store.authenticate(accepted.value), null);
});

test('manager assigns work and employee reads and completes only their assigned tasks', async (t) => {
  const store = new TeamStore(':memory:');
  t.after(() => store.close());
  const admin = store.authenticate(await store.setup(bootstrap));
  const manager = await add(store, admin, 'manager', 'lead', '项目负责人');
  const staff = await add(store, admin, 'employee', 'staff', '小李');
  await assert.rejects(store.changeMember(manager.id, { type: 'create' }), { status: 403 });

  store.applyAction(manager.id, { type: 'project', project: { id: 'hidden-project', name: '其他项目', color: 'mint' } });
  store.applyAction(manager.id, { type: 'task', task: { id: 'private', title: '其他职责', projectId: 'hidden-project', dueDate: '' } });
  const source = '小李周五前发首页初稿。';
  store.applyAction(manager.id, {
    type: 'import',
    entry: { id: 'history-1', projectId: 'default', text: source, recordDate: '2026-11-19' },
    tasks: [{ id: 'assigned', projectId: 'default', title: '发首页初稿', due: '周五前', dueDate: '2026-11-20', source, assigneeId: staff.id }],
  });
  const mine = store.view(staff);
  assert.deepEqual(mine.workspace.projects.map((project) => project.id), ['default']);
  assert.deepEqual(mine.workspace.tasks.map((task) => task.id), ['assigned']);
  assert.equal(mine.workspace.tasks[0].owner, '小李');
  assert.equal(Object.hasOwn(mine.workspace.tasks[0], 'source'), false);
  assert.deepEqual(mine.workspace.imports, []);
  assert.deepEqual(mine.members, []);
  assert.throws(() => store.applyAction(staff.id, { type: 'status', id: 'private', done: true }), { status: 404 });
  assert.throws(() => store.applyAction(staff.id, { type: 'task', task: { id: 'assigned' } }), { status: 403 });

  const stale = store.view(manager).workspace.tasks.find((task) => task.id === 'assigned');
  store.applyAction(staff.id, { type: 'status', id: 'assigned', done: true });
  assert.equal(store.view(manager).workspace.tasks.find((task) => task.id === 'assigned').done, true);
  assert.throws(() => store.applyAction(manager.id, { type: 'task', task: { ...stale, title: '过时编辑' } }), { status: 409 });
  assert.equal(store.view(manager).workspace.imports[0].text, source);
  assert.deepEqual(store.view(manager).members, []);
});

test('password resets and disabled accounts invalidate their sessions', async (t) => {
  const store = new TeamStore(':memory:');
  t.after(() => store.close());
  const admin = store.authenticate(await store.setup(bootstrap));
  const staff = await add(store, admin, 'employee', 'staff', '员工');
  const oldSession = await store.signIn({ username: 'staff', password: fixturePassword });
  const password = 'different-fixture-847!';
  await store.changeMember(admin.id, { type: 'reset', id: staff.id, password });
  assert.equal(store.authenticate(oldSession), null);
  await assert.rejects(store.signIn({ username: 'staff', password: fixturePassword }), { status: 401 });
  const next = await store.signIn({ username: 'staff', password });
  await store.changeMember(admin.id, { type: 'update', id: staff.id, active: false, role: 'employee' });
  assert.equal(store.authenticate(next), null);
  await assert.rejects(store.signIn({ username: 'staff', password }), { status: 401 });
});

test('first-run browser import preserves tasks and history across service restarts', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'relay-team-'));
  const filename = join(folder, 'test.sqlite');
  t.after(() => {
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        unlinkSync(filename + suffix);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    rmdirSync(folder);
  });
  const source = '小李周五前发首页初稿。';
  const task = { id: 'legacy', projectId: 'website', title: '发首页初稿', owner: '小李', due: '周五前', source, done: true };
  const first = new TeamStore(filename);
  let token;
  try {
    token = await first.setup({ ...bootstrap, legacy: {
      projects: [{ id: 'website', name: '官网', color: 'violet' }],
      tasks: [task],
      imports: [{ id: 'old-history', projectId: 'website', text: source, at: '2026-11-19T03:00:00.000Z', tasks: [task] }],
    } });
  } finally {
    first.close();
  }
  const second = new TeamStore(filename);
  try {
    const workspace = second.view(second.authenticate(token)).workspace;
    assert.equal(workspace.tasks[0].done, true);
    assert.equal(workspace.tasks[0].assigneeId, '');
    assert.equal(workspace.imports[0].at, '2026-11-19T03:00:00.000Z');
  } finally {
    second.close();
  }
});
