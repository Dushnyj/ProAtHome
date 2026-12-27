import assert from 'node:assert/strict'
import test from 'node:test'
import { decode } from 'fast-png'
import { professionGraph } from '../../src/skills/professions.ts'
import { professionIcons } from '../../src/macro-icons/render.ts'
import { openUtx } from 'utx-engine'
import { skillInputs } from '../../tools/skill-inputs.ts'
import snapshot from '../../assets/skills/portraits.json' with { type: 'json' }
import { classPortraitSource, classPortraits, collectClassPortraits } from '../../tools/class-portraits.ts'

test('Picker: 32px artwork for every class, including the two new Scryde branches', async () => {
  assert.deepEqual(await collectClassPortraits(),snapshot)
  const inputs = skillInputs()
  const files = await inputs.load(['Icon.utx','ScrydeIcon.utx'],'SysTextures')
  const packages = new Map([...files].map(([file,bytes]) => [file,openUtx(file,bytes)]))
  const images = await classPortraits()
  const jobs = professionGraph('scryde-x-2027').all
  assert.deepEqual(new Set(Object.keys(images)),new Set(jobs.map(p => p.key)))
  for (const {key,tier,name} of jobs) {
    const png = decode(Buffer.from(images[key]!.split(',')[1]!,'base64'))
    assert.deepEqual([png.width,png.height,png.channels],[32,32,4],name)
    const source = classPortraitSource(key)
    assert.equal(!source,tier === 3,name)
    const original = source ? packages.get(source.pack)!.pixels(source.path).rgba : professionIcons.get(key)!
    assert.deepEqual(Buffer.from(png.data),Buffer.from(original),name)
  }
  await inputs.verify()
})
