import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig(({ command, isPreview }) => ({
  // GitHub project Pages serves this repository under /interactive_art/.
  base: command === 'build' || isPreview ? '/interactive_art/' : '/',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        guestbook: fileURLToPath(new URL('./guestbook.html', import.meta.url)),
      },
    },
  },
  // Build and preview keep their existing behavior and do not require local keys.
  ...(command === 'serve' && !isPreview ? {
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      open: false,
      https: {
        cert: readFileSync(fileURLToPath(new URL('./.certs/dev-cert.pem', import.meta.url))),
        key: readFileSync(fileURLToPath(new URL('./.certs/dev-key.pem', import.meta.url))),
      },
      fs: {
        // Vite otherwise permits source-root files; explicitly block local TLS material.
        deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/.certs/**', '**/.tools/**'],
      },
    },
  } : {}),
}))
