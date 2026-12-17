<script setup lang="ts">
import { AlertCircle, Copy, Download, KeyRound, Terminal, Trash2 } from '@lucide/vue'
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

async function copyConfig(): Promise<void> {
  try {
    await navigator.clipboard.writeText(issuedConfig.value)
    toast.success('Config copied to clipboard.')
  }
  catch {
    toast.error('Could not copy config.')
  }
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
  <section class="mx-auto grid max-w-5xl gap-6 px-6 py-10">
    <div class="grid gap-2">
      <h1 class="text-2xl font-semibold tracking-tight">
        Credentials
      </h1>
      <p class="max-w-3xl text-sm text-muted-foreground">
        Create rclone keys to upload or sync whole folders directly from your computer.
      </p>
    </div>

    <Alert v-if="!available" variant="destructive">
      <AlertCircle class="size-4" aria-hidden="true" />
      <AlertTitle>Credential issuance is unavailable</AlertTitle>
      <AlertDescription>{{ reason }}</AlertDescription>
    </Alert>

    <Card class="shadow-xs">
      <CardHeader>
        <CardTitle>New rclone credential</CardTitle>
        <CardDescription>
          Name each key after the computer using it so you can revoke one device without affecting others.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form class="flex flex-wrap items-end gap-3" @submit.prevent="issue">
          <div class="grid w-full gap-2 sm:w-72">
            <Label for="credential-label">Label</Label>
            <Input
              id="credential-label"
              v-model="label"
              :disabled="!available"
              maxlength="80"
              placeholder="e.g. Studio MacBook"
              required
            />
          </div>
          <Button type="submit" :disabled="!available">
            <KeyRound class="size-3.5" aria-hidden="true" />
            Issue credential
          </Button>
        </form>
      </CardContent>
    </Card>

    <Card v-if="issuedConfig" class="shadow-xs ring-1 ring-primary/30">
      <CardHeader>
        <div class="flex flex-wrap items-center gap-2">
          <CardTitle>rclone config</CardTitle>
          <Badge variant="secondary">
            Shown once
          </Badge>
        </div>
        <CardDescription>
          Save this now. The secret key is not stored here and cannot be viewed again.
        </CardDescription>
      </CardHeader>
      <CardContent class="grid gap-3">
        <Textarea
          :model-value="issuedConfig"
          readonly
          rows="11"
          aria-label="rclone config"
          class="bg-muted/40 font-mono text-xs"
        />
        <div class="flex flex-wrap gap-2">
          <Button type="button" @click="download">
            <Download class="size-3.5" aria-hidden="true" />
            Download rclone.conf
          </Button>
          <Button type="button" variant="outline" @click="copyConfig">
            <Copy class="size-3.5" aria-hidden="true" />
            Copy config
          </Button>
        </div>
      </CardContent>
    </Card>

    <Card class="gap-0 py-0 shadow-xs">
      <div class="flex items-center justify-between border-b bg-muted/30 px-4 py-3">
        <h2 class="text-sm font-medium">
          Your credentials
        </h2>
        <Badge variant="secondary">
          {{ credentials.length }}
        </Badge>
      </div>
      <div v-if="credentials.length === 0" class="px-6 py-10 text-center text-sm text-muted-foreground">
        <p>No credentials yet.</p>
        <p class="mt-1 text-xs">
          Issue a credential above to sync files with rclone.
        </p>
      </div>
      <Table v-else>
        <TableHeader>
          <TableRow>
            <TableHead class="first:pl-4 last:pr-4">
              Label
            </TableHead>
            <TableHead class="first:pl-4 last:pr-4">
              Created
            </TableHead>
            <TableHead class="first:pl-4 last:pr-4">
              Status
            </TableHead>
            <TableHead class="text-right first:pl-4 last:pr-4">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="credential in credentials" :key="credential.id">
            <TableCell class="font-medium first:pl-4 last:pr-4">
              {{ credential.label }}
            </TableCell>
            <TableCell class="tabular-nums text-muted-foreground first:pl-4 last:pr-4">
              {{ new Date(credential.createdAt).toLocaleString() }}
            </TableCell>
            <TableCell class="first:pl-4 last:pr-4">
              <Badge
                v-if="credential.revokedAt"
                variant="outline"
                class="border-border bg-muted text-muted-foreground"
              >
                Revoked
              </Badge>
              <Badge
                v-else
                variant="outline"
                class="border-emerald-200 bg-emerald-50 text-emerald-700"
              >
                Active
              </Badge>
            </TableCell>
            <TableCell class="text-right first:pl-4 last:pr-4">
              <Button
                v-if="!credential.revokedAt"
                type="button"
                variant="outline"
                size="sm"
                class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                :disabled="!available"
                @click="revoke(credential)"
              >
                <Trash2 class="size-3.5" aria-hidden="true" />
                Revoke
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Card>

    <Card class="shadow-xs">
      <CardHeader>
        <CardTitle class="flex items-center gap-2 text-base">
          <Terminal class="size-4 text-muted-foreground" aria-hidden="true" />
          Quick start with rclone
        </CardTitle>
      </CardHeader>
      <CardContent class="grid gap-4 text-sm text-muted-foreground">
        <p>
          <span class="font-medium text-foreground">1. Install rclone v1.67 or newer</span>
          from
          <a href="https://rclone.org/downloads/" target="_blank" rel="noopener noreferrer" class="font-medium text-foreground underline underline-offset-4">rclone.org</a>
          or Homebrew (older Linux distribution packages send legacy ACL headers that Cloud Storage rejects).
        </p>
        <p>
          <span class="font-medium text-foreground">2. Issue &amp; download <code class="font-mono">rclone.conf</code></span>
          above. The folder alias in the file is just a shortcut; storage permissions enforce what the key can access.
        </p>
        <div>
          <p class="font-medium text-foreground">
            3. Copy or list files from your terminal
          </p>
          <pre class="mt-2 overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs text-foreground">rclone --config rclone.conf copy ./my-folder files:my-folder
rclone --config rclone.conf lsf files:</pre>
        </div>
        <p class="text-xs text-muted-foreground">
          Note: If your folder is completely empty, listing commands like
          <code class="font-mono text-foreground">rclone lsf files:</code>
          may return
          <code class="font-mono text-foreground">403 AccessDenied</code>
          until at least one file is uploaded via the website or
          <code class="font-mono text-foreground">rclone copy</code>.
        </p>
      </CardContent>
    </Card>
  </section>
</template>