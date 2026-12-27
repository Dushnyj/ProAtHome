import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openUtx } from 'utx-engine'
import { buildProbe, verifyProbe } from '../../tools/toggle-diagnostics.ts'

const inputs = [
  ['L2_SkillTime.utx', 'Scryde', 26, 26],
  ['patch.utx', 'Scryde-stock', 23, 21],
] as const

for (const [file, folder, count, changed] of inputs) {
  test(file + ': diagnostic colors, top marks, padding and untouched bytes', async () => {
    const path = 'fixtures/local/' + folder + '/SysTextures/' + file
    const base = await readFile(path)
    const result = buildProbe(file, base)
    const report = verifyProbe(file, base, result)
    assert.equal(report.frames.length, count)
    assert.equal(report.frames.filter(frame => frame.changedBytes > 0).length, changed)
    const original = openUtx(file, base)
    const pkg = openUtx(file, result)
    const allowed = original.textures.filter(m => /^(ToggleEffect\.ToggleEffectG?0(0[1-9]|1[0-3])|AutoShotItemWnd\.(ShotToggleEffect_(0[1-9]|1[0-3])|shotactivate_0[2-9]))$/.test(m.path))
    assert.equal(allowed.length, changed)
    const spans = allowed.map(m => m.levels[0]!).sort((a, b) => a.offset - b.offset)
    let end = 0
    for (const { offset, length } of spans) {
      assert.equal(Buffer.compare(base.subarray(end, offset), result.subarray(end, offset)), 0)
      end = offset + length
    }
    assert.equal(Buffer.compare(base.subarray(end), result.subarray(end)), 0)
    for (const { path } of allowed) {
      const { rgba, width } = pkg.pixels(path)
      const pixel = (x: number, y: number) => {
        const i = 4 * (y * width + x)
        return [rgba[i]!, rgba[i + 1]!, rgba[i + 2]!, rgba[i + 3]!] as const
      }
      if (path.includes('shotactivate_')) {
        // Four visible yellow corner marks outside the 26 px slot.
        for (const side of [0, 1, 2, 3]) {
          const lit = Array.from({ length: 16 }, (_, i) => pixel(side & 1 ? 63 - i : i, side & 2 ? 63 - i : i))
          assert(lit.some(([r, g, b, a]) => r > 220 && g > 200 && b < 60 && a > 100), path)
        }
        continue
      }
      const shot = path.startsWith('AutoShotItemWnd'), green = path.includes('EffectG')
      const size = shot ? 26 : 32
      for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
        const [r, g, b, a] = pixel(x, y)
        if (x >= size || y >= size) assert.equal(a, 0)
        else if (!x || !y || x === size - 1 || y === size - 1) {
          assert(a >= 230, path)
          assert(shot ? b > 200 && r > 110 && g < 95 : green ? g > 200 && r < 100 && b < 120 : r > 200 && g < 100 && b < 100, path)
        }
      }
      let marks = 0, inside = false
      for (let x = 3; x < size - 3; x++) {
        const lit = pixel(x, 4)[3] > 200
        if (!inside && lit) marks++
        inside = lit
      }
      assert.equal(marks, shot ? 3 : green ? 2 : 1, path)
      assert(pixel(12, 12)[3] < 150, path + ' icon stays readable')
    }
    // A changed header or even one changed non-probe byte is not a valid test package.
    const tampered = Buffer.from(result)
    tampered[tampered.length - 1] = tampered.at(-1)! ^ 1
    assert.throws(() => verifyProbe(file, base, tampered))
    assert.throws(() => buildProbe(file, result), /SHA-256/)
    assert.equal(Buffer.compare(base, await readFile(path)), 0)
  })
}
