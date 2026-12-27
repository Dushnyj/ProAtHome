import { digest } from '../deploy/files.ts'
import { datFile, packageFile, talentFile } from './names.ts'

/** One replace is conditional on the bytes currently in the store. A null
 * version means absent; it is deliberately not the hash of an empty file. */
export interface IconStore {
  read(path: string): Promise<Uint8Array | null>
  replace(path: string, expected: string | null, bytes: Uint8Array | null): Promise<void>
}

export const paths = Object.freeze({
  dat: 'Scryde/' + datFile,
  talents: 'SysTextures/' + talentFile,
  pack: 'SysTextures/' + packageFile,
  log: '_ProAtHome/skill-icons.json',
})

type Hash = string | null
interface Asset { base: string; current: string }
// In v1 a null hash can also mean the launcher removed an icon package.
// Only an explicit opt-out releases its name to other mods. Never infer
// ownership or permission to delete from the presence of the DAT alone.
type DatAsset = Asset & { triggers?: true } & ({ pack: Hash; datOnly?: never } | { pack: null; datOnly: true })
const managesPack = (dat: DatAsset | null): dat is DatAsset & { datOnly?: never } =>
  dat !== null && !dat.datOnly
interface State {
  dat: DatAsset | null
  talents: Asset | null
}
interface Entry {
  path: string
  before: Hash
  after: Hash
}

const empty: State = { dat:null, talents:null }
const valid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const record = (v: unknown): v is Record<string,unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
function state(value: unknown): State {
  const asset = (x: unknown): x is Asset => record(x) && valid(x.base) && valid(x.current)
  const pair = (x: unknown): x is DatAsset =>
    record(x) && asset(x) && (!Object.hasOwn(x,'triggers') || x.triggers === true) && (Object.hasOwn(x,'datOnly')
      ? x.datOnly === true && x.pack === null
      : x.pack === null || valid(x.pack))
  if (!record(value) ||
    !(value.dat === null || pair(value.dat)) ||
    !(value.talents === null || asset(value.talents))) throw new Error('Invalid icon journal')
  const { dat, talents } = value
  return {
    dat:dat && {base:dat.base,current:dat.current,...(dat.triggers && {triggers:true}),
      ...(dat.datOnly ? {pack:null,datOnly:true} : {pack:dat.pack})},
    talents:talents && {base:talents.base,current:talents.current},
  }
}

export const hash = (bytes: Uint8Array | null) => bytes === null ? null : digest(bytes)

async function readLog(store: Pick<IconStore,'read'>) {
  const bytes = await store.read(paths.log)
  if (!bytes) return { revision:null, active:empty, pending:null }
  if (bytes.length > 4096) throw new Error('Oversized icon journal')
  const log: unknown = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if (!record(log) || log.version !== 1) throw new Error('Invalid icon journal')
  return { revision:await hash(bytes), active:state(log.active), pending:log.pending === null ? null : state(log.pending) }
}

/** Folder discovery only reads the small journal. "Installed" is a journal
 * claim, not proof about an external updater: recheck the files under lock. */
export async function inspectIconUpdate(store: Pick<IconStore,'read'>) {
  const { active, pending, revision } = await readLog(store)
  const status: 'none' | 'pending' | 'installed' = pending ? 'pending' : active.dat || active.talents ? 'installed' : 'none'
  const dat = [active.dat,pending?.dat ?? null]
  return {
    state: status,
    pack:dat.some(managesPack), triggers:dat.some(d=>d?.datOnly || d?.triggers),
    revision, dat: !!(active.dat || pending?.dat), talents: !!(active.talents || pending?.talents),
  }
}

async function expect(store: Pick<IconStore,'read'>, path: string, expected: Hash) {
  const bytes = await store.read(path)
  if (await hash(bytes) !== expected) throw new Error('File changed or missing: ' + path)
  return bytes
}

async function put(store: IconStore, path: string, before: Hash, bytes: Uint8Array | null, after: Hash) {
  if (before === after) return
  await store.replace(path,before,bytes)
  await expect(store,path,after)
}

async function writeLog(store: IconStore, revision: Hash, active: State, pending: State | null) {
  const bytes = new TextEncoder().encode(JSON.stringify({version:1,active,pending}))
  const next = await hash(bytes)
  try { await put(store,paths.log,revision,bytes,next) }
  catch (error) {
    // A close error after the journal swap is not proof of failure.
    if (await hash(await store.read(paths.log)) !== next) throw error
  }
  return next
}

