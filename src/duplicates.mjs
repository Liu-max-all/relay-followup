import { taskDeadline } from './deadlines.mjs';

function normalized(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').toLowerCase().replace(/\s+/gu, '').replace(/[.。!?！？,，;；:：]+$/u, '');
}

function pairs(value) {
  const chars = Array.from(value);
  return new Set(chars.slice(1).map((char, index) => chars[index] + char));
}

function similarTitle(left, right) {
  if (left.length < 4 || right.length < 4) return false;
  const first = pairs(left);
  const second = pairs(right);
  const shared = [...first].filter((pair) => second.has(pair)).length;
  return 2 * shared / (first.size + second.size) >= 0.6;
}

export function findDuplicateTask(candidate, tasks, projectId) {
  const title = normalized(candidate.title);
  if (!title) return null;
  const owner = normalized(candidate.owner);
  const source = normalized(candidate.source);
  const dueDate = taskDeadline(candidate);

  return tasks.find((task) => {
    if (task.projectId !== projectId) return false;
    const existingOwner = normalized(task.owner);
    if (owner && existingOwner && owner !== existingOwner) return false;
    if (task.done) {
      const existingDate = taskDeadline(task);
      if (dueDate && existingDate && dueDate !== existingDate) return false;
      if ((!dueDate || !existingDate) && candidate.due && task.due && normalized(candidate.due) !== normalized(task.due)) return false;
    }
    const existingTitle = normalized(task.title);
    return title === existingTitle || Boolean(source && source === normalized(task.source) && similarTitle(title, existingTitle));
  }) ?? null;
}
