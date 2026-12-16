<script setup lang="ts">
import { toast } from 'vue-sonner'
import { useAuthClient } from '../lib/auth-client'
import { errorMessage } from '../lib/errors'

const authClient = useAuthClient()

const name = ref('')
const email = ref('')
const username = ref('')
const password = ref('')
const pending = ref(false)

async function submit(): Promise<void> {
  pending.value = true
  try {
    const result = await authClient.signUp.email({
      name: name.value,
      email: email.value,
      password: password.value,
      username: username.value,
    })
    if (result.error) {
      toast.error(result.error.message ?? 'Registration failed.')
      return
    }
    await navigateTo('/files')
  }
  catch (error) {
    toast.error(errorMessage(error, 'Registration failed.'))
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
        <CardTitle>Register</CardTitle>
        <CardDescription>Usernames stay the same after an account is created. They appear in public file links.</CardDescription>
      </CardHeader>
      <CardContent>
        <form class="grid gap-4" @submit.prevent="submit">
          <div class="grid gap-2">
            <Label for="name">Name</Label>
            <Input id="name" v-model="name" autocomplete="name" required />
          </div>
          <div class="grid gap-2">
            <Label for="email">Email</Label>
            <Input id="email" v-model="email" type="email" autocomplete="email" required />
          </div>
          <div class="grid gap-2">
            <Label for="username">Username</Label>
            <Input id="username" v-model="username" autocomplete="username" minlength="3" maxlength="30" required />
          </div>
          <div class="grid gap-2">
            <Label for="password">Password</Label>
            <Input id="password" v-model="password" type="password" autocomplete="new-password" minlength="8" required />
          </div>
          <Button type="submit" :disabled="pending">
            {{ pending ? 'Creating account…' : 'Create account' }}
          </Button>
        </form>
      </CardContent>
    </Card>
  </section>
</template>
