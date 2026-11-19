import assert from 'node:assert/strict';
import test from 'node:test';
import { findDuplicateTask } from '../src/duplicates.mjs';

const saved = {
  id: 't1', title: '发首页初稿', owner: '小李', due: '周五前', dueDate: '2026-11-20',
  source: '小李周五前发首页初稿。', projectId: 'website', done: false,
};

test('detects a repeated import without treating work on other projects as duplicate', () => {
  const candidate = { ...saved, title: ' 发首页初稿。 ' };
  assert.equal(findDuplicateTask(candidate, [saved], 'website'), saved);
  assert.equal(findDuplicateTask(candidate, [saved], 'campaign'), null);
  assert.equal(findDuplicateTask({ ...candidate, owner: '王宁' }, [saved], 'website'), null);
});

test('does not conflate different actions from the same quote', () => {
  assert.equal(findDuplicateTask({ ...saved, title: '发送首页初稿' }, [saved], 'website'), saved);
  assert.equal(findDuplicateTask({ ...saved, title: '发首页终稿' }, [saved], 'website'), null);
});

test('allows a new dated occurrence of a completed recurring task', () => {
  const completed = { ...saved, done: true };
  assert.equal(findDuplicateTask(saved, [completed], 'website'), completed);
  assert.equal(findDuplicateTask({ ...saved, dueDate: '2026-11-27' }, [completed], 'website'), null);
});
