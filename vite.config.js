import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './', // works at any address, such as GitHub Pages' /observa/
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1400 },
})
