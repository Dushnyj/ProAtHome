import { mkdir, writeFile } from 'node:fs/promises'
import { auditSkills, checkAudit } from './skill-audit.ts'

const report = await auditSkills()
const dir = 'test-results/skills'
await mkdir(dir, { recursive: true })
await writeFile(dir + '/summary.json', JSON.stringify(report, null, 2) + '\n')
console.table(report.profileStats.map(({ profile, professions, entries, assigned, unassigned, talentRanks, effects }) =>
  ({ profile, professions, entries, assigned, unassigned, talentRanks, effects })))
console.table(report.utx.fields)
console.log(report.client, 'MIP:', report.utx.decodedLevels, 'SHA-256:', Object.keys(report.hashes).length)
console.log('Report:', dir + '/summary.json')
checkAudit(report)
