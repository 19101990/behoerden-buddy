import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { localFilesPlugin } from './local-files.ts'
import { serviceWorkerPlugin } from './service-worker.ts'

export default defineConfig(({ mode }) => {
  // Read the .env file in the repository root.
  const env = loadEnv(mode, '..', 'BACKEND_')

  return {
    plugins: [react(), localFilesPlugin(), serviceWorkerPlugin()],
    server: {
      proxy: {
        '/api': {
          target: env.BACKEND_URL ?? 'http://127.0.0.1:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  }
})
