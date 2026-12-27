import { readSkills, skillDatabase } from '../src/skills/index.ts'
import { skillInputs } from './skill-inputs.ts'
import { auditStatuses } from './status-audit.ts'

const args = process.argv.slice(2)
if (args.length && (args.length!==1 || args[0]!=='--json'))
  throw new Error('Usage: node tools/audit-statuses.ts [--json]')
const input = skillInputs()
const rows = await readSkills(await input.load(['skillgrp.dat','skillname-e.dat','skillname-ru.dat'],'Scryde'))
const report = auditStatuses(skillDatabase('scryde-x-2027'),rows)
const hashes = await input.verify()
if (args.length) console.log(JSON.stringify({hashes,...report},null,2))
else {
  console.table(report.branches.map(({name,buffs,native})=>({name,buffs:buffs.length,native:native.length})))
  console.table(report.records.filter(r=>r.review || r.exclusion).map(({id,name,category,review,exclusion})=>({
    id,name,category,reason:review?.reason ?? exclusion,
  })))
  console.log('IDs:',report.records.length,'Issues:',report.issues.length)
  for (const issue of report.issues) console.error(issue)
}
if (report.issues.length) process.exitCode = 1
