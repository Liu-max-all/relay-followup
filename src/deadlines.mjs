const shanghaiDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Shanghai',
  calendar: 'gregory',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function todayInShanghai(now = new Date()) {
  const parts = Object.fromEntries(shanghaiDate.formatToParts(now).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
}

function utcDate(year, month, day) {
  if (!Number.isInteger(year) || year < 1 || year > 9999) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null;
}

function readIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
  return utcDate(...value.split('-').map(Number));
}

function iso(date) {
  const year = date?.getUTCFullYear();
  return year >= 1 && year <= 9999 ? date.toISOString().slice(0, 10) : '';
}

function moveDays(date, offset) {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + offset);
  return iso(shifted);
}

const daysFromToday = { 昨天: -1, 今天: 0, 明天: 1, 后天: 2 };
const weekOffsets = { 上上: -2, 上: -1, 本: 0, 这: 0, 下: 1, 下下: 2 };
const weekdays = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };

export function parseDeadline(text, referenceDate = '') {
  if (typeof text !== 'string') return '';
  const phrase = text.normalize('NFKC').replace(/\s+/gu, '')
    .replace(/^(?:截止(?:日期|时间)?[:：]|截至|截止到|最迟|在|于)/u, '')
    .replace(/[。；，,;]+$/u, '')
    .replace(/(?:之前|以前|前|为止|截止)$/u, '')
    .replace(/(?:(?:早上|上午|中午|下午|傍晚|晚上)?\d{1,2}(?::\d{2}|点(?:半|\d{1,2}分)?|时(?:\d{1,2}分)?)|早上|上午|中午|下午|傍晚|晚上|下班)$/u, '');

  const exactDate = phrase.match(/^(\d{4})年(\d{1,2})月(\d{1,2})(?:日|号)?$/u)
    ?? phrase.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/u);
  if (exactDate) return iso(utcDate(...exactDate.slice(1).map(Number)));

  const anchor = readIsoDate(referenceDate);
  if (!anchor) return '';
  const year = anchor.getUTCFullYear();
  const monthDay = phrase.match(/^(\d{1,2})月(\d{1,2})(?:日|号)$/u)
    ?? phrase.match(/^(\d{1,2})[-/.](\d{1,2})$/u);
  if (monthDay) return iso(utcDate(year, ...monthDay.slice(1).map(Number)));
  if (Object.hasOwn(daysFromToday, phrase)) return moveDays(anchor, daysFromToday[phrase]);

  const weekday = phrase.match(/^(上上|上|本|这|下下|下)?(?:周|星期|礼拜)([一二三四五六日天])$/u);
  if (weekday) {
    const [, week, name] = weekday;
    const from = anchor.getUTCDay();
    const to = weekdays[name];
    const offset = week ? (to + 6) % 7 - (from + 6) % 7 + weekOffsets[week] * 7 : (to - from + 7) % 7;
    return moveDays(anchor, offset);
  }

  if (/^(?:(?:本|这个|下个|下)?月底|(?:本|这个|下个|下)?月末)$/u.test(phrase)) {
    const end = new Date(anchor);
    end.setUTCMonth(anchor.getUTCMonth() + (phrase.startsWith('下') ? 2 : 1), 0);
    return iso(end);
  }
  return '';
}

export function taskDeadline(task) {
  if (Object.hasOwn(task, 'dueDate')) return iso(readIsoDate(task.dueDate));
  return parseDeadline(task.due, task.referenceDate);
}

export function isOverdue(task, today = todayInShanghai()) {
  const deadline = taskDeadline(task);
  return Boolean(!task.done && deadline && deadline < today);
}
