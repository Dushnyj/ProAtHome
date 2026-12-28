import sprites from '../../assets/theme/window-samples.json' with { type: 'json' }
import { artwork } from './scene-draw.ts'

export function sprite(name: keyof typeof sprites) {
  return artwork('window:' + name, sprites[name])
}
