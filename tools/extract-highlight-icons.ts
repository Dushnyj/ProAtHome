// Content for the sample panel, never included in a texture edit.
import { zlibSync } from 'fflate'
import { mkdirSync, writeFileSync } from 'node:fs'
import { illustrations } from './highlight/samples.ts'

const { skills, shots, nine, plus } = illustrations()
function sprite({ width, height, bytes }: typeof nine) {
  const rgba = Buffer.from(bytes, 'base64')
  if (rgba.length !== 4 * width * height) throw Error('Invalid slot illustration')
  return { width, height, pixels: Buffer.from(zlibSync(rgba, { level: 9 })).toString('base64') }
}
mkdirSync('assets/highlight', { recursive: true })
writeFileSync('assets/highlight/slots.json', JSON.stringify({
  skills: skills.map(sprite), shots: shots.map(sprite), nine: sprite(nine), plus: sprite(plus),
}) + '\n')
