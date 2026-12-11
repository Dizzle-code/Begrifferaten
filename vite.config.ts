import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
  base: './',
  plugins: [svelte()],
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 3200 },
  // the dictionary is big: JSON.parse of a string loads faster than a JS object literal
  json: { stringify: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' }
})
