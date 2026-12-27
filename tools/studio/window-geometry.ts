// Scryde High Five: Haste_1086_Static/build/original/layout.bin
// SHA-256 1704d6d5ee0d11416772112def1b392088a491d76674753ca196e1d343448317.
// Offsets are of the compact name length, not of any UTX exports. A large
// frame protrudes 8 px on the sides, 10 above its client origin and 7 below.
// The last visible row is inclusive. Reference lower-left ornaments for
// all six windows land one pixel below the symmetric (+16) assumption.
// Calibrated against the stock InventoryWnd at (1164,426), root (1172,436)
// in Исходники/L2UI_CT1/art/interface-reference.png. No layout file at runtime.
export const origin = { x: 8, y: 10 }
export const frames = {
  actions: { offset: 64411, width: 300, height: 524 },
  clan: { offset: 308290, width: 329, height: 404 },
  inventory: { offset: 505891, width: 554, height: 394 },
  skills: { offset: 689730, width: 260, height: 510 },
  quest: { offset: 1222919, width: 272, height: 444 },
  menu: { offset: 1714296, width: 164, height: 376 },
} as const

export function outer(id: keyof typeof frames) {
  const { width, height } = frames[id]
  return { width: width + 2 * origin.x, height: height + origin.y + 7 }
}

// ChatWnd @224171 is a resizable frameless window, not a regular pane.
export const chat = { width: 348, height: 187, inset: 18, foot: 46 }
// SystemMsgWnd @1721452 and ChatWnd have bottom-left offsets of -189 and
// +2. Keep the four-pixel gap when the preview desktop gains height.
export const systemChat = { width: 348, height: 128, gap: 4 }

// ActionBasicItem @65100, ActionPartyItem @66243, ActionMarkItem @67385,
// ActionSocialItem @68526. Their slot backing starts one pixel to the left.
export const actions = [
  { top: 52, rows: 4, start: 0, count: 18 },
  { top: 219, rows: 2, start: 18, count: 7 },
  { top: 314, rows: 2, start: 25, count: 16 },
  { top: 409, rows: 3, start: 41, count: 17 },
] as const

// The occupied EquipItem_* @518492..527429 in the stage-five reference.
// Leave Hair2, Brooch and Effect empty so their backing follows the theme.
export const gear: readonly (readonly [number, number])[] = [
  [8, 36], [8, 75], [8, 114], [8, 153], [8, 192], [8, 232], [8, 272], [8, 311], [8, 351],
  [162, 36], [162, 114], [162, 153], [162, 193], [162, 233], [162, 272], [162, 311], [162, 351],
  [124, 75], [112, 351],
]
export const jewels: readonly (readonly [number, number])[] = [
  [23, 53], [57, 38], [91, 53], [23, 91], [57, 106], [91, 91],
]

// InventoryItembkg1/2 @530788/531042, InventoryItem @531299 and
// InventoryTab @532644. The 256×512 atlas has only seven full columns.
export const bag = { x: 209, y: 58, columns: 9, rows: 8, capacity: 171, tabWidth: 160 }
export const slotStep = 36
export const atlasWidth = 252

// MagicSkillWnd: ASkill @690508, ASkillScroll @690952 and the first
// visible ASkillName0 @691119. The client computes the vertical offsets
// of the other sections from the number of item rows at runtime.
export const skillView = { x: 7, y: 60, width: 243, height: 408 }
export const skillStart = skillView.y + 4
export const skillColumns = 6
// Only the first three groups are visible in the capture; the remaining
// contents are sample skills. The 4th header starts inside the lower clip.
export const skillGroups = [
  { start: 0, count: 1 }, { start: 1, count: 21 }, { start: 22, count: 15 },
  { start: 37, count: 13 }, { start: 50, count: 6 }, { start: 56, count: 8 },
] as const
export function skillHeight(count: number) {
  return count ? slotStep * (Math.ceil(count / skillColumns) + 1) : 20
}

// Only the track between the two 15px arrows can be occupied by the
// thumb. The bag counts complete rows but its scrollbar excludes Align.
export function scrollThumb(height: number, visible: number, content: number) {
  if (content <= visible) return 0
  return Math.max(16, Math.round((height - 30) * visible / content))
}

export function gridPanels(columns: number) {
  const width = columns * slotStep
  const parts: { offset: number; width: number }[] = []
  for (let offset = 0; offset < width; offset += atlasWidth) {
    parts.push({ offset, width: Math.min(atlasWidth, width - offset) })
  }
  return parts
}
