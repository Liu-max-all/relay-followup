import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight, CheckCircle2, ChevronRight, Database, History, LayoutGrid, Menu, Plus, Search, Sparkles, X,
} from 'lucide-react';
import {
  Capture, Hero, ImportDialog, ImportHistory, Metrics, ProjectDialog, ProjectDot, ReviewDialog, SearchDialog, TaskDialog, TaskTable,
} from './components.jsx';
import { isOverdue, parseDeadline, taskDeadline, todayInShanghai } from './deadlines.mjs';
import { extractDemoTasks } from './extraction.mjs';
import { loadWorkspace, needsReview, projectColors, storageKey } from './workspace.mjs';
import './styles.css';

const runtime = globalThis.relayRuntime ?? { server: false, model: false };

function Sidebar({ projects, tasks, section, activeProject, isOpen, onClose, onTasks, onHistory, onProject, onNewProject }) {
  return (
    <>
      {isOpen && <button className="mobile-backdrop" onClick={onClose} aria-label="关闭导航" />}
      <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}>
        <button className="brand" onClick={onTasks} aria-label="Relay 项目跟进，返回全部待办">
          <span className="brand-mark"><Sparkles size={22} strokeWidth={2.15} /></span><span><strong>Relay</strong><small>项目跟进</small></span>
        </button>
        <div className="workspace-label"><span className="workspace-avatar">青</span><div><strong>青岚工作室</strong><small>项目工作区</small></div></div>
        <nav className="main-nav" aria-label="工作区导航">
          <div className="nav-label">工作区</div>
          <button className={`nav-button ${section === 'tasks' && activeProject === 'all' ? 'nav-active' : ''}`} onClick={onTasks} aria-current={section === 'tasks' && activeProject === 'all' ? 'page' : undefined}><LayoutGrid size={17} /> <span>全部待办</span></button>
          <button className={`nav-button ${section === 'history' ? 'nav-active' : ''}`} onClick={onHistory} aria-current={section === 'history' ? 'page' : undefined}><History size={17} /> <span>提取历史</span></button>
        </nav>
        <nav className="project-nav" aria-label="项目">
          <div className="nav-label project-label"><span>项目</span><button className="icon-button add-project" onClick={onNewProject} title="新建项目" aria-label="新建项目"><Plus size={16} /></button></div>
          {projects.map((project) => {
            const active = section === 'tasks' && activeProject === project.id;
            return <button key={project.id} className={`nav-button project-nav-button ${active ? 'nav-active' : ''}`} onClick={() => onProject(project.id)} aria-current={active ? 'page' : undefined}>
              <ProjectDot color={project.color} /><span>{project.name}</span><small>{tasks.filter((task) => task.projectId === project.id && !task.done).length}</small>
            </button>;
          })}
        </nav>
        <div className="sidebar-footer"><Database size={16} /><span><strong>本机保存</strong><small>记录保存在当前浏览器</small></span></div>
      </aside>
    </>
  );
}

function Topbar({ title, onMenu, onSearch, onNew }) {
  return (
    <header className="topbar">
      <button className="icon-button mobile-menu" onClick={onMenu} title="打开导航" aria-label="打开导航"><Menu size={21} /></button>
      <div className="breadcrumb"><span>工作区</span><ChevronRight size={14} /><strong>{title}</strong></div>
      <div className="topbar-actions">
        <button className="search-button" onClick={onSearch} aria-label="搜索待办"><Search size={16} /><span>搜索待办</span><kbd>Ctrl K</kbd></button>
        <button className="button primary top-add" onClick={onNew}><Plus size={17} /> 新建待办</button>
      </div>
    </header>
  );
}

