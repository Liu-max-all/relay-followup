import assert from 'node:assert/strict';
import test from 'node:test';
import { extractDemoTasks, ModelExtractionError, requestDeepSeek, validateModelTasks } from '../src/extraction.mjs';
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

test('demo treats version numbers as title text and captures dayparts', () => {
  const tasks = extractDemoTasks([
    '待办：部署 v2.1.0。',
    '部署接口 api/v1/2。',
    '张伟今天下午发评审邮件。',
    '发布测试报告，负责人：李明，截止日期：周五。',
  ].join('\n'));
  assert.deepEqual(tasks.map(({ title, owner, due }) => [title, owner, due]), [
    ['部署 v2.1.0', '', ''],
    ['部署接口 api/v1/2', '', ''],
    ['发评审邮件', '张伟', '今天下午'],
    ['发布测试报告', '李明', '周五'],
  ]);
});

test('marks model wording with weak support even when the quoted source is real', () => {
  const source = '小李周五前发首页初稿。';
  const tasks = validateModelTasks({ tasks: [
    { title: '取消首页改版', source, owner: '小李', due: '周五前' },
    { title: '发送首页初稿', source, owner: '小李', due: '周五前' },
  ] }, source);
  assert.equal(tasks[0].weakEvidence, true);
  assert.equal(tasks[1].weakEvidence, undefined);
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

test('the DeepSeek adapter reports provider errors without returning their bodies', async () => {
  for (const [status, code] of [
    [401, 'authentication'], [402, 'balance'], [422, 'configuration'],
    [429, 'rate_limit'], [503, 'service'], [504, 'timeout'],
  ]) {
    await assert.rejects(requestDeepSeek(sampleText, {
      apiKey: 'unit-test-key',
      fetcher: async () => Response.json({ message: 'upstream diagnostic' }, { status }),
    }), (error) => error instanceof ModelExtractionError && error.code === code && !error.message.includes('upstream diagnostic'));
  }
});

test('the DeepSeek adapter distinguishes transport failures from timeouts', async () => {
  for (const [failure, code] of [
    [new TypeError('fetch failed'), 'network'], [new DOMException('timed out', 'TimeoutError'), 'timeout'],
  ]) {
    await assert.rejects(requestDeepSeek(sampleText, {
      apiKey: 'unit-test-key',
      fetcher: async () => { throw failure; },
    }), { name: 'ModelExtractionError', code });
  }
});

test('the DeepSeek adapter distinguishes truncated, invalid and unverifiable output', async () => {
  for (const [choice, code] of [
    [{ finish_reason: 'length', message: { content: '{' } }, 'incomplete'],
    [{ message: { content: '{' } }, 'invalid_result'],
    [{ message: { content: JSON.stringify({ tasks: [{ title: '发报告', source: '李明发报告。' }] }) } }, 'missing_evidence'],
  ]) {
    await assert.rejects(requestDeepSeek(sampleText, {
      apiKey: 'unit-test-key',
      fetcher: async () => Response.json({ choices: [choice] }),
    }), { name: 'ModelExtractionError', code });
  }
});
