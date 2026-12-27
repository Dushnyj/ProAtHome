// Interface symbols are independent of the skill previews.
const paths = {
  home: 'M3 10 12 3l9 7v10H4V10m5 10v-7h6v7',
  sets: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  restore: 'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v5l3 2',
  undo: 'M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v2',
  settings: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zM13 10h4v4h-4zM8 16h4v4H8z',
  folder: 'M2 18V5h7l3 3h10v11H2Zm0-7h20',
  gamepad: 'M8 6h8c3 0 4 2 5 6l1 5a2.3 2.3 0 0 1-3.9 2l-3.2-3H9l-3.1 3A2.3 2.3 0 0 1 2 17l1-5c1-4 2-6 5-6ZM6 11h4m-2-2v4m7-1h.1m2-2h.1',
  check: 'm4 12 5 5L20 6',
  checks: 'M6 4h13a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm2 7 3 3 6-6',
  back: 'M20 12H4m7-7-7 7 7 7',
  expand: 'M2 12h20M7 7l-5 5 5 5M17 7l5 5-5 5',
  next: 'm9 6 6 6-6 6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list: 'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  branches: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3M15 6h-3v12h3',
  reset: 'M4 5v6h6M4 11a8 8 0 1 1 2 7',
  play: 'M6 4v16l13-8z',
  pause: 'M7 5v14m10-14v14',
  copy: 'M9 8h12v13H9zM5 16H3V3h12v2',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',
  import: 'M12 16V4M7 9l5-5 5 5M4 15v6h16v-6',
  plus: 'M4 12h16M12 4v16',
  close: 'm6 6 12 12M6 18 18 6',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 16v-4m0-4v.5',
}
export function icon(name: keyof typeof paths) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`
}

// The build embeds only the seven PNG previews, never an entire package.
declare const SKILL_SAMPLES: readonly { name: string; src: string }[]
export const samples = SKILL_SAMPLES
