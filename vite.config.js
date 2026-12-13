import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5181,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5180',
        changeOrigin: true
      },
      '/uploads': {
        target: 'http://127.0.0.1:5180',
        changeOrigin: true
      }
    }
  }
})
