import { tr } from './i18n.ts'
import { gold, grey, white, type ScenePainter as Painter } from './scene-draw.ts'
import { scroll, state } from './scene-controls.ts'
import { chat, systemChat } from './window-geometry.ts'

// ChatWnd and SystemMsgWnd share only the head and the repeatable 15px
// strip. SystemMsgBottomTex comes from patch, not CH3's namesake.
function logPanel(p: Painter, height: number) {
  const path = 'ChatWnd.chatting_'
  const { width, inset } = chat
  p.cut(path + 'back2', 0, 0, width, inset, 'chat')
  const body = p.get(path + 'back3', 'chat')!
  p.ctx.drawImage(body, 0, 0, width, 15, 0, inset, width, height - 2 * inset)
  const over = p.hit('resize', -1, -4, 25, 12, 'size')
  p.cut(path + 'sizecontrol' + (over ? '_over' : ''), -1, -4, 32, 16, 'chat')
}

// The upper grip protrudes from both chat panels. Keep the four-pixel
// ledge interactive even though it is outside the scrolling log.
const grip = [{ x: -1, y: -4, w: 25, h: 4 }]
function systemMessages(p: Painter, x: number, y: number) {
  const { width, gap } = systemChat
  const height = systemChat.height - (p.options.offsets.get('system-chat:size')?.y ?? 0)
  p.layer('system-chat', x, y - gap - height, width, height, () => {
    const locked = p.count('lock') % 2 === 0
    if (!locked) p.hit('move', 0, 0, width, height)
    logPanel(p, height)
    p.cut('ChatWnd.chatting_system', 0, height - chat.inset, width, chat.inset, 'vitality')
    // At the minimum size the two 8px caps overlap by one scanline.
    scroll(p, 5, 9, height - 32, 15, true)
    const s = state(p, 5, height - 19, 15, 15, 'lock')
    const key = locked ? 'Lock' : s ? 'Unlock' : 'UnLock'
    p.cut('ShortcutWnd.' + key + ['', '_over', '_down'][s], 5, height - 19, 15, 15, 'vitality')
    if (p.options.emptySystemLog) return
    const lines = [
      ...[27, 24, 8].flatMap(arena => [
        [grey, tr('Grand Olympiad Manager: На Арене ', 'Grand Olympiad Manager: Arena ') + arena +
          tr(' скоро начнутся', ' will soon host')] as const,
        [grey, tr(' одиночные поединки между игроками любых классов.', ' singles matches for all classes.')] as const,
      ]),
      [gold, tr('Теперь агрессивные монстры могут напасть на Вас.', 'Aggressive monsters can now attack you.')],
    ] as const
    p.ctx.letterSpacing = '0.3px'
    for (const [i, [color, text]] of lines.entries()) {
      const base = height - 16 - (lines.length - 1 - i) * 15
      if (base >= 14) p.label(text, 24, base, color)
    }
  }, grip)
}

export function messages(p: Painter, x: number, y: number) {
  const offset = p.options.offsets.get('chat:size')?.y ?? 0
  const height = chat.height - offset
  y += offset
  systemMessages(p, x, y)
  // ChatWnd @224171: the tabs sit below the log.
  const path = 'ChatWnd.chatting_'
  const { width, inset, foot } = chat
  p.layer('chat', x, y, width, height, () => {
    p.hit('move', 0, 0, width, height)
    logPanel(p, height - foot)
    p.cut(path + 'back4', 0, height - foot - inset, width, inset, 'chat')
    p.cut(path + 'back1', 0, height - foot, width, foot, 'chat')
    for (const [i, offset] of [49, 25, 6].entries()) {
      const y = height - offset - 15
      const s = state(p, 5, y, 15, 15)
      if (i === 2) p.cut('Msn.chatting_msn4' + ['', '_over', '_down'][s], 5, y, 15, 15, 'chat')
      else p.cut(path + (i ? 'fontsize' : 'option') + ['1', '1_over', '2'][s], 5, y, 15, 15, 'vitality')
    }
    p.cut(path + 'imeen', 24, height - 21, 15, 15, 'vitality')
    const labels = [tr('Все', 'All'), tr('+Торг', '+Trade'), tr('#Пати', '#Party'), tr('@Клан', '@Clan'), tr('*Поиск', '*Search')]
    const tab = p.chosen('channel', labels.length)
    for (const [i, label] of labels.entries()) {
      const x = 22 + 64 * i
      const hover = p.hit('action', x, height - foot, 64, 23, 'channel' + i)
      p.cut(path + (i === tab ? 'tab1' : hover ? 'tab2_over' : 'tab2'), x, height - foot, 64, 23, 'chat')
      p.label(label, x + 32, height - foot + 15, white, 'center')
    }
    scroll(p, 5, 9, height - 77, 16, true)
    const lines = [
      [0, white, 'MoonCat: ' + tr('Идём в Гиран?', 'Heading to Giran?')],
      [1, '#f2b1ff', 'Astra: ' + tr('Куплю кристаллы S', 'Buying S crystals')],
      [2, '#91dcff', 'Noctis: ' + tr('Уже в городе.', 'In town already.')],
      [3, '#93ec81', 'Selene: ' + tr('Жду у ворот.', 'Waiting by the gates.')],
      [4, '#38deda', 'MoonCat: ' + tr('Собираю группу!', 'Forming a party!')],
      [2, '#38deda', 'Selene: ' + tr('Нужен целитель', 'Looking for a healer')],
      [1, '#f2b1ff', 'Astra: ' + tr('Продам рецепт', 'Selling a recipe')],
      [3, '#93ec81', 'Noctis: ' + tr('Встречаемся у ворот', 'Meet at the gate')],
    ] as const
    p.ctx.letterSpacing = '0.3px'
    let row = height - foot - 14
    for (const [channel, color, line] of lines) if (tab === 0 || tab === channel) {
      if (row < 14) break
      p.label(line, 24, row, color)
      row -= 15
    }
  }, grip)
}
