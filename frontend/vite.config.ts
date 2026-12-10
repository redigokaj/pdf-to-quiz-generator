import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// In dev, /api is proxied to the FastAPI backend, so the browser only talks to
// Vite (same origin, no CORS). Override the target with BACKEND_URL in .env.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const target = env.BACKEND_URL || 'http://localhost:8888'
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/api': target,
      },
    },
  }
})
