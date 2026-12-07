// 团队洞察：纯计算，不发起任何网络请求，便于单测和降级。
const dayMs = 24 * 60 * 60 * 1000;
export const dueSoonDays = 3;

export function isIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isoOf(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dayNumber(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / dayMs);
}

export function computeInsights(workspace, people = [], now = new Date()) {
  const today = isoOf(now);
  const todayNumber = dayNumber(today);
  const nameById = new Map((people ?? []).map((person) => [person.id, person.name]));
  const tasks = Array.isArray(workspace?.tasks) ? workspace.tasks : [];
  const open = tasks.filter((task) => !task?.done);

  const overdue = [];
  const dueSoon = [];
  let missingDue = 0;

  for (const task of open) {
    if (!isIsoDate(task.dueDate)) {
      missingDue += 1;
      continue;
    }
    const distance = dayNumber(task.dueDate) - todayNumber;
    const entry = {
      id: task.id,
      title: task.title,
      owner: task.owner || nameById.get(task.assigneeId) || '',
      dueDate: task.dueDate,
    };
    if (distance < 0) overdue.push({ ...entry, daysLate: -distance });
    else if (distance <= dueSoonDays) dueSoon.push({ ...entry, daysLeft: distance });
  }

  const loadMap = new Map();
  for (const task of open) {
    if (!task.assigneeId) continue;
    loadMap.set(task.assigneeId, (loadMap.get(task.assigneeId) ?? 0) + 1);
  }
  const load = [...loadMap.entries()]
    .map(([id, count]) => ({ id, name: nameById.get(id) ?? '已停用账号', open: count }))
    .sort((left, right) => right.open - left.open || left.name.localeCompare(right.name));

  return {
    today,
    totals: {
      open: open.length,
      done: tasks.length - open.length,
      overdue: overdue.length,
      dueSoon: dueSoon.length,
      missingDue,
    },
    overdue: overdue.sort((left, right) => right.daysLate - left.daysLate).slice(0, 5),
    dueSoon: dueSoon.sort((left, right) => left.daysLeft - right.daysLeft).slice(0, 5),
    load: load.slice(0, 3),
  };
}

// 顶部风险条的一句话摘要，纯规则，不依赖模型。
export function insightHeadline(insights) {
  if (!insights?.totals) return '';
  const { overdue, dueSoon } = insights.totals;
  if (!overdue && !dueSoon) return '当前没有逾期或临近到期的待办。';
  const parts = [];
  if (overdue) parts.push(`${overdue} 条已逾期`);
  if (dueSoon) parts.push(`${dueSoon} 条 ${dueSoonDays} 天内到期`);
  return `${parts.join('，')}。`;
}

// 周报降级文案：模型不可用时直接用统计结果拼出来，保证功能不断。
export function fallbackReport(insights) {
  const { totals } = insights;
  const lines = [];
  lines.push(`本周团队共有 ${totals.open} 条未完成待办，已完成 ${totals.done} 条。`);

  if (totals.overdue) {
    const detail = insights.overdue
      .map((task) => `「${task.title}」${task.owner ? `（${task.owner}）` : ''}逾期 ${task.daysLate} 天`)
      .join('；');
    lines.push(`其中 ${totals.overdue} 条已逾期：${detail}。`);
  } else {
    lines.push('目前没有逾期待办。');
  }

  if (totals.dueSoon) {
    const detail = insights.dueSoon
      .map((task) => `「${task.title}」${task.owner ? `（${task.owner}）` : ''}${task.daysLeft === 0 ? '今天到期' : `${task.daysLeft} 天后到期`}`)
      .join('；');
    lines.push(`${dueSoonDays} 天内到期 ${totals.dueSoon} 条：${detail}。`);
  }

  if (insights.load.length) {
    lines.push(`当前负载：${insights.load.map((person) => `${person.name} ${person.open} 条`).join('，')}。`);
  }

  if (totals.missingDue) {
    lines.push(`另有 ${totals.missingDue} 条待办没有截止日期，建议补上，否则无法提前预警。`);
  }

  return lines.join('\n');
}

// 给模型的最小上下文：只给算好的数字，避免它自己算错。
export function buildReportPrompt(insights) {
  return [
    '你是项目跟进助手。请根据下面的统计数据，写一份 4 到 6 句的中文团队周报。',
    '要求：语气克制、具体、可执行；只使用给出的数字和人名；不要编造没有出现的任务或人；不要使用 Markdown 标题或列表符号。',
    '',
    '统计数据（JSON）：',
    JSON.stringify(insights),
  ].join('\n');
}
