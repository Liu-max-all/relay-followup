import assert from 'node:assert/strict';
import test from 'node:test';
import { isOverdue, parseDeadline, taskDeadline, todayInShanghai } from '../src/deadlines.mjs';

test('uses the Shanghai calendar across UTC evening', () => {
  assert.equal(todayInShanghai(new Date('2026-11-18T15:59:00Z')), '2026-11-18');
  assert.equal(todayInShanghai(new Date('2026-11-18T16:00:00Z')), '2026-11-19');
});

test('interprets relative deadlines with an explicit record date', () => {
  assert.equal(parseDeadline('周五前', '2026-11-19'), '2026-11-20');
  assert.equal(parseDeadline('周五前', '2026-11-21'), '2026-11-27');
  assert.equal(parseDeadline('本周五前', '2026-11-21'), '2026-11-20');
  assert.equal(parseDeadline('下周三下班前', '2026-11-19'), '2026-11-25');
  assert.equal(parseDeadline('今天下午', '2026-11-19'), '2026-11-19');
  assert.equal(parseDeadline('下月底', '2023-01-30'), '2023-02-28');
  assert.equal(parseDeadline('月底', '2024-02-14'), '2024-02-29');
});

test('only resolves legacy dates with enough information and honors a cleared date', () => {
  assert.equal(taskDeadline({ due: '周五前' }), '');
  assert.equal(taskDeadline({ due: '11月20日' }), '');
  assert.equal(taskDeadline({ due: '2026年11月20日' }), '2026-11-20');
  assert.equal(taskDeadline({ due: '明天', referenceDate: '2026-12-31' }), '2027-01-01');
  assert.equal(taskDeadline({ dueDate: '', due: '2026-11-20' }), '');
  assert.equal(parseDeadline('2026-02-29'), '');
});

test('a task is overdue starting the next calendar day, unless completed', () => {
  assert.equal(isOverdue({ dueDate: '2026-11-18' }, '2026-11-19'), true);
  assert.equal(isOverdue({ dueDate: '2026-11-19' }, '2026-11-19'), false);
  assert.equal(isOverdue({ dueDate: '2026-11-18', done: true }, '2026-11-19'), false);
  assert.equal(isOverdue({ due: '周一' }, '2026-11-19'), false);
});
