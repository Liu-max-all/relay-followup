import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight, CheckCircle2, ChevronRight, Database, History, LayoutGrid, Menu, Plus, Search, Sparkles, UserRound, UsersRound, X,
} from 'lucide-react';
import {
  Capture, Hero, ImportDialog, ImportHistory, InsightDialog, InsightStrip, Metrics, MoveProjectDialog, ProjectDialog, ProjectDot, ReviewDialog, SearchDialog, TaskDialog, TaskTable,
} from './components.jsx';
import { isOverdue, parseDeadline, taskDeadline, todayInShanghai } from './deadlines.mjs';
import { extractDemoTasks } from './extraction.mjs';
import { canManageProjects, matchAssignee, roleLabels } from './roles.mjs';
import { AccountDialog, DepartmentDialog, MemberDialog, MemberPanel, TeamGate } from './team-access.jsx';
import { loadWorkspace, needsReview, projectColors, storageKey } from './workspace.mjs';
import './styles.css';

const runtime = globalThis.relayRuntime ?? { server: false, model: false };

// 兜底：任何渲染异常都不应该变成白屏
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return <main className="team-loading">
        <Sparkles size={23} />
        <h1>Relay</h1>
        <p>页面渲染出错了：{this.state.error.message || '未知错误'}</p>
        <button type="button" className="button primary" onClick={() => window.location.reload()}>刷新重试</button>
      </main>;
    }
    return this.props.children;
  }
}

function Sidebar({ projects, tasks, departments = [], section, activeProject, isOpen, onClose, onTasks, onHistory, onProject, onNewProject, onMembers, user }) {
  const openTasksFor = (project) => tasks.filter((task) => task.projectId === project.id && !task.done).length;
  const renderProject = (project) => {
    const active = section === 'tasks' && activeProject === project.id;
    return <button key={project.id} className={`nav-button project-nav-button ${active ? 'nav-active' : ''}`} onClick={() => onProject(project.id)} aria-current={active ? 'page' : undefined}>
      <ProjectDot color={project.color} /><span>{project.name}</span><small>{openTasksFor(project)}</small>
    </button>;
  };
  const groups = departments.length > 1
    ? departments
      .map((department) => ({ id: department.id, name: department.name, list: projects.filter((project) => project.departmentId === department.id) }))
      .filter((group) => group.list.length > 0)
    : [];
  const unassigned = projects.filter((project) => !departments.some((department) => department.id === project.departmentId));
  if (departments.length > 1 && unassigned.length) groups.push({ id: 'unassigned', name: '未分配部门', list: unassigned });
  return (
    <>
      {isOpen && <button className="mobile-backdrop" onClick={onClose} aria-label="关闭导航" />}
      <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}>
        <button className="brand" onClick={onTasks} aria-label="Relay 项目跟进，返回全部待办">
          <span className="brand-mark"><Sparkles size={22} strokeWidth={2.15} /></span><span><strong>Relay</strong><small>项目跟进</small></span>
        </button>
        <div className="workspace-label"><span className="workspace-avatar">{user ? <UsersRound size={16} /> : '青'}</span><div><strong>{user ? '团队工作区' : '青岚工作室'}</strong><small>{user ? roleLabels[user.role] : '项目工作区'}</small></div></div>
        <nav className="main-nav" aria-label="工作区导航">
          <div className="nav-label">工作区</div>
          <button className={`nav-button ${section === 'tasks' && activeProject === 'all' ? 'nav-active' : ''}`} onClick={onTasks} aria-current={section === 'tasks' && activeProject === 'all' ? 'page' : undefined}><LayoutGrid size={17} /> <span>{user?.role === 'employee' ? '我的待办' : '全部待办'}</span></button>
          {onHistory && <button className={`nav-button ${section === 'history' ? 'nav-active' : ''}`} onClick={onHistory} aria-current={section === 'history' ? 'page' : undefined}><History size={17} /> <span>提取历史</span></button>}
          {onMembers && <button className={`nav-button ${section === 'members' ? 'nav-active' : ''}`} onClick={onMembers} aria-current={section === 'members' ? 'page' : undefined}><UsersRound size={17} /> <span>员工权限</span></button>}
        </nav>
        <nav className="project-nav" aria-label="项目">
          <div className="nav-label project-label"><span>项目</span>{onNewProject && <button className="icon-button add-project" onClick={onNewProject} title="新建项目" aria-label="新建项目"><Plus size={16} /></button>}</div>
          {groups.length
            ? groups.map((group) => <div className="project-group" key={group.id}>
              <div className="project-group-label"><span>{group.name}</span><small>{group.list.length}</small></div>
              {group.list.map(renderProject)}
            </div>)
            : projects.map(renderProject)}
        </nav>
        <div className="sidebar-footer"><Database size={16} /><span><strong>{user ? '团队数据' : '本机保存'}</strong><small>{user ? '保存在本机服务中' : '记录保存在当前浏览器'}</small></span></div>
      </aside>
    </>
  );
}

function Topbar({ title, onMenu, onSearch, onNew, user, onAccount }) {
  return (
    <header className="topbar">
      <button className="icon-button mobile-menu" onClick={onMenu} title="打开导航" aria-label="打开导航"><Menu size={21} /></button>
      <div className="breadcrumb"><span>工作区</span><ChevronRight size={14} /><strong>{title}</strong></div>
      <div className="topbar-actions">
        <button className="search-button" onClick={onSearch} aria-label="搜索待办"><Search size={16} /><span>搜索待办</span><kbd>Ctrl K</kbd></button>
        {onNew && <button className="button primary top-add" onClick={onNew}><Plus size={17} /> 新建待办</button>}
        {user && <button className="account-button" type="button" onClick={onAccount} aria-label="账号设置" title={user.name + ' · ' + roleLabels[user.role]}>
          <UserRound size={16} /><span><strong>{user.name}</strong><small>{roleLabels[user.role]}</small></span>
        </button>}
      </div>
    </header>
  );
}

function App({ team }) {
  const [browserWorkspace, setBrowserWorkspace] = useState(() => team ? null : loadWorkspace());
  const workspace = team?.workspace ?? browserWorkspace;
  const user = team?.user;
  const canManage = !user || canManageProjects(user.role);
  const isAdmin = user?.role === 'admin';
  const [section, setSection] = useState('tasks');
  const [activeProject, setActiveProject] = useState('all');
  const [filter, setFilter] = useState('all');
  const [sortByDue, setSortByDue] = useState(false);
  const [captureProject, setCaptureProject] = useState(workspace.projects[0]?.id ?? '');
  const [record, setRecord] = useState('');
  const [recordDate, setRecordDate] = useState(todayInShanghai);
  const [busy, setBusy] = useState(false);
  const [extractionError, setExtractionError] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [pendingReview, setPendingReview] = useState(null);
  const [notice, setNotice] = useState(null);
  const [report, setReport] = useState(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [submissionError, setSubmissionError] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const sourceInput = useRef(null);
  const saving = useRef(false);
  const { projects, tasks, imports } = workspace;
  const isHistory = canManage && section === 'history';
  const isMembers = isAdmin && section === 'members';
  const project = projects.find(({ id }) => id === activeProject);
  const title = isMembers ? '员工权限' : isHistory ? '提取历史' : project?.name || (canManage ? '全部待办' : '我的待办');
  const currentTasks = project ? tasks.filter((task) => task.projectId === project.id) : tasks;
  const today = todayInShanghai();
  const buckets = {
    all: currentTasks,
    pending: currentTasks.filter((task) => !task.done),
    done: currentTasks.filter((task) => task.done),
    review: currentTasks.filter((task) => needsReview(task) || Boolean(team && canManage && !task.done && !task.assigneeId)),
    overdue: currentTasks.filter((task) => isOverdue(task, today)),
  };
  const visibleTasks = sortByDue ? [...buckets[filter]].sort((left, right) =>
    (taskDeadline(left) || '9999-12-32').localeCompare(taskDeadline(right) || '9999-12-32')) : buckets[filter];
  const counts = Object.fromEntries(Object.entries(buckets).map(([key, entries]) => [key, entries.length]));
  const targetProject = projects.find(({ id }) => id === captureProject) ?? projects[0];

  useEffect(() => {
    const keyHandler = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setDialog((current) => current ?? { kind: 'search' });
      }
    };
    const storageHandler = (event) => {
      if (!user && event.key === storageKey) setBrowserWorkspace(loadWorkspace());
    };
    window.addEventListener('keydown', keyHandler);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener('keydown', keyHandler);
      window.removeEventListener('storage', storageHandler);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const close = () => setDialog(null);

  useEffect(() => { setSubmissionError(''); }, [dialog]);

  async function save(next, message, action) {
    if (team) {
      if (saving.current) return false;
      saving.current = true;
      setSubmissionError('');
      try {
        await team.mutate('actions', action);
        if (message) setNotice({ text: message });
        return true;
      } catch (failure) {
        setSubmissionError(failure.message);
        setNotice({ text: failure.message, error: true });
        return false;
      } finally {
        saving.current = false;
      }
    }
    setBrowserWorkspace(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      if (message) setNotice({ text: message });
    } catch {
      setNotice({ text: '更新已生效。浏览器存储不可用，刷新后可能丢失。', error: true });
    }
    return true;
  }

  function openTasks(projectId = 'all') {
    setSection('tasks');
    setActiveProject(projectId);
    setFilter('all');
    setMobileNav(false);
    if (projectId !== 'all') setCaptureProject(projectId);
  }

  function openHistory() {
    setSection('history');
    setMobileNav(false);
  }

  function newTask() {
    setDialog({ kind: 'task', initial: { title: '', owner: '', assigneeId: '', due: '', dueDate: '', projectId: project?.id ?? targetProject?.id ?? '', done: false } });
  }

  async function saveTask(draft) {
    const entry = { ...draft, title: draft.title.trim(), owner: draft.owner.trim(), dueDate: taskDeadline(draft), id: draft.id ?? crypto.randomUUID() };
    if (!entry.title) return;
    const nextTasks = draft.id ? tasks.map((task) => task.id === draft.id ? { ...entry, done: task.done } : task) : [entry, ...tasks];
    if (!(await save({ ...workspace, tasks: nextTasks }, draft.id ? '待办已更新' : '待办已创建', { type: 'task', task: entry }))) return;
    if (!draft.id) openTasks(project ? entry.projectId : 'all');
    close();
  }

  function toggleTask(id) {
    const selected = tasks.find((task) => task.id === id);
    if (!selected) return;
    save({ ...workspace, tasks: tasks.map((task) => task.id === id ? { ...task, done: !selected.done } : task) }, '', { type: 'status', id, done: !selected.done });
  }

  async function deleteTask(id, version) {
    if (await save({ ...workspace, tasks: tasks.filter((task) => task.id !== id) }, '待办已删除', { type: 'delete', id, version })) close();
  }

  async function addProject(name, departmentId) {
    const entry = { id: crypto.randomUUID(), name, color: projectColors[projects.length % projectColors.length], departmentId };
    if (!(await save({ ...workspace, projects: [...projects, entry] }, '项目已创建', { type: 'project', project: entry }))) return;
    openTasks(entry.id);
    close();
  }

  async function moveProject(departmentId) {
    if (!project) return;
    const entry = { ...project, departmentId };
    if (!(await save({ ...workspace, projects: projects.map((item) => item.id === project.id ? entry : item) }, '项目已移动到新部门', { type: 'move-project', id: project.id, departmentId }))) return;
    close();
  }

  async function extract(useRules) {
    const text = record.trim();
    if (!canManage || !targetProject || !text || busy || pendingReview || !recordDate) return;
    setBusy(true);
    setExtractionError(null);
    try {
      let result;
      if (runtime.server && !useRules) {
        const response = await fetch('/api/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
        result = await response.json();
        if (!response.ok) {
          const needsAccess = [401, 403].includes(response.status);
          if (team && needsAccess) team.refresh();
          setExtractionError({ message: result?.error || '提取失败，请稍后再试。', canUseRules: !needsAccess && result?.fallback === true });
          return;
        }
      } else {
        result = { tasks: extractDemoTasks(text), mode: 'demo' };
      }
      if (!result.tasks.length) {
        setExtractionError({ message: '没有识别到明确待办。可以补充具体行动，或手动新建待办。' });
        return;
      }
      setPendingReview({
        ...result, text, recordDate, projectId: targetProject.id,
        tasks: result.tasks.map((task) => ({
          ...task, dueDate: parseDeadline(task.due, recordDate),
          assigneeId: team ? matchAssignee(team.people, task.owner) : undefined,
        })),
      });
      setDialog((current) => current ?? { kind: 'review' });
    } catch {
      setExtractionError({ message: '暂时无法提取，请稍后再试。' });
    } finally {
      setBusy(false);
    }
  }

  async function openReport() {
    setDialog({ kind: 'report' });
    if (report || reportBusy) return;
    setReportBusy(true);
    setReportError('');
    try {
      const response = await fetch('/api/insights', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || '生成失败，请稍后再试。');
      setReport({ text: result.report, mode: result.mode, note: result.note });
    } catch (error) {
      setReportError(error.message);
    } finally {
      setReportBusy(false);
    }
  }

  function updateReview(index, field, value) {
    const fields = { [field]: value };
    if (team && field === 'owner') fields.assigneeId = matchAssignee(team.people, value);
    if (team && field === 'assigneeId') {
      const person = team.people.find((entry) => entry.id === value);
      if (person) fields.owner = person.name;
    }
    setPendingReview((current) => ({
      ...current,
      tasks: current.tasks.map((task, row) => row === index ? { ...task, ...fields } : task),
    }));
  }

  async function saveExtracted(selected) {
    const { projectId, text, mode, recordDate: importedDate } = pendingReview;
    const created = selected.map((task) => ({
      id: crypto.randomUUID(), title: task.title.trim(), owner: task.owner.trim(), due: task.due,
      dueDate: taskDeadline(task), source: task.source, projectId, done: false, assigneeId: task.assigneeId,
    }));
    const imported = { id: crypto.randomUUID(), projectId, text, mode, recordDate: importedDate, at: new Date().toISOString(), tasks: created };
    if (!(await save({ ...workspace, tasks: [...created, ...tasks], imports: [imported, ...imports] }, `已保存 ${created.length} 条待办`, { type: 'import', entry: imported, tasks: created }))) return;
    setPendingReview(null);
    setRecord('');
    setRecordDate(todayInShanghai());
    openTasks(project ? projectId : 'all');
    close();
  }

  const editTask = (task) => setDialog({ kind: 'task', initial: task });

  return (
    <div className="app-shell">
      <Sidebar projects={projects} tasks={tasks} departments={team?.departments ?? []} section={section} activeProject={project?.id ?? 'all'} user={user} isOpen={mobileNav}
        onClose={() => setMobileNav(false)} onTasks={() => openTasks()} onHistory={canManage ? openHistory : undefined} onProject={openTasks}
        onNewProject={canManage ? () => { setMobileNav(false); setDialog({ kind: 'project' }); } : undefined}
        onMembers={isAdmin ? () => { setMobileNav(false); setSection('members'); } : undefined} />
      <div className="app-body">
        <Topbar title={title} onMenu={() => setMobileNav((value) => !value)} onSearch={() => setDialog({ kind: 'search' })}
          onNew={canManage ? newTask : undefined} user={user} onAccount={() => setDialog({ kind: 'account' })} />
        <main className="content">
          {team?.connectionError && <p className="connection-note" role="status">团队服务暂时无法连接。</p>}
          {isMembers ? (
            <><Hero title="员工权限" description="创建账号、分配角色，或停用员工登录。" history />
              <MemberPanel members={team.members} user={user} onAdd={() => setDialog({ kind: 'member' })} onManage={(member) => setDialog({ kind: 'member', member })} onDepartments={isAdmin ? () => setDialog({ kind: 'department' }) : undefined} /></>
          ) : isHistory ? (
            <><Hero title="提取历史" description="回看导入的会议记录、群聊原文和已保存的待办。" history /><ImportHistory entries={imports} projects={projects} onOpen={(entry) => setDialog({ kind: 'import', entry })} onBack={() => openTasks()} /></>
          ) : (
            <>
              <Hero title={project?.name || (canManage ? '项目待办' : '我的待办')}
                description={canManage ? '把群聊和会议记录里的行动项，变成可跟进的项目待办。' : '查看分配给你的任务、截止日期和完成状态。'}
                captureLabel={pendingReview ? '继续核对' : '从记录提取'} onCapture={canManage ? () => pendingReview ? setDialog({ kind: 'review' }) : sourceInput.current?.focus() : undefined}
                onReport={team && canManage ? openReport : undefined} />
              <Metrics counts={counts} filter={filter} onFilter={setFilter} />
              {canManage && <InsightStrip insights={team?.insights} />}
              <div className={canManage ? 'work-grid' : 'work-grid employee-grid'}>
                <TaskTable title={project?.name || (canManage ? '全部项目' : '分配给我的任务')} tasks={visibleTasks} projects={projects} today={today} overdueCount={counts.overdue}
                  projectDepartment={project ? (team?.departments ?? []).find((department) => department.id === project.departmentId)?.name : undefined}
                  onMoveProject={isAdmin && project ? () => setDialog({ kind: 'move-project' }) : undefined}
                  editable={canManage} showAssignment={Boolean(team && canManage)} filter={filter} sortByDue={sortByDue} onFilter={setFilter} onSort={() => setSortByDue((current) => !current)} onToggle={toggleTask} onEdit={editTask} />
                {canManage && <Capture text={record} projectId={pendingReview?.projectId ?? targetProject?.id ?? ''} projects={projects} model={runtime.model}
                  busy={busy} pendingCount={pendingReview?.tasks.length ?? 0} error={extractionError} sourceInput={sourceInput} recordDate={recordDate}
                  onText={(value) => { setRecord(value); setExtractionError(null); }} onProject={setCaptureProject} onDate={setRecordDate} onExtract={extract}
                  onReview={() => setDialog({ kind: 'review' })} onDiscard={() => setPendingReview(null)} />}
              </div>
            </>
          )}
        </main>
      </div>
      {dialog?.kind === 'task' && (canManage || tasks.some((task) => task.id === dialog.initial.id)) && <TaskDialog key={dialog.initial.id ?? 'new'}
        initial={canManage ? dialog.initial : tasks.find((task) => task.id === dialog.initial.id)} projects={projects} people={team?.people}
        readOnly={!canManage} error={submissionError} onClose={close} onSave={saveTask} onDelete={deleteTask} />}
      {canManage && dialog?.kind === 'project' && <ProjectDialog projects={projects} departments={team?.departments} defaultDepartmentId={user?.departmentId} error={submissionError} onClose={close} onSave={addProject} />}
      {canManage && dialog?.kind === 'review' && pendingReview && <ReviewDialog result={pendingReview} project={projects.find(({ id }) => id === pendingReview.projectId)}
        existingTasks={tasks} people={team?.people} error={submissionError} onChange={updateReview} onClose={close} onSave={saveExtracted} />}
      {canManage && dialog?.kind === 'import' && <ImportDialog entry={dialog.entry} project={projects.find(({ id }) => id === dialog.entry.projectId)} onClose={close} />}
      {team && dialog?.kind === 'account' && <AccountDialog user={user} onSubmit={team.mutate} onClose={close} />}
      {isAdmin && dialog?.kind === 'member' && <MemberDialog member={dialog.member} departments={team?.departments ?? []} onSubmit={team.mutate} onClose={close} />}
      {isAdmin && dialog?.kind === 'department' && <DepartmentDialog departments={team?.departments ?? []} onSubmit={team.mutate} onClose={close} />}
      {isAdmin && dialog?.kind === 'move-project' && project && <MoveProjectDialog project={project} departments={team?.departments ?? []} error={submissionError} onSave={moveProject} onClose={close} />}
      {dialog?.kind === 'search' && <SearchDialog tasks={tasks} projects={projects} onClose={close} onSelect={editTask} />}
      {team && canManage && dialog?.kind === 'report' && <InsightDialog report={report?.text} mode={report?.mode} note={report?.note} loading={reportBusy} error={reportError} onClose={close} onRetry={openReport} />}
      {notice && <div role="status" className={`toast ${notice.error ? 'toast-error' : ''}`}>{notice.error ? <ArrowUpRight size={18} /> : <CheckCircle2 size={18} />}<span>{notice.text}</span><button className="icon-button" aria-label="关闭提示" onClick={() => setNotice(null)}><X size={15} /></button></div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>{runtime.team
    ? <TeamGate>{(team) => <App key={team.user.id + ':' + team.user.role} team={team} />}</TeamGate>
    : <App />}</ErrorBoundary>,
);
