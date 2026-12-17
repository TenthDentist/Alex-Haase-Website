<script setup lang="ts">
import { FolderOpen, KeyRound, LogOut, Shield, User } from '@lucide/vue'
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
  <header class="sticky top-0 z-30 border-b bg-card/90 backdrop-blur-sm">
    <div class="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
      <NuxtLink
        to="/"
        class="text-sm font-semibold tracking-tight text-foreground transition-opacity hover:opacity-80"
      >
        Alex Haase
      </NuxtLink>
      <nav class="flex flex-wrap items-center gap-2">
        <Button as-child :variant="current('/about') ? 'secondary' : 'ghost'" size="sm">
          <NuxtLink to="/about" :aria-current="current('/about') ? 'page' : undefined">
            About
          </NuxtLink>
        </Button>
        <template v-if="username">
          <Button as-child :variant="current('/files') ? 'secondary' : 'ghost'" size="sm">
            <NuxtLink to="/files" :aria-current="current('/files') ? 'page' : undefined">
              <FolderOpen class="size-3.5" aria-hidden="true" />
              Files
            </NuxtLink>
          </Button>
          <Button as-child :variant="current('/access') ? 'secondary' : 'ghost'" size="sm">
            <NuxtLink to="/access" :aria-current="current('/access') ? 'page' : undefined">
              <Shield class="size-3.5" aria-hidden="true" />
              Access
            </NuxtLink>
          </Button>
          <Button as-child :variant="current('/credentials') ? 'secondary' : 'ghost'" size="sm">
            <NuxtLink to="/credentials" :aria-current="current('/credentials') ? 'page' : undefined">
              <KeyRound class="size-3.5" aria-hidden="true" />
              Credentials
            </NuxtLink>
          </Button>
          <span class="mx-1 hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
          <span class="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
            <User class="size-3.5" aria-hidden="true" />
            <span>{{ username }}</span>
          </span>
          <Button variant="outline" size="sm" type="button" @click="logout">
            <LogOut class="size-3.5" aria-hidden="true" />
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