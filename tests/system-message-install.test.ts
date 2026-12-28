import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createWorkspace, type Cells } from 'datelier/sdk'
import { gameFiles } from '../src/game-language.ts'
import { systemMessageDeployments } from '../src/deploy/index.ts'
import { stageSystemMessages } from '../src/system-messages/index.ts'
import { Directory } from './deploy-directory.ts'

const skip = process.env.TEST_SYSTEMMSG !== '1' && 'Set TEST_SYSTEMMSG=1 with local/system-messages/Scryde copies'
const client = async (path: string) => {
  const d = new Directory()
  d.files.clear()
  d.folders.add('Scryde')
  d.files.set(path, new Uint8Array(await readFile(new URL('../local/system-messages/' + path, import.meta.url))))
  return d
}

for (const language of ['ru','en'] as const) {
  const file = gameFiles[language].systemMessages
  const path = 'Scryde/' + file
  const api = systemMessageDeployments[language]
  test(file + ': stage, commit, no-op, switch, undo and exact restore', {skip}, async () => {
    const d = await client(path)
    const original = d.files.get(path)!
    const stage = await stageSystemMessages(d.root, language, {preset:'pvp'})
    assert(stage.willWrite)
    assert.equal(d.files.get(path),original)
    assert(!d.commits.includes(path))
    const pvp = await stage.commit()
    assert.equal(pvp.state,'applied')
    assert.notEqual(pvp.currentHash, pvp.baseHash)
    const n = d.commits.length
    const repeat = await stageSystemMessages(d.root, language, {preset:'pvp'})
    assert(!repeat.willWrite)
    await repeat.commit()
    assert.equal(d.commits.length,n)
    const pve = await (await stageSystemMessages(d.root,language,{preset:'pve'})).commit()
    const rows = (await createWorkspace([{path:file,bytes:pve.current}]).open(file)).select()
    assert.equal(rows.find(r=>r.id===27)!.position,0)
    assert.equal(rows.find(r=>r.id===112)!.position,6)
    assert.deepEqual((await api.undo(d.root,pve)).current, pvp.current)
    const standard = await (await stageSystemMessages(d.root,language,{preset:'standard'})).commit()
    assert.deepEqual(standard.current,original)
    assert.deepEqual([...d.lookups].filter(key=>key.startsWith('Scryde/')),[path])
    await assert.rejects(stage.commit())
  })
}

test('external changes: keep independent fields and block conflicting edits without opening a game writer', {skip}, async () => {
  const file = gameFiles.ru.systemMessages
  const path = 'Scryde/' + file
  const d = await client(path)
  const mod = await (await stageSystemMessages(d.root,'ru',{preset:'minimal'})).commit()
  const sdk = createWorkspace([{path:file,bytes:mod.current}])
  async function external(values:Cells) {
    const r = await sdk.build({version:1,operations:[{id:'ext',kind:'update',file,where:{id:27},values}]})
    assert(r.report.ok)
    d.files.set(path,new Uint8Array(r.outputs[0]!.bytes))
  }
  await external({subMessage:'Чужой текст'})
  const n = d.commits.length
  await assert.rejects(stageSystemMessages(d.root,'ru',null),/27/)
  assert.equal(d.commits.length,n)
  await external({itemSound:'New.Sound'})
  const before = d.files.get(path)!
  const retained = await (await stageSystemMessages(d.root,'ru',{preset:'minimal'})).commit()
  assert.equal(retained.state,'applied')
  assert.equal(retained.canRestore,true)
  assert.equal(retained.canUndo,false)
  assert.equal(d.files.get(path),before)
  const next = await (await stageSystemMessages(d.root,'ru',{preset:'pve'})).commit()
  const prev = await systemMessageDeployments.ru.undo(d.root,next)
  assert.deepEqual(prev.current,before)
  const restored = await (await stageSystemMessages(d.root,'ru',null)).commit()
  const row = (await createWorkspace([{path:file,bytes:restored.current}]).open(file)).select({id:27})[0]!
  assert.equal(row.itemSound,'New.Sound')
  assert.equal(row.position,0)
  assert.equal(row.message,'Чтение заклинания прервано.')
})
