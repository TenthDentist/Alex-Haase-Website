<script setup lang="ts">
const { data: page } = await useAsyncData('about', () =>
  queryCollection('content').path('/about').first(),
)
</script>

<template>
  <article class="mx-auto max-w-3xl px-6 py-10 [&_h1]:text-3xl [&_h1]:font-semibold [&_p]:mt-4 [&_p]:leading-7">
    <ContentRenderer v-if="page" :value="page" />
  </article>
</template>
