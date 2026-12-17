<script setup lang="ts">
const { data: page } = await useAsyncData('about', () =>
  queryCollection('content').path('/about').first(),
)
</script>

<template>
  <section class="mx-auto max-w-3xl px-6 py-12">
    <Card class="py-0 shadow-xs">
      <CardContent class="p-8 sm:p-10 [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_p]:mt-4 [&_p]:leading-7 [&_p]:text-muted-foreground">
        <ContentRenderer v-if="page" :value="page" />
      </CardContent>
    </Card>
  </section>
</template>