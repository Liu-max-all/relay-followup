import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReportPrompt, computeInsights, fallbackReport, insightHeadline, isIsoDate } from '../src/insights.mjs';

const people = [
  { id: 'p1', name: '马丁' },
  { id: 'p2', name: '李四' },
];

const workspace = {
  projects: [],
  tasks: [
    { id: 'a', title: '移动端走查反馈', owner: '马丁', dueDate: '2026-12-03', done: false, assigneeId: 'p1', version: 2 },
    { id: 'b', title: '首页初稿', owner: '李四', dueDate: '2026-12-08', done: false, assigneeId: 'p2', version: 1 },
    { id: 'c', title: '活动素材', owner: '', dueDate: '', done: false, assigneeId: 'p1', version: 1 },
    { id: 'd', title: '已完成的事', owner: '李四', dueDate: '2026-12-01', done: true, assigneeId: 'p2', version: 3 },
  ],
};

const now = new Date(2026, 11, 7);

test('splits open tasks into overdue, due-soon and missing deadlines', () => {
  const insights = computeInsights(workspace, people, now);
  assert.equal(insights.today, '2026-12-07');
  assert.deepEqual(insights.totals, { open: 3, done: 1, overdue: 1, dueSoon: 1, missingDue: 1 });
  assert.equal(insights.overdue.length, 1);
  assert.equal(insights.overdue[0].daysLate, 4);
  assert.equal(insights.dueSoon.length, 1);
  assert.equal(insights.dueSoon[0].daysLeft, 1);
});

test('ranks the busiest assignee and ignores completed work', () => {
  const insights = computeInsights(workspace, people, now);
  assert.deepEqual(insights.load[0], { id: 'p1', name: '马丁', open: 2 });
  assert.equal(insights.load.length, 2);
  assert.ok(!insights.load.some((person) => person.id === 'p2' && person.open > 1));
});

test('falls back to the owner name when the task has no assignee', () => {
  const loose = { tasks: [{ id: 'x', title: '补文档', owner: '王宁', dueDate: '2026-12-01', done: false }] };
  const insights = computeInsights(loose, [], now);
  assert.equal(insights.overdue[0].owner, '王宁');
});

test('headline summarises the risk without a model call', () => {
  const insights = computeInsights(workspace, people, now);
  assert.equal(insightHeadline(insights), '1 条已逾期，1 条 3 天内到期。');
  assert.equal(insightHeadline({ totals: { overdue: 0, dueSoon: 0 } }), '当前没有逾期或临近到期的待办。');
});

test('fallback report quotes the computed numbers', () => {
  const report = fallbackReport(computeInsights(workspace, people, now));
  assert.match(report, /3 条未完成待办/);
  assert.match(report, /逾期 4 天/);
  assert.match(report, /马丁 2 条/);
  assert.match(report, /没有截止日期/);
});

test('prompt hands the model pre-computed stats instead of raw tasks', () => {
  const prompt = buildReportPrompt(computeInsights(workspace, people, now));
  assert.match(prompt, /只使用给出的数字/);
  assert.match(prompt, /"overdue":1/);
  assert.ok(!prompt.includes('已完成的事'));
});

test('only accepts plain ISO dates', () => {
  assert.equal(isIsoDate('2026-12-07'), true);
  assert.equal(isIsoDate('周五前'), false);
  assert.equal(isIsoDate(''), false);
});
