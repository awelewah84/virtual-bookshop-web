import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Every page address in src/App.tsx. Keep in step when a route is added.
const PAGE_ROUTES = [
  'catalog',
  'reserve',
  'login',
  'admin',
  'admin/sell',
  'admin/catalog',
  'admin/reservations',
  'admin/reservations/new',
  'admin/stock',
  'admin/reconciliation',
  'admin/staff-users',
]

/**
 * The app is a single page, so the host must send index.html for every page address. That depends on a rewrite
 * rule in the hosting dashboard; without it a refresh on /admin/catalog answers "Not Found". To not depend on
 * it, the build also writes a copy of index.html at each page address, plus 404.html for anything else.
 */
function pagePerRoute(): Plugin {
  return {
    name: 'page-per-route',
    apply: 'build',
    closeBundle() {
      const dist = resolve(__dirname, 'dist')
      const index = resolve(dist, 'index.html')

      for (const route of PAGE_ROUTES) {
        const target = resolve(dist, route, 'index.html')
        mkdirSync(dirname(target), { recursive: true })
        copyFileSync(index, target)
      }

      copyFileSync(index, resolve(dist, '404.html'))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pagePerRoute()],
})