function App() {
  const [workspace, setWorkspace] = useState(loadWorkspace);
  const [section, setSection] = useState('tasks');
  const [activeProject, setActiveProject] = useState('all');
  const [filter, setFilter] = useState('all');
  const [sortByDue, setSortByDue] = useState(false);
  const [captureProject, setCaptureProject] = useState(workspace.projects[0].id);
  const [record, setRecord] = useState('');
  const [recordDate, setRecordDate] = useState(todayInShanghai);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [pendingReview, setPendingReview] = useState(null);
  const [notice, setNotice] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const sourceInput = useRef(null);
  const { projects, tasks, imports } = workspace;
  const isHistory = section === 'history';
  const project = projects.find(({ id }) => id === activeProject);
  const title = isHistory ? '提取历史' : project?.name || '全部待办';
  const currentTasks = project ? tasks.filter((task) => task.projectId === project.id) : tasks;
  const today = todayInShanghai();
  const buckets = {
    all: currentTasks,
    pending: currentTasks.filter((task) => !task.done),
    done: currentTasks.filter((task) => task.done),
    review: currentTasks.filter(needsReview),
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
      if (event.key === storageKey) setWorkspace(loadWorkspace());
    };
    window.addEventListener('keydown', keyHandler);
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener('keydown', keyHandler);
      window.removeEventListener('storage', storageHandler);
    };
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const close = () => setDialog(null);

  function save(next, message = '') {
    setWorkspace(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      if (message) setNotice({ text: message });
    } catch {
      setNotice({ text: '更新已生效。浏览器存储不可用，刷新后可能丢失。', error: true });
    }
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
    setDialog({ kind: 'task', initial: { title: '', owner: '', due: '', dueDate: '', projectId: project?.id ?? targetProject.id, done: false } });
  }

  function saveTask(draft) {
    const entry = { ...draft, title: draft.title.trim(), owner: draft.owner.trim(), dueDate: taskDeadline(draft), id: draft.id ?? crypto.randomUUID() };
    if (!entry.title) return;
    const nextTasks = draft.id ? tasks.map((task) => task.id === draft.id ? { ...entry, done: task.done } : task) : [entry, ...tasks];
    save({ ...workspace, tasks: nextTasks }, draft.id ? '待办已更新' : '待办已创建');
    if (!draft.id) openTasks(project ? entry.projectId : 'all');
    close();
  }

  function toggleTask(id) {
    save({ ...workspace, tasks: tasks.map((task) => task.id === id ? { ...task, done: !task.done } : task) });
  }

  function deleteTask(id) {
    save({ ...workspace, tasks: tasks.filter((task) => task.id !== id) }, '待办已删除');
    close();
  }

  function addProject(name) {
    const entry = { id: crypto.randomUUID(), name, color: projectColors[projects.length % projectColors.length] };
    save({ ...workspace, projects: [...projects, entry] }, '项目已创建');
    openTasks(entry.id);
    close();
  }

  async function extract(event) {
    event.preventDefault();
    const text = record.trim();
    if (!text || busy || pendingReview || !recordDate) return;
    setBusy(true);
    setError('');
    try {
      let result;
      if (runtime.server) {
        const response = await fetch('/api/extract', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
        result = await response.json();
        if (!response.ok) throw new Error(result.error || '提取失败，请稍后再试。');
      } else {
        result = { tasks: extractDemoTasks(text), mode: 'demo' };
      }
      if (!result.tasks.length) {
        setError('没有识别到明确待办。可以补充具体行动，或手动新建待办。');
        return;
      }
      setPendingReview({
        ...result, text, recordDate, projectId: targetProject.id,
        tasks: result.tasks.map((task) => ({ ...task, dueDate: parseDeadline(task.due, recordDate) })),
      });
      setDialog((current) => current ?? { kind: 'review' });
    } catch (failure) {
      setError(failure.message || '暂时无法提取，请稍后再试。');
    } finally {
      setBusy(false);
    }
  }

  function updateReview(index, field, value) {
    setPendingReview((current) => ({
      ...current,
      tasks: current.tasks.map((task, row) => row === index ? { ...task, [field]: value } : task),
    }));
  }

  function saveExtracted(selected) {
    const { projectId, text, mode, recordDate: importedDate } = pendingReview;
    const created = selected.map((task) => ({
      id: crypto.randomUUID(), title: task.title.trim(), owner: task.owner.trim(), due: task.due,
      dueDate: taskDeadline(task), source: task.source, projectId, done: false,
    }));
    const imported = { id: crypto.randomUUID(), projectId, text, mode, recordDate: importedDate, at: new Date().toISOString(), tasks: created };
    save({ ...workspace, tasks: [...created, ...tasks], imports: [imported, ...imports] }, `已保存 ${created.length} 条待办`);
    setPendingReview(null);
    setRecord('');
    setRecordDate(todayInShanghai());
    openTasks(project ? projectId : 'all');
    close();
  }

  const editTask = (task) => setDialog({ kind: 'task', initial: task });

  return (
    <div className="app-shell">
      <Sidebar projects={projects} tasks={tasks} section={section} activeProject={activeProject} isOpen={mobileNav} onClose={() => setMobileNav(false)} onTasks={() => openTasks()} onHistory={openHistory} onProject={openTasks} onNewProject={() => { setMobileNav(false); setDialog({ kind: 'project' }); }} />
      <div className="app-body">
        <Topbar title={title} onMenu={() => setMobileNav((value) => !value)} onSearch={() => setDialog({ kind: 'search' })} onNew={newTask} />
        <main className="content">
          {isHistory ? (
            <><Hero title="提取历史" description="回看导入的会议记录、群聊原文和已保存的待办。" history /><ImportHistory entries={imports} projects={projects} onOpen={(entry) => setDialog({ kind: 'import', entry })} onBack={() => openTasks()} /></>
          ) : (
            <>
              <Hero title={project?.name || '项目待办'} description={project ? '查看这个项目的待办和需要确认的事项。' : '把群聊和会议记录里的行动项，变成可跟进的项目待办。'}
                captureLabel={pendingReview ? '继续核对' : '从记录提取'} onCapture={() => pendingReview ? setDialog({ kind: 'review' }) : sourceInput.current?.focus()} />
              <Metrics counts={counts} filter={filter} onFilter={setFilter} />
              <div className="work-grid">
                <TaskTable title={project?.name || '全部项目'} tasks={visibleTasks} projects={projects} today={today} overdueCount={counts.overdue} filter={filter} sortByDue={sortByDue} onFilter={setFilter} onSort={() => setSortByDue((current) => !current)} onToggle={toggleTask} onEdit={editTask} />
                <Capture text={record} projectId={pendingReview?.projectId ?? targetProject.id} projects={projects} model={runtime.model}
                  busy={busy} pendingCount={pendingReview?.tasks.length ?? 0} error={error} sourceInput={sourceInput} recordDate={recordDate}
                  onText={(value) => { setRecord(value); setError(''); }} onProject={setCaptureProject} onDate={setRecordDate} onExtract={extract}
                  onReview={() => setDialog({ kind: 'review' })} onDiscard={() => setPendingReview(null)} />
              </div>
            </>
          )}
        </main>
      </div>
      {dialog?.kind === 'task' && <TaskDialog key={dialog.initial.id ?? 'new'} initial={dialog.initial} projects={projects} onClose={close} onSave={saveTask} onDelete={deleteTask} />}
      {dialog?.kind === 'project' && <ProjectDialog projects={projects} onClose={close} onSave={addProject} />}
      {dialog?.kind === 'review' && pendingReview && <ReviewDialog result={pendingReview} project={projects.find(({ id }) => id === pendingReview.projectId)} existingTasks={tasks} onChange={updateReview} onClose={close} onSave={saveExtracted} />}
      {dialog?.kind === 'import' && <ImportDialog entry={dialog.entry} project={projects.find(({ id }) => id === dialog.entry.projectId)} onClose={close} />}
      {dialog?.kind === 'search' && <SearchDialog tasks={tasks} projects={projects} onClose={close} onSelect={editTask} />}
      {notice && <div role="status" className={`toast ${notice.error ? 'toast-error' : ''}`}>{notice.error ? <ArrowUpRight size={18} /> : <CheckCircle2 size={18} />}<span>{notice.text}</span><button className="icon-button" aria-label="关闭提示" onClick={() => setNotice(null)}><X size={15} /></button></div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
