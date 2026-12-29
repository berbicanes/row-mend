import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const src = (file: string) => fileURLToPath(new URL(`../src/${file}`, import.meta.url))

/** The page promises that files stay in the tab. This makes the browser enforce it. */
const noRequests: Plugin = {
  name: 'no-requests',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'",
      },
    },
  ],
}
export default defineConfig({
  base: './',
  plugins: [react(), noRequests],
  resolve: { alias: [{ find: /^rowmend\/react$/, replacement: src('react.ts') }, { find: /^rowmend$/, replacement: src('index.ts') }] },
})
