import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dev server proxies Identity (/v1, which keeps the refresh cookie's
// /v1/session path), the Gateway WebSocket (/ws) and the Gateway's
// signed-out reads (/public), so the page, the API and the socket share one
// origin. Origins are kept as the browser sent
// them: both services check them against their allowlists.
const identity = process.env.UJR_WEB_IDENTITY_URL ?? 'http://127.0.0.1:8082'
const gateway = process.env.UJR_WEB_GATEWAY_URL ?? 'http://127.0.0.1:8080'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/v1': { target: identity },
      '/ws': { target: gateway, ws: true },
      '/public': { target: gateway },
    },
  },
})
