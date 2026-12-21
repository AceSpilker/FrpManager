import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// 开发端口与代理约定见 docs/dev-environment.html：3008 → /api/ 8012
export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 3008,
    host: '127.0.0.1',
    proxy: { '/api/': { target: 'http://127.0.0.1:8012', changeOrigin: true } },
  },
})
