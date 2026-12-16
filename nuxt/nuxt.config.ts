import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-16',
  devtools: { enabled: true },
  modules: ['@nuxt/content', '@nuxt/eslint', 'shadcn-nuxt'],
  css: ['~/assets/css/tailwind.css'],
  vite: {
    plugins: [tailwindcss()],
  },
  experimental: {
    routeTypedFetch: true,
    strictRouteTypes: true,
  },
  content: {
    experimental: {
      sqliteConnector: 'native',
    },
  },
  nitro: {
    preset: 'node-server',
  },
  typescript: {
    strict: true,
  },
  shadcn: {
    prefix: '',
    componentDir: '@/components/ui',
  },
  routeRules: {
    '/u/**': {
      cache: false,
      headers: {
        'cache-control': 'no-store',
      },
    },
  },
})
