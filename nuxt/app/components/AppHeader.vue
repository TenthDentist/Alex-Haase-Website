<script setup lang="ts">
import { useAuthClient } from '../lib/auth-client'

const authClient = useAuthClient()
const session = authClient.useSession()
const route = useRoute()

const username = computed(() => {
  const user = session.value.data?.user
  if (user && 'username' in user && typeof user.username === 'string') return user.username
  return null
})

async function logout(): Promise<void> {
  await authClient.signOut()
  await navigateTo('/')
}

function current(path: string): boolean {
  return route.path === path
}
</script>

<template>
  <header class="border-b">
    <div class="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
      <NuxtLink to="/" class="text-sm font-medium">
        Alex Haase
      </NuxtLink>
      <nav class="flex flex-wrap items-center gap-2">
        <Button as-child variant="ghost" size="sm">
          <NuxtLink to="/about" :aria-current="current('/about') ? 'page' : undefined">
            About
          </NuxtLink>
        </Button>
        <template v-if="username">
          <Button as-child variant="ghost" size="sm">
            <NuxtLink to="/files" :aria-current="current('/files') ? 'page' : undefined">
              Files
            </NuxtLink>
          </Button>
          <Button as-child variant="ghost" size="sm">
            <NuxtLink to="/access" :aria-current="current('/access') ? 'page' : undefined">
              Access
            </NuxtLink>
          </Button>
          <Button as-child variant="ghost" size="sm">
            <NuxtLink to="/credentials" :aria-current="current('/credentials') ? 'page' : undefined">
              Credentials
            </NuxtLink>
          </Button>
          <span class="px-2 text-sm text-muted-foreground">{{ username }}</span>
          <Button variant="outline" size="sm" type="button" @click="logout">
            Log out
          </Button>
        </template>
        <template v-else>
          <Button as-child variant="ghost" size="sm">
            <NuxtLink to="/login">
              Log in
            </NuxtLink>
          </Button>
          <Button as-child size="sm">
            <NuxtLink to="/register">
              Register
            </NuxtLink>
          </Button>
        </template>
      </nav>
    </div>
  </header>
</template>
