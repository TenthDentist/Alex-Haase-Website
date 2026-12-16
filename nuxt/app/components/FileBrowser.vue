<script setup lang="ts">
import { toast } from 'vue-sonner'
import { uploadToSession } from '#shared/uploads'
import { useAuthClient } from '../lib/auth-client'
import { errorMessage } from '../lib/errors'

interface FileEntry {
  kind: 'file' | 'directory'
  path: string
  name: string
  size: number | null
  updatedAt: string | null
  addressable: boolean
}

interface FileListing {
  prefix: string
  entries: FileEntry[]
  nextPageToken: string | null
}

interface UploadJob {
  path: string
  loaded: number
  total: number
  status: 'uploading' | 'done' | 'failed'
}

const route = useRoute()
const api = useRequestFetch()
const session = useAuthClient().useSession()
const listing = ref<FileListing | null>(null)
const loading = ref(false)
const folderName = ref('')
const renamingPath = ref<string | null>(null)
const renameTo = ref('')
const jobs = ref<UploadJob[]>([])
const pageToken = ref<string | undefined>(undefined)
const paging = ref(false)
let listingGeneration = 0

const prefix = computed(() => typeof route.query.prefix === 'string' ? route.query.prefix : '')
const username = computed(() => {
  const user = session.value.data?.user
  if (user && 'username' in user && typeof user.username === 'string') return user.username
  return ''
})

const crumbs = computed(() => {
  const parts = prefix.value.split('/').filter(part => part.length > 0)
  const items = [{ label: 'Files', prefix: '' }]
  let current = ''
  for (const part of parts) {
    current += `${part}/`
    items.push({ label: part, prefix: current })
  }
  return items
})

function formatSize(size: number | null): string {
  if (size === null) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function hrefFor(path: string): string {
  const encoded = path.split('/').map(segment => encodeURIComponent(segment)).join('/')
  return `/u/${encodeURIComponent(username.value)}/${encoded}`
}

async function refresh(): Promise<void> {
  const generation = ++listingGeneration
  const requestedPrefix = prefix.value
  const requestedToken = pageToken.value
  loading.value = true
  try {
    const nextListing = await api<FileListing>('/api/files', {
      query: {
        prefix: requestedPrefix,
        pageToken: requestedToken,
      },
    })
    if (generation !== listingGeneration) return
    listing.value = nextListing
  }
  catch (error) {
    if (generation !== listingGeneration) return
    toast.error(errorMessage(error, 'The folder could not be listed.'))
  }
  finally {
    if (generation === listingGeneration) loading.value = false
  }
}

watch(prefix, () => {
  pageToken.value = undefined
  void refresh()
}, { immediate: true })

async function refreshFirstPage(): Promise<void> {
  pageToken.value = undefined
  await refresh()
}

async function createFolder(): Promise<void> {
  const name = folderName.value.trim()
  if (!name) return
  const path = `${prefix.value}${name}/`
  try {
    await api('/api/files/directories', { method: 'POST', body: { path } })
    folderName.value = ''
    await refreshFirstPage()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The folder was not created.'))
  }
}

async function uploadFiles(event: Event): Promise<void> {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !input.files) return
  const selected = [...input.files]
  input.value = ''
  if (selected.length === 0) return
  const descriptors = selected.map(file => ({
    path: `${prefix.value}${file.name}`,
    size: file.size,
    body: file,
  }))
  jobs.value = descriptors.map(file => ({
    path: file.path,
    loaded: 0,
    total: file.size,
    status: 'uploading',
  }))
  try {
    const response = await api<{ files: Array<{ path: string, uploadUrl: string }> }>('/api/files/upload-sessions', {
      method: 'POST',
      body: { files: descriptors.map(file => ({ path: file.path, size: file.size })) },
    })
    const queue = [...response.files]
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length > 0) {
        const session = queue.shift()
        if (!session) return
        const source = descriptors.find(file => file.path === session.path)
        const job = jobs.value.find(item => item.path === session.path)
        if (!source || !job) continue
        try {
          await uploadToSession({
            sessionUrl: session.uploadUrl,
            body: source.body,
            onProgress: (progress) => {
              job.loaded = progress.loaded
              job.total = progress.total
            },
          })
          job.status = 'done'
        }
        catch (error) {
          job.status = 'failed'
          toast.error(`${session.path}: ${errorMessage(error, 'Upload failed.')}`)
        }
      }
    })
    await Promise.all(workers)
    await refreshFirstPage()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The upload could not be started.'))
    for (const job of jobs.value) {
      if (job.status === 'uploading') job.status = 'failed'
    }
  }
}

function startRename(entry: FileEntry): void {
  renamingPath.value = entry.path
  renameTo.value = entry.path
}

