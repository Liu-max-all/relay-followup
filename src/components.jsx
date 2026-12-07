import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowUpRight, Building2, CalendarDays, Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardList,
  Clock3, Copy, FileText, Folder, History, ListTodo, LoaderCircle, Pencil, Plus, Search, Sparkles, Trash2, UserRound, X,
} from 'lucide-react';
import { taskDeadline } from './deadlines.mjs';
import { findDuplicateTask } from './duplicates.mjs';
import { inputLimit } from './extraction.mjs';
import { matchAssignee } from './roles.mjs';
import { formatImportedAt, sampleText } from './workspace.mjs';

export const filters = [
  { id: 'all', label: '全部' },
  { id: 'pending', label: '进行中' },
  { id: 'done', label: '已完成' },
  { id: 'review', label: '待确认' },
  { id: 'overdue', label: '已逾期' },
];

export function ProjectDot({ color }) {
  return <span className={`project-dot ${color || 'violet'}`} aria-hidden="true" />;
}

export function Hero({ title, description, history = false, captureLabel = '从记录提取', onCapture, onReport }) {
  return (
    <section className={`hero${history ? ' hero-history' : ''}`}>
      <div className="hero-content">
        {!history && <div className="hero-label"><Sparkles size={14} /> AI 项目跟进助手</div>}
        <h1>{title}</h1>
        <p>{description}</p>
        {(onCapture || onReport) && <div className="hero-actions">
          {onCapture && <button className="hero-action" type="button" onClick={onCapture}>{captureLabel} <Sparkles size={15} /></button>}
          {onReport && <button className="hero-action ghost" type="button" onClick={onReport}>生成本周周报 <FileText size={15} /></button>}
        </div>}
      </div>
      {!history && <div className="hero-visual" aria-hidden="true">
        <span className="hero-orbit orbit-one" /><span className="hero-orbit orbit-two" />
        <img src="/images/relay-task-cards.webp" width="768" height="512" alt="" decoding="async" />
      </div>}
    </section>
  );
}

const metrics = [
  { id: 'all', label: '待办总数', icon: ClipboardList, tone: 'leaf' },
  { id: 'pending', label: '进行中', icon: Clock3, tone: 'blue' },
  { id: 'done', label: '已完成', icon: CheckCircle2, tone: 'mint' },
  { id: 'review', label: '待确认', icon: CircleHelp, tone: 'peach' },
];

export function Metrics({ counts, filter, onFilter }) {
  return (
    <div className="metrics" aria-label="待办统计">
      {metrics.map(({ id, label, icon: Icon, tone }) => (
        <button className={`metric-card${filter === id ? ' metric-active' : ''}`} key={id} onClick={() => onFilter(id)} aria-pressed={filter === id}>
          <span className="metric-text"><span>{label}</span><strong>{counts[id]}</strong></span>
          <span className={`metric-icon ${tone}`}><Icon size={20} strokeWidth={1.75} /></span>
        </button>
      ))}
    </div>
  );
}

