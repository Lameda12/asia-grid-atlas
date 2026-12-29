import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages serves the site under /asia-grid-atlas/.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/asia-grid-atlas/',
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1200 },
})
