import stock from './stock.json' with { type: 'json' }
import type { ReferenceSource } from './reference-layout.ts'

// Tests and portable HTML use the complete, synchronous stock archive.
// The Pages build replaces this provider, not the renderer or the artwork.
export const source: ReferenceSource = { single: stock.data }
