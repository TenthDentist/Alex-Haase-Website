<script setup lang="ts">
import { toast } from 'vue-sonner'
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
const rules = ref<AccessRule[]>([])
const path = ref('')
const visibility = ref<'private' | 'public' | 'shared'>('public')
const readers = ref('')
const editingId = ref<string | null>(null)

function readerList(value: string): string[] {
  return value.split(/[\s,]+/).map(item => item.trim()).filter(item => item.length > 0)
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
      <h1 class="text-2xl font-semibold">
        Access
      </h1>
      <p class="max-w-3xl text-sm text-muted-foreground">
        Rules stay on the path you enter. Renaming or replacing a file does not move its rule, and a replacement at a public path stays public. The longest matching path wins and replaces both the visibility and the reader list of any broader rule. A folder path must end with /. music/ does not include music-backup/.
      </p>
    </div>

    <Card>
      <CardHeader>
        <CardTitle>{{ editingId ? 'Update rule' : 'New rule' }}</CardTitle>
        <CardDescription>
          Leave the path empty to cover every file. Shared rules need at least one other username.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form class="grid gap-4" @submit.prevent="save">
          <div class="grid gap-2">
            <Label for="rule-path">Path</Label>
            <Input id="rule-path" v-model="path" :disabled="editingId !== null" placeholder="music/ or notes/song.mp3" />
          </div>
          <div class="grid gap-2">
            <Label for="rule-visibility">Visibility</Label>
            <select id="rule-visibility" v-model="visibility" class="border-input h-8 rounded-lg border bg-transparent px-2.5 text-sm">
              <option value="private">Private</option>
              <option value="public">Public</option>
              <option value="shared">Shared</option>
            </select>
          </div>
          <div v-if="visibility === 'shared'" class="grid gap-2">
            <Label for="rule-readers">Readers</Label>
            <Textarea id="rule-readers" v-model="readers" placeholder="one username per line" />
          </div>
          <div class="flex gap-2">
            <Button type="submit">
              {{ editingId ? 'Save rule' : 'Add rule' }}
            </Button>
            <Button v-if="editingId" type="button" variant="outline" @click="editingId = null; path = ''; readers = ''">
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>

    <p v-if="rules.length === 0" class="text-sm">
      No access rules yet. Files stay private until you add one.
    </p>
    <Table v-else>
      <TableHeader>
        <TableRow>
          <TableHead>Path</TableHead>
          <TableHead>Visibility</TableHead>
          <TableHead>Readers</TableHead>
          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="rule in rules" :key="rule.id">
          <TableCell>{{ rule.path === '' ? 'Entire library' : rule.path }}</TableCell>
          <TableCell>
            <Badge variant="outline">
              {{ rule.visibility }}
            </Badge>
          </TableCell>
          <TableCell>{{ rule.readers.join(', ') }}</TableCell>
          <TableCell class="flex gap-2">
            <Button type="button" variant="outline" size="sm" @click="edit(rule)">
              Edit
            </Button>
            <Button type="button" variant="outline" size="sm" @click="remove(rule)">
              Delete
            </Button>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  </section>
</template>
