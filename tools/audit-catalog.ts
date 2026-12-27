import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createWorkspace } from 'utx-engine/sdk'
import { buildCatalog, type Link, type ResourceFile, type Texture } from '../src/catalog/index.ts'
import { samples } from './local.ts'

const inputs = samples()
const start = performance.now()
const cat = await buildCatalog(inputs, { progress(done, total) {
  if (done % 100 === 0 || done === total) console.log(`Индекс: ${done}/${total}`)
} })
const indexSeconds = (performance.now() - start) / 1000
assert.equal(cat.files.length, inputs.length)
const reports = new Map(cat.files.map(f => [f.path, {
  ...f, links: 0, texturesWithUses: 0, usages: 0, possible: 0, statuses: {} as Record<string, number>,
  previews: 0, mips: 0, decoded: 0, decodedMips: 0, external: 0,
}]))
const statuses: Record<string, number> = {}
const keyFields: Record<string, number> = {}
const groups = new Map<ResourceFile, Set<string>>()
for (const row of cat.rows) {
  const keys = groups.get(row.file) ?? new Set<string>()
  const key = row.file.keys?.length ? JSON.stringify(row.key) : '#' + row.index
  assert(!keys.has(key), 'Repeated record key: ' + row.file.name + ' ' + key)
  keys.add(key)
  groups.set(row.file, keys)
}
for (const f of cat.files) {
  if (f.family === 'dat') assert.equal(groups.get(f)?.size ?? 0, f.count)
  if (f.state === 'error') console.error(f.path, f.code, f.issue)
}
const pending = new Set<Link>(cat.links)
const linked = new Set<Link>()
const issues: string[] = []
for (const link of cat.links) {
  const { match, row, field, value } = link
  const report = reports.get(row.file.path)!
  report.links++
  const code = match.reason ?? match.status
  statuses[code] = (statuses[code] ?? 0) + 1
  report.statuses[code] = (report.statuses[code] ?? 0) + 1
  assert(cat.references(row).includes(link))
  if (match.target) {
    assert(['unique','exact'].includes(match.status) && match.candidates.length === 1)
    assert.equal(match.candidates[0], match.target)
    assert.equal(cat.resolve(value).target, match.target)
    linked.add(link)
  } else {
    assert(!['unique','exact'].includes(match.status))
    for (const candidate of match.candidates) assert(cat.possibleUses(candidate).includes(link))
    issues.push(JSON.stringify({ file: row.file.path, index: row.index, key: row.key, field, value, code,
      candidates: match.candidates.map(c => [c.file.path, c.path]) }))
  }
  const key = row.file.profile + '.' + field.replace(/\[\d+\]/g, '[]')
  keyFields[key] = (keyFields[key] ?? 0) + 1
}
const objects = new Map<ResourceFile, Set<string>>()
for (const t of cat.textures) {
  const paths = objects.get(t.file) ?? new Set<string>()
  assert(!paths.has(t.path))
  paths.add(t.path)
  objects.set(t.file, paths)
  const report = reports.get(t.file.path)!
  report.mips += t.info.levels.length
  if (t.dependency) report.external++
  const uses = cat.uses(t)
  if (uses.length) report.texturesWithUses++
  report.usages += uses.length
  report.possible += cat.possibleUses(t).length
  for (const ref of uses) {
    assert.equal(ref.match.target, t)
    assert(linked.has(ref) && pending.delete(ref), 'Broken reverse edge')
  }
  for (const ref of cat.possibleUses(t)) {
    assert(!ref.match.target && ref.match.candidates.includes(t))
  }
}
assert.equal(pending.size + linked.size, cat.links.length)
const summary = {
  files: cat.files.length, bytes: inputs.reduce((n, f) => n + f.size, 0), rows: cat.rows.length,
  rowsWithLinks: new Set(cat.links.map(l => l.row)).size,
  profiles: new Set(cat.files.filter(f => f.family === 'dat' && f.profile).map(f => f.profile)).size,
  textures: cat.textures.length, links: cat.links.length, resolved: linked.size, unresolved: pending.size,
  usedTextures: cat.textures.filter(t => cat.uses(t).length).length, statuses,
  shared: cat.textures.filter(t => cat.uses(t).length > 1).length,
  sharedByRecords: cat.textures.filter(t => {
    const uses = cat.uses(t)
    return uses.some(link => link.row !== uses[0]!.row)
  }).length,
  dat: cat.files.filter(f => f.family === 'dat' && f.state === 'ok').length,
  utx: cat.files.filter(f => f.family === 'utx' && f.state === 'ok').length,
  failed: cat.files.filter(f => f.state === 'error').map(f => f.path),
  partial: cat.files.filter(f => f.state === 'partial').map(f => f.path),
  unsupported: cat.files.filter(f => f.state === 'unsupported').map(f => f.path), indexSeconds,
}
console.log(summary)
const checked = new Set<ResourceFile>()
for (const t of cat.textures) {
  if (t.issue || (checked.has(t.file) && !t.dependency)) continue
  const image = await cat.pixels(t)
  assert.equal(image.width, t.info.width)
  assert.equal(image.height, t.info.height)
  assert.equal(image.rgba.length, image.width * image.height * 4)
  reports.get(t.file.path)!.previews++
  checked.add(t.file)
  if (checked.size % 100 === 0) console.log('Превью:', checked.size)
}
// Cross-check the full set of catalog addresses against fresh, digest-pinned SDK documents.
// Open each package once for the exhaustive pass, not once per texture or mip.
const originals = inputs.filter(src => reports.get(src.path)?.family === 'utx' &&
  reports.get(src.path)?.state === 'ok').map(src => ({ path: src.path, sha256: src.sha256!, read: src.read }))