async function submitRename(): Promise<void> {
  if (!renamingPath.value) return
  try {
    await api('/api/files/move', {
      method: 'POST',
      body: { from: renamingPath.value, to: renameTo.value },
    })
    renamingPath.value = null
    await refreshFirstPage()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The file was not moved.'))
  }
}

async function showNextPage(): Promise<void> {
  const token = listing.value?.nextPageToken
  if (!token || paging.value) return
  paging.value = true
  pageToken.value = token
  try {
    await refresh()
  }
  finally {
    paging.value = false
  }
}

async function remove(entry: FileEntry): Promise<void> {
  const label = entry.kind === 'directory' ? `Delete folder ${entry.path} and everything inside it?` : `Delete ${entry.path}?`
  if (!window.confirm(label)) return
  try {
    await api('/api/files/delete', { method: 'POST', body: { path: entry.path } })
    await refreshFirstPage()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The item was not deleted.'))
  }
}
</script>

<template>
  <section class="mx-auto grid max-w-5xl gap-6 px-6 py-10">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold">
          Files
        </h1>
        <nav aria-label="Folder" class="mt-2 flex flex-wrap items-center gap-1 text-sm">
          <template v-for="(crumb, index) in crumbs" :key="crumb.prefix">
            <span v-if="index > 0" class="text-muted-foreground">/</span>
            <NuxtLink
              :to="{ path: '/files', query: crumb.prefix ? { prefix: crumb.prefix } : {} }"
              class="underline"
            >
              {{ crumb.label }}
            </NuxtLink>
          </template>
        </nav>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Label for="file-upload" class="sr-only">
          Upload files
        </Label>
        <input
          id="file-upload"
          type="file"
          multiple
          class="max-w-56 text-sm"
          @change="uploadFiles"
        >
      </div>
    </div>

    <form class="flex flex-wrap items-end gap-2" @submit.prevent="createFolder">
      <div class="grid gap-2">
        <Label for="folder-name">New folder</Label>
        <Input id="folder-name" v-model="folderName" placeholder="folder-name" />
      </div>
      <Button type="submit">
        Create folder
      </Button>
    </form>

    <ul v-if="jobs.length > 0" class="grid gap-2" aria-live="polite">
      <li v-for="job in jobs" :key="job.path" class="text-sm">
        <span>{{ job.path }}</span>
        <span class="text-muted-foreground">
          {{ job.status === 'done' ? 'uploaded' : job.status === 'failed' ? 'failed' : `${job.total === 0 ? 100 : Math.round((job.loaded / job.total) * 100)}%` }}
        </span>
      </li>
    </ul>

    <p v-if="loading && !listing" class="text-sm text-muted-foreground">
      Loading folder…
    </p>
    <p v-else-if="listing && listing.entries.length === 0" class="text-sm">
      This folder is empty
    </p>
    <Table v-else-if="listing">
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Size</TableHead>
          <TableHead>Updated</TableHead>
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="entry in listing.entries" :key="entry.path">
          <TableCell>
            <NuxtLink
              v-if="entry.kind === 'directory' && entry.addressable"
              :to="{ path: '/files', query: { prefix: entry.path } }"
              class="underline"
            >
              {{ entry.name }}/
            </NuxtLink>
            <a v-else-if="entry.addressable" :href="hrefFor(entry.path)" class="underline">
              {{ entry.name }}
            </a>
            <span v-else>{{ entry.name }}</span>
            <Badge v-if="!entry.addressable" variant="outline" class="ml-2">
              Not addressable
            </Badge>
          </TableCell>
          <TableCell>{{ formatSize(entry.size) }}</TableCell>
          <TableCell>{{ entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : '' }}</TableCell>
          <TableCell>
            <div v-if="entry.addressable" class="flex flex-wrap gap-2">
              <Button v-if="entry.kind === 'file'" type="button" variant="outline" size="sm" @click="startRename(entry)">
                Rename
              </Button>
              <Button type="button" variant="outline" size="sm" @click="remove(entry)">
                Delete
              </Button>
            </div>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>

    <form v-if="renamingPath" class="grid max-w-xl gap-2" @submit.prevent="submitRename">
      <Label for="rename-to">New path for {{ renamingPath }}</Label>
      <Input id="rename-to" v-model="renameTo" required />
      <div class="flex gap-2">
        <Button type="submit">
          Move
        </Button>
        <Button type="button" variant="outline" @click="renamingPath = null">
          Cancel
        </Button>
      </div>
    </form>

    <Button
      v-if="listing?.nextPageToken"
      type="button"
      variant="outline"
      :disabled="paging"
      @click="showNextPage"
    >
      Next page
    </Button>
  </section>
</template>
