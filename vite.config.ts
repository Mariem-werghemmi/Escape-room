/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Racine explicite : évite un double chargement de vitest sous Windows quand le terminal
// ouvre le dossier avec une lettre de lecteur en minuscule (c:\ au lieu de C:\).
const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [react()],
  build: {
    // L'expérience 3D est chargée à part (lazy) : on isole three.js dans son propre chunk.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    root,
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
