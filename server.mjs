import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractDemoTasks, inputLimit, ModelExtractionError, requestDeepSeek, requestInsightReport } from './src/extraction.mjs';
import { buildReportPrompt, computeInsights, fallbackReport } from './src/insights.mjs';
import { canManageProjects } from './src/roles.mjs';
import { TeamError, TeamStore, sessionMaxAge } from './team-store.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
try {
  process.loadEnvFile(resolve(root, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const port = Number(process.env.PORT || 4173);
const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
const model = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash';
const dataFile = process.env.RELAY_DB_PATH || '.data/relay.sqlite';
const team = new TeamStore(dataFile === ':memory:' ? dataFile : resolve(root, dataFile));
const dist = resolve(root, 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

// 只给能管理项目的人附上团队洞察；员工视角不返回全团队统计。
function withInsights(view) {
  if (!view?.user || !canManageProjects(view.user.role)) return view;
  return { ...view, insights: computeInsights(view.workspace, view.people, new Date()) };
}

async function parseBody(req, limit = 65536) {
  if (!/^application\/json(?:\s*;|$)/iu.test(req.headers['content-type'] || '')) throw new TeamError(415, '请使用 JSON 提交。');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes <= limit) chunks.push(chunk);
  }
  if (bytes > limit) throw new TeamError(413, '提交内容太大。');
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new TeamError(400, '提交内容无效。');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TeamError(400, '提交内容无效。');
  return body;
}

function sessionToken(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)relay_session=([A-Za-z0-9_-]{43})(?:;|$)/u)?.[1] ?? '';
}

function setSession(res, token) {
  res.setHeader('Set-Cookie', 'relay_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (token ? sessionMaxAge : 0));
}

const loginAttempts = new Map();
function checkLoginRate(remote) {
  const now = Date.now();
  let attempt = loginAttempts.get(remote);
  if (!attempt || attempt.until <= now) {
    attempt = { count: 0, until: now + 5 * 60 * 1000 };
    loginAttempts.set(remote, attempt);
  }
  if (++attempt.count > 12) throw new TeamError(429, '登录尝试次数过多，请稍后重试。');
}

async function handleTeam(req, res, path) {
  const token = sessionToken(req);
  if (path === '/api/team/session' && req.method === 'GET') return json(res, 200, withInsights(team.view(team.authenticate(token))));
  if (req.method !== 'POST') return json(res, 404, { error: '找不到该接口。' });
  if (path === '/api/team/logout') {
    await parseBody(req);
    team.signOut(token);
    setSession(res, '');
    return json(res, 200, team.view(null));
  }
  if (path === '/api/team/setup' || path === '/api/team/login') {
    const remote = req.socket.remoteAddress;
    checkLoginRate(remote);
    const isSetup = path.endsWith('/setup');
    const body = await parseBody(req, isSetup ? 8 * 1024 * 1024 : undefined);
    const newToken = await (isSetup ? team.setup(body) : team.signIn(body));
    team.signOut(token);
    loginAttempts.delete(remote);
    setSession(res, newToken);
    return json(res, 200, withInsights(team.view(team.authenticate(newToken))));
  }

  if (path === '/api/team/departments') {
    const account = team.authenticate(token);
    if (!account) throw new TeamError(401, '请先登录。');
    const body = await parseBody(req);
    team.changeDepartment(account.id, body);
    return json(res, 200, withInsights(team.view(team.authenticate(token))));
  }

  if (!['/api/team/actions', '/api/team/members', '/api/team/password'].includes(path)) return json(res, 404, { error: '找不到该接口。' });
  if (!team.authenticate(token)) throw new TeamError(401, '请先登录。');
  const body = await parseBody(req, path.endsWith('/actions') ? 1024 * 1024 : undefined);
  const account = team.authenticate(token);
  if (!account) throw new TeamError(401, '请重新登录。');
  if (path.endsWith('/password')) {
    const newToken = await team.changePassword(account.id, body);
    setSession(res, newToken);
    return json(res, 200, withInsights(team.view(team.authenticate(newToken))));
  }
  if (path.endsWith('/members')) await team.changeMember(account.id, body);
  else team.applyAction(account.id, body);
  return json(res, 200, withInsights(team.view(team.authenticate(token))));
}

const server = createServer(async (req, res) => {
  try {
    const actualPort = server.address().port;
    const hosts = ['127.0.0.1:' + actualPort, 'localhost:' + actualPort];
    if (!hosts.includes(req.headers.host)) return json(res, 400, { error: '页面地址无效。' });
    if (req.method === 'POST' && req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) {
      return json(res, 403, { error: '请求来源无效。' });
    }
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/runtime.js' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`globalThis.relayRuntime = ${JSON.stringify({ server: true, team: true, model: Boolean(apiKey) })};`);
      return;
    }

    if (path.startsWith('/api/team/')) return await handleTeam(req, res, path);

    if (path === '/api/extract' && req.method === 'POST') {
      if (!team.authenticate(sessionToken(req))) throw new TeamError(401, '请先登录。');
      const body = await parseBody(req);
      const account = team.authenticate(sessionToken(req));
      if (!account) throw new TeamError(401, '请重新登录。');
      team.requireAccount(account.id, ['admin', 'manager']);
      const text = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > inputLimit) return json(res, 400, { error: `请输入 1 至 ${inputLimit} 字的记录。` });
      try {
        const tasks = apiKey ? await requestDeepSeek(text, { apiKey, model }) : extractDemoTasks(text);
        return json(res, 200, { tasks, mode: apiKey ? 'model' : 'demo' });
      } catch (error) {
        if (error instanceof ModelExtractionError) {
          return json(res, 502, { error: error.message, reason: error.code, fallback: true });
        }
        throw error;
      }
    }

    if (path === '/api/insights' && req.method === 'POST') {
      const account = team.authenticate(sessionToken(req));
      if (!account) throw new TeamError(401, '请先登录。');
      team.requireAccount(account.id, ['admin', 'manager']);
      const view = team.view(account);
      const insights = computeInsights(view.workspace, view.people, new Date());
      let report = '';
      let mode = 'rules';
      let note = apiKey ? '' : '未配置 DeepSeek 密钥，已使用本地统计生成。';
      if (apiKey) {
        try {
          report = await requestInsightReport(buildReportPrompt(insights), { apiKey, model });
          mode = 'model';
        } catch (error) {
          if (!(error instanceof ModelExtractionError)) throw error;
          note = '模型暂时不可用，已改用本地统计生成。';
        }
      }
      if (!report) report = fallbackReport(insights);
      return json(res, 200, { report, mode, insights, note });
    }

    if (path.startsWith('/api/')) return json(res, 404, { error: '找不到该接口。' });
    const file = resolve(dist, `.${decodeURIComponent(path === '/' ? '/index.html' : path)}`);
    if (!file.startsWith(`${dist}${sep}`) || !['GET', 'HEAD'].includes(req.method)) return json(res, 404, { error: '页面不存在。' });
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${mime[extname(file)] || 'application/octet-stream'}; charset=utf-8` });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (!res.headersSent && error instanceof TeamError) json(res, error.status, { error: error.message });
    else if (!res.headersSent) json(res, error.code === 'ENOENT' ? 404 : 500, { error: '请求处理失败。' });
    else res.end();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Relay is available at http://127.0.0.1:${server.address().port}/`);
});
