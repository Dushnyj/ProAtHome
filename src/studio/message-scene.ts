import type { Outfit } from '../sets/index.ts'
import { notice, problem } from './dom.ts'
import { drawScene, type Hit } from './theme-scenes.ts'
import { skyCity } from './theme-sky.ts'
import { previewTextures } from './theme-textures.ts'

type Line = Readonly<{ text: string; color: string }>
type Context = CanvasRenderingContext2D

// Keep native HUD geometry and placement independent from the display's DPR.
// The upper chat grows at the expense of the lower one, not the game world.
function backdrop(item: Outfit, sky: HTMLImageElement | undefined) {
  const image = document.createElement('canvas')
  const width = image.width = 1280, height = image.height = 720
  const ctx = image.getContext('2d', { alpha: false })!
  if (sky) {
    // The city occupies the top 768 rows of the atlas.
    const scale = Math.max(width / sky.width, height / 768)
    const w = width / scale, h = height / scale
    ctx.drawImage(sky, (sky.width - w) / 2, (768 - h) / 2, w, h, 0, 0, width, height)
  } else {
    ctx.fillStyle = '#363747'
    ctx.fillRect(0, 0, width, height)
  }
  const hits = drawScene(ctx, 'overview', previewTextures(undefined, item, 'result'), {
    x: -1, y: -1, pressed: false, vertical: false, rows: 3, rotation: 0, zoom: 1,
    emptySystemLog: true, front: '', hidden: new Set(['services']),
    actions: new Map([['target:expand', 1]]),
    offsets: new Map([
      ['chat:size', { x: 0, y: 50 }],
      ['system-chat:size', { x: 0, y: -32 }],
    ]),
  })
  return { image, log: hits.find(hit => hit.id === 'system-chat')! }
}

function wrap(ctx: Context, text: string, width: number) {
  const rows: string[] = []
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let row = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = row ? row + ' ' + word : word
      if (ctx.measureText(next).width <= width) {
        row = next
        continue
      }
      if (row) rows.push(row)
      row = ''
      // Character names and item links may have no breakable spaces.
      for (const letter of word) {
        if (row && ctx.measureText(row + letter).width > width) {
          rows.push(row)
          row = ''
        }
        row += letter
      }
    }
    rows.push(row)
  }
  return rows
}

// Draw after fitting the scene: downsizing 11px text with the rest of the HUD
// would leave the actual edited messages illegible in a narrow preview.
function drawLog(ctx: Context, box: Hit, lines: readonly Line[], scale: number, dpr: number) {
  const x = Math.round((box.x + 24) * scale), top = Math.ceil((box.y + 8) * scale)
  const width = Math.floor((box.w - 32) * scale)
  const font = Math.round(11 * Math.max(dpr, scale))
  const step = Math.round(font * 15 / 11)
  let y = Math.floor((box.y + box.h - 16) * scale)
  ctx.font = font + 'px Tahoma, Arial, sans-serif'
  ctx.textBaseline = 'alphabetic'
  for (let i = lines.length - 1; i >= 0 && y - font >= top; i--) {
    const { text, color } = lines[i]!
    const rows = wrap(ctx, text, width)
    for (let j = rows.length - 1; j >= 0 && y - font >= top; j--) {
      ctx.fillStyle = '#090908'
      ctx.fillText(rows[j]!, x + 1, y + 1)
      ctx.fillStyle = color
      ctx.fillText(rows[j]!, x, y)
      y -= step
    }
  }
}

export function createMessageScene(canvas: HTMLCanvasElement, item: Outfit) {
  const ctx = canvas.getContext('2d', { alpha: false })!
  let scene: ReturnType<typeof backdrop> | undefined
  let lines: readonly Line[] = []
  let disposed = false, frame = 0, painted = false
  function draw() {
    frame = 0
    if (!scene || disposed) return
    const dpr = window.devicePixelRatio
    const width = Math.round(canvas.getBoundingClientRect().width * dpr)
    if (!width) return
    const { image, log } = scene
    const scale = width / image.width, height = Math.round(image.height * scale)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      painted = false
    }
    ctx.save()
    // On playback only SystemMsgWnd needs repainting. Always restore the
    // original translucent panel before drawing the newest lines.
    if (painted) {
      ctx.beginPath()
      ctx.rect(log.x * scale, log.y * scale, log.w * scale, log.h * scale)
      ctx.clip()
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, width, height)
    drawLog(ctx, log, lines, scale, dpr)
    ctx.restore()
    painted = true
  }
  function queue() {
    if (!disposed && !frame) frame = requestAnimationFrame(draw)
  }
  const size = new ResizeObserver(queue)
  size.observe(canvas)
  window.addEventListener('resize', queue)
  void skyCity().catch(error => {
    if (!disposed) notice(problem(error), true)
    return undefined
  }).then(sky => {
    if (disposed) return
    scene = backdrop(item, sky)
    queue()
  })
  return {
    update(next: readonly Line[]) {
      lines = next
      queue()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      size.disconnect()
      window.removeEventListener('resize', queue)
      scene = undefined
    },
  }
}
