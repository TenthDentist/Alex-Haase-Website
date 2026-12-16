import { useAuthClient } from '../lib/auth-client'

export default defineNuxtRouteMiddleware(async (to) => {
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
  const session = await useAuthClient().getSession({
    fetchOptions: { headers },
  })
  if (!session.data?.user) {
    return navigateTo(`/login?redirect=${encodeURIComponent(to.fullPath)}`)
  }
})
