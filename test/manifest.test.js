import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

test('manifest, localization metadata, icon and client syntax are installable', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(manifest.name, 'dsh-plugin-cloud-notes')
  assert.equal(manifest.private, false)
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.repository.url, 'git+https://github.com/linezuhaichao-debug/DSH-GitNote.git')
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.1')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.main, './dist/index.js')
  assert.equal(manifest.exports['.'], './dist/index.js')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.ok(manifest.files.includes('dist'))
  assert.ok(manifest.files.includes('client.js'))
  assert.ok(manifest.files.includes('cordis.patch.yml'))
  assert.ok(manifest.files.includes('locale/*.json'))
  assert.ok(manifest.files.includes('icon.svg'))
  assert.ok(manifest.files.includes('README.en.md'))
  assert.ok(manifest.files.includes('screenshots.json'))
  assert.ok(manifest.files.includes('LICENSE'))
  assert.equal(manifest.files.includes('src'), false)
  assert.equal(manifest.files.includes('docs'), false)
  assert.equal(manifest.scripts['build:client'], 'node scripts/build-client.mjs')
  assert.equal(manifest.scripts['build:host'], 'node scripts/build-host.mjs')
  for (const rel of [
    'index.js', 'dist/index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md',
    'README.en.md', 'screenshots.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
    'locale/zh.json', 'locale/en.json', 'docs/VERIFICATION.md',
  ]) {
    assert.equal(fs.statSync(path.join(root, rel)).isFile(), true, rel)
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'screenshots.json'), 'utf8')).length > 0, true)
  const zh = JSON.parse(fs.readFileSync(path.join(root, 'locale/zh.json'), 'utf8'))
  const en = JSON.parse(fs.readFileSync(path.join(root, 'locale/en.json'), 'utf8'))
  assert.equal(zh.meta.title, '云端笔记')
  assert.equal(en.meta.title, 'Cloud notes')
  assert.ok(zh.meta.description.includes('云端笔记'))
  assert.ok(en.meta.description.includes('GitHub'))
  const icon = fs.readFileSync(path.join(root, 'icon.svg'), 'utf8')
  assert.match(icon, /^<svg[^>]+width="36"[^>]+viewBox="0 0 36 36"/)
  assert.ok(fs.statSync(path.join(root, 'icon.svg')).size < 256 * 1024)
  assert.ok(fs.readFileSync(path.join(root, 'client.js'), 'utf8').includes("id: 'dsh-plugin-cloud-notes'"))
  assert.match(fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8'), /name:\s*dsh-plugin-cloud-notes/)
})

test('Host and Client JavaScript parse cleanly', () => {
  for (const rel of ['index.js', 'dist/index.js', 'client.js', 'src/note-vault.js', 'src/git-sync.js', 'src/http.js', 'src/tools.js', 'src/engine.js', 'src/config.js', 'src/setup.js']) {
    execFileSync(process.execPath, ['--check', path.join(root, rel)], { stdio: 'pipe' })
  }
  for (const rel of ['src/client/entry.js', 'src/client/rich.js']) {
    execFileSync(process.execPath, ['--check', path.join(root, rel)], { stdio: 'pipe' })
  }
})
