import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

// Build the browser half into the DSH module-loader format. `react` stays
// external: the DSH Web module table supplies the single shared React.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const entry = path.join(root, 'src', 'client', 'entry.js')
const output = path.join(root, 'client.js')

const result = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: ['chrome120'],
  external: ['react'],
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
  logLevel: 'warning',
})

const bundled = result.outputFiles[0].text
const wrapped = [
  '/* Generated from src/client by scripts/build-client.mjs. Do not edit client.js directly. */',
  'window.__ModuleLoader__.load({',
  "  id: '@local/dsh-tolaria-notes',",
  '  factory(require) {',
  '    const module = { exports: {} }',
  '    const exports = module.exports',
  '    ;(function (module, exports, require) {',
  bundled,
  '    })(module, exports, require)',
  '    return module.exports.default || module.exports',
  '  },',
  '})',
  '',
].join('\n')

await fs.writeFile(output, wrapped, 'utf8')
const stats = await fs.stat(output)
console.log(`Built ${path.relative(root, output)} (${Math.round(stats.size / 1024)} KiB)`)
