import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  base: './', // works at any address, such as GitHub Pages' /observa/
  plugins: [react()],
  // The VR test is a page of its own on the website; the phone app does not carry it
  build: { chunkSizeWarningLimit: 1400, rolldownOptions: { input: mode === 'ios' ? ['index.html'] : ['index.html', 'vr.html'] } },
}))