export function TaskTable({ tasks, projects, title, today, overdueCount, editable, showAssignment, filter, sortByDue, onFilter, onSort, onToggle, onEdit, onMoveProject, projectDepartment }) {
  return (
    <section className="card task-card" aria-labelledby="task-heading">
      <div className="card-header task-header">
        <div className="card-heading"><h2 id="task-heading">待办列表</h2><p>{title} <span className="mid-dot">·</span> {tasks.length} 项{projectDepartment && <><span className="mid-dot">·</span>{projectDepartment}</>}{overdueCount > 0 && <span className="overdue-count"> · {overdueCount} 项逾期</span>}</p></div>
        <div className="header-actions">
          {onMoveProject && <button type="button" className="text-button" onClick={onMoveProject} title="把这个项目和它的待办移到其他部门"><Building2 size={14} /> 移动部门</button>}
          <label className="small-select">
            <span className="sr-only">筛选待办状态</span><ListTodo size={15} />
            <select value={filter} onChange={(event) => onFilter(event.target.value)}>
              {filters.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
            </select>
            <ChevronDown size={13} />
          </label>
        </div>
      </div>
      {tasks.length ? (
        <div className="table-scroll">
          <table className="task-table">
            <thead><tr><th scope="col">待办事项</th><th scope="col">负责人</th>
              <th scope="col" aria-sort={sortByDue ? 'ascending' : 'none'}><button className="date-sort" type="button" aria-pressed={sortByDue} aria-label="按截止日期排序" title={sortByDue ? '恢复默认顺序' : '按截止日期排序'} onClick={onSort}><CalendarDays size={13} /> 截止日期</button></th>
              <th scope="col"><span className="sr-only">操作</span></th></tr></thead>
            <tbody>
              {tasks.map((task) => {
                const project = projects.find(({ id }) => id === task.projectId);
                const dueDate = taskDeadline(task);
                const overdue = !task.done && dueDate && dueDate < today;
                const unassigned = showAssignment && !task.assigneeId;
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
                    <td>{unassigned ? <span className="missing" title={task.owner || undefined}>待分配</span> : task.owner ? <span className="assignee"><span className={`initial ${project?.color || 'violet'}`}>{task.owner.slice(0, 1)}</span><span className="cell-ellipsis">{task.owner}</span></span> : <span className="missing">待确认</span>}</td>
                    <td>{dueDate ? <span className="deadline-value" title={task.due || undefined}>
                      <time dateTime={dueDate} title={dueDate} aria-label={dueDate}><span className="deadline-full">{dueDate}</span><span className="deadline-short">{dueDate.slice(5).replace('-', '/')}</span></time>
                      {overdue && <small className="overdue-count">已逾期</small>}
                    </span> : <span className="missing" title={task.due || undefined}>待确认</span>}</td>
                    <td>{editable && <button className="icon-button row-button" title="编辑待办" aria-label={`编辑 ${task.title}`} onClick={() => onEdit(task)}><Pencil size={15} /></button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyState icon={ListTodo} title="这里还没有待办" message={filter === 'all'
        ? editable ? '新建一项待办，或从会议记录中提取。' : '项目负责人分配的待办会出现在这里。'
        : '当前筛选条件下没有匹配的待办。'} />}
    </section>
  );
}

export function Capture({ text, projectId, projects, model, busy, pendingCount, error, onText, onProject, onExtract, sourceInput, recordDate, onDate, onReview, onDiscard }) {
  const frozen = busy || pendingCount > 0;
  const canExtract = !frozen && Boolean(text.trim() && recordDate && projectId);
  return (
    <section className="card capture-card" aria-labelledby="capture-heading">
      <div className="card-header capture-header">
        <div className="capture-title"><span className="capture-icon"><Sparkles size={19} /></span><h2 id="capture-heading">提取待办</h2></div>
        <span className={`mode ${model ? 'live' : ''}`} title={model ? '已配置 DeepSeek 模型。' : '体验版使用本地规则提取待办。'}><i />{model ? 'DeepSeek' : '示例模式'}</span>
      </div>
      <p className="capture-intro">粘贴群聊或会议记录，提取任务、负责人和截止时间。</p>
      <form className="capture-form" onSubmit={(event) => {
        event.preventDefault();
        onExtract(event.nativeEvent.submitter?.value === 'local');
      }}>
        <div className="field-heading">
          <label htmlFor="source-text">原始记录</label>
          <button className="text-button sample-button" type="button" disabled={frozen || Boolean(text.trim())} onClick={() => { onText(sampleText); sourceInput.current?.focus(); }}><FileText size={14} /> 填入示例</button>
        </div>
        <textarea ref={sourceInput} id="source-text" placeholder={'在这里粘贴讨论记录…\n\n例如小李周五前发首页初稿。'} rows="6" maxLength={inputLimit} value={text} onChange={(event) => onText(event.target.value)} readOnly={frozen} />
        <div className="length-counter">{text.length.toLocaleString('zh-CN')} / {inputLimit.toLocaleString('zh-CN')}</div>
        <div className="field-pair capture-fields">
          <label className="field"><span>保存到项目</span>
            <span className="select-frame"><Folder size={15} /><select value={projectId} onChange={(event) => onProject(event.target.value)} disabled={frozen || !projects.length}>
              {!projects.length && <option value="">暂无项目</option>}
              {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select><ChevronDown size={14} /></span>
          </label>
          <label className="field" title="用于换算「周五前」等相对日期"><span>记录日期</span>
            <input type="date" name="recordDate" value={recordDate} required max="9999-12-31" onInput={(event) => onDate(event.currentTarget.value)} disabled={frozen} />
          </label>
        </div>
        {error && <p className="form-error" role="alert">{error.message}</p>}
        {!projects.length && <p className="date-note">当前部门还没有项目，请先在左侧新建一个项目，再提取待办。</p>}
        {pendingCount ? <div className="pending-review">
          <button className="button primary extract-button" type="button" onClick={onReview}><ListTodo size={17} /> 核对 {pendingCount} 条提取结果</button>
          <button className="text-button" type="button" onClick={onDiscard}>放弃这次结果</button>
        </div> : <button className="button primary extract-button" type="submit" disabled={!canExtract}>
          {busy ? <LoaderCircle size={17} className="spin" /> : <Sparkles size={17} />} {busy ? '正在提取…' : '提取待办'}
        </button>}
        {error?.canUseRules && <button className="button secondary extract-fallback" type="submit" value="local" disabled={!canExtract}>用本地规则提取</button>}
        <p className="capture-hint">{model ? 'DeepSeek 提取会将原始记录发送给 DeepSeek。' : '提取后可以逐项核对原话，再保存待办。'}</p>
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

function AssigneeField({ people, value, onChange }) {
  const selected = value ?? '';
  return <label className="field"><span>分配给员工</span><span className="select-frame"><UserRound size={16} />
    <select value={selected} onChange={(event) => onChange(event.target.value)}>
      <option value="">暂未分配</option>
      {selected && !people.some((person) => person.id === selected) && <option value={selected}>原分配账号已停用</option>}
      {people.map((person) => <option value={person.id} key={person.id}>{person.name}（{person.username}）</option>)}
    </select><ChevronDown size={14} />
  </span></label>;
}

export function TaskDialog({ initial, projects, people, readOnly, error, onClose, onSave, onDelete }) {
  const [draft, setDraft] = useState(() => ({ ...initial, dueDate: taskDeadline(initial) }));
  const [deleting, setDeleting] = useState(false);
  const update = (name) => (event) => setDraft({ ...draft, [name]: event.target.value });
  if (readOnly) return <Dialog title={initial.title} description={projects.find((project) => project.id === initial.projectId)?.name} icon={ListTodo} onClose={onClose}>
    <dl className="dialog-body task-details">
      <div><dt>完成状态</dt><dd>{initial.done ? '已完成' : '进行中'}</dd></div>
      <div><dt>截止日期</dt><dd>{taskDeadline(initial) || '待确认'}</dd></div>
    </dl>
    <div className="dialog-footer"><button type="button" className="button secondary" onClick={onClose}>关闭</button></div>
  </Dialog>;
  return (
    <Dialog title={initial.id ? '编辑待办' : '新建待办'} icon={initial.id ? Pencil : Plus} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
        <div className="dialog-body form-stack">
          <label className="field"><span>待办事项</span><input autoFocus required maxLength={120} value={draft.title} onChange={update('title')} placeholder="输入具体要完成的事项" /></label>
          <label className="field"><span>所属项目</span><span className="select-frame"><Folder size={16} /><select value={draft.projectId} onChange={update('projectId')}>
            {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select><ChevronDown size={14} /></span></label>
          <div className="field-pair">
            <label className="field"><span>{people ? '记录中的负责人' : '负责人'}</span><input maxLength={32} value={draft.owner} onChange={(event) => {
              const owner = event.target.value;
              setDraft({ ...draft, owner, assigneeId: people ? matchAssignee(people, owner) : draft.assigneeId });
            }} placeholder="待确认" /></label>
            <label className="field"><span>截止日期</span><input type="date" max="9999-12-31" value={draft.dueDate} onInput={update('dueDate')} />
              {draft.due && <small className="date-note">原记录「{draft.due}」</small>}
            </label>
          </div>
          {people && <AssigneeField people={people} value={draft.assigneeId} onChange={(assigneeId) => setDraft({
            ...draft, assigneeId, owner: people.find((person) => person.id === assigneeId)?.name ?? draft.owner,
          })} />}
          {draft.source && <div className="quote"><span><FileText size={14} /> 原话</span><blockquote>{draft.source}</blockquote></div>}
          {deleting && <p className="form-error" role="status">确认删除这条待办？</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="dialog-footer">
          {initial.id && <button className="button danger-text footer-start" type="button" onClick={() => deleting ? onDelete(initial.id, initial.version) : setDeleting(true)}><Trash2 size={16} />{deleting ? '确认删除' : '删除'}</button>}
          <button className="button secondary" type="button" onClick={deleting ? () => setDeleting(false) : onClose}>取消</button>
          {!deleting && <button className="button primary" type="submit" disabled={!draft.title.trim()}>保存待办</button>}
        </div>
      </form>
    </Dialog>
  );
}

export function ReviewDialog({ result, project, existingTasks, people, error, onChange, onClose, onSave }) {
  const drafts = result.tasks.map((task) => {
    const duplicate = findDuplicateTask(task, existingTasks, project.id);
    return { ...task, duplicate, selected: task.selected ?? !(duplicate || task.weakEvidence) };
  });
  const selected = drafts.filter((task) => task.selected);
  return (
    <Dialog title="核对提取结果" description={`${result.tasks.length} 条候选待办 · ${result.mode === 'model' ? 'DeepSeek' : '本地规则'} · ${project.name} · 记录日期 ${result.recordDate}`} icon={Sparkles} onClose={onClose} wide>
      <form className="scroll-form" onSubmit={(event) => { event.preventDefault(); onSave(selected); }}>
        <div className="dialog-body review-body">
          {drafts.map((task, index) => (
            <section className={`review-item ${task.selected ? '' : 'unselected'}`} key={index} aria-label={`候选待办 ${index + 1}`}>
              <div className="review-title"><input className="check-input" type="checkbox" checked={task.selected} onChange={(event) => onChange(index, 'selected', event.target.checked)} aria-label={`选择待办 ${index + 1}`} />
                <input autoFocus={index === 0} required={task.selected} maxLength={120} aria-label={`待办事项 ${index + 1}`} value={task.title} onChange={(event) => onChange(index, 'title', event.target.value)} />
              </div>
              {task.duplicate && <p className="review-warning"><strong>疑似重复</strong><span>项目中已有「{task.duplicate.title}」</span></p>}
              {task.weakEvidence && <p className="review-warning"><strong>原话依据不足</strong><span>核对任务标题后再勾选保存</span></p>}
              <div className="field-pair review-fields">
                <label className="field"><span><UserRound size={14} /> {people ? '记录中的负责人' : '负责人'}</span><input maxLength={32} placeholder="待确认" value={task.owner} onChange={(event) => onChange(index, 'owner', event.target.value)} /></label>
                <label className="field"><span><CalendarDays size={14} /> 截止日期</span><input type="date" max="9999-12-31" value={task.dueDate} onInput={(event) => onChange(index, 'dueDate', event.currentTarget.value)} />
                  {task.due && <small className="date-note">原记录「{task.due}」</small>}
                </label>
              </div>
              {people && <div className="review-assignee"><AssigneeField people={people} value={task.assigneeId} onChange={(value) => onChange(index, 'assigneeId', value)} /></div>}
              <div className="quote"><span><FileText size={14} /> 原话</span><blockquote>{task.source}</blockquote></div>
            </section>
          ))}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="dialog-footer"><span className="footer-start footer-note">已选择 {selected.length} 条</span><button className="button secondary" type="button" onClick={onClose}>稍后核对</button><button className="button primary" type="submit" disabled={!selected.length || selected.some((task) => !task.title.trim())}><Check size={17} />保存 {selected.length} 条待办</button></div>
      </form>
    </Dialog>
  );
}

export function ProjectDialog({ projects, departments = [], defaultDepartmentId, error, onSave, onClose }) {
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState(defaultDepartmentId ?? departments[0]?.id ?? '');
  const scoped = projects.filter((project) => !project.departmentId || project.departmentId === departmentId);
  const duplicate = scoped.some((project) => project.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <Dialog title="新建项目" icon={Folder} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); if (name.trim() && !duplicate) onSave(name.trim(), departmentId); }}>
        <div className="dialog-body form-stack">
          <label className="field"><span>项目名称</span><input autoFocus required maxLength={30} value={name} onChange={(event) => setName(event.target.value)} placeholder="例如产品上线" /></label>
          {departments.length > 0 && <label className="field"><span>所属部门</span><select className="team-select" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
            {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select></label>}
          {duplicate && <p className="form-error" role="alert">本部门已有同名项目。</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="dialog-footer"><button className="button secondary" type="button" onClick={onClose}>取消</button><button className="button primary" type="submit" disabled={!name.trim() || duplicate}>创建项目</button></div>
      </form>
    </Dialog>
  );
}

export function MoveProjectDialog({ project, departments, error, onSave, onClose }) {
  const [departmentId, setDepartmentId] = useState(project.departmentId ?? departments[0]?.id ?? '');
  const current = departments.find((department) => department.id === project.departmentId);
  return (
    <Dialog title="移动项目" description={project.name} icon={Building2} onClose={onClose}>
      <form onSubmit={(event) => { event.preventDefault(); if (departmentId && departmentId !== project.departmentId) onSave(departmentId); }}>
        <div className="dialog-body form-stack">
          <p className="date-note">当前部门：{current?.name ?? '未分配'}。移动后，这个项目和它的全部待办只对新部门可见。</p>
          <label className="field"><span>移动到</span>
            <select className="team-select" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <div className="dialog-footer">
          <button type="button" className="button secondary" onClick={onClose}>取消</button>
          <button type="submit" className="button primary" disabled={!departmentId || departmentId === project.departmentId}>确认移动</button>
        </div>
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
          <span className="import-icon"><FileText size={19} /></span><span className="import-info"><strong>{entry.text.split('\n').find((line) => line.trim())}</strong><small>{project?.name} <span className="mid-dot">·</span> {entry.tasks.length} 项 <span className="mid-dot">·</span> {entry.mode === 'model' ? 'DeepSeek' : '本地规则'}</small></span><time dateTime={entry.at}>{formatImportedAt(entry.at)}</time><ArrowUpRight size={16} />
        </button></li>;
      })}</ul> : <><EmptyState icon={History} title="还没有提取记录" message="保存提取的待办后，可以在这里回看原文。" /><div className="empty-action"><button className="button secondary" onClick={onBack}>返回待办</button></div></>}
    </section>
  );
}

export function ImportDialog({ entry, project, onClose }) {
  return (
    <Dialog title="提取记录" description={`${project?.name || '项目'} · ${formatImportedAt(entry.at)}`} icon={FileText} onClose={onClose} wide>
      <div className="dialog-body form-stack">
        {entry.recordDate && <p className="date-note">记录日期 <time dateTime={entry.recordDate}>{entry.recordDate}</time></p>}
        <div className="quote full-quote"><span><FileText size={14} /> 完整原文</span><blockquote>{entry.text}</blockquote></div>
        <h3 className="history-item-title">保存的待办</h3>
        <ul className="history-task-list">{entry.tasks.map((task) => <li key={task.id}><strong>{task.title}</strong><span>{task.owner || '负责人待确认'} <span className="mid-dot">·</span> {taskDeadline(task) || '截止日期待确认'} {task.due && <small>（{task.due}）</small>}</span></li>)}</ul>
      </div>
      <div className="dialog-footer"><button className="button secondary" onClick={onClose}>关闭</button></div>
    </Dialog>
  );
}

export function SearchDialog({ tasks, projects, onClose, onSelect }) {
  const [query, setQuery] = useState('');
  const lower = query.trim().toLowerCase();
  const results = tasks.filter((task) => [task.title, task.owner, task.due, taskDeadline(task), projects.find(({ id }) => id === task.projectId)?.name].some((value) => value?.toLowerCase().includes(lower))).slice(0, 12);
  return (
    <Dialog title="搜索待办" icon={Search} onClose={onClose}>
      <form className="dialog-body search-dialog" onSubmit={(event) => { event.preventDefault(); if (results[0]) onSelect(results[0]); }}>
        <label className="search-frame"><Search size={17} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入事项、项目或负责人" aria-label="搜索关键词" /></label>
        {results.length ? <ul className="search-results">{results.map((task) => <li key={task.id}><button type="button" onClick={() => onSelect(task)}><span>{task.title}</span><ArrowDown size={15} /></button></li>)}</ul> : <p className="search-empty">没有找到匹配的待办。</p>}
      </form>
    </Dialog>
  );
}

const insightIcons = { alert: AlertTriangle, warn: Clock3, info: UserRound, ok: CheckCircle2 };

// 顶部风险条：数据由服务端计算，未登录或没有数据时不显示。
export function InsightStrip({ insights }) {
  if (!insights?.totals) return null;
  const { totals, load } = insights;
  const chips = [];
  if (totals.overdue) chips.push({ tone: 'alert', text: `${totals.overdue} 条已逾期` });
  if (totals.dueSoon) chips.push({ tone: 'warn', text: `${totals.dueSoon} 条 3 天内到期` });
  if (load.length) chips.push({ tone: 'info', text: `负载最高：${load[0].name} ${load[0].open} 条` });
  if (!chips.length) chips.push({ tone: 'ok', text: '当前没有逾期任务' });
  return (
    <div className="insight-strip" aria-label="团队风险提示">
      {chips.map(({ tone, text }) => {
        const Icon = insightIcons[tone];
        return <span className={`insight-chip ${tone}`} key={text}><Icon size={14} />{text}</span>;
      })}
    </div>
  );
}

export function InsightDialog({ report, mode, note, loading, error, onClose, onRetry }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Dialog title="本周团队周报" description="根据当前待办统计生成，可复制后发到群里。" icon={FileText} onClose={onClose} wide>
      <div className="dialog-body">
        {loading && <p className="date-note">正在汇总…</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {report && <pre className="insight-report">{report}</pre>}
        {report && !loading && !error && <p className="date-note">{note || (mode === 'model' ? '由 DeepSeek 撰写，数字来自本地统计。' : '由本地规则生成。')}</p>}
      </div>
      <div className="dialog-footer">
        {error && onRetry && <button type="button" className="button secondary" onClick={onRetry}>重试</button>}
        <button type="button" className="button secondary" onClick={copy} disabled={!report}>{copied ? '已复制' : <><Copy size={15} /> 复制</>}</button>
        <button type="button" className="button primary" onClick={onClose}>关闭</button>
      </div>
    </Dialog>
  );
}
