import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1000 }, // the chart library is large; the warning is not a problem here
  server: {
    port: 5173,
    // Every request starting with /api is forwarded to the backend (port 3000).
    // To the browser, frontend and backend look like the same server, so there are no CORS problems.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})
