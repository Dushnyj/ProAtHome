// Reproduce the offline gallery and bit-exact reset bytes from the verified
// local fixture. No material outside the macro slot table is redistributed.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { zlibSync } from 'fflate'
import { openUtx } from 'utx-engine'
import { readLevel } from 'utx-engine/native'
import { filename, originalHash as source } from '../src/bars/vitality-render.ts'
import { macroTextures } from '../src/macro-icons/profile.ts'

const root = resolve(import.meta.dirname, '..')
const path = resolve(root, 'fixtures/local/Scryde-stock/SysTextures', filename)
assert.equal(realpathSync(path), path)
const input = readFileSync(path)
assert.equal(createHash('sha256').update(input).digest('hex'), source)
const icons = macroTextures(openUtx(filename, input))
assert(icons)
const raw = Buffer.concat(icons.map(({ levels: [level] }) => readLevel(filename, input, level!.offset, level!.length)))
const dxt1 = Buffer.from(zlibSync(raw, { level: 9 })).toString('base64')
writeFileSync(resolve(root, 'src/macro-icons/stock.json'), JSON.stringify({ source, dxt1 }) + '\n')
