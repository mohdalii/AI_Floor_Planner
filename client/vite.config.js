import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // the Express server; it forwards plan generation to the Python service
    proxy: { '/api': 'http://localhost:5000' },
  },
})
