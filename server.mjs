import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractDemoTasks, inputLimit, requestDeepSeek } from './src/extraction.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
try {
  process.loadEnvFile(resolve(root, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const port = Number(process.env.PORT || 4173);
const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
const model = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash';
const dist = resolve(root, 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function parseBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 65536) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/runtime.js' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`globalThis.relayRuntime = ${JSON.stringify({ server: true, model: Boolean(apiKey) })};`);
      return;
    }

    if (path === '/api/extract' && req.method === 'POST') {
      const origin = req.headers.origin;
      const allowedOrigins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
      if (origin && !allowedOrigins.includes(origin)) return json(res, 403, { error: '请求来源无效。' });
      if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) {
        return json(res, 415, { error: '请使用 JSON 提交记录。' });
      }
      const body = await parseBody(req);
      const text = typeof body?.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > inputLimit) return json(res, 400, { error: `请输入 1 至 ${inputLimit} 字的记录。` });
      try {
        const tasks = apiKey ? await requestDeepSeek(text, { apiKey, model }) : extractDemoTasks(text);
        return json(res, 200, { tasks, mode: apiKey ? 'model' : 'demo' });
      } catch (error) {
        const message = error.name === 'TimeoutError' ? '模型响应超时，请重试。' : '模型提取失败。请检查接口配置，或稍后重试。';
        return json(res, 502, { error: message });
      }
    }

    if (path.startsWith('/api/')) return json(res, 404, { error: '找不到该接口。' });
    const file = resolve(dist, `.${decodeURIComponent(path === '/' ? '/index.html' : path)}`);
    if (!file.startsWith(`${dist}${sep}`) || !['GET', 'HEAD'].includes(req.method)) return json(res, 404, { error: '页面不存在。' });
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${mime[extname(file)] || 'application/octet-stream'}; charset=utf-8` });
    res.end(req.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (!res.headersSent) json(res, error.code === 'ENOENT' ? 404 : 500, { error: '无法读取页面。' });
    else res.end();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Relay is available at http://127.0.0.1:${port}/`);
});
