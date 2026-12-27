// Authored marker plates, sampled at 4x. We store light intensity only:
// hue, soft glow and highlights are resolved by the same painter for all
// colors. This is a developer step; the studio needs no headless browser.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { zlibSync } from 'fflate'
import { markerPresets } from '../src/marker/settings.ts'

const browser = await chromium.launch({ channel: process.env.PAH_BROWSER ?? 'msedge' })
try {
  const page = await browser.newPage({ offline: true })
  const masks: Record<string, Record<string, string>> = {}
  for (const preset of markerPresets) {
    if (preset === 'standard') continue
    const parts: Record<string, string> = {}
    for (const key of ['ring', 'arrows'] as const) {
      const field = await page.evaluate(({ preset, key }) => {
        const ring = key === 'ring', size = ring ? 512 : 256
        const base = document.createElement('canvas')
        base.width = base.height = size * 4
        const c = base.getContext('2d')!
        c.setTransform(base.width / 256, 0, 0, base.height / 256, base.width / 2, base.height / 2)
        c.strokeStyle = c.fillStyle = '#fff'
        c.lineCap = 'round'
        c.lineJoin = 'round'
        const rad = Math.PI / 180
        function stroke(path: string, width: number, strength = 1) {
          c.lineWidth = width; c.globalAlpha = strength; c.stroke(new Path2D(path))
        }
        function fill(path: string, strength = 1) {
          c.globalAlpha = strength; c.fill(new Path2D(path))
        }
        function arc(r: number, width: number, strength = 1, start = 0, end = 360) {
          c.beginPath(); c.arc(0, 0, r, start * rad, end * rad)
          c.lineWidth = width; c.globalAlpha = strength; c.stroke()
        }
        function repeat(n: number, fn: (index: number) => void, degrees = 0) {
          for (let i = 0; i < n; i++) {
            c.save(); c.rotate((360 * i / n + degrees) * rad); fn(i); c.restore()
          }
        }
        function jewel(x: number, y: number, length: number, breadth: number, angle = 0) {
          c.save(); c.translate(x, y); c.scale(length, breadth); c.rotate(angle * rad)
          fill('M0 -1 L1 0 0 1 -1 0Z', .63)
          fill('M0 -1 L1 0 0 .45Z M0 1 L-1 0 0 -.45Z')
          c.restore()
        }
        function star(x: number, y: number, radius: number) {
          c.save(); c.translate(x, y); c.scale(radius, radius)
          fill('M0 -1 Q.1 -.14 .78 0 Q.1 .14 0 1 Q-.1 .14 -.78 0 Q-.1 -.14 0 -1Z')
          c.restore()
        }
        function polygon(n: number, radius: number) {
          const points = Array.from({length: n}, (_, i) =>
            [Math.sin(2 * Math.PI * i / n) * radius, -Math.cos(2 * Math.PI * i / n) * radius].join(' '))
          return 'M' + points.join('L') + 'Z'
        }
        switch (preset) {
          case 'orbit':
            if (ring) {
              arc(62, 1.35, .65)
              repeat(3, () => {
                arc(76, 5, .96, -81, 5); arc(76, 1.25, .65, 10, 23)
                arc(84, 1.6, .75, -74, -22); arc(68, 1.5, .65, -38, 22)
                fill('M0 -95 L-7 -83 L7 -83Z')
              })
              repeat(36, () => stroke('M0 -52 V-56', 1.6, .62))
            } else repeat(3, () => {
              fill('M0 -40 L-12 -64 L0 -58 L12 -64Z')
              stroke('M-10 -70 L0 -65 10 -70', 3)
              jewel(0, -89, 6, 11)
            })
            break
          case 'compass':
            if (ring) {
              arc(71, 2.3); arc(84, 1.45, .8)
              repeat(48, i => stroke(i % 3 ? 'M0 -77 V-81' : 'M0 -74 V-82', i % 3 ? 1.1 : 2.4, .94))
              repeat(8, () => { arc(61, 1.2, .7, -81, -54); jewel(0, -94, 3.2, 5.2) }, 22.5)
            } else repeat(8, i => {
              c.scale(i % 2 ? .63 : 1, i % 2 ? .63 : 1)
              const needle = 'M0 -111 L14 -34 L0 -20 L-14 -34Z'
              fill(needle, .24); stroke(needle, 2)
              fill('M0 -111 L0 -33 L-14 -34Z M0 -20 L0 -33 L14 -34Z')
            })
            break
          case 'lunar':
            if (ring) {
              arc(82, 1.8, .83)
              repeat(2, () => {
                arc(89, 1.3, .7, -74, 16); arc(89, 1.3, .7, 24, 74)
                stroke('M-24 -86 Q-6 -90 0 -102 Q6 -90 24 -86', 2)
                jewel(0, -88, 4, 7); star(89, 0, 13)
              })
              repeat(8, () => jewel(0, -76, 2, 3.5), 22.5)
            } else {
              // Offset circular arcs with a single shared pair of horns.
              // Keep the inner edge clear of the separate vertical crystal.
              const moon = 'M-9.35 -63.32 A64 64 0 1 0 39 50.74 A65 65 0 0 1 -9.35 -63.32Z'
              fill(moon, .33); stroke(moon, 2.6)
              fill('M-9.35 -63.32 A64 64 0 1 0 39 50.74 C-34 75 -80 -12 -9.35 -63.32Z', .49)
              star(34,-20,23); star(52,1,7); star(13,-44,7); star(-47,16,6)
            }
            break
          case 'lotus':
            if (ring) {
              repeat(8, () => {
                const petal = 'M0 -32 C-29 -59 -8 -72 0 -98 C8 -72 29 -59 0 -32Z'
                fill(petal, .19); stroke(petal, 2.5)
                stroke('M0 -43 C-11 -55 -8 -65 0 -78 C8 -65 11 -55 0 -43Z', 1.45, .77)
                fill('M0 -99 Q0 -75 14 -62 Q8 -84 0 -99Z', .8)
              })
              arc(29, 1.4)
            } else {
              repeat(8, () => {
                fill('M0 -62 Q-12 -76 0 -92 Q12 -76 0 -62Z', .85)
                jewel(0,-50,3,7); jewel(0,-101,2,4)
              }, 22.5)
              repeat(8, () => { fill('M0 -47 Q-21 -23 0 -14 Q21 -23 0 -47Z', .72) })
            }
            break
          case 'rune':
            if (ring) {
              stroke(polygon(6,94), 3); stroke(polygon(6,86), 1.25)
              stroke(polygon(6,53), 1.65)
              repeat(6, () => {
                stroke('M-12 -80 L0 -68 L12 -80 M0 -68 V-55', 2.8)
                stroke('M-8 -62 L0 -54 8 -62', 2.1, .77)
                arc(69, 1.4, .7, -73, -47)
              })
            } else {
              repeat(6, () => {
                jewel(0,-91,6,16)
                stroke('M-10 -88 L0 -108 10 -88', 2.4)
                fill('M0 -28 L-6 -47 L0 -42 L6 -47Z')
              })
              stroke(polygon(3,42), 1.4, .7); c.rotate(Math.PI); stroke(polygon(3,42), 1.4, .7)
            }
            break
          case 'pulse':
            if (ring) {
              repeat(4, () => {
                stroke('M-47 -78 H-65 Q-78 -78 -78 -65 V-47', 6.5)
                stroke('M-48 -69 H-59 Q-69 -69 -69 -59 V-48', 1.6)
                arc(55, 3.2, .78, -74, -16)
                stroke('M0 -92 V-72', 3)
              })
            } else repeat(4, () => {
              fill('M0 -26 L-13 -50 L0 -45 L13 -50Z')
              stroke('M-12 -61 L0 -56 12 -61', 3.7)
            })
            break
          case 'eclipse':
            if (ring) {
              arc(51, 4)
              repeat(12, () => {
                const flare = 'M-10 -53 C-19 -78 10 -77 8 -99 C27 -71 -5 -74 10 -53Z'
                fill(flare,.49); stroke(flare,1.9)
                stroke('M-5 -56 C-16 -71 15 -78 8 -99', 2, .8)
                arc(61, 1.25, .73, -88, -70)
              })
            } else {
              repeat(6, () => { star(0,-93,15); jewel(0,-40,3,6) }, 18)
              arc(34, 1.6); arc(28, 1, .65)
            }
        }
        // Render the halo into the same mask, never over the web preview.
        const out = document.createElement('canvas')
        out.width = out.height = size
        const g = out.getContext('2d', { willReadFrequently: true })!
        g.fillStyle = 'black'; g.fillRect(0, 0, size, size)
        g.imageSmoothingQuality = 'high'
        g.globalCompositeOperation = 'lighter'
        for (const [radius, opacity] of [[6, .48],[1.7,.54],[0,.78]] as const) {
          g.filter = radius ? 'blur(' + radius * size / 256 + 'px)' : 'none'
          g.globalAlpha = opacity
          g.drawImage(base, 0, 0, size, size)
        }
        const data = g.getImageData(0, 0, size, size).data
        const outRows: string[] = []
        for (let y = 0; y < size; y++) {
          const row = new Uint8Array(size)
          for (let x = 0; x < size; x++) {
            const edge = Math.min(x, size - x - 1, y, size - y - 1)
            const fade = Math.max(0, Math.min(1, (edge / size - .047) * 55))
            row[x] = Math.round(data[(y * size + x) * 4]! * fade)
          }
          outRows.push(String.fromCharCode(...row))
        }
        return btoa(outRows.join(''))
      }, { preset, key })
      parts[key] = Buffer.from(zlibSync(Buffer.from(field, 'base64'), {level: 9})).toString('base64')
    }
    masks[preset] = parts
  }
  await writeFile('assets/marker/artwork.json', JSON.stringify(masks) + '\n')
} finally { await browser.close() }