function backup(key: string) {
  if (!valid(key)) throw new Error('Invalid backup identity')
  return '_ProAtHome/skill-icons/' + key + '.bin'
}
/** Read-only counterpart of the install baseline. An external update or a
 * pending journal must not turn a stale backup into the current preview. */
export async function iconPreviewBase(store: Pick<IconStore,'read'>) {
  const { active, pending } = await readLog(store)
  return async (kind:'dat'|'talents', live:Uint8Array) => {
    const change = active[kind]
    if (pending || !change || change.base === change.current || await hash(live) !== change.current) return live
    return (await expect(store,backup(change.base),change.base))!
  }
}
async function preserve(store: IconStore, key: string, bytes: Uint8Array) {
  const file = backup(key)
  if (await store.read(file)) await expect(store,file,key)
  else await put(store,file,null,bytes,key)
}

function transition(from: State, to: State): Entry[] {
  const result: Entry[] = []
  for (const key of ['talents','dat'] as const) {
    const prev = from[key], next = to[key]
    const base = prev?.base ?? next?.base
    if (!base) continue
    if (next && next.base !== base) throw new Error('Cannot replace the original during an update')
    result.push({ path:paths[key], before:prev?.current ?? base, after:next?.current ?? base })
  }
  if (managesPack(from.dat) || managesPack(to.dat)) {
    const pack = { path:paths.pack, before:from.dat?.pack ?? null, after:to.dat?.pack ?? null }
    // Never install a reference to a nonexistent package. On removal unlink it first.
    if (pack.after) result.unshift(pack)
    else result.push(pack)
  }
  return result
}

/** By default every new skill DAT must ship with its icon package. Only a
 * caller deliberately building a DAT without new icon references opts out. */
export async function startIconUpdate(store: IconStore, dat: boolean, talents: boolean, needsPackage = dat) {
  if (typeof needsPackage !== 'boolean' || (needsPackage && !dat)) throw new Error('Invalid icon package request')
  const { active, pending, revision } = await readLog(store)
  if (pending) throw new Error('Pending icon transaction requires recovery')
  const originals = new Map<string,Uint8Array>()
  const bases: {dat:Hash;talents:Hash} = { dat:null,talents:null }
  let resynced = false
  // An updater can put the exact originals back or remove a custom package.
  // Reconcile those states only, never adopt an unknown build as our own.
  if (managesPack(active.dat)) {
    const actual = await hash(await store.read(paths.pack))
    if (actual !== active.dat.pack) {
      if (actual !== null) throw new Error('External package change: ' + packageFile)
      active.dat.pack = null
      resynced = true
    }
  } else if (needsPackage && await store.read(paths.pack)) throw new Error('Package name is occupied: ' + packageFile)
  for (const key of ['dat','talents'] as const) {
    const previous = active[key]
    if (!previous && !(key === 'dat' ? dat : talents)) continue
    const path = paths[key]
    const current = await store.read(path)
    if (!current) throw new Error('Missing input: ' + path)
    if (previous) {
      const actual = await hash(current)
      if (actual !== previous.current) {
        if (actual !== previous.base) throw new Error('External file change: ' + path)
        previous.current = previous.base
        resynced = true
      }
    }
    const original = previous ? (await expect(store,backup(previous.base),previous.base))! : current
    originals.set(key === 'dat' ? datFile : talentFile,original)
    bases[key] = previous?.base ?? await hash(current)
  }
  // An old channel may be present in bases solely for restoration.
  return { active, revision, originals, bases, resynced, plan:{dat,talents,needsPackage} }
}

type Snapshot = Awaited<ReturnType<typeof startIconUpdate>>

/** Only accept one of the recorded states. Preflight *all* old bytes before
 * rolling anything back. A modified game file is never silently discarded. */
