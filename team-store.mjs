import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { parseDeadline } from './src/deadlines.mjs';
import { inputLimit, taskLimit } from './src/extraction.mjs';
import { canManageProjects, roleLabels } from './src/roles.mjs';
import { projectColors } from './src/workspace.mjs';

const derive = promisify(scrypt);
export const sessionMaxAge = 12 * 60 * 60;
const demoSalt = Buffer.alloc(16);
const demoDigest = Buffer.alloc(64);
const emptyWorkspace = { projects: [{ id: 'default', name: '默认项目', color: 'violet' }], tasks: [], imports: [] };

export class TeamError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(value, limit, label, required = false) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length > limit || (required && !clean)) throw new TeamError(400, '请检查' + label + '。');
  return clean;
}

function id(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/u.test(value)) throw new TeamError(400, '记录标识无效。');
  return value;
}

function date(value) {
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value) || parseDeadline(value) !== value) throw new TeamError(400, '日期无效。');
  return value;
}

function username(value) {
  const clean = text(value, 32, '账号', true).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{1,31}$/u.test(clean)) throw new TeamError(400, '账号使用 2 至 32 个字母、数字、点、横线或下划线。');
  return clean;
}

function password(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128 || !value.trim()) {
    throw new TeamError(400, '密码须为 8 至 128 个字符。');
  }
  return value;
}

function role(value) {
  if (!Object.hasOwn(roleLabels, value)) throw new TeamError(400, '请选择有效角色。');
  return value;
}

async function encodePassword(value) {
  const salt = randomBytes(16);
  const digest = await derive(password(value), salt, 64);
  return salt.toString('hex') + ':' + digest.toString('hex');
}

async function verifyPassword(value, stored) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) return false;
  const parts = stored?.split(':');
  const salt = parts ? Buffer.from(parts[0], 'hex') : demoSalt;
  const expected = parts ? Buffer.from(parts[1], 'hex') : demoDigest;
  const supplied = await derive(value, salt, 64);
  return timingSafeEqual(supplied, expected) && Boolean(stored);
}

const tokenHash = (value) => createHash('sha256').update(value).digest('hex');

function cleanProject(raw) {
  return {
    id: id(raw?.id),
    name: text(raw?.name, 30, '项目名称', true),
    color: projectColors.includes(raw?.color) ? raw.color : 'violet',
    departmentId: typeof raw?.departmentId === 'string' ? raw.departmentId : '',
  };
}

function cleanTask(raw, workspace, person) {
  const projectId = id(raw?.projectId);
  if (!workspace.projects.some((project) => project.id === projectId)) throw new TeamError(400, '该项目不存在。');
  const task = {
    id: id(raw?.id), projectId, title: text(raw?.title, 120, '待办事项', true),
    owner: person?.name || text(raw?.owner, 32, '负责人'), assigneeId: person?.id || '',
    due: text(raw?.due, 48, '原始期限'), done: raw?.done === true,
  };
  if (Object.hasOwn(raw, 'dueDate')) task.dueDate = date(raw.dueDate);
  if (raw.referenceDate) task.referenceDate = date(raw.referenceDate);
  if (raw.source) task.source = text(raw.source, inputLimit, '引用原话');
  return task;
}

function cleanImport(raw, workspace, tasks) {
  const textValue = text(raw?.text, inputLimit, '原始记录', true);
  const projectId = id(raw?.projectId);
  if (!workspace.projects.some((project) => project.id === projectId)) throw new TeamError(400, '该项目不存在。');
  if (tasks.some((task) => task.projectId !== projectId || !task.source || !textValue.includes(task.source))) {
    throw new TeamError(400, '候选待办的项目或原话与导入记录不一致。');
  }
  const entry = {
    id: id(raw.id), projectId, text: textValue, mode: raw.mode === 'model' ? 'model' : 'demo',
    at: new Date().toISOString(), tasks,
  };
  if (raw.recordDate) entry.recordDate = date(raw.recordDate);
  return entry;
}

