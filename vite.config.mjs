import { defineConfig } from 'vite';

// base 默认是 '/'，本地 npm start / npm run dev 行为不变。
// GitHub Pages 部署在子路径 /<repo>/ 下，由 CI 通过 VITE_BASE 注入。
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
