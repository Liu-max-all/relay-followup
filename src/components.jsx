import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUpRight, CalendarDays, Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardList,
  Clock3, FileText, Folder, History, ListTodo, LoaderCircle, Pencil, Plus, Search, Sparkles, Trash2, UserRound, X,
} from 'lucide-react';
import { inputLimit } from './extraction.mjs';
import { formatImportedAt, sampleText } from './workspace.mjs';

export const filters = [
  { id: 'all', label: '全部' },
  { id: 'pending', label: '进行中' },
  { id: 'done', label: '已完成' },
  { id: 'review', label: '待确认' },
];

export function ProjectDot({ color }) {
  return <span className={`project-dot ${color || 'violet'}`} aria-hidden="true" />;
}

export function Hero({ title, description, history = false }) {
  return (
    <section className="hero">
      <div className="hero-content">
        <div className="hero-label">{history ? <History size={14} /> : <Sparkles size={14} />} {history ? '记录追溯' : 'AI 项目跟进助手'}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="hero-visual" aria-hidden="true">
        <span className="hero-orbit orbit-one" /><span className="hero-orbit orbit-two" />
        <span className="paper paper-back"><i /><b /><b /></span>
        <span className="paper paper-middle"><i /><b /><b /></span>
        <span className="paper paper-front"><span className="paper-check"><Check size={15} strokeWidth={2.4} /></span><b /><b /></span>
        <Sparkles className="hero-sparkle" size={27} strokeWidth={1.4} />
      </div>
    </section>
  );
}

const metrics = [
  { id: 'all', label: '待办总数', icon: ClipboardList, tone: 'violet' },
  { id: 'pending', label: '进行中', icon: Clock3, tone: 'blue' },
  { id: 'done', label: '已完成', icon: CheckCircle2, tone: 'mint' },
  { id: 'review', label: '待确认', icon: CircleHelp, tone: 'peach' },
];

export function Metrics({ counts, filter, onFilter }) {
  return (
    <div className="metrics" aria-label="待办统计">
      {metrics.map(({ id, label, icon: Icon, tone }) => (
        <button className={`metric-card ${filter === id && id !== 'all' ? 'metric-active' : ''}`} key={id} onClick={() => onFilter(id)} aria-pressed={filter === id}>
          <span className={`metric-icon ${tone}`}><Icon size={19} strokeWidth={1.8} /></span>
          <span className="metric-text"><span>{label}</span><strong>{counts[id]}</strong></span>
          <ArrowUpRight className="metric-arrow" size={15} />
        </button>
      ))}
    </div>
  );
}

