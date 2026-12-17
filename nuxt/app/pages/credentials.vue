<script setup lang="ts">
import { toast } from 'vue-sonner'
import { errorMessage } from '../lib/errors'

definePageMeta({ middleware: 'auth' })

interface Credential {
  id: string
  label: string
  createdAt: string
  revokedAt: string | null
}

const api = useRequestFetch()
const available = ref(false)
const reason = ref('')
const credentials = ref<Credential[]>([])
const label = ref('')
const issuedConfig = ref('')

async function load(): Promise<void> {
  const response = await api<{
    available: boolean
    reason: string
    credentials: Credential[]
  }>('/api/credentials')
  available.value = response.available
  reason.value = response.reason
  credentials.value = response.credentials
}

async function issue(): Promise<void> {
  try {
    const response = await api<{ rcloneConfig: string }>('/api/credentials', {
      method: 'POST',
      body: { label: label.value },
    })
    issuedConfig.value = response.rcloneConfig
    label.value = ''
    await load()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The credential was not issued.'))
  }
}

function download(): void {
  const blob = new Blob([issuedConfig.value], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'rclone.conf'
  link.click()
  URL.revokeObjectURL(url)
}

async function revoke(credential: Credential): Promise<void> {
  if (!window.confirm(`Revoke ${credential.label}?`)) return
  try {
    await api(`/api/credentials/${credential.id}`, { method: 'DELETE' })
    await load()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The credential was not revoked.'))
  }
}

await load()
</script>

<template>
  <section class="mx-auto grid max-w-3xl gap-6 px-6 py-10">
    <div class="grid gap-2">
      <h1 class="text-2xl font-semibold">
        Credentials
      </h1>
      <p class="text-sm text-muted-foreground">
        A downloaded rclone config is shown once. The secret is not stored here. The folder alias in the config is only a shortcut; storage permissions decide what the key can reach.
      </p>
      <p class="text-sm text-muted-foreground">
        Requires an up-to-date version of rclone (v1.67 or newer, installed from
        <a href="https://rclone.org/downloads/" target="_blank" rel="noopener noreferrer" class="underline">rclone.org</a>
        or Homebrew rather than older Linux distribution packages, which send legacy ACL headers that Cloud Storage rejects).
      </p>
      <p class="text-sm text-muted-foreground">
        If your folder is completely empty, listing commands such as <code>rclone lsf files:</code> may return <code>403 AccessDenied</code> until at least one file has been uploaded through the website or with <code>rclone copy</code>.
      </p>
    </div>

    <Alert v-if="!available">
      <AlertTitle>Credential issuance is unavailable</AlertTitle>
      <AlertDescription>{{ reason }}</AlertDescription>
    </Alert>

    <form class="flex flex-wrap items-end gap-2" @submit.prevent="issue">
      <div class="grid gap-2">
        <Label for="credential-label">Label</Label>
        <Input id="credential-label" v-model="label" :disabled="!available" maxlength="80" required />
      </div>
      <Button type="submit" :disabled="!available">
        Issue credential
      </Button>
    </form>

    <Card v-if="issuedConfig">
      <CardHeader>
        <CardTitle>rclone config</CardTitle>
        <CardDescription>Save this now. It will not be shown again.</CardDescription>
      </CardHeader>
      <CardContent class="grid gap-3">
        <Textarea :model-value="issuedConfig" readonly rows="12" aria-label="rclone config" />
        <Button type="button" @click="download">
          Download rclone.conf
        </Button>
      </CardContent>
    </Card>

    <p v-if="credentials.length === 0" class="text-sm">
      No credentials yet.
    </p>
    <Table v-else>
      <TableHeader>
        <TableRow>
          <TableHead>Label</TableHead>
          <TableHead>Created</TableHead>
          <TableHead>Status</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="credential in credentials" :key="credential.id">
          <TableCell>{{ credential.label }}</TableCell>
          <TableCell>{{ new Date(credential.createdAt).toLocaleString() }}</TableCell>
          <TableCell>{{ credential.revokedAt ? 'Revoked' : 'Active' }}</TableCell>
          <TableCell>
            <Button v-if="!credential.revokedAt" type="button" variant="outline" size="sm" :disabled="!available" @click="revoke(credential)">
              Revoke
            </Button>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </section>
</template>
