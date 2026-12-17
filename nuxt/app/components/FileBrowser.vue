<script setup lang="ts">
import {
  ChevronRight,
  Copy,
  File,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Trash2,
  Upload,
  X,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import { uploadToSession } from '#shared/uploads'
import { useAuthClient } from '../lib/auth-client'
import { errorMessage } from '../lib/errors'
import { buttonVariants } from './ui/button'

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

const hasUploadingJobs = computed(() => jobs.value.some(job => job.status === 'uploading'))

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

function jobPercent(job: UploadJob): number {
  return job.total === 0 ? 100 : Math.round((job.loaded / job.total) * 100)
}

function jobStatusText(job: UploadJob): string {
  if (job.status === 'done') return 'uploaded'
  if (job.status === 'failed') return 'failed'
  return `${jobPercent(job)}%`
}

function clearJobs(): void {
  if (hasUploadingJobs.value) return
  jobs.value = []
}

async function copyLink(path: string): Promise<void> {
  try {
    const url = new URL(hrefFor(path), window.location.origin).toString()
    await navigator.clipboard.writeText(url)
    toast.success('Link copied to clipboard.')
  }
  catch {
    toast.error('Could not copy link.')
  }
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
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="grid max-w-2xl gap-2">
        <h1 class="text-2xl font-semibold tracking-tight">
          Files
        </h1>
        <p class="text-sm text-muted-foreground">
          Everything here is private by default. Control who can open a file or folder in
          <NuxtLink to="/access" class="font-medium text-foreground underline underline-offset-4">Access</NuxtLink>,
          or sync folders from your computer in
          <NuxtLink to="/credentials" class="font-medium text-foreground underline underline-offset-4">Credentials</NuxtLink>.
        </p>
      </div>
      <div>
        <label
          for="file-upload"
          :class="buttonVariants({ class: 'cursor-pointer' })"
        >
          <Upload class="size-4" aria-hidden="true" />
          Upload files
        </label>
        <input
          id="file-upload"
          type="file"
          multiple
          class="sr-only"
          @change="uploadFiles"
        >
      </div>
    </div>

    <Card class="gap-0 py-0 shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-4 py-3">
        <nav aria-label="Folder" class="flex flex-wrap items-center gap-1 text-sm">
          <FolderOpen class="mr-1 size-4 text-muted-foreground" aria-hidden="true" />
          <template v-for="(crumb, index) in crumbs" :key="crumb.prefix">
            <ChevronRight v-if="index > 0" class="size-3.5 text-muted-foreground" aria-hidden="true" />
            <NuxtLink
              :to="{ path: '/files', query: crumb.prefix ? { prefix: crumb.prefix } : {} }"
              class="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {{ crumb.label }}
            </NuxtLink>
          </template>
        </nav>
        <form class="flex items-center gap-2" @submit.prevent="createFolder">
          <Label for="folder-name" class="sr-only">
            New folder
          </Label>
          <Input id="folder-name" v-model="folderName" placeholder="New folder name" class="w-44 bg-card sm:w-52" />
          <Button type="submit" variant="outline">
            <FolderPlus class="size-3.5" aria-hidden="true" />
            Create folder
          </Button>
        </form>
      </div>

      <div v-if="jobs.length > 0" class="border-b bg-muted/20 px-4 py-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium">Uploads</span>
          <Button
            v-if="!hasUploadingJobs"
            type="button"
            variant="ghost"
            size="xs"
            @click="clearJobs"
          >
            <X class="size-3.5" aria-hidden="true" />
            Clear
          </Button>
        </div>
        <ul class="mt-2 grid gap-2" aria-live="polite">
          <li v-for="job in jobs" :key="job.path" class="grid gap-1">
            <div class="flex items-center justify-between gap-2 text-sm">
              <span class="truncate font-mono text-xs">{{ job.path }}</span>
              <span
                class="shrink-0 text-xs tabular-nums"
                :class="job.status === 'done' ? 'text-emerald-600' : job.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'"
              >
                {{ jobStatusText(job) }}
              </span>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                class="h-full transition-all"
                :class="job.status === 'done' ? 'bg-emerald-600' : job.status === 'failed' ? 'bg-destructive' : 'bg-primary'"
                :style="{ width: job.status === 'uploading' ? `${jobPercent(job)}%` : '100%' }"
              />
            </div>
          </li>
        </ul>
      </div>

      <form
        v-if="renamingPath"
        class="grid gap-2.5 border-b bg-muted/30 px-4 py-3"
        @submit.prevent="submitRename"
      >
        <Label for="rename-to">New path for {{ renamingPath }}</Label>
        <p class="text-xs text-muted-foreground">
          Change the filename to rename, or include a folder (e.g. archive/file.mp3) to move. Access rules stay on the original path.
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <Input id="rename-to" v-model="renameTo" class="bg-card font-mono text-xs sm:max-w-md" required />
          <Button type="submit">
            Move
          </Button>
          <Button type="button" variant="outline" @click="renamingPath = null">
            Cancel
          </Button>
        </div>
      </form>

      <div v-if="loading && !listing" class="p-8 text-center text-sm text-muted-foreground">
        Loading folder…
      </div>
      <div
        v-else-if="listing && listing.entries.length === 0"
        class="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center"
      >
        <div class="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <FolderOpen class="size-5" aria-hidden="true" />
        </div>
        <p class="text-sm font-medium text-foreground">
          This folder is empty
        </p>
        <p class="max-w-md text-xs text-muted-foreground">
          Upload files using the button above, create a subfolder, or sync folders from your computer via rclone.
        </p>
      </div>
      <Table v-else-if="listing">
        <TableHeader>
          <TableRow>
            <TableHead class="first:pl-4 last:pr-4">
              Name
            </TableHead>
            <TableHead class="text-right first:pl-4 last:pr-4">
              Size
            </TableHead>
            <TableHead class="first:pl-4 last:pr-4">
              Updated
            </TableHead>
            <TableHead class="text-right first:pl-4 last:pr-4">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="entry in listing.entries" :key="entry.path">
            <TableCell class="first:pl-4 last:pr-4">
              <NuxtLink
                v-if="entry.kind === 'directory' && entry.addressable"
                :to="{ path: '/files', query: { prefix: entry.path } }"
                class="inline-flex items-center gap-2 font-medium text-foreground underline-offset-4 hover:underline"
              >
                <Folder class="size-4 shrink-0 text-amber-600" aria-hidden="true" />
                {{ entry.name }}/
              </NuxtLink>
              <a
                v-else-if="entry.addressable"
                :href="hrefFor(entry.path)"
                class="inline-flex items-center gap-2 font-medium text-foreground underline-offset-4 hover:underline"
              >
                <File class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {{ entry.name }}
              </a>
              <span v-else>{{ entry.name }}</span>
              <Badge v-if="!entry.addressable" variant="outline" class="ml-2">
                Not addressable
              </Badge>
            </TableCell>
            <TableCell class="text-right tabular-nums text-muted-foreground first:pl-4 last:pr-4">
              {{ formatSize(entry.size) }}
            </TableCell>
            <TableCell class="tabular-nums text-muted-foreground first:pl-4 last:pr-4">
              {{ entry.updatedAt ? new Date(entry.updatedAt).toLocaleString() : '' }}
            </TableCell>
            <TableCell class="text-right first:pl-4 last:pr-4">
              <div v-if="entry.addressable" class="inline-flex flex-wrap justify-end gap-1.5">
                <Button
                  v-if="entry.kind === 'file'"
                  type="button"
                  variant="ghost"
                  size="sm"
                  @click="copyLink(entry.path)"
                >
                  <Copy class="size-3.5" aria-hidden="true" />
                  Copy link
                </Button>
                <Button
                  v-if="entry.kind === 'file'"
                  type="button"
                  variant="outline"
                  size="sm"
                  @click="startRename(entry)"
                >
                  <Pencil class="size-3.5" aria-hidden="true" />
                  Rename
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  @click="remove(entry)"
                >
                  <Trash2 class="size-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>

      <CardFooter class="justify-between gap-4 px-4 py-3 text-xs text-muted-foreground">
        <span>Clicking a file opens its permanent link. Uploading a file with the same name replaces it.</span>
        <Button
          v-if="listing?.nextPageToken"
          type="button"
          variant="outline"
          size="sm"
          :disabled="paging"
          @click="showNextPage"
        >
          Next page
        </Button>
      </CardFooter>
    </Card>
  </section>
</template>