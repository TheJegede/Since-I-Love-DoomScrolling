import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Vitest 3 still transforms JSX with esbuild. Vite 8 uses the React plugin.
  ...(mode === 'test' && { esbuild: { jsx: 'automatic' } }),
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
  },
}))
