import themeLayers from '../theme/layers.json' with { type: 'json' }
import themeStock from '../theme/stock.json' with { type: 'json' }
import markerArt from '../../assets/marker/artwork.json' with { type: 'json' }
import highlightStock from '../../assets/highlight/stock.json' with { type: 'json' }
import macroReference from '../macro-icons/stock.json' with { type: 'json' }
import macroArmor from '../../assets/macros/armor.json' with {type:'json'}
import macroProfessions from '../../assets/macros/professions.json' with {type:'json'}

import type { WorkerName } from './worker-factory.ts'

declare const STUDIO_WORKER: string
declare const ICON_DEPLOY_WORKER: string

// Standalone files need classic blob workers even on file://.
export function createWorker(name: WorkerName) {
  const parts = name === 'utx' ? [
    'const THEME_STOCK=', JSON.stringify(themeStock), ', THEME_LAYERS=', JSON.stringify(themeLayers),
    ', MARKER_ART=', JSON.stringify(markerArt),
    ', HIGHLIGHT_STOCK=', JSON.stringify(highlightStock), ', MACRO_STOCK=', JSON.stringify(macroReference),
    ', MACRO_ARMOR=', JSON.stringify(macroArmor), ', MACRO_PROFESSIONS=', JSON.stringify(macroProfessions), ';', STUDIO_WORKER,
  ] : [ICON_DEPLOY_WORKER]
  const url = URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }))
  try { return new Worker(url, { name }) }
  finally { URL.revokeObjectURL(url) }
}
