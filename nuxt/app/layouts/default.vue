<template>
  <div class="flex min-h-screen flex-col bg-background text-foreground">
    <AppHeader />
    <main class="flex-1">
      <slot />
    </main>
    <footer class="border-t bg-card/60">
      <div class="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 text-xs text-muted-foreground">
        <span>Alex Haase</span>
        <NuxtLink to="/about" class="hover:text-foreground transition-colors">
          About
        </NuxtLink>
      </div>
    </footer>
  </div>
</template>