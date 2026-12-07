import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // In development the API runs separately on port 3000.
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
})
