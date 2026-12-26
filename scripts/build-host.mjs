import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

// Bundle the Host half into one self-contained ESM file. Published installs
// consume dist/index.js and never need the TypeScript/JS sources or a build
// step. Node built-ins stay external.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'dist', 'index.js')

await build({
  entryPoints: [path.join(root, 'index.js')],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: ['node22'],
  packages: 'external',
  legalComments: 'none',
  logLevel: 'warning',
})

const stats = await fs.stat(output)
console.log(`Built ${path.relative(root, output)} (${Math.round(stats.size / 1024)} KiB)`)
