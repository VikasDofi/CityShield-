import path from 'node:path'
import type { ServerResponse } from 'node:http'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const BACKEND_TARGET = 'http://127.0.0.1:5000'

function sendProxy502(res: unknown) {
  const serverRes = res as ServerResponse | undefined
  if (serverRes && typeof serverRes.writeHead === 'function' && !serverRes.headersSent) {
    serverRes.writeHead(502, { 'Content-Type': 'application/json' })
    serverRes.end(
      JSON.stringify({
        error: {
          code: 'backend_unreachable',
          message:
            'Backend proxy could not reach the Flask server (HTTP 502). Verify Flask is running or run .\\repair-backend.ps1.',
        },
      })
    )
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: BACKEND_TARGET,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => sendProxy502(res))
        },
      },
    },
  },
  preview: {
    host: 'localhost',
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: BACKEND_TARGET,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => sendProxy502(res))
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    css: true,
  },
})
