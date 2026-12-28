import { createWorkspace, type Operation } from 'datelier/sdk'
import { gameFiles, type GameLanguage } from '../game-language.ts'
import { catalogue, messageById } from './catalogue.ts'
import { generateMessages } from './presets.ts'
import { conflict, indexRows, planMessages, reversePlan, same, type MessageChange } from './plan.ts'
import { checkLanguage, type MessageSettings } from './settings.ts'

export { planMessages, reversePlan, type MessageChange } from './plan.ts'

async function open(input: Uint8Array, language: GameLanguage) {
  checkLanguage(language)
  const file = gameFiles[language].systemMessages
  const bytes = new Uint8Array(input)
  const sdk = createWorkspace([{path:file,bytes,profile:'systemmsg'}])
  const document = await sdk.open(file)
  if (document.profile !== 'systemmsg') throw new Error('Not a SystemMsg table')
  const rows = document.select()
  // The format carries no locale tag. Use unmodified read-only references
  // as evidence even for a no-op, not the user-supplied filename or length.
  const byId = indexRows(rows)
  let evidence = 0
  for (const { id, original, editable } of catalogue) {
    if (editable || original.ru === original.en) continue
    const text = byId.get(id)?.message
    if (text === original[language]) evidence++
    else if (text === original[language === 'ru' ? 'en' : 'ru']) evidence--
  }
  if (evidence <= 0) throw new Error('Unconfirmed SystemMsg language: ' + file)
  return { file, bytes, sdk, rows, document }
}

// The preview needs only the catalogue, never the entire game table. Use
// the same profile, locale evidence and unique-ID checks as the writer.
export async function readMessageRows(input: Uint8Array, language: GameLanguage) {
  const { rows } = await open(input, language)
  return new Map(rows.flatMap(row =>
    typeof row.id === 'number' && messageById(row.id) ? [[row.id, row] as const] : []))
}

async function encode(source: Awaited<ReturnType<typeof open>>, changes: MessageChange[]) {
  const { file, sdk, bytes, document, rows } = source
  if (!changes.length) return { file, bytes, changes }
  const operations: Operation[] = changes.map(({id, values}) => ({
    id: 'msg:' + id, file, kind:'update', where:{id}, values,
  }))
  const check = await sdk.preflight({version:1, operations})
  if (!check.report.ok) throw new Error('SystemMsg preflight: ' + check.report.diagnostics.map(d=>d.message).join('; '))
  const { report, outputs } = await sdk.build(check.pinned, {requirePinned:true, mode:'atomic'})
  const result = outputs[0]
  if (!report.ok || outputs.length !== 1 || result?.path !== file || report.changes.length !== changes.length)
    throw new Error('SystemMsg build failed: ' + report.diagnostics.map(d=>d.message).join('; '))

  // Check the reopened file against our own plan, not just SDK success.
  // Includes ordering, untouched IDs, mode fields, references and sounds.
  const verified = await createWorkspace([result]).open(file)
  if (verified.profile !== document.profile || verified.container !== document.container ||
      verified.crcProfile !== document.crcProfile || verified.rowCount !== rows.length)
    throw new Error('SystemMsg output format changed')
  const pending = new Map(changes.map(c => [c.id, c.values]))
  for (const [i, row] of verified.select().entries()) {
    const original = rows[i]!
    const id = original.id as number
    const edits = pending.get(id)
    const expected = edits ? {...original, ...edits} : original
    if (Object.keys(row).length !== Object.keys(expected).length || !same(row, expected, Object.keys(expected)))
      conflict(id, 'output verification failed')
    pending.delete(id)
  }
  if (pending.size) throw new Error('Missing SystemMsg output rows')
  return { file, bytes:new Uint8Array(result.bytes), changes }
}

export async function buildSystemMessages(input: Uint8Array, language: GameLanguage, settings: MessageSettings) {
  const rules = generateMessages(language, settings)
  const source = await open(input, language)
  return encode(source, planMessages(source.rows, language, rules))
}

export async function removePriorChanges(language: GameLanguage, base: Uint8Array, installed: Uint8Array, current: Uint8Array) {
  const [before, after, disk] = await Promise.all([open(base,language), open(installed,language), open(current,language)])
  return encode(disk, reversePlan(before.rows, after.rows, disk.rows))
}
