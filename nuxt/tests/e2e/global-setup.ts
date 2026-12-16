import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

function compose(args: string[]): void {
  execFileSync('docker', [
    'compose',
    '-p',
    'alexhaase-test',
    '-f',
    'compose.yaml',
    '-f',
    'compose.test.yaml',
    ...args,
  ], {
    cwd: root,
    stdio: 'inherit',
  })
}

export default function globalSetup(): void {
  compose(['up', '--build', '-d', '--wait'])
}
