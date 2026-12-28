import { fittedSize, standardSettings, type Settings } from '../cooldown/settings.ts'
import type { Outfit, Snapshot, Version } from '../sets/index.ts'
import { $, esc } from './dom.ts'
import { icon } from './art.ts'
import { variants } from './variants.ts'
import { tr } from './i18n.ts'
import { messageDifferences, presetName as messagePresetName } from './message-labels.ts'
import { messagesFor } from '../sets/messages.ts'
import { standardTargets, states, untouchedIndicator, type Indicator } from '../targets/settings.ts'
import { barChanges, statName } from './bar-labels.ts'
import { effectiveBar, groups, standardBar, stats } from '../bars/settings.ts'
import { targetName, targetLabel, symbolName } from './target-labels.ts'
import { presetName, themeChanges } from './theme-labels.ts'
import { markerLimits, markerParts, standardMarker, type MarkerSettings, type MarkerSlider } from '../marker/settings.ts'
import { markerName, partName, sliderName } from './marker-labels.ts'
import { modTitle } from './mods.ts'
import { studioTracks } from '../highlight/settings.ts'
import { highlightChanges, trackName, presetName as highlightName } from './highlight-labels.ts'

const names: Record<keyof Settings, () => string> = {
  style: () => tr('Вид индикатора', 'Indicator style'),
  direction: () => tr('Направление вращения', 'Rotation direction'),
  horizonDirection: () => tr('Направление «Горизонта»', 'Horizon direction'),
  shutterDirection: () => tr('Раскрытие «Затвора»', 'Shutter direction'),
  shadeColor: () => tr('Цвет затемнения', 'Shade color'),
  shadeOpacity: () => tr('Непрозрачность', 'Opacity'),
  fade: () => tr('Ослаблять к концу', 'Fade toward the end'),
  outlineColor: () => tr('Цвет контура', 'Outline color'),
  thickness: () => tr('Толщина', 'Thickness'),
  lineColor: () => tr('Цвет линии', 'Line color'),
  lineWidth: () => tr('Толщина линии', 'Line width'),
  lineGlow: () => tr('Свечение линии', 'Line glow'),
  nearReady: () => tr('Смена цвета с 88%', 'Change color at 88%'),
  nearColor: () => tr('Цвет перед готовностью', 'Color near completion'),
  numbers: () => tr('Проценты', 'Percentage'),
  textColor: () => tr('Цвет цифр', 'Text color'),
  fontSize: () => tr('Размер цифр', 'Text size'),
  position: () => tr('Положение', 'Position'),
  percent: () => tr('Знак % после цифр', 'Show % after number'),
  stroke: () => tr('Обводка', 'Stroke'),
  strokeColor: () => tr('Цвет обводки', 'Stroke color'),
  shadow: () => tr('Тень', 'Shadow'),
  inset: () => tr('Отступ', 'Inset'),
  finish: () => tr('Эффект готовности', 'Ready effect'),
  finishColor: () => tr('Цвет эффекта', 'Effect color'),
  intensity: () => tr('Интенсивность', 'Intensity'),
}
type Variant = keyof ReturnType<typeof variants>
type Direction = 'direction' | 'horizonDirection' | 'shutterDirection'
type Choice = Variant | 'position' | Direction
const choices = () => ({
  ...variants(),
  position: {
    center: tr('По центру', 'Center'),
    'top-left': tr('Слева вверху', 'Top left'),
    'top-right': tr('Справа вверху', 'Top right'),
    'bottom-left': tr('Слева внизу', 'Bottom left'),
    'bottom-right': tr('Справа внизу', 'Bottom right'),
  },
  direction: { clockwise: tr('По часовой', 'Clockwise'), counterclockwise: tr('Против часовой', 'Counterclockwise') },
  horizonDirection: {
    up: tr('Вверх', 'Up'), down: tr('Вниз', 'Down'), right: tr('Вправо', 'Right'), left: tr('Влево', 'Left'),
  },
  shutterDirection: {
    horizontal: tr('В стороны', 'Horizontal'), vertical: tr('Вверх-вниз', 'Vertical'), diagonal: tr('Диагональ', 'Diagonal'),
  },
} satisfies { [K in Choice]: Record<Settings[K], string> })
const toggleText = (enabled: boolean) => enabled ? tr('Вкл.', 'On') : tr('Выкл.', 'Off')
function display(s: Settings, k: keyof Settings) {
  const value = s[k]
  if (typeof value === 'boolean') return toggleText(value)
  if (typeof value === 'number') return value + (['intensity', 'shadeOpacity'].includes(k) ? '%' : ' px')
  const options = choices()
  const labels: Record<string, string> | undefined = Object.hasOwn(options, k) ? options[k as Choice] : undefined
  return labels?.[value] ?? value
}
export function summary(set: Version | Snapshot) {
  const sections: string[] = []
  if (set.systemMessagesEnabled) {
    const s = messagesFor(set.systemMessages)
    const count = (s.events?.length ?? 0) + (s.groups?.length ?? 0)
    sections.push(modTitle('systemMessages') + ': ' + messagePresetName(s.preset) + (count ? ' +' + count : ''))
  }
  if (set.macrosEnabled) sections.push(modTitle('macros') + ': ' + set.macros.slots.length)
  if (set.triggersEnabled) sections.push(modTitle('triggers') + ': ' + set.triggers.length)
  if (set.skillIconsEnabled) sections.push(modTitle('skillIcons') + ': ' +
    (set.skillIcons.skills.length + set.skillIcons.talents.length))
  if (set.enabled) sections.push(cooldownSummary(set))
  if (set.targetsEnabled) {
    const changed = states.filter(k => !untouchedIndicator(set.targets[k]))
    const icons = changed.map(k => targetName(k) + ' — ' +
      (set.targets[k].visible ? symbolName(set.targets[k].symbol) : toggleText(false)))
    sections.push(modTitle('targets') + ': ' +
      (standardTargets(set.targets) ? symbolName('standard') : icons.join(', ') || symbolName('unchanged')))
  }
  if (set.themeEnabled) sections.push(tr('Тема: ', 'Theme: ') + presetName(set.theme.preset))
  if (set.highlightsEnabled) {
    const active = studioTracks.filter(k => set.highlights[k].enabled)
    if (active.length) sections.push(active.map(k => trackName(k) + ': ' + highlightName(set.highlights[k].preset, k)).join(', '))
  }
  if (set.markerEnabled) {
    const marker = set.marker
    const label = !marker.brightness || markerParts.every(k => !marker.visible[k]) ? tr('Без рисунка', 'Artwork off') :
      marker.preset === 'standard' && !standardMarker(marker) ? tr('Свои настройки', 'Custom') : markerName(marker.preset)
    sections.push(modTitle('marker') + ': ' + label)
  }
  if (set.barsEnabled) {
    const changed = stats.main.filter(key => groups.some(group =>
      stats[group].some(stat => stat === key && !standardBar(effectiveBar(set.bars, group, stat)))))
    const labels = changed.map(statName)
    if (!standardBar(set.bars.vitality)) labels.push(statName('vitality'))
    sections.push(tr('Полоски: ', 'Bars: ') + (labels.join(', ') || tr('Стандартно', 'Default')))
  }
  return sections.join(' · ') || tr('Без изменений', 'Unchanged')
}
function cooldownSummary(set: Version | Snapshot) {
  const s = set.settings
  if (standardSettings(s)) return modTitle('cooldown') + ': ' + variants().style.radial
  return `${tr('Индикатор', 'Indicator')}: ${display(s, 'style')} · ${names.numbers()}: ${display(s, 'numbers')} · ${tr('Готовность', 'Ready')}: ${display(s, 'finish')}`
}
function markerChanges(a: MarkerSettings, b: MarkerSettings) {
  const rows: string[][] = []
  const prefix = modTitle('marker') + ' · '
  if (a.preset !== b.preset) rows.push([prefix + tr('Пресет', 'Preset'), markerName(a.preset), markerName(b.preset)])
  for (const key of Object.keys(markerLimits) as MarkerSlider[]) {
    if (a[key] !== b[key]) rows.push([prefix + sliderName(key), a[key] + '%', b[key] + '%'])
  }
  for (const part of markerParts) {
    const name = prefix + partName(part)
    if (a.visible[part] !== b.visible[part]) rows.push([name, toggleText(a.visible[part]), toggleText(b.visible[part])])
    if (a.colors[part] !== b.colors[part]) {
      const preset = tr('Цвет пресета', 'Preset color')
      rows.push([name + tr(' · Цвет', ' · Color'), a.colors[part] ?? preset, b.colors[part] ?? preset])
    }
  }
  return rows
}
// A class can have dozens of consecutive enchanted ranks per route.
// Keep holes and route boundaries visible in comparisons, without listing every rank.
function rankRanges(levels: readonly number[]) {
  const chunks:string[] = []
  for (let i=0;i<levels.length;i++) {
    const first = levels[i]!
    while (levels[i+1]===levels[i]!+1 && Math.floor(first/100)===Math.floor(levels[i+1]!/100)) i++
    chunks.push(first===levels[i] ? String(first) : first+'–'+levels[i])
  }
  return chunks.join(', ')
}
export function differences(a: Snapshot | Version, b: Snapshot | Version) {
  const rows = Object.keys(names).filter(k => a.settings[k as keyof Settings] !== b.settings[k as keyof Settings])
    .map(key => {
      const k = key as keyof Settings
      return [names[k](), display(a.settings, k), display(b.settings, k)]
    })
  if (a.enabled !== b.enabled) rows.unshift([tr('Перезарядка', 'Cooldown'), toggleText(a.enabled), toggleText(b.enabled)])
  if (a.targetsEnabled !== b.targetsEnabled) rows.push([modTitle('targets'), toggleText(a.targetsEnabled), toggleText(b.targetsEnabled)])
  if (a.barsEnabled !== b.barsEnabled) rows.push([modTitle('bars'), toggleText(a.barsEnabled), toggleText(b.barsEnabled)])
  if (a.themeEnabled !== b.themeEnabled) rows.push([modTitle('theme'), toggleText(a.themeEnabled), toggleText(b.themeEnabled)])
  if (a.markerEnabled !== b.markerEnabled) rows.push([modTitle('marker'), toggleText(a.markerEnabled), toggleText(b.markerEnabled)])
  if (a.highlightsEnabled !== b.highlightsEnabled) rows.push([modTitle('highlights'), toggleText(a.highlightsEnabled), toggleText(b.highlightsEnabled)])
  rows.push(...highlightChanges(a.highlights, b.highlights))
  if (a.systemMessagesEnabled !== b.systemMessagesEnabled)
    rows.push([modTitle('systemMessages'),toggleText(a.systemMessagesEnabled),toggleText(b.systemMessagesEnabled)])
  rows.push(...messageDifferences(a.systemMessages,b.systemMessages))
  if (a.macrosEnabled !== b.macrosEnabled)
    rows.push([modTitle('macros'), toggleText(a.macrosEnabled), toggleText(b.macrosEnabled)])
  const describeSlot = (s?: typeof a.macros.slots[number]) => !s ? '—' :
    s.image === null ? tr('Стандартно','Default') : tr('Замена','Custom')
  const slots = new Set([...a.macros.slots,...b.macros.slots].map(s => s.slot))
  for (const slot of slots) {
    const left = a.macros.slots.find(s => s.slot === slot), right = b.macros.slots.find(s => s.slot === slot)
    if (JSON.stringify(left) !== JSON.stringify(right))
      rows.push([modTitle('macros') + ' · #' + slot,describeSlot(left),left?.image && right?.image ?
        tr('Другая иконка','Different icon') : describeSlot(right)])
  }
  if (a.skillIconsEnabled !== b.skillIconsEnabled)
    rows.push([modTitle('skillIcons'), toggleText(a.skillIconsEnabled), toggleText(b.skillIconsEnabled)])
  if (a.triggersEnabled !== b.triggersEnabled)
    rows.push([modTitle('triggers'),toggleText(a.triggersEnabled),toggleText(b.triggersEnabled)])
  const before = new Map(a.triggers.map(c=>[c.id,c]))
  const after = new Map(b.triggers.map(c=>[c.id,c]))
  for (const id of new Set([...before.keys(),...after.keys()])) {
    const left = before.get(id), right = after.get(id)
    if (JSON.stringify(left) === JSON.stringify(right)) continue
    const levels = (choice:typeof left) => !choice ? '—' :
      (choice.levels ? rankRanges(choice.levels) : tr('Все уровни','All levels')) + (choice.allowShared ? tr(' · общее',' · shared') : '')
    rows.push([modTitle('triggers') + ' · #' + id,levels(left),levels(right)])
  }
  for (const key of ['skills','talents'] as const) {
    const left = a.skillIcons[key], right = b.skillIcons[key]
    if (JSON.stringify(left) === JSON.stringify(right)) continue
    const describe = (v: typeof left) => v.map(i => 'id' in i ? '#' + i.id + ' (' + i.levels.length + ')' : '#' + i.cardId).join(', ') || '—'
    const label = key === 'skills' ? modTitle('skillIcons') : tr('Иконки талантов','Talent icons')
    const same = describe(left) === describe(right)
    rows.push([label + (same ? tr(' · разные замены',' · different replacements') : ''),describe(left),describe(right)])
  }
  rows.push(...themeChanges(a.theme, b.theme))
  rows.push(...barChanges(a.bars, b.bars))
  rows.push(...markerChanges(a.marker, b.marker))
  for (const state of states) {
    const first = a.targets[state], second = b.targets[state]
    for (const key of Object.keys(first) as (keyof Indicator)[]) {
      if (first[key] === second[key]) continue
      if (key === 'symbol' || key === 'custom') {
        const label = (s: Indicator) => key === 'symbol' ? symbolName(s.symbol) : s.custom ? symbolName('custom') : '—'
        rows.push([targetName(state) + ' · ' + (key === 'custom' && first.custom && second.custom
          ? tr('Иконки отличаются', 'Different images') : targetLabel(key)), label(first), label(second)])
        continue
      }
      const describe = (v: Indicator[typeof key]) => {
        if (typeof v === 'boolean') return toggleText(v)
        if (typeof v === 'number') return v + (key === 'opacity' ? '%' : ' px')
        return v ?? variants().style.radial
      }
      rows.push([targetName(state) + ' · ' + targetLabel(key), describe(first[key]), describe(second[key])])
    }
  }
  return rows.length ? `<div class="changes">${rows.map(r => `<div>${r.map(t => `<span>${esc(t)}</span>`).join('')}</div>`).join('')}</div>` : `<p>${tr('Настройки совпадают.', 'The settings match.')}</p>`
}

export function enable(yes: boolean) {
  return `<label class="enable"><input type="checkbox" class="switch" id="enabled" ${yes ? 'checked' : ''}>${tr('Включить модификацию', 'Enable mod')}</label>`
}

function radio(s: Settings, key: Choice, value: string, label: string) {
  return `<input type="radio" name="${key}" data-field="${key}" value="${value}" aria-label="${label}"
    ${s[key] === value ? 'checked' : ''}>`
}

function visual(s: Settings, key: Variant, skill: string) {
  const tiles = Object.entries(variants()[key]).map(([value, name]) => {
    return `<label class="variant">
      ${radio(s, key, value, name)}
      <span class="skill"><img class="game-pixel" alt="" src="${skill}"><canvas class="game-pixel skill-overlay" width="32" height="32" id="sample-${key}-${value}"></canvas></span>
      <span>${name}</span>${icon('check')}</label>`
  })
  return `<div class="variants" role="radiogroup" aria-label="${names[key]()}">${tiles.join('')}</div>`
}

const positions = ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'] as const
function placement(s: Settings) {
  const { position } = choices()
  return `<div class="field"><span>${names.position()}</span>
    <div class="placement" role="radiogroup" aria-label="${tr('Положение цифр', 'Number position')}">
      ${positions.map(value => {
        const name = position[value]
        return `<label title="${name}">${radio(s, 'position', value, name)}<span class="place ${value}"></span></label>`
      }).join('')}
    </div></div>`
}

function direction(s: Settings, key: Direction) {
  const symbol = { direction: 'reset', horizonDirection: 'back', shutterDirection: 'expand' } as const
  return `<div class="direction" id="group-${key}" role="radiogroup" aria-label="${names[key]()}">
    ${Object.entries(choices()[key]).map(([value, name]) =>
      `<label>${radio(s, key, value, name)}${icon(symbol[key])}${name}</label>`).join('')}</div>`
}

export function controls(set: Outfit, skill: string) {
  const s = set.settings
  const field = (k: Exclude<keyof Settings, Choice>, min = 0, max = 100) => {
    const value = s[k]
    const tag = `data-field="${k}" id="field-${k}"`
    let widget: string
    if (typeof value === 'boolean') widget = `<input type="checkbox" class="switch" ${tag} ${value ? 'checked' : ''}>`
    else if (typeof value === 'number') widget = `<span class="range"><input type="range" min="${min}" max="${max}" value="${value}" ${tag} style="--pos:${100 * (value - min) / (max - min)}%"><output for="field-${k}">${display(s, k)}</output></span>`
    else widget = `<span class="color"><input type="color" ${tag} value="${value}"><input type="text" data-hex="${k}" value="${value}" maxlength="7" spellcheck="false" aria-label="${names[k]()}, HEX"></span>`
    return `<div class="field" id="row-${k}"><label for="field-${k}">${names[k]()}</label>${widget}</div>`
  }
  return `<fieldset class="pane fields indicator" aria-labelledby="indicator-title">
      <h2 id="indicator-title">${names.style()}</h2>
      ${visual(s, 'style', skill)}
      <div id="indicator-options">
        ${direction(s, 'direction')}
        ${direction(s, 'horizonDirection')}
        ${direction(s, 'shutterDirection')}
        <hr>
        ${field('shadeColor') + field('shadeOpacity') + field('fade')}
        <div id="outline-options">
          <hr>
          ${field('outlineColor')}
          <div id="contour-width">${field('thickness', 1, 4)}</div>
        </div>
        <div id="line-options">
          <hr>
          ${field('lineColor') + field('lineWidth', 1, 3) + field('lineGlow')}
        </div>
        <div id="accent-options">
          ${field('nearReady') + field('nearColor')}
        </div>
      </div>
    </fieldset>
    <fieldset class="pane fields digits" aria-labelledby="digits-title">
      <h2 id="digits-title">${tr('Проценты на иконке', 'Percentage on icon')}</h2>
      ${visual(s, 'numbers', skill)}
      <div id="number-options">
        ${field('percent')}
        <hr>
        ${field('textColor') + field('fontSize', 7, 14)}
        <p class="hint" id="fit"></p>
        ${placement(s) + field('inset', 0, 4)}
        <hr>
        ${field('stroke') + field('strokeColor') + field('shadow')}
      </div>
    </fieldset>
    <fieldset class="pane fields finish" aria-labelledby="finish-title">
      <h2 id="finish-title">${names.finish()}</h2>
      ${visual(s, 'finish', skill)}
      <div id="finish-options">
        ${field('finishColor') + field('intensity')}
        <div id="finish-width"></div>
        <p class="hint" id="shared-width">${tr('Толщина рамки совпадает с толщиной контура.', 'Frame and outline share the same thickness.')}</p>
      </div>
    </fieldset>`
}

// Keep controls mounted: native focus, keyboard navigation and a slider drag survive updates.
export function syncControl(s: Settings, key?: keyof Settings) {
  if (!key || key === 'style' || key === 'finish') {
    const linear = s.style === 'horizon' || s.style === 'shutter'
    $('#indicator-options').hidden = s.style === 'none'
    $('#group-direction').hidden = linear
    $('#group-horizonDirection').hidden = s.style !== 'horizon'
    $('#group-shutterDirection').hidden = s.style !== 'shutter'
    $('#outline-options').hidden = s.style !== 'outline'
    $('#line-options').hidden = !linear
    $('#accent-options').hidden = !linear && s.style !== 'outline'
    $('#finish-options').hidden = s.finish === 'none' || s.finish === 'original'
    $('#shared-width').hidden = s.finish !== 'outline' || s.style !== 'outline'
    const standalone = s.finish === 'outline' && s.style !== 'outline'
    const slot = $(standalone ? '#finish-width' : '#contour-width')
    const width = $('#row-thickness')
    if (width.parentElement !== slot) slot.append(width)
  }
  if (!key || key === 'numbers') $('#number-options').hidden = s.numbers === 'none'
  if (!key || key === 'nearReady') $('#row-nearColor').hidden = !s.nearReady
  if (!key || key === 'position') $('#row-inset').hidden = s.position === 'center'
  if (!key || key === 'stroke') $('#row-strokeColor').hidden = !s.stroke
  const size = fittedSize(s)
  $('#fit').textContent = size < s.fontSize ? tr(`На иконке: ${size} px, чтобы все значения помещались.`, `Adjusted to ${size} px so all values fit the icon.`) : ''
  if (!key) return
  const field = $<HTMLInputElement>('[data-field=' + key + ']')
  if (field.type === 'color') {
    field.value = String(s[key])
    $<HTMLInputElement>('[data-hex=' + key + ']').value = String(s[key])
  } else if (field.type === 'range') {
    field.style.setProperty('--pos', (Number(field.value) - Number(field.min)) * 100 / (Number(field.max) - Number(field.min)) + '%')
    $('output', field.parentElement!).textContent = display(s, key)
  }
}