export function TaskTable({ tasks, projects, title, filter, onFilter, onToggle, onEdit }) {
  return (
    <section className="card task-card" aria-labelledby="task-heading">
      <div className="card-header task-header">
        <div className="card-heading"><h2 id="task-heading">待办列表</h2><p>{title} <span className="mid-dot">·</span> {tasks.length} 项</p></div>
        <label className="small-select">
          <span className="sr-only">筛选待办状态</span><ListTodo size={15} />
          <select value={filter} onChange={(event) => onFilter(event.target.value)}>
            {filters.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
          </select>
          <ChevronDown size={13} />
        </label>
      </div>
      {tasks.length ? (
        <div className="table-scroll">
          <table className="task-table">
            <thead><tr><th scope="col">待办事项</th><th scope="col">负责人</th><th scope="col">截止时间</th><th scope="col"><span className="sr-only">操作</span></th></tr></thead>
            <tbody>
              {tasks.map((task) => {
                const project = projects.find(({ id }) => id === task.projectId);
                return (
                  <tr key={task.id} className={task.done ? 'completed-row' : undefined}>
                    <td>
                      <div className="task-cell">
                        <input type="checkbox" className="check-input" checked={task.done} aria-label={`${task.done ? '重新打开' : '完成'} ${task.title}`} onChange={() => onToggle(task.id)} />
                        <div className="task-cell-text">
                          <button className="task-name" onClick={() => onEdit(task)}>{task.title}</button>
                          {project && <span className="task-project"><ProjectDot color={project.color} />{project.name}</span>}
                        </div>
                      </div>
                    </td>
                    <td>{task.owner ? <span className="assignee"><span className={`initial ${project?.color || 'violet'}`}>{task.owner.slice(0, 1)}</span><span className="cell-ellipsis">{task.owner}</span></span> : <span className="missing">待确认</span>}</td>
                    <td>{task.due ? <span className="due"><CalendarDays size={14} /><span className="cell-ellipsis">{task.due}</span></span> : <span className="missing">待确认</span>}</td>
                    <td><button className="icon-button row-button" title="编辑待办" aria-label={`编辑 ${task.title}`} onClick={() => onEdit(task)}><Pencil size={15} /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyState icon={ListTodo} title="这里还没有待办" message={filter === 'all' ? '新建一项待办，或从会议记录中提取。' : '当前筛选条件下没有匹配的待办。'} />}
    </section>
  );
}

export function Capture({ text, projectId, projects, model, busy, error, onText, onProject, onExtract }) {
  const source = useRef(null);
  return (
    <section className="card capture-card" aria-labelledby="capture-heading">
      <div className="card-header capture-header">
        <div className="capture-title"><span className="capture-icon"><Sparkles size={19} /></span><h2 id="capture-heading">提取待办</h2></div>
        <span className={`mode ${model ? 'live' : ''}`} title={model ? '使用 DeepSeek 提取，选中的记录会发送到模型接口。' : '体验版使用本地规则提取待办。'}><i />{model ? 'DeepSeek' : '示例模式'}</span>
      </div>
      <p className="capture-intro">粘贴群聊或会议记录，提取任务、负责人和截止时间。</p>
      <form className="capture-form" onSubmit={onExtract}>
        <div className="field-heading">
          <label htmlFor="source-text">原始记录</label>
          <button className="text-button sample-button" type="button" disabled={busy || Boolean(text.trim())} onClick={() => { onText(sampleText); source.current?.focus(); }}><FileText size={14} /> 填入示例</button>
        </div>
        <textarea ref={source} id="source-text" placeholder={'在这里粘贴讨论记录…\n\n例如小李周五前发首页初稿。'} rows="6" maxLength={inputLimit} value={text} onChange={(event) => onText(event.target.value)} disabled={busy} />
        <div className="length-counter">{text.length.toLocaleString('zh-CN')} / {inputLimit.toLocaleString('zh-CN')}</div>
        <label className="field"><span>保存到项目</span>
          <span className="select-frame"><Folder size={16} /><select value={projectId} onChange={(event) => onProject(event.target.value)} disabled={busy}>
            {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select><ChevronDown size={14} /></span>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button primary extract-button" type="submit" disabled={busy || !text.trim()}>
          {busy ? <LoaderCircle size={17} className="spin" /> : <Sparkles size={17} />} {busy ? '正在提取…' : '提取待办'}
        </button>
        <p className="capture-hint">{model ? '提取时会将原始记录发送给 DeepSeek。' : '提取后可以逐项核对原话，再保存待办。'}</p>
      </form>
    </section>
  );
}

export function EmptyState({ icon: Icon, title, message }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={22} /></span><h3>{title}</h3><p>{message}</p></div>;
}

export function Dialog({ title, description, children, onClose, wide = false, icon: Icon }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''}`} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="dialog-heading">
        <div className="dialog-title">{Icon && <span className="capture-icon"><Icon size={19} /></span>}<div><h2 id={titleId}>{title}</h2>{description && <p>{description}</p>}</div></div>
        <button type="button" className="icon-button close-button" title="关闭" aria-label="关闭" onClick={onClose}><X size={19} /></button>
      </div>
      {children}
    </dialog>
  );
}

export function TaskDialog({ initial, projects, onClose, onSave, onDelete }) {
  const [draft, setDraft] = useState(initial);
  const [deleting, setDeleting] = useState(false);
  const update = (name) => (event) => setDraft({ ...draft, [name]: event.target.value });
  return (
    <Dialog title={initial.id ? '编辑待办' : '新建待办'} icon={initial.id ? Pencil : Plus} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
        <div className="dialog-body form-stack">
          <label className="field"><span>待办事项</span><input autoFocus required maxLength={120} value={draft.title} onChange={update('title')} placeholder="输入具体要完成的事项" /></label>
          <label className="field"><span>所属项目</span><span className="select-frame"><Folder size={16} /><select value={draft.projectId} onChange={update('projectId')}>
            {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select><ChevronDown size={14} /></span></label>
          <div className="field-pair">
            <label className="field"><span>负责人</span><input maxLength={32} value={draft.owner} onChange={update('owner')} placeholder="待确认" /></label>
            <label className="field"><span>截止时间</span><input maxLength={48} value={draft.due} onChange={update('due')} placeholder="例如下周三前" /></label>
          </div>
          {draft.source && <div className="quote"><span><FileText size={14} /> 原话</span><blockquote>{draft.source}</blockquote></div>}
          {deleting && <p className="form-error" role="status">确认删除这条待办？</p>}
        </div>
        <div className="dialog-footer">
          {initial.id && <button className="button danger-text footer-start" type="button" onClick={() => deleting ? onDelete(initial.id) : setDeleting(true)}><Trash2 size={16} />{deleting ? '确认删除' : '删除'}</button>}
          <button className="button secondary" type="button" onClick={deleting ? () => setDeleting(false) : onClose}>取消</button>
          {!deleting && <button className="button primary" type="submit" disabled={!draft.title.trim()}>保存待办</button>}
        </div>
      </form>
    </Dialog>
  );
}

export function ReviewDialog({ result, project, onClose, onSave }) {
  const [drafts, setDrafts] = useState(() => result.tasks.map((task) => ({ ...task, selected: true })));
  const selected = drafts.filter((task) => task.selected);
  function update(index, property, value) {
    setDrafts((current) => current.map((task, row) => row === index ? { ...task, [property]: value } : task));
  }
  return (
    <Dialog title="核对提取结果" description={`${result.tasks.length} 条候选待办 · 保存到 ${project.name}`} icon={Sparkles} onClose={onClose} wide>
      <form className="scroll-form" onSubmit={(event) => { event.preventDefault(); onSave(selected); }}>
        <div className="dialog-body review-body">
          {drafts.map((task, index) => (
            <section className={`review-item ${task.selected ? '' : 'unselected'}`} key={index} aria-label={`候选待办 ${index + 1}`}>
              <div className="review-title"><input className="check-input" type="checkbox" checked={task.selected} onChange={(event) => update(index, 'selected', event.target.checked)} aria-label={`选择待办 ${index + 1}`} />
                <input autoFocus={index === 0} required={task.selected} maxLength={120} aria-label={`待办事项 ${index + 1}`} value={task.title} onChange={(event) => update(index, 'title', event.target.value)} />
              </div>
              <div className="field-pair review-fields">
                <label className="field"><span><UserRound size={14} /> 负责人</span><input maxLength={32} placeholder="待确认" value={task.owner} onChange={(event) => update(index, 'owner', event.target.value)} /></label>
                <label className="field"><span><CalendarDays size={14} /> 截止时间</span><input maxLength={48} placeholder="待确认" value={task.due} onChange={(event) => update(index, 'due', event.target.value)} /></label>
              </div>
              <div className="quote"><span><FileText size={14} /> 原话</span><blockquote>{task.source}</blockquote></div>
            </section>
          ))}
        </div>
        <div className="dialog-footer"><span className="footer-start footer-note">已选择 {selected.length} 条</span><button className="button secondary" type="button" onClick={onClose}>返回编辑</button><button className="button primary" type="submit" disabled={!selected.length || selected.some((task) => !task.title.trim())}><Check size={17} />保存 {selected.length} 条待办</button></div>
      </form>
    </Dialog>
  );
}

export function ProjectDialog({ projects, onSave, onClose }) {
  const [name, setName] = useState('');
  const duplicate = projects.some((project) => project.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <Dialog title="新建项目" icon={Folder} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); if (name.trim() && !duplicate) onSave(name.trim()); }}>
        <div className="dialog-body form-stack">
          <label className="field"><span>项目名称</span><input autoFocus required maxLength={30} value={name} onChange={(event) => setName(event.target.value)} placeholder="例如产品上线" /></label>
          {duplicate && <p className="form-error" role="alert">已有同名项目。</p>}
        </div>
        <div className="dialog-footer"><button className="button secondary" type="button" onClick={onClose}>取消</button><button className="button primary" type="submit" disabled={!name.trim() || duplicate}>创建项目</button></div>
      </form>
    </Dialog>
  );
}

export function ImportHistory({ entries, projects, onOpen, onBack }) {
  return (
    <section className="card history-card">
      <div className="card-header"><div className="card-heading"><h2>提取记录</h2><p>{entries.length} 次保存</p></div></div>
      {entries.length ? <ul className="import-list">{entries.map((entry) => {
        const project = projects.find(({ id }) => id === entry.projectId);
        return <li key={entry.id}><button className="import-row" onClick={() => onOpen(entry)}>
          <span className="import-icon"><FileText size={19} /></span><span className="import-info"><strong>{entry.text.split('\n').find((line) => line.trim())}</strong><small>{project?.name} <span className="mid-dot">·</span> {entry.tasks.length} 项 <span className="mid-dot">·</span> {entry.mode === 'model' ? 'DeepSeek' : '示例提取'}</small></span><time dateTime={entry.at}>{formatImportedAt(entry.at)}</time><ArrowUpRight size={16} />
        </button></li>;
      })}</ul> : <><EmptyState icon={History} title="还没有提取记录" message="保存提取的待办后，可以在这里回看原文。" /><div className="empty-action"><button className="button secondary" onClick={onBack}>返回待办</button></div></>}
    </section>
  );
}

export function ImportDialog({ entry, project, onClose }) {
  return (
    <Dialog title="提取记录" description={`${project?.name || '项目'} · ${formatImportedAt(entry.at)}`} icon={FileText} onClose={onClose} wide>
      <div className="dialog-body form-stack">
        <div className="quote full-quote"><span><FileText size={14} /> 完整原文</span><blockquote>{entry.text}</blockquote></div>
        <h3 className="history-item-title">保存的待办</h3>
        <ul className="history-task-list">{entry.tasks.map((task) => <li key={task.id}><strong>{task.title}</strong><span>{task.owner || '负责人待确认'} <span className="mid-dot">·</span> {task.due || '截止时间待确认'}</span></li>)}</ul>
      </div>
      <div className="dialog-footer"><button className="button secondary" onClick={onClose}>关闭</button></div>
    </Dialog>
  );
}

export function SearchDialog({ tasks, projects, onClose, onSelect }) {
  const [query, setQuery] = useState('');
  const lower = query.trim().toLowerCase();
  const results = tasks.filter((task) => [task.title, task.owner, task.due, projects.find(({ id }) => id === task.projectId)?.name].some((value) => value?.toLowerCase().includes(lower))).slice(0, 12);
  return (
    <Dialog title="搜索待办" icon={Search} onClose={onClose}>
      <form className="dialog-body search-dialog" onSubmit={(event) => { event.preventDefault(); if (results[0]) onSelect(results[0]); }}>
        <label className="search-frame"><Search size={17} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入事项、项目或负责人" aria-label="搜索关键词" /></label>
        {results.length ? <ul className="search-results">{results.map((task) => <li key={task.id}><button type="button" onClick={() => onSelect(task)}><span>{task.title}</span><ArrowDown size={15} /></button></li>)}</ul> : <p className="search-empty">没有找到匹配的待办。</p>}
      </form>
    </Dialog>
  );
}
