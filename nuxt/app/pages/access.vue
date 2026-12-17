<script setup lang="ts">
import { Globe, Lock, Pencil, Plus, Shield, Trash2, Users } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { useAuthClient } from '../lib/auth-client'
import { errorMessage } from '../lib/errors'

definePageMeta({ middleware: 'auth' })

interface AccessRule {
  id: string
  path: string
  visibility: 'private' | 'public' | 'shared'
  readers: string[]
  updatedAt: string
}

const api = useRequestFetch()
const authClient = useAuthClient()
const session = authClient.useSession()
const rules = ref<AccessRule[]>([])
const path = ref('')
const visibility = ref<'private' | 'public' | 'shared'>('public')
const readers = ref('')
const editingId = ref<string | null>(null)

const username = computed(() => {
  const user = session.value.data?.user
  if (user && 'username' in user && typeof user.username === 'string') return user.username
  return ''
})

const pathPreview = computed(() => {
  const who = username.value || 'you'
  const value = path.value
  if (value === '') {
    return `Applies to your entire library (/u/${who}/…)`
  }
  if (value.endsWith('/')) {
    return `Applies to everything inside /u/${who}/${value}`
  }
  return `Applies to the single file /u/${who}/${value} — add a trailing / to cover a folder`
})

function readerList(value: string): string[] {
  return value.split(/[\s,]+/).map(item => item.trim()).filter(item => item.length > 0)
}

function visibilityBadgeClass(vis: AccessRule['visibility']): string {
  if (vis === 'public') return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  if (vis === 'shared') return 'border-blue-200 bg-blue-50 text-blue-700'
  return 'border-border bg-muted text-muted-foreground'
}

async function load(): Promise<void> {
  const response = await api<{ rules: AccessRule[] }>('/api/access-rules')
  rules.value = response.rules
}

async function save(): Promise<void> {
  const body = {
    path: path.value,
    visibility: visibility.value,
    readers: readerList(readers.value),
  }
  try {
    if (editingId.value) {
      await api(`/api/access-rules/${editingId.value}`, {
        method: 'PATCH',
        body: { visibility: body.visibility, readers: body.readers },
      })
    }
    else {
      await api('/api/access-rules', { method: 'POST', body })
    }
    path.value = ''
    readers.value = ''
    visibility.value = 'public'
    editingId.value = null
    await load()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The access rule was not saved.'))
  }
}

function edit(rule: AccessRule): void {
  editingId.value = rule.id
  path.value = rule.path
  visibility.value = rule.visibility
  readers.value = rule.readers.join(', ')
}

function cancelEdit(): void {
  editingId.value = null
  path.value = ''
  readers.value = ''
  visibility.value = 'public'
}

async function remove(rule: AccessRule): Promise<void> {
  if (!window.confirm(`Delete the rule for ${rule.path || 'the whole library'}?`)) return
  try {
    await api(`/api/access-rules/${rule.id}`, { method: 'DELETE' })
    await load()
  }
  catch (error) {
    toast.error(errorMessage(error, 'The access rule was not deleted.'))
  }
}

await load()
</script>

