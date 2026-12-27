import { skillDatabase } from '../src/skills/database.ts'
import { readSkills } from '../src/skills/client.ts'
import { auditLineages } from '../src/skills/lineage-audit.ts'
import { skillInputs } from './skill-inputs.ts'

// No paths or output files: the only permitted data source is the fixture manifest.
const args = process.argv.slice(2)
if (args.length && (args.length!==1 || args[0]!=='--json'))
  throw new Error('Usage: node tools/audit-lineage.ts [--json]')
const input = skillInputs()
const rows = await readSkills(await input.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde'))
const profiles = ['high-five','scryde','scryde-x-2027'] as const
const reports = profiles.map(profile=>auditLineages(skillDatabase(profile),rows))
const hashes = await input.verify()
if (args.includes('--json')) console.log(JSON.stringify({hashes,reports},null,2))
else {
  const {classes,gaps} = reports.at(-1)!
  console.table(classes.map(({key,name,skills,ranks,sources,seasonal,talents,inferred,partial})=>({
    key,name,teachers:sources.map(s=>s.entries).join('/'),skills,ranks,seasonal,talents,inferred,partial,
  })))
  console.table(reports.map(({profile,issues,checks})=>({profile,...checks,issues:issues.length})))
  console.log('Scryde X evidence gaps:', Object.fromEntries(Object.entries(gaps).map(([k,v])=>[k,v.length])))
  for (const {profile,issues} of reports) for (const issue of issues) console.error(profile, issue)
}
if (reports.some(report=>report.issues.length)) process.exitCode = 1
