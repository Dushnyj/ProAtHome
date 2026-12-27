import { createWorkspace } from 'datelier/sdk'
import { openUtx } from 'utx-engine'
import { digest } from '../src/deploy/files.ts'
import { skillDatabase } from '../src/skills/index.ts'
import { skillIconFolder, type SkillIconSet } from '../src/skill-icons/index.ts'
import { paths } from '../src/skill-icons/transaction.ts'

function check(test: unknown, detail: string): asserts test {
  if (!test) throw new Error('Icon audit: ' + detail)
}

async function locate(root: FileSystemDirectoryHandle, path: string, create = false) {
  const [folder,name] = path.split('/')
  const dir = await root.getDirectoryHandle(folder!,{create})
  return dir.getFileHandle(name!,{create})
}

export async function audit() {
  const root = await navigator.storage.getDirectory()
  const original = new Map<string,Uint8Array<ArrayBuffer>>()
  const read = async (path: string) => new Uint8Array(await (await (await locate(root,path)).getFile()).arrayBuffer())
  for (const path of [paths.dat,paths.talents,'Scryde/skillname-e.dat','Scryde/skillname-ru.dat','SysTextures/Icon.utx']) {
    const response = await fetch('/' + path)
    check(response.ok,path)
    const bytes = new Uint8Array(await response.arrayBuffer())
    original.set(path,bytes)
    const stream = await (await locate(root,path,true)).createWritable()
    await stream.write(bytes)
    await stream.close()
  }
  const db = skillDatabase('scryde-x-2027')
  const icons = openUtx('Icon.utx',original.get('SysTextures/Icon.utx')!)
  const talents = openUtx('ScrydeIcon.utx',original.get(paths.talents)!)
  const first = icons.pixels('skill_i.skill1086')
  const second = icons.pixels('skill_i.skill1204')
  const third = icons.pixels('skill_i.skill1230')
  const art = talents.pixels('Talent_Window.TalentIcon_93386')
  const set: SkillIconSet = {
    skills:[
      {id:1086,select:{kind:'ordinary'},image:second,allowShared:true},
      {id:1086,select:{kind:'route',route:1},image:third,allowShared:true},
      {id:1086,select:{kind:'levels',levels:[201]},image:second,allowShared:true},
      {id:631,select:{kind:'all'},field:'icon_panel',image:third,allowShared:true},
      {id:1204,select:{kind:'levels',levels:[1]},image:first,allowShared:true},
    ],
    talents:[{cardId:57,image:art}],
  }
  const deploy = skillIconFolder(root,db)
  const report = await deploy.apply(set)
  check(report.written.join() === [paths.pack,paths.talents,paths.dat].join(),'write order')
  check(report.textureCount === 3 && report.datChanges.length === 40,'unexpected plan')
  check(report.impacts[4]!.shared && report.impacts[4]!.rows[0]!.owners.length === 4,'Wind Walk owners')
  const output = await read(paths.dat)
  const pkg = openUtx('ProAtHome_Icons.utx',await read(paths.pack))
  const patched = openUtx('ScrydeIcon.utx',await read(paths.talents))
  check(patched.pixels('Talent_Window.TalentIcon_93491').rgba.every((x,i) => x === art.rgba[i]),'talent pixels')
  const changes = await createWorkspace([{path:paths.dat,bytes:original.get(paths.dat)!},
    {path:'result/skillgrp.dat',bytes:output}]).compare(paths.dat,'result/skillgrp.dat')
  check(changes.length === 40 && pkg.textures.length === 3,'readback counts')
  const haste: number[] = []
  for (const {before,after,fields} of changes) {
    check(before && after && fields.length === 1,'unexpected changed fields')
    const id = Number(before.skill_id), rank = Number(before.skill_level)
    check(fields[0] === (id === 631 ? 'icon_panel' : 'icon'),'wrong channel')
    if (id === 1086) haste.push(rank)
    else check((id === 1204 && rank === 1) || id === 631,'unselected ID or level')
    const value = after[fields[0]!]
    check(typeof value === 'string' && value.startsWith('ProAtHome_Icons.'),'bad package')
    const expected = id === 631 || rank >= 101 && rank <= 130 ? third : id === 1204 ? first : second
    check(pkg.pixels(value.split('.')[1]!).rgba.every((v,i) => v === expected.rgba[i]),'wrong art')
  }
  check(haste.sort((a,b) => a-b).join() === [1,2,...Array.from({length:30},(_,i) => 101+i),201].join(),'wrong Haste ranks')
  const installed = [paths.dat,paths.pack,paths.talents]
  const sha = async () => Promise.all(installed.map(async p => digest(await read(p))))
  const hashes = await sha()
  const fresh = skillIconFolder(root,db)
  const repeat = await fresh.apply(set)
  check(!repeat.written.length && (await sha()).join() === hashes.join(),'non-idempotent reapply')
  const reduced = await fresh.apply({skills:[set.skills[4]!],talents:[]})
  const small = openUtx('ProAtHome_Icons.utx',await read(paths.pack))
  check(small.textures.length === 1 && reduced.datChanges.length === 1,'unused textures survived')
  check(await digest(await read(paths.talents)) === await digest(original.get(paths.talents)!),'removed talent not restored')
  check((await fresh.restore()).join() === [paths.dat,paths.pack].join(),'restore order')
  try { await read(paths.pack); throw new Error('Unexpected package after restore') }
  catch (e) { if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e }
  for (const [path,bytes] of original) check(await digest(await read(path)) === await digest(bytes),'restore: ' + path)
  check(!(await fresh.restore()).length && !await fresh.recover(),'unclean final state')
  return { installed:Object.fromEntries(installed.map((p,i) => [p,hashes[i]])),
    changedRows:changes.length, haste, sharedOwners:report.impacts[4]!.rows[0]!.owners,
    textures:pkg.textures.length, mipLevels:pkg.textures.reduce((n,t) => n+t.levels.length,0),
    talents:report.talentChanges.map(t => t.path), repeatWrites:repeat.written,
    reducedTextures:small.textures.length, restored:[...original.keys()], packageRemoved:true }
}
