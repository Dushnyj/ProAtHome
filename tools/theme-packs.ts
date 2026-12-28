import { deflateSync, inflateSync } from 'node:zlib'
import type { Plugin } from 'esbuild'
import { groupReferences, referenceSpan } from '../src/theme/reference-layout.ts'
import { materials } from '../src/theme/material-index.ts'
import stock from '../src/theme/stock.json' with { type: 'json' }

// Copy native blocks and their mip chains directly. No decode/re-encode step,
// so a round trip preserves DXT endpoints, alpha and unused bits exactly.
export function themeArchives() {
  const data = inflateSync(Buffer.from(stock.data, 'base64'))
  let end = 0
  for (const m of materials) {
    if (m.offset !== end) throw Error('Bad stock offset: ' + m.path)
    end += referenceSpan(m)
  }
  if (end !== data.length) throw Error('Unexpected theme archive length')
  const result = new Map<string, string>()
  for (const [key, records] of groupReferences(materials)) {
    const bytes = Buffer.concat(records.map(m => data.subarray(m.offset, m.offset + referenceSpan(m))))
    result.set(key, deflateSync(bytes, { level: 9 }).toString('base64'))
  }
  return result
}

export const themePacks: Plugin = {
  name: 'theme-packs',
  setup(builder) {
    const packs = themeArchives()
    builder.onLoad({ filter: /[\\/]src[\\/]theme[\\/]reference-source\.ts$/ }, () => {
      const imports = [...packs.keys()].map(name =>
        JSON.stringify(name) + ':()=>import(' + JSON.stringify('theme-pack:' + name) + ')')
      return { contents: 'export const source = {parts:{' + imports.join(',') + '}}', loader: 'js' }
    })
    builder.onResolve({ filter: /^theme-pack:/ }, args => ({
      namespace: 'theme-pack', path: args.path.slice('theme-pack:'.length),
    }))
    builder.onLoad({ filter: /.*/, namespace: 'theme-pack' }, args => {
      const data = packs.get(args.path)
      if (!data) throw Error('Unknown reference pack: ' + args.path)
      return { contents: 'export default ' + JSON.stringify(data), loader: 'js' }
    })
  },
}
