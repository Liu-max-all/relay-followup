import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// base 默认是 '/'，本地 npm start / npm run dev 行为不变。
// GitHub Pages 部署在子路径 /<repo>/ 下，由 CI 通过 VITE_BASE 注入。
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  define: {
    // 构建时把 package.json 的版本号注入前端，线上页面可显示当前版本。
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