const reader = createWorkspace(originals)
const batches = new Map<ResourceFile, Texture[]>()
for (const texture of cat.textures) {
  const batch = batches.get(texture.file) ?? []
  batch.push(texture)
  batches.set(texture.file, batch)
}
let decoded = 0, decodedMips = 0
for (const f of cat.files) {
  if (f.family !== 'utx') continue
  assert.equal(objects.get(f)?.size ?? 0, f.count)
  if (f.state !== 'ok') continue
  const pkg = await reader.open(f.path)
  const report = reports.get(f.path)!
  for (const t of batches.get(f) ?? []) {
    assert(t.info.levels.length > 0)
    for (const [level, mip] of t.info.levels.entries()) {
      const image = pkg.pixels(t.path, level)
      assert.equal(image.width, mip.width)
      assert.equal(image.height, mip.height)
      assert.equal(image.rgba.length, mip.width * mip.height * 4)
      report.decodedMips++
    }
    report.decoded++
  }
  assert.equal(report.decoded, f.count)
  assert.equal(report.decodedMips, report.mips)
  decoded += report.decoded
  decodedMips += report.decodedMips
}
console.log('Декодировано текстур:', decoded, 'уровней MIP:', decodedMips)
for (const src of inputs) {
  assert.equal(reports.get(src.path)?.sha256, src.sha256, src.path)
  const bytes = await src.read()
  assert.equal(bytes.length, src.size)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), src.sha256, src.path)
}
const dir = resolve('test-results/catalog')
await mkdir(dir, { recursive: true })
assert.equal(realpathSync(dir), dir)
const result = { ...summary, packagesPreviewed: checked.size, decoded, decodedMips, checkedDigests: inputs.length, keyFields }
await writeFile(resolve(dir, 'summary.json'), JSON.stringify(result, null, 2))
await writeFile(resolve(dir, 'files.jsonl'), [...reports.values()].map(row => JSON.stringify(row)).join('\n') + '\n')
await writeFile(resolve(dir, 'unresolved.jsonl'), issues.join('\n') + '\n')
console.log('Пакетов с превью:', checked.size, 'SHA-256 после проверки:', inputs.length, dir)
assert.equal(summary.failed.length, 0)
assert.equal(summary.partial.length, 0)
assert.equal(decoded, cat.textures.length)