<template>
  <section class="mx-auto grid max-w-5xl gap-6 px-6 py-10">
    <div class="grid gap-2">
      <h1 class="text-2xl font-semibold tracking-tight">
        Access
      </h1>
      <p class="max-w-3xl text-sm text-muted-foreground">
        Decide who can open your files. Everything stays private unless a rule grants access.
      </p>
    </div>

    <Card class="gap-0 py-0 shadow-xs">
      <div class="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div class="flex gap-3 px-4 py-4">
          <Lock class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div class="grid gap-1 text-sm">
            <span class="font-medium">Private</span>
            <span class="text-muted-foreground">Only you can open these files while signed in.</span>
          </div>
        </div>
        <div class="flex gap-3 px-4 py-4">
          <Globe class="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <div class="grid gap-1 text-sm">
            <span class="font-medium">Public</span>
            <span class="text-muted-foreground">Anyone with the link can open them, no account needed.</span>
          </div>
        </div>
        <div class="flex gap-3 px-4 py-4">
          <Users class="mt-0.5 size-4 shrink-0 text-blue-600" aria-hidden="true" />
          <div class="grid gap-1 text-sm">
            <span class="font-medium">Shared</span>
            <span class="text-muted-foreground">Only the specific usernames you list, while signed in.</span>
          </div>
        </div>
      </div>
      <p class="border-t bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
        Most specific path wins — e.g. make music/ Public, then add a Private rule for music/drafts/ to keep drafts hidden. Rules stay on the path even if you rename or replace a file.
      </p>
    </Card>

    <Card class="shadow-xs">
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <Shield class="size-4 text-muted-foreground" aria-hidden="true" />
          {{ editingId ? 'Update rule' : 'New rule' }}
        </CardTitle>
        <CardDescription>
          Leave Path blank for your whole library, end folder paths with /, or enter a single file path.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form class="grid gap-4" @submit.prevent="save">
          <div class="grid items-start gap-4 sm:grid-cols-[1fr_200px]">
            <div class="grid gap-2">
              <Label for="rule-path">Path</Label>
              <Input
                id="rule-path"
                v-model="path"
                :disabled="editingId !== null"
                placeholder="music/ or notes/song.mp3"
              />
              <p class="text-xs text-muted-foreground">
                {{ pathPreview }}
              </p>
            </div>
            <div class="grid gap-2">
              <Label for="rule-visibility">Visibility</Label>
              <select
                id="rule-visibility"
                v-model="visibility"
                class="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3"
              >
                <option value="private">
                  Private
                </option>
                <option value="public">
                  Public
                </option>
                <option value="shared">
                  Shared
                </option>
              </select>
            </div>
          </div>
          <div v-if="visibility === 'shared'" class="grid gap-2">
            <Label for="rule-readers">Readers</Label>
            <Textarea id="rule-readers" v-model="readers" placeholder="alex, sam (usernames, not emails)" />
            <p class="text-xs text-muted-foreground">
              Enter account usernames separated by commas or new lines.
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button type="submit">
              <Plus v-if="!editingId" class="size-3.5" aria-hidden="true" />
              <Pencil v-else class="size-3.5" aria-hidden="true" />
              {{ editingId ? 'Save rule' : 'Add rule' }}
            </Button>
            <Button v-if="editingId" type="button" variant="outline" @click="cancelEdit">
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

    <Card class="gap-0 py-0 shadow-xs">
      <div class="flex items-center justify-between border-b bg-muted/30 px-4 py-3">
        <h2 class="text-sm font-medium">
          Active rules
        </h2>
        <Badge variant="secondary">
          {{ rules.length }}
        </Badge>
      </div>
      <p v-if="rules.length === 0" class="px-6 py-10 text-center text-sm text-muted-foreground">
        No access rules yet. Files stay private until you add one.
      </p>
      <Table v-else>
        <TableHeader>
          <TableRow>
            <TableHead class="first:pl-4 last:pr-4">
              Path
            </TableHead>
            <TableHead class="first:pl-4 last:pr-4">
              Visibility
            </TableHead>
            <TableHead class="first:pl-4 last:pr-4">
              Readers
            </TableHead>
            <TableHead class="text-right first:pl-4 last:pr-4">
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="rule in rules" :key="rule.id">
            <TableCell class="first:pl-4 last:pr-4">
              <span
                v-if="rule.path === ''"
                class="font-medium"
              >Entire library</span>
              <span v-else class="font-mono text-xs">{{ rule.path }}</span>
            </TableCell>
            <TableCell class="first:pl-4 last:pr-4">
              <Badge variant="outline" class="capitalize" :class="visibilityBadgeClass(rule.visibility)">
                <Globe v-if="rule.visibility === 'public'" class="size-3" aria-hidden="true" />
                <Users v-else-if="rule.visibility === 'shared'" class="size-3" aria-hidden="true" />
                <Lock v-else class="size-3" aria-hidden="true" />
                {{ rule.visibility }}
              </Badge>
            </TableCell>
            <TableCell class="first:pl-4 last:pr-4">
              {{ rule.readers.length ? rule.readers.join(', ') : '—' }}
            </TableCell>
            <TableCell class="text-right first:pl-4 last:pr-4">
              <div class="inline-flex flex-wrap justify-end gap-1.5">
                <Button type="button" variant="outline" size="sm" @click="edit(rule)">
                  <Pencil class="size-3.5" aria-hidden="true" />
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  @click="remove(rule)"
                >
                  <Trash2 class="size-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Card>
  </section>
</template>