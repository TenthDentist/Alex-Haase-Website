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
  <section class="mx-auto max-w-md px-6 py-10">
    <Card>
      <CardHeader>
        <CardTitle>Log in</CardTitle>
        <CardDescription>Use the email and password for your account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form class="grid gap-4" @submit.prevent="submit">
          <div class="grid gap-2">
            <Label for="email">Email</Label>
            <Input id="email" v-model="email" type="email" autocomplete="email" required />
          </div>
          <div class="grid gap-2">
            <Label for="password">Password</Label>
            <Input id="password" v-model="password" type="password" autocomplete="current-password" required />
          </div>
          <Button type="submit" :disabled="pending">
            {{ pending ? 'Signing in…' : 'Log in' }}
          </Button>
        </form>
      </CardContent>
      <CardFooter>
        <NuxtLink to="/register" class="text-sm underline">
          Create an account
        </NuxtLink>
      </CardFooter>
    </Card>
  </section>
</template>
