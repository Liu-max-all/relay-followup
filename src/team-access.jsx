import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, KeyRound, LockKeyhole, LogOut, Plus, ShieldCheck, Sparkles, UsersRound } from 'lucide-react';
import { Dialog } from './components.jsx';
import { roleLabels } from './roles.mjs';
import { readStoredWorkspace } from './workspace.mjs';

async function request(path, body) {
  const response = await fetch('/api/team/' + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || '操作失败，请重试。');
    error.status = response.status;
    throw error;
  }
  return result;
}

export function TeamGate({ children }) {
  const [session, setSession] = useState(null);
  const [connectionError, setConnectionError] = useState(false);
  const writing = useRef(false);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (writing.current) return;
    const current = generation.current;
    try {
      const next = await request('session');
      if (!writing.current && current === generation.current) {
        setSession(next);
        setConnectionError(false);
      }
    } catch {
      if (!writing.current && current === generation.current) setConnectionError(true);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!session?.user) return undefined;
    const sync = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = setInterval(sync, 12000);
    window.addEventListener('focus', sync);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [session?.user?.id, refresh]);

  async function mutate(path, body) {
    if (writing.current) throw new Error('有一项操作正在提交，请稍后重试。');
    writing.current = true;
    let resync = false;
    try {
      setSession(await request(path, body));
      setConnectionError(false);
    } catch (error) {
      resync = [401, 403, 409].includes(error.status) && path !== 'login';
      throw error;
    } finally {
      generation.current += 1;
      writing.current = false;
      if (resync) refresh();
    }
  }

  if (!session) return <main className="team-loading"><Sparkles size={23} /><h1>Relay</h1>
    <p>{connectionError ? '暂时无法连接团队服务。' : '正在读取登录状态…'}</p>
    {connectionError && <button type="button" className="button primary" onClick={refresh}>重试</button>}
  </main>;

  if (!session.user) return <AuthScreen key={session.configured ? 'login' : 'setup'} setup={!session.configured} onSubmit={mutate} />;
  return children({ ...session, mutate, refresh, connectionError });
}

function AuthScreen({ setup, onSubmit }) {
  const [legacy] = useState(() => setup ? readStoredWorkspace() : null);
  const [importLegacy, setImportLegacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (setup && data.password !== data.confirmPassword) { setError('两次输入的密码不同。'); return; }
    setBusy(true);
    setError('');
    try {
      await onSubmit(setup ? 'setup' : 'login', { username: data.username, name: data.name, password: data.password, legacy: importLegacy ? legacy : undefined });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="team-auth">
    <section className="auth-intro" aria-label="Relay 员工工作区">
      <div className="brand auth-brand"><span className="brand-mark"><Sparkles size={22} /></span><span><strong>Relay</strong><small>项目跟进</small></span></div>
      <h1>团队工作区</h1>
      <p>把会议记录变成待办，分配给负责的员工。</p>
      <dl className="auth-roles">
        <div><dt>管理员</dt><dd>管理账号和角色，维护团队项目和待办</dd></div>
        <div><dt>项目负责人</dt><dd>提取、分配和跟进团队待办</dd></div>
        <div><dt>员工</dt><dd>查看分给自己的待办并更新完成状态</dd></div>
      </dl>
    </section>
    <section className="card auth-card">
      <div className="auth-card-title"><span className="capture-icon">{setup ? <ShieldCheck size={19} /> : <LockKeyhole size={19} />}</span><h2>{setup ? '创建管理员' : '员工登录'}</h2></div>
      <p>{setup ? '首次使用请设置管理员账号，登录后即可创建其他员工。' : '使用管理员为你开通的账号登录。'}</p>
      <form className="form-stack" onSubmit={submit}>
        <label className="field"><span>账号</span><input name="username" required autoFocus autoComplete="username" maxLength={32} placeholder="字母或数字开头" /></label>
        {setup && <label className="field"><span>姓名</span><input name="name" required maxLength={32} autoComplete="name" /></label>}
        <label className="field"><span>密码</span><input name="password" type="password" required minLength={8} maxLength={128} autoComplete={setup ? 'new-password' : 'current-password'} placeholder={setup ? '至少 8 个字符' : undefined} /></label>
        {setup && <label className="field"><span>确认密码</span><input name="confirmPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" /></label>}
        {legacy && <label className="legacy-option"><input className="check-input" type="checkbox" checked={importLegacy} onChange={(event) => setImportLegacy(event.target.checked)} /><span>将当前浏览器的旧项目、待办和历史导入团队工作区</span></label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="button primary auth-submit" disabled={busy}>{busy ? '正在提交…' : setup ? '创建并登录' : '登录'}</button>
      </form>
    </section>
  </main>;
}

export function MemberPanel({ members, user, onAdd, onManage, onDepartments }) {
  return <section className="card member-panel" aria-labelledby="members-title">
    <div className="card-header task-header">
      <div className="card-heading"><h2 id="members-title">员工账号</h2><p>{members.length} 个账号</p></div>
      <div className="header-actions">
        {onDepartments && <button type="button" className="button secondary" onClick={onDepartments}><Building2 size={16} /> 部门管理</button>}
        <button type="button" className="button primary" onClick={onAdd}><Plus size={17} /> 新建员工</button>
      </div>
    </div>
    <div className="team-table-scroll"><table className="team-table"><thead><tr><th>姓名</th><th>账号</th><th>部门</th><th>角色</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>{members.map((member) => <tr key={member.id}>
        <td><strong>{member.name}</strong>{member.id === user.id && <small> 当前账号</small>}</td><td>{member.username}</td>
        <td>{member.departmentName || '未分配'}</td><td>{roleLabels[member.role]}</td>
        <td><span className={'member-status ' + (member.active ? 'enabled' : 'inactive')}>{member.active ? '启用' : '停用'}</span></td>
        <td>{member.id !== user.id && <button type="button" className="text-button" onClick={() => onManage(member)} aria-label={'管理 ' + member.name}>管理</button>}</td>
      </tr>)}</tbody></table></div>
  </section>;
}

export function MemberDialog({ member, departments = [], onClose, onSubmit }) {
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const fields = Object.fromEntries(form);
    const data = !member
      ? { type: 'create', username: fields.username, name: fields.name, role: fields.role, password: fields.password, departmentId: fields.departmentId }
      : reset ? { type: 'reset', id: member.id, password: fields.password }
        : { type: 'update', id: member.id, role: fields.role, active: form.has('active'), departmentId: fields.departmentId };
    setBusy(true);
    setError('');
    try {
      await onSubmit('members', data);
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={reset ? '重置员工密码' : member ? '管理员工' : '新建员工'} description={member?.name} icon={UsersRound} onClose={onClose}>
    <form key={reset ? 'reset' : 'account'} onSubmit={submit}>
      <div className="dialog-body form-stack">
        {!member && <>
          <label className="field"><span>姓名</span><input name="name" required maxLength={32} autoComplete="off" /></label>
          <label className="field"><span>账号</span><input name="username" required minLength={2} maxLength={32} autoComplete="off" /></label>
        </>}
        {!reset && <label className="field"><span>角色</span><select className="team-select" name="role" defaultValue={member?.role ?? 'employee'}>
          {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>}
        {!reset && departments.length > 0 && <label className="field"><span>部门</span><select className="team-select" name="departmentId" defaultValue={member?.departmentId ?? departments[0]?.id}>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select></label>}
        {member && !reset && <label className="legacy-option"><input className="check-input" name="active" type="checkbox" defaultChecked={Boolean(member.active)} />允许此员工登录</label>}
        {(!member || reset) && <label className="field"><span>{reset ? '新密码' : '初始密码'}</span><input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" placeholder="至少 8 个字符" /></label>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <div className="dialog-footer">
        {member && !reset && <button type="button" className="button secondary footer-start" disabled={busy} onClick={() => { setReset(true); setError(''); }}><KeyRound size={16} /> 重置密码</button>}
        <button type="button" className="button secondary" disabled={busy} onClick={reset ? () => { setReset(false); setError(''); } : onClose}>{reset ? '返回' : '取消'}</button>
        <button type="submit" className="button primary" disabled={busy}>{busy ? '正在提交…' : reset ? '确认重置' : '保存账号'}</button>
      </div>
    </form>
  </Dialog>;
}

export function DepartmentDialog({ departments, onClose, onSubmit }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(payload) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit('departments', payload);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title="部门管理" description="员工与项目按部门隔离，只有管理员能看到全部数据。" icon={Building2} onClose={onClose}>
    <div className="dialog-body form-stack">
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault();
        const value = name.trim();
        if (!value) return;
        run({ type: 'create', name: value }).then(() => setName(''));
      }}>
        <label className="field"><span>新增部门</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={30} placeholder="例如 研发部" /></label>
        <button className="button secondary" type="submit" disabled={busy || !name.trim()}>添加部门</button>
      </form>
      <ul className="dept-list">
        {departments.map((department) => <li key={department.id}>
          {editing?.id === department.id ? <>
            <input className="dept-input" value={editing.name} autoFocus maxLength={30}
              onChange={(event) => setEditing({ id: department.id, name: event.target.value })}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (editing.name.trim()) run({ type: 'rename', id: department.id, name: editing.name.trim() }); setEditing(null); } }} />
            <button type="button" className="text-button" disabled={busy} onClick={() => { if (editing.name.trim()) run({ type: 'rename', id: department.id, name: editing.name.trim() }); setEditing(null); }}>保存</button>
            <button type="button" className="text-button" onClick={() => setEditing(null)}>取消</button>
          </> : <>
            <span>{department.name}</span>
            <button type="button" className="text-button" disabled={busy} onClick={() => setEditing({ id: department.id, name: department.name })}>重命名</button>
            <button type="button" className="text-button" disabled={busy} onClick={() => run({ type: 'delete', id: department.id })}>删除</button>
          </>}
        </li>)}
      </ul>
      {departments.length === 0 && <p className="date-note">还没有部门。</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <div className="dialog-footer"><button type="button" className="button primary" onClick={onClose}>完成</button></div>
  </Dialog>;
}

export function AccountDialog({ user, onClose, onSubmit }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(path, body) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit(path, body);
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title="账号设置" description={user.name + ' · ' + roleLabels[user.role]} icon={LockKeyhole} onClose={onClose}>
    <form onSubmit={(event) => {
      event.preventDefault();
      run('password', Object.fromEntries(new FormData(event.currentTarget)));
    }}>
      <div className="dialog-body form-stack">
        <label className="field"><span>当前密码</span><input name="currentPassword" type="password" required maxLength={128} autoComplete="current-password" /></label>
        <label className="field"><span>新密码</span><input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" placeholder="至少 8 个字符" /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <div className="dialog-footer">
        <button type="button" className="button secondary footer-start" disabled={busy} onClick={() => run('logout', {})}><LogOut size={15} /> 退出登录</button>
        <button type="submit" className="button primary" disabled={busy}>修改密码</button>
      </div>
    </form>
  </Dialog>;
}
