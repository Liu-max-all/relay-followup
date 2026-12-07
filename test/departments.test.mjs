import assert from 'node:assert/strict';
import test from 'node:test';
import { TeamStore } from '../team-store.mjs';

const password = 'fixture-choice-438!';

async function add(store, adminId, role, username, name, departmentId) {
  await store.changeMember(adminId, { type: 'create', role, username, name, password, departmentId });
  return store.authenticate(await store.signIn({ username, password }));
}

async function seeded(t) {
  const store = new TeamStore(':memory:');
  t.after(() => store.close());
  const admin = store.authenticate(await store.setup({ username: 'admin', name: '管理员', password }));
  store.changeDepartment(admin.id, { type: 'create', name: '研发部' });
  store.changeDepartment(admin.id, { type: 'create', name: '市场部' });
  const departments = store.view(admin).departments;
  const dev = departments.find((entry) => entry.name === '研发部');
  const market = departments.find((entry) => entry.name === '市场部');
  return { store, admin, dev, market };
}

test('each department only sees its own projects and admins see everything', async (t) => {
  const { store, admin, dev, market } = await seeded(t);
  const devLead = await add(store, admin.id, 'manager', 'devlead', '研发主管', dev.id);
  const marketLead = await add(store, admin.id, 'manager', 'marketlead', '市场主管', market.id);

  store.applyAction(admin.id, { type: 'project', project: { id: 'p-dev', name: '研发项目', color: 'violet', departmentId: dev.id } });
  store.applyAction(admin.id, { type: 'project', project: { id: 'p-market', name: '市场项目', color: 'blue', departmentId: market.id } });

  assert.deepEqual(store.view(devLead).workspace.projects.map((project) => project.id), ['p-dev']);
  assert.deepEqual(store.view(marketLead).workspace.projects.map((project) => project.id), ['p-market']);

  const all = store.view(admin).workspace.projects.map((project) => project.id);
  assert.ok(all.includes('p-dev') && all.includes('p-market'));
});

test('a manager cannot create or touch work in another department', async (t) => {
  const { store, admin, dev, market } = await seeded(t);
  const devLead = await add(store, admin.id, 'manager', 'devlead', '研发主管', dev.id);

  assert.throws(
    () => store.applyAction(devLead.id, { type: 'project', project: { id: 'sneaky', name: '越权项目', color: 'mint', departmentId: market.id } }),
    { status: 403 },
  );

  store.applyAction(admin.id, { type: 'project', project: { id: 'p-market', name: '市场项目', color: 'blue', departmentId: market.id } });
  store.applyAction(admin.id, { type: 'task', task: { id: 'market-task', title: '市场任务', projectId: 'p-market', dueDate: '' } });
  assert.throws(
    () => store.applyAction(devLead.id, { type: 'delete', id: 'market-task', version: 1 }),
    { status: 403 },
  );
});

test('employees only receive their own assigned tasks inside their department', async (t) => {
  const { store, admin, dev, market } = await seeded(t);
  const devStaff = await add(store, admin.id, 'employee', 'devstaff', '研发小李', dev.id);
  const marketStaff = await add(store, admin.id, 'employee', 'mkstaff', '市场小王', market.id);

  store.applyAction(admin.id, { type: 'project', project: { id: 'p-dev', name: '研发项目', color: 'violet', departmentId: dev.id } });
  const source = '研发小李周五前发首页初稿。';
  store.applyAction(admin.id, {
    type: 'import',
    entry: { id: 'history-dev', projectId: 'p-dev', text: source, recordDate: '2026-12-01' },
    tasks: [{ id: 'dev-task', projectId: 'p-dev', title: '发首页初稿', owner: '研发小李', due: '周五前', dueDate: '2026-12-04', source, assigneeId: devStaff.id }],
  });

  const mine = store.view(devStaff);
  assert.deepEqual(mine.workspace.tasks.map((task) => task.id), ['dev-task']);
  assert.equal(Object.hasOwn(mine.workspace.tasks[0], 'source'), false, '员工不应该拿到会议原文');
  assert.deepEqual(mine.workspace.imports, []);

  const other = store.view(marketStaff);
  assert.deepEqual(other.workspace.tasks, []);
  assert.deepEqual(other.workspace.projects, []);
});

test('an admin can move a project and its tasks to another department', async (t) => {
  const { store, admin, dev, market } = await seeded(t);
  const devLead = await add(store, admin.id, 'manager', 'devlead', '研发主管', dev.id);
  const marketLead = await add(store, admin.id, 'manager', 'marketlead', '市场主管', market.id);

  store.applyAction(admin.id, { type: 'project', project: { id: 'p-dev', name: '研发项目', color: 'violet', departmentId: dev.id } });
  store.applyAction(admin.id, { type: 'task', task: { id: 't-dev', title: '研发任务', projectId: 'p-dev', dueDate: '' } });

  assert.deepEqual(store.view(devLead).workspace.projects.map((project) => project.id), ['p-dev']);
  assert.deepEqual(store.view(marketLead).workspace.projects, []);

  store.applyAction(admin.id, { type: 'move-project', id: 'p-dev', departmentId: market.id });

  assert.deepEqual(store.view(devLead).workspace.projects, []);
  assert.deepEqual(store.view(marketLead).workspace.projects.map((project) => project.id), ['p-dev']);
  assert.deepEqual(store.view(marketLead).workspace.tasks.map((task) => task.id), ['t-dev']);
  assert.throws(() => store.applyAction(devLead.id, { type: 'move-project', id: 'p-dev', departmentId: dev.id }), { status: 403 });
});

test('a department holding members or projects cannot be deleted', async (t) => {
  const { store, admin, dev } = await seeded(t);
  await add(store, admin.id, 'employee', 'devstaff', '研发小李', dev.id);

  assert.throws(() => store.changeDepartment(admin.id, { type: 'delete', id: dev.id }), { status: 409 });

  store.changeDepartment(admin.id, { type: 'create', name: '临时部门' });
  const spare = store.view(admin).departments.find((entry) => entry.name === '临时部门');
  store.changeDepartment(admin.id, { type: 'delete', id: spare.id });
  assert.equal(store.view(admin).departments.some((entry) => entry.name === '临时部门'), false);
});