function migrate(raw) {
  if (raw == null) return JSON.parse(JSON.stringify(emptyWorkspace));
  if (!Array.isArray(raw.projects) || !raw.projects.length || raw.projects.length > 200 ||
      !Array.isArray(raw.tasks) || raw.tasks.length > 4000 || !Array.isArray(raw.imports) || raw.imports.length > 1000) {
    throw new TeamError(400, '旧工作区格式或大小超出导入范围。');
  }
  const workspace = { projects: raw.projects.map(cleanProject), tasks: [], imports: [] };
  workspace.tasks = raw.tasks.map((task) => ({ ...cleanTask(task, workspace), version: 1 }));
  workspace.imports = raw.imports.map((entry) => {
    if (!Array.isArray(entry?.tasks) || entry.tasks.length > taskLimit) throw new TeamError(400, '旧导入记录格式无效。');
    const record = cleanImport(entry, workspace, entry.tasks.map((task) => cleanTask(task, workspace)));
    const millis = Date.parse(entry.at);
    if (Number.isFinite(millis)) record.at = new Date(millis).toISOString();
    return record;
  });
  for (const records of [workspace.projects, workspace.tasks, workspace.imports]) {
    if (new Set(records.map((entry) => entry.id)).size !== records.length) throw new TeamError(400, '旧工作区存在重复记录。');
  }
  return workspace;
}

