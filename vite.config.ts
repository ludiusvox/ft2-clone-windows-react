import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: [
        "**/src-tauri/**",
        "**/EBWebView/**",
        "**/dist/**",
        "**/*.tmp",
        "**/*.log",
        "**/*~",
        "**/*.dat"
      ]
    }
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        tb808: resolve(__dirname, 'TB-808.html')
      }
    }
  }
})
