import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createWorkspace, type Cells } from 'datelier/sdk'
import { gameFiles } from '../src/game-language.ts'
import { buildSystemMessages } from '../src/system-messages/dat.ts'
import { catalogue } from '../src/system-messages/catalogue.ts'
import { generateMessages, presetNames } from '../src/system-messages/presets.ts'

// Opt in with private copies. No source path, game folder or output path is supplied by the environment.
const skip = process.env.TEST_SYSTEMMSG !== '1' && 'Set TEST_SYSTEMMSG=1 with local/system-messages/Scryde copies'
const locales = ['ru', 'en'] as const
for (const lang of locales) {
  const file = gameFiles[lang].systemMessages
  const path = new URL('../local/system-messages/Scryde/' + file, import.meta.url)
  test(file + ': validate references, every profile, and all opt-in alerts', {skip}, async t => {
    const bytes = await readFile(path)
    const source = await createWorkspace([{path:file,bytes}]).open(file)
    const original = source.select()
    const rows = new Map(original.map(r=>[r.id,r]))
    assert.equal(rows.size, original.length)
    for (const entry of catalogue) {
      const row = rows.get(entry.id)!
      assert.equal(row.message, entry.original[lang], String(entry.id))
      assert.equal(row.type,entry.type)
      assert.equal(row.group,entry.group)
      assert.equal(row.position,entry.native?.position ?? 0)
      assert.equal(row.subMessage,entry.native?.[lang] ?? '')
      assert.equal(row.duration,entry.native?.duration ?? 0)
      assert.equal(row.speed,entry.native?.speed ?? 0)
      assert.equal('#' + [row.colorR,row.colorG,row.colorB].map(n=>Number(n).toString(16).padStart(2,'0')).join(''),
        entry.color.toLowerCase())
    }
    await assert.rejects(buildSystemMessages(bytes,lang === 'ru' ? 'en':'ru',{preset:'standard'}),/language/)
    const custom = catalogue.filter(e=>e.suggestion).map(e=>({id:e.id,screen:true}))
    const cases = [...presetNames.map(preset=>({preset})),{preset:'standard' as const,events:custom}]
    for (const settings of cases) await t.test('events' in settings ? 'all ' + custom.length + ' notifications' : settings.preset,async () => {
      const rules = generateMessages(lang,settings)
      const built = await buildSystemMessages(bytes, lang, settings)
      assert.equal(built.file,file)
      assert.equal(built.changes.length,rules.length)
      if (!rules.length) assert.deepEqual(built.bytes,new Uint8Array(bytes))
      const readback = await createWorkspace([{path:file,bytes:built.bytes}]).open(file)
      const planned = new Map(rules.map(r=>[r.id,r]))
      assert.equal(readback.rowCount,original.length)
      for (const [i,row] of readback.select().entries()) {
        const before = original[i]!
        const expected: Cells = {...before}
        const rule = planned.get(before.id as number)
        if (rule?.color) {
          const hex = rule.color
          expected.colorR = parseInt(hex.slice(1,3),16)
          expected.colorG = parseInt(hex.slice(3,5),16)
          expected.colorB = parseInt(hex.slice(5,7),16)
        }
        if (rule?.message) expected.message = rule.message
        if (rule?.screen) Object.assign(expected,{
          position:rule.screen.position, duration:rule.screen.duration, speed:rule.screen.speed,
          subMessage:rule.screen.text, subMessageMode:/[^\x00-\xff]/.test(rule.screen.text) ? 'u' : before.subMessageMode!,
        })
        assert.deepEqual(row,expected, 'ID: ' + before.id)
      }
      const repeat = await buildSystemMessages(built.bytes,lang,settings)
      assert.deepEqual(repeat.changes,[])
      assert.deepEqual(repeat.bytes,built.bytes)
    })
    assert.deepEqual(await readFile(path), bytes)
  })
}