export class TeamStore {
  constructor(file) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;');
    this.db.exec([
      'CREATE TABLE IF NOT EXISTS departments (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);',
      "CREATE TABLE IF NOT EXISTS employees (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('admin','manager','employee')), active INTEGER NOT NULL DEFAULT 1, password_hash TEXT NOT NULL);",
      'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES employees(id), expires_at INTEGER NOT NULL);',
      'CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, data TEXT NOT NULL);',
    ].join('\n'));
    // 旧库兼容：补上部门字段，已有账号归入默认部门
    const columns = this.db.prepare('PRAGMA table_info(employees)').all();
    if (!columns.some((column) => column.name === 'department_id')) {
      this.db.exec('ALTER TABLE employees ADD COLUMN department_id TEXT');
    }
    this.db.prepare('INSERT OR IGNORE INTO workspace (id, revision, data) VALUES (1, 0, ?)').run(JSON.stringify(emptyWorkspace));
    const fallback = this.ensureDefaultDepartment();
    this.db.prepare('UPDATE employees SET department_id = ? WHERE department_id IS NULL').run(fallback.id);
    this.migrateProjectDepartments(fallback.id);
  }

  ensureDefaultDepartment() {
    const existing = this.db.prepare('SELECT id, name FROM departments ORDER BY rowid LIMIT 1').get();
    if (existing) return existing;
    const department = { id: randomUUID(), name: '默认部门' };
    this.db.prepare('INSERT INTO departments (id, name) VALUES (?, ?)').run(department.id, department.name);
    return department;
  }

  // 旧项目没有部门归属，一次性补到默认部门
  migrateProjectDepartments(departmentId) {
    const row = this.db.prepare('SELECT revision, data FROM workspace WHERE id = 1').get();
    const workspace = JSON.parse(row.data);
    let changed = false;
    for (const project of workspace.projects) {
      if (!project.departmentId) {
        project.departmentId = departmentId;
        changed = true;
      }
    }
    if (changed) {
      this.db.prepare('UPDATE workspace SET revision = revision + 1, data = ? WHERE id = 1').run(JSON.stringify(workspace));
    }
  }

  close() {
    this.db.close();
  }

  configured() {
    return this.db.prepare('SELECT 1 FROM employees LIMIT 1').get() !== undefined;
  }

  transaction(callback) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = callback();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  account(employeeId) {
    return this.db.prepare('SELECT id, username, name, role, active, department_id AS departmentId FROM employees WHERE id = ?').get(employeeId);
  }

  departmentId(value, actorId) {
    const fallback = this.account(actorId)?.departmentId || this.ensureDefaultDepartment().id;
    const candidate = value === undefined || value === null || value === '' ? fallback : id(value);
    if (!candidate) throw new TeamError(400, '请选择部门。');
    if (!this.db.prepare('SELECT 1 FROM departments WHERE id = ?').get(candidate)) throw new TeamError(400, '部门不存在。');
    return candidate;
  }

  requireAccount(employeeId, roles) {
    const account = this.account(employeeId);
    if (!account?.active) throw new TeamError(401, '请重新登录。');
    if (roles && !roles.includes(account.role)) throw new TeamError(403, '当前角色没有此操作权限。');
    return account;
  }

  authenticate(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(token)) return null;
    return this.db.prepare([
      'SELECT e.id, e.username, e.name, e.role, e.active, e.department_id AS departmentId FROM sessions s JOIN employees e ON e.id = s.employee_id',
      'WHERE s.token_hash = ? AND s.expires_at > ? AND e.active = 1',
    ].join(' ')).get(tokenHash(token), Date.now()) ?? null;
  }

  issueSession(employeeId) {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
    this.db.prepare('INSERT INTO sessions (token_hash, employee_id, expires_at) VALUES (?, ?, ?)').run(tokenHash(token), employeeId, now + sessionMaxAge * 1000);
    return token;
  }

  signOut(token) {
    if (token) this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
  }

  async setup(input) {
    if (this.configured()) throw new TeamError(409, '管理员已创建，请登录。');
    const account = {
      id: randomUUID(), username: username(input.username), name: text(input.name, 32, '姓名', true),
      role: 'admin', departmentId: this.ensureDefaultDepartment().id,
    };
    const workspace = migrate(input.legacy);
    const departmentId = this.ensureDefaultDepartment().id;
    for (const project of workspace.projects) if (!project.departmentId) project.departmentId = departmentId;
    const hash = await encodePassword(input.password);
    return this.transaction(() => {
      if (this.configured()) throw new TeamError(409, '管理员已创建，请登录。');
      this.insertEmployee(account, hash);
      this.db.prepare('UPDATE workspace SET revision = revision + 1, data = ? WHERE id = 1').run(JSON.stringify(workspace));
      return this.issueSession(account.id);
    });
  }

  async signIn(input) {
    const name = typeof input.username === 'string' ? input.username.trim().toLowerCase().slice(0, 32) : '';
    const stored = this.db.prepare('SELECT id, active, password_hash FROM employees WHERE username = ?').get(name);
    const valid = await verifyPassword(input.password, stored?.password_hash);
    if (!valid || !stored?.active) throw new TeamError(401, '账号或密码不正确。');
    return this.transaction(() => {
      const latest = this.db.prepare('SELECT active, password_hash FROM employees WHERE id = ?').get(stored.id);
      if (!latest?.active || latest.password_hash !== stored.password_hash) throw new TeamError(401, '账号或密码不正确。');
      return this.issueSession(stored.id);
    });
  }

  insertEmployee(account, hash) {
    if (this.db.prepare('SELECT 1 FROM employees WHERE username = ?').get(account.username)) throw new TeamError(409, '此账号已存在。');
    this.db.prepare('INSERT INTO employees (id, username, name, role, password_hash, department_id) VALUES (?, ?, ?, ?, ?, ?)').run(
      account.id, account.username, account.name, account.role, hash, account.departmentId ?? null,
    );
  }

  async changeMember(actorId, input) {
    this.requireAccount(actorId, ['admin']);
    if (input.type === 'create') {
      const account = {
        id: randomUUID(), username: username(input.username), name: text(input.name, 32, '姓名', true),
        role: role(input.role), departmentId: this.departmentId(input.departmentId, actorId),
      };
      const hash = await encodePassword(input.password);
      return this.transaction(() => {
        this.requireAccount(actorId, ['admin']);
        this.insertEmployee(account, hash);
      });
    }

    const memberId = id(input.id);
    if (memberId === actorId) throw new TeamError(400, '请从个人账号设置修改自己的密码。');
    if (input.type === 'reset') {
      const hash = await encodePassword(input.password);
      return this.transaction(() => {
        this.requireAccount(actorId, ['admin']);
        if (!this.account(memberId)) throw new TeamError(404, '账号不存在。');
        this.db.prepare('UPDATE employees SET password_hash = ? WHERE id = ?').run(hash, memberId);
        this.db.prepare('DELETE FROM sessions WHERE employee_id = ?').run(memberId);
      });
    }
    if (input.type !== 'update' || typeof input.active !== 'boolean') throw new TeamError(400, '账号操作无效。');
    const newRole = role(input.role);
    const departmentId = this.departmentId(
      input.departmentId === undefined ? this.account(memberId)?.departmentId : input.departmentId,
      actorId,
    );
    return this.transaction(() => {
      this.requireAccount(actorId, ['admin']);
      if (!this.account(memberId)) throw new TeamError(404, '账号不存在。');
      this.db.prepare('UPDATE employees SET role = ?, active = ?, department_id = ? WHERE id = ?').run(newRole, Number(input.active), departmentId, memberId);
      if (!input.active) this.db.prepare('DELETE FROM sessions WHERE employee_id = ?').run(memberId);
    });
  }

  async changePassword(actorId, input) {
    this.requireAccount(actorId);
    const original = this.db.prepare('SELECT password_hash FROM employees WHERE id = ?').get(actorId).password_hash;
    if (!(await verifyPassword(input.currentPassword, original))) throw new TeamError(400, '当前密码不正确。');
    const hash = await encodePassword(input.password);
    return this.transaction(() => {
      this.requireAccount(actorId);
      const result = this.db.prepare('UPDATE employees SET password_hash = ? WHERE id = ? AND password_hash = ?').run(hash, actorId, original);
      if (!result.changes) throw new TeamError(409, '密码已更新，请重新登录。');
      this.db.prepare('DELETE FROM sessions WHERE employee_id = ?').run(actorId);
      return this.issueSession(actorId);
    });
  }

  view(account) {
    if (!account) return { configured: this.configured(), user: null };
    const row = this.db.prepare('SELECT revision, data FROM workspace WHERE id = 1').get();
    const workspace = JSON.parse(row.data);
    const canManage = canManageProjects(account.role);
    const departments = this.db.prepare('SELECT id, name FROM departments ORDER BY name').all();
    const departmentName = (value) => departments.find((entry) => entry.id === value)?.name ?? '';

    // 非管理员只看本部门：项目 → 任务 → 提取历史 逐层收窄
    if (account.role !== 'admin') {
      workspace.projects = workspace.projects.filter((project) => project.departmentId === account.departmentId);
      const visible = new Set(workspace.projects.map((project) => project.id));
      workspace.tasks = workspace.tasks.filter((task) => visible.has(task.projectId));
      workspace.imports = workspace.imports.filter((entry) => visible.has(entry.projectId));
    }

    let people = [];
    let members = [];
    if (canManage) {
      if (account.role === 'admin') {
        people = this.db.prepare('SELECT id, name, username, department_id AS departmentId FROM employees WHERE active = 1 ORDER BY name, username').all();
        members = this.db.prepare('SELECT id, name, username, role, active, department_id AS departmentId FROM employees ORDER BY name, username').all()
          .map((member) => ({ ...member, departmentName: departmentName(member.departmentId) }));
      } else {
        people = this.db.prepare('SELECT id, name, username, department_id AS departmentId FROM employees WHERE active = 1 AND department_id = ? ORDER BY name, username').all(account.departmentId);
      }
    } else {
      workspace.tasks = workspace.tasks.filter((task) => task.assigneeId === account.id).map(({ source, ...task }) => task);
      const visibleProjects = new Set(workspace.tasks.map((task) => task.projectId));
      workspace.projects = workspace.projects.filter((project) => visibleProjects.has(project.id));
      workspace.imports = [];
    }

    return {
      configured: true,
      user: { ...account, departmentName: departmentName(account.departmentId) },
      revision: row.revision, workspace, people, members,
      departments: canManage
        ? (account.role === 'admin' ? departments : departments.filter((entry) => entry.id === account.departmentId))
        : [],
    };
  }

  assignee(value) {
    if (!value) return undefined;
    const account = this.account(id(value));
    if (!account?.active) throw new TeamError(400, '所选员工已停用，请重新分配。');
    return account;
  }

  applyAction(actorId, input) {
    return this.transaction(() => {
      const actor = this.requireAccount(actorId);
      const row = this.db.prepare('SELECT revision, data FROM workspace WHERE id = 1').get();
      const workspace = JSON.parse(row.data);
      if (input.type === 'status') {
        const task = workspace.tasks.find((candidate) => candidate.id === id(input.id));
        if (!task || (!canManageProjects(actor.role) && task.assigneeId !== actor.id)) throw new TeamError(404, '待办不存在。');
        this.assertDepartment(workspace, task.projectId, actor);
        if (typeof input.done !== 'boolean') throw new TeamError(400, '完成状态无效。');
        if (task.done === input.done) return;
        task.done = input.done;
        task.version += 1;
      } else {
        if (!canManageProjects(actor.role)) throw new TeamError(403, '当前角色没有此操作权限。');
        this.manageWorkspace(workspace, input, actor);
      }
      this.db.prepare('UPDATE workspace SET revision = revision + 1, data = ? WHERE id = 1').run(JSON.stringify(workspace));
    });
  }

  // 部门边界：非管理员只能操作本部门的项目
  assertDepartment(workspace, projectId, actor) {
    if (actor.role === 'admin') return;
    const project = workspace.projects.find((entry) => entry.id === projectId);
    if (!project || project.departmentId !== actor.departmentId) throw new TeamError(403, '该内容属于其他部门。');
  }

  manageWorkspace(workspace, input, actor) {
    switch (input.type) {
      case 'project': {
        const project = cleanProject(input.project);
        if (!project.departmentId) project.departmentId = actor.departmentId ?? '';
        if (actor.role !== 'admin' && project.departmentId !== actor.departmentId) throw new TeamError(403, '只能在本部门创建项目。');
        if (!project.departmentId || !this.db.prepare('SELECT 1 FROM departments WHERE id = ?').get(project.departmentId)) throw new TeamError(400, '部门不存在。');
        if (workspace.projects.some((entry) => entry.id === project.id)) throw new TeamError(409, '项目已存在。');
        if (workspace.projects.some((entry) => entry.departmentId === project.departmentId && entry.name.toLowerCase() === project.name.toLowerCase())) {
          throw new TeamError(409, '本部门已有同名项目。');
        }
        workspace.projects.push(project);
        return;
      }
      case 'task': {
        this.assertDepartment(workspace, input.task?.projectId, actor);
        const task = cleanTask(input.task, workspace, this.assignee(input.task?.assigneeId));
        const old = workspace.tasks.find((entry) => entry.id === task.id);
        if (old?.version !== input.task.version) throw new TeamError(409, '待办已更新，请重新打开后编辑。');
        const updated = { ...task, source: old?.source, done: old?.done ?? false, version: (old?.version ?? 0) + 1 };
        workspace.tasks = old ? workspace.tasks.map((entry) => entry.id === task.id ? updated : entry) : [updated, ...workspace.tasks];
        return;
      }
      case 'delete': {
        const task = workspace.tasks.find((entry) => entry.id === id(input.id));
        if (!task || task.version !== input.version) throw new TeamError(409, '待办已更新，请重新打开。');
        this.assertDepartment(workspace, task.projectId, actor);
        workspace.tasks = workspace.tasks.filter((entry) => entry.id !== task.id);
        return;
      }
      case 'import': {
        if (!Array.isArray(input.tasks) || !input.tasks.length || input.tasks.length > taskLimit) throw new TeamError(400, '请选择要保存的待办。');
        this.assertDepartment(workspace, input.entry?.projectId, actor);
        const created = input.tasks.map((item) => ({ ...cleanTask(item, workspace, this.assignee(item?.assigneeId)), done: false, version: 1 }));
        const entry = cleanImport(input.entry, workspace, created);
        if (workspace.imports.some((old) => old.id === entry.id) || new Set(created.map((task) => task.id)).size !== created.length ||
            created.some((task) => workspace.tasks.some((old) => old.id === task.id))) throw new TeamError(409, '这次导入已处理。');
        workspace.tasks.unshift(...created);
        workspace.imports.unshift(entry);
        return;
      }
      case 'move-project': {
        if (actor.role !== 'admin') throw new TeamError(403, '只有管理员可以调整项目所属部门。');
        const project = workspace.projects.find((entry) => entry.id === id(input.id));
        if (!project) throw new TeamError(404, '项目不存在。');
        const target = id(input.departmentId);
        if (!this.db.prepare('SELECT 1 FROM departments WHERE id = ?').get(target)) throw new TeamError(400, '部门不存在。');
        if (project.departmentId === target) return;
        project.departmentId = target;
        return;
      }
      default:
        throw new TeamError(400, '操作无效。');
    }
  }

  changeDepartment(actorId, input) {
    this.requireAccount(actorId, ['admin']);
    if (input.type === 'create') {
      const name = text(input.name, 30, '部门名称', true);
      if (this.db.prepare('SELECT 1 FROM departments WHERE name = ?').get(name)) throw new TeamError(409, '部门已存在。');
      this.db.prepare('INSERT INTO departments (id, name) VALUES (?, ?)').run(randomUUID(), name);
      return;
    }
    const departmentId = id(input.id);
    if (input.type === 'rename') {
      const name = text(input.name, 30, '部门名称', true);
      if (this.db.prepare('SELECT 1 FROM departments WHERE name = ? AND id <> ?').get(name, departmentId)) throw new TeamError(409, '部门已存在。');
      const result = this.db.prepare('UPDATE departments SET name = ? WHERE id = ?').run(name, departmentId);
      if (!result.changes) throw new TeamError(404, '部门不存在。');
      return;
    }
    if (input.type === 'delete') {
      if (!this.db.prepare('SELECT 1 FROM departments WHERE id = ?').get(departmentId)) throw new TeamError(404, '部门不存在。');
      const staff = this.db.prepare('SELECT COUNT(*) AS total FROM employees WHERE department_id = ?').get(departmentId).total;
      const row = this.db.prepare('SELECT data FROM workspace WHERE id = 1').get();
      const owners = JSON.parse(row.data).projects.filter((project) => project.departmentId === departmentId).length;
      if (staff || owners) throw new TeamError(409, '该部门还有员工或项目，无法删除。');
      this.db.prepare('DELETE FROM departments WHERE id = ?').run(departmentId);
      return;
    }
    throw new TeamError(400, '部门操作无效。');
  }
}
