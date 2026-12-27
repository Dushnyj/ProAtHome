import { mkdir, writeFile } from 'node:fs/promises'
import { extractAnchors } from '../src/skills/anchors.ts'
import { readSkills } from '../src/skills/client.ts'
import { skillInputs } from './skill-inputs.ts'

const inputs = skillInputs()
const files = await inputs.load(['skillgrp.dat','skillname-ru.dat','skillname-e.dat'], 'Scryde')
const anchors = extractAnchors(await readSkills(files))
await inputs.verify()
// Propose a reference update, never move the baseline on the user's behalf.
await mkdir('test-results/skills', { recursive: true })
await writeFile('test-results/skills/anchors.json', '[\n' + anchors.map(a => '  ' + JSON.stringify(a)).join(',\n') + '\n]\n')
console.log(anchors.length, 'groups in test-results/skills/anchors.json')
