import assert from 'node:assert/strict';
import test from 'node:test';
import { extractDemoTasks, requestDeepSeek, validateModelTasks } from '../src/extraction.mjs';
import { sampleText } from '../src/workspace.mjs';

test('the demo extracts actions and preserves quotes and missing fields', () => {
  const tasks = extractDemoTasks(sampleText);
  assert.deepEqual(tasks.map(({ title, owner, due }) => [title, owner, due]), [
    ['发首页初稿', '小李', '周五前'],
    ['补齐登录表单的校验文案', '王宁', '月底前'],
    ['整理上线检查清单', '', ''],
  ]);
  assert.ok(tasks.every((task) => sampleText.includes(task.source)));
});

test('quotes must appear in the input and unsupported fields stay blank', () => {
  const source = '周五前整理上线检查清单。';
  const tasks = validateModelTasks({ tasks: [
    { title: '整理上线检查清单', source, owner: '小李', due: '周五前' },
    { title: '通知同事', source: '周末通知同事。' },
  ] }, source);
  assert.deepEqual(tasks, [{ title: '整理上线检查清单', source, owner: '', due: '周五前' }]);
});

test('the DeepSeek adapter requests JSON and verifies the returned quote', async () => {
  const text = '李明周三前发布测试报告。';
  const task = { title: '发布测试报告', owner: '李明', due: '周三前', source: text };
  const tasks = await requestDeepSeek(text, {
    apiKey: 'unit-test-key',
    fetcher: async (url, request) => {
      assert.equal(url, 'https://api.deepseek.com/chat/completions');
      assert.equal(request.headers.Authorization, 'Bearer unit-test-key');
      const body = JSON.parse(request.body);
      assert.equal(body.response_format.type, 'json_object');
      assert.equal(body.messages[1].content, text);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ tasks: [task] }) } }] });
    },
  });
  assert.deepEqual(tasks, [task]);
});
