// The sheets are a separate local experiment, not a feature flag in the studio.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { openUtx, type Pixels } from 'utx-engine'
import { activationDefaults, activationDesigns, renderActivation } from '../../src/highlight/activation.ts'
import { animatedGoldDesigns, persistentDefaults, persistentDesigns, renderPersistent } from '../../src/highlight/persistent.ts'
import { openProof, type Track } from './codec.ts'
import { renderSkill, skillDefaults } from '../../src/highlight/skill.ts'
import { chargeNames } from './charge-names.ts'
import { skillNames } from './skill-names.ts'

export type PageId = 'skills' | 'shots' | 'flash'
const specs = {
  skills: { title: 'Активные умения', fps: 9, side: 32, track: 'silver', format: 'RGBA8' },
  shots: { title: 'Подсветка автозарядов', fps: 8, side: 26, track: 'shot', format: 'DXT3' },
  flash: { title: 'Активация заряда', fps: 11, side: 64, track: 'flash', format: 'RGBA8' },
} as const

const from = (file: string) => resolve(import.meta.dirname, '../../fixtures/local/', file)
function pack({ width, height, rgba }: Pixels) {
  return { width, height, bytes: Buffer.from(rgba).toString('base64') }
}
export function illustrations() {
  const icon = openUtx('Icon.utx', readFileSync(from('Scryde/SysTextures/Icon.utx')))
  const patch = openUtx('patch.utx', readFileSync(from('Scryde-stock/SysTextures/patch.utx')))
  const ui = openUtx('L2UI_CT1.utx', readFileSync(from('Scryde-stock/SysTextures/L2UI_CT1.utx')))
  return {
    skills: ['0312', '0288', '0337', '0256'].map(id => pack(icon.pixels('skill_i.skill' + id))),
    shots: ['silver', 'blue', 'red', 'gold'].map(id => pack(icon.pixels('etc_i.etc_spirit_bullet_' + id + '_i00'))),
    frame: pack(ui.pixels('ItemWindow.ItemWindow_DF_Frame')),
    panel: pack(patch.pixels('AutoShotItemWnd.AutoShot_Panel')),
    nine: pack(patch.pixels('AutoShotItemWnd.ItemCountNum_9')), plus: pack(patch.pixels('AutoShotItemWnd.ItemCountNum_Plus')),
  }
}

function measure(images: readonly Uint8Array[]) {
  const energy = images.map(buf => {
    let light = 0
    for (let i = 0; i < buf.length; i += 4) {
      light += (buf[i]! * .299 + buf[i + 1]! * .587 + buf[i + 2]! * .114) * buf[i + 3]! / 65025
    }
    return Math.round(light * 100) / 100
  })
  const hashes = images.map(img => createHash('sha256').update(img).digest('hex'))
  return { frames: images.length, distinct: new Set(hashes).size, energy, sha256: hashes }
}

export function prepareSheets() {
  const proof = openProof()
  const report: Record<string, ReturnType<typeof measure>> = {}
  function sequence(track: Track, design: keyof typeof chargeNames | 'off' | 'standard', input: Uint8Array[]) {
    const verified = proof.roundtrip(track, input)
    const stats = measure(verified)
    if (design === 'off') assert(stats.energy.every(x => x === 0))
    if (track !== 'flash' && design !== 'standard') {
      const moving = persistentDesigns.some(key => design === key && (track !== 'gold' || animatedGoldDesigns.has(key)))
      assert.equal(stats.distinct, moving ? 13 : 1, track + ': unexpected hold in ' + design)
    }
    if (design === 'comet' || design === 'flow') {
      assert.equal(stats.distinct, 13)
      assert(Math.max(...stats.energy) <= 1.04 * Math.min(...stats.energy), track + ': light drift in ' + design)
    }
    report[track + '/' + design] = stats
    const width = track === 'flash' ? 64 : 32
    return verified.map(rgba => pack({ rgba, width, height: width }))
  }
  function page(id: PageId) {
    const spec = specs[id], { track, side } = spec
    const stock = proof.stock(track)
    const gold = id === 'skills' ? sequence('gold', 'standard', proof.stock('gold')) : null
    const fixed = [
      { label: 'Стандартно', frames: sequence(track, 'standard', stock) },
      { label: id === 'flash' ? 'Без эффекта' : 'Без подсветки', frames: sequence(track, 'off', stock.map(b => new Uint8Array(b.length))) },
    ]
    const authored = side === 64 ? activationDesigns.map(design => {
      const style = activationDefaults(design)
      return { label: chargeNames[design][0], motion: true, frames: sequence(track, design, stock.map((_, i) => renderActivation(style, i))) }
    }) : persistentDesigns.map(design => {
      const style = persistentDefaults(design, side)
      const input = stock.map((_, i) => renderPersistent(style, side, i))
      if (id === 'skills') {
        // The studio never writes the G track. Check its legacy generator
        // separately; only the stock G sample appears in the sheet header.
        sequence('gold', design, input)
        const skill = skillDefaults(design)
        const frames = sequence(track, design, stock.map((_, i) => renderSkill(skill, i)))
        return { label: skillNames[design][0], motion: true, frames }
      }
      const frames = sequence(track, design, input)
      return { label: chargeNames[design][0], motion: true, frames }
    })
    if (id === 'skills') sequence('gold', 'off', stock.map(b => new Uint8Array(b.length)))
    return { id, ...spec, gold, entries: [...fixed.map(entry => ({ ...entry, motion: false })), ...authored], count: stock.length }
  }
  return { pages: [page('skills'), page('shots'), page('flash')], report }
}

export type Sheet = ReturnType<typeof prepareSheets>['pages'][number]
export type Art = ReturnType<typeof illustrations>
