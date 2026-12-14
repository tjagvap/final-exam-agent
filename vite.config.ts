import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
// base: './' 使用相对路径，兼容 GitHub Pages 子目录部署
// alias: 用本地轻量图标模块替代 lucide-react（避免 Windows 长路径安装失败）
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      'lucide-react': fileURLToPath(new URL('./src/components/icons.tsx', import.meta.url)),
    },
  },
})
