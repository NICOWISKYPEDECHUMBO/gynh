import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base:'./' deixa o build funcionar bem em GitHub Pages também.
export default defineConfig({
  plugins: [react()],
  base: './',
})