export async function recoverIconUpdate(store: IconStore, expectedRevision?: string | null) {
  const { active, pending, revision } = await readLog(store)
  if (expectedRevision !== undefined && expectedRevision !== revision) throw new Error('Stale icon journal')
  if (!pending) return false
  const entries = transition(pending,active)
  const writes = []
  for (const { path,before,after } of entries) {
    const current = await store.read(path)
    const value = await hash(current)
    if (value === after) continue
    // FSA may have created an empty, previously absent package before a failed write.
    const emptyNewFile = path === paths.pack && after === null && current?.length === 0
    if (value !== before && !emptyNewFile) throw new Error('External change during recovery: ' + path)
    const bytes = after === null ? null : await expect(store,backup(after),after)
    writes.push({ path, value, bytes, after })
  }
  for (const { path,value,bytes,after } of writes) {
    await expect(store,paths.log,revision)
    await put(store,path,value,bytes,after)
  }
  for (const e of entries) await expect(store,e.path,e.after)
  await writeLog(store,revision,active,null)
  return true
}

/** One journal covers both packages and the DAT. A completed set replaces the
 * previous one; an omitted channel is restored, not silently left active. */
export async function stageIconUpdate(store: IconStore, snap: Snapshot, files: ReadonlyMap<string,Uint8Array>,
  includesTriggers = false) {
  const { active,revision,bases,plan } = snap
  const dat = files.get(datFile), pack = files.get(packageFile), talents = files.get(talentFile)
  if (!!pack !== plan.needsPackage || !!dat !== plan.dat || (dat && !bases.dat) || (includesTriggers && !dat) ||
    (talents && (!plan.talents || !bases.talents)) ||
    files.size !== Number(!!dat) + Number(!!pack) + Number(!!talents)) throw new Error('Incomplete icon output')
  const next: State = {
    dat:dat ? {base:bases.dat!,current:(await hash(dat))!,
      ...(pack ? {pack:(await hash(pack))!,...(includesTriggers && {triggers:true as const})} : {pack:null,datOnly:true})} : null,
    talents:talents ? {base:bases.talents!,current:(await hash(talents))!} : null,
  }
  const entries = transition(active,next)
  const changed = entries.filter(e => e.before !== e.after)
  async function recheck() {
    await expect(store,paths.log,revision)
    for (const e of entries) await expect(store,e.path,e.before)
  }
  await recheck()
  const outputs = new Map<string,Uint8Array | null>([
    [paths.pack,pack ?? null], [paths.dat,dat ?? snap.originals.get(datFile) ?? null],
    [paths.talents,talents ?? snap.originals.get(talentFile) ?? null],
  ])
  for (const {path,before,after} of changed) {
    if (await hash(outputs.get(path)!) !== after) throw new Error('Invalid staged file: ' + path)
    if (before) await preserve(store,before,(await expect(store,path,before))!)
  }
  // Staging is allowed to create verified backups only, never a game file or a
  // pending journal. Another mod can still veto the complete set at this point.
  return async () => {
    await recheck()
    // During a combined operation another module may have spent time building.
    // Do not publish a stale buffer or rely on a backup lost in the meantime.
    for (const {path,before,after} of changed) {
      if (await hash(outputs.get(path)!) !== after) throw new Error('Invalid staged file: ' + path)
      if (before) await expect(store,backup(before),before)
    }
    if (!changed.length) {
      if (snap.resynced || (!!active.dat !== !!next.dat) || (!!active.talents !== !!next.talents) ||
        managesPack(active.dat) !== managesPack(next.dat) || active.dat?.triggers !== next.dat?.triggers)
        await writeLog(store,revision,next,null)
      return []
    }
    return publish(store, revision, active, next, entries, changed, outputs)
  }
}

async function publish(store: IconStore, revision: Hash, active: State, next: State, entries: Entry[],
  changed: Entry[], outputs: ReadonlyMap<string,Uint8Array | null>) {
  const ticket = await writeLog(store,revision,active,next)
  try {
    for (const { path,before,after } of changed) {
      await expect(store,paths.log,ticket)
      await put(store,path,before,outputs.get(path)!,after)
    }
    for (const e of entries) await expect(store,e.path,e.after)
    await writeLog(store,ticket,next,null)
  } catch (error) {
    // close() may fail after committing. Never undo someone else's transaction.
    const log = await readLog(store)
    if (log.revision === ticket) {
      try { await recoverIconUpdate(store) }
      catch (reason) { throw new AggregateError([error,reason],'Pending icon transaction requires recovery') }
    }
    throw error
  }
  return changed.map(e => e.path)
}

export async function commitIconUpdate(store: IconStore, snap: Snapshot, files: ReadonlyMap<string,Uint8Array>) {
  const commit = await stageIconUpdate(store,snap,files)
  return commit()
}
