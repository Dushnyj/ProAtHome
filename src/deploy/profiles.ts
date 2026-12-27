import { filename as cooldownFile, originalHash as cooldownHash } from '../cooldown/profile.ts'
import * as marker from '../marker/profile.ts'
import * as bars from '../bars/profile.ts'
import * as vitality from '../bars/vitality-render.ts'
import { extraProfiles, type ExtraPackage } from '../theme/extra-profile.ts'
import * as chat from '../theme/chat-profile.ts'
import { filename, fileSize, originalHash } from '../targets/profile.ts'

// Only these built-in descriptors may select game files and recovery paths.
// The first release stored cooldown backups directly in the shared directories.
export const cooldownProfile = Object.freeze({
  filename: cooldownFile, originalHash: cooldownHash, fileSize: undefined,
  logName: 'cooldown.json', journalVersion: 1, namespace: undefined,
})
export const targetProfile = Object.freeze({
  filename, originalHash, fileSize,
  logName: 'targets.json', journalVersion: 2, namespace: 'targets',
})
export const markerProfile = Object.freeze({
  filename: marker.filename, originalHash: marker.originalHash, fileSize: marker.fileSize,
  logName: 'marker.json', journalVersion: 2, namespace: 'marker',
})
export const barsProfile = Object.freeze({
  filename: bars.filename, originalHash: bars.originalHash, fileSize: bars.fileSize,
  logName: 'bars.json', journalVersion: 2, namespace: 'bars',
})
export const vitalityProfile = Object.freeze({
  filename: vitality.filename, originalHash: vitality.originalHash, fileSize: vitality.fileSize,
  logName: 'vitality.json', journalVersion: 2, namespace: 'vitality',
})
export const chatProfile = Object.freeze({
  filename: chat.filename, originalHash: chat.originalHash, fileSize: chat.fileSize,
  logName: 'chat.json', journalVersion: 2, namespace: 'chat',
})
function standaloneTheme(namespace: ExtraPackage) {
  const { filename, fileSize, originalHash } = extraProfiles[namespace]
  return Object.freeze({ filename, fileSize, originalHash, logName: namespace + '.json', journalVersion: 2, namespace } as const)
}
export const communityProfile = standaloneTheme('community')
export const tabsProfile = standaloneTheme('tabs')
export const olympiadProfile = standaloneTheme('olympiad')
export type Profile = typeof communityProfile | typeof tabsProfile | typeof olympiadProfile | typeof cooldownProfile | typeof targetProfile | typeof barsProfile | typeof vitalityProfile | typeof chatProfile | typeof markerProfile
