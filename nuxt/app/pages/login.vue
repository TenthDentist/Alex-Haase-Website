<script setup lang="ts">
import { toast } from 'vue-sonner'
import { useAuthClient } from '../lib/auth-client'
import { errorMessage } from '../lib/errors'

const authClient = useAuthClient()

const route = useRoute()
const email = ref('')
const password = ref('')
const pending = ref(false)

const redirectTo = computed(() => {
  const value = route.query.redirect
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/files'
})

async function submit(): Promise<void> {
  pending.value = true
  try {
    const result = await authClient.signIn.email({
      email: email.value,
      password: password.value,
    })
    if (result.error) {
      toast.error(result.error.message ?? 'Those credentials were not accepted.')
      return
    }
    await navigateTo(redirectTo.value)
  }
  catch (error) {
    toast.error(errorMessage(error, 'Those credentials were not accepted.'))
  }
  finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="mx-auto max-w-md px-6 py-14">
    <Card class="shadow-xs">
      <CardHeader>
        <CardTitle class="text-xl">
          Log in
        </CardTitle>
        <CardDescription>
          Sign in to manage your files, access rules, and rclone credentials.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form class="grid gap-4" @submit.prevent="submit">
          <div class="grid gap-2">
            <Label for="email">Email</Label>
            <Input id="email" v-model="email" type="email" autocomplete="email" placeholder="you@example.com" required />
          </div>
          <div class="grid gap-2">
            <Label for="password">Password</Label>
            <Input id="password" v-model="password" type="password" autocomplete="current-password" placeholder="••••••••" required />
          </div>
          <Button type="submit" class="w-full" :disabled="pending">
            {{ pending ? 'Signing in…' : 'Log in' }}
          </Button>
        </form>
      </CardContent>
      <CardFooter class="justify-between text-sm text-muted-foreground">
        <span>Need an account?</span>
        <NuxtLink to="/register" class="font-medium text-foreground underline underline-offset-4">
          Create an account
        </NuxtLink>
      </CardFooter>
    </Card>
  </section>
</template>