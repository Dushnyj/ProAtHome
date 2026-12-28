import { filename as cooldownFile, originalHash as cooldownHash } from '../cooldown/profile.ts'
import { gameFiles, type GameLanguage } from '../game-language.ts'
import * as marker from '../marker/profile.ts'
import * as bars from '../bars/profile.ts'
import * as vitality from '../bars/vitality-render.ts'
import { extraProfiles, type ExtraPackage } from '../theme/extra-profile.ts'
import * as chat from '../theme/chat-profile.ts'
import { filename, originalHash } from '../targets/profile.ts'

// Only these built-in descriptors may select game files and recovery paths.
// The first release stored cooldown backups directly in the shared directories.
export const cooldownProfile = Object.freeze({
  filename: cooldownFile, originalHash: cooldownHash,
  logName: 'cooldown.json', journalVersion: 1, namespace: undefined,
})
export const targetProfile = Object.freeze({
  filename, originalHash,
  logName: 'targets.json', journalVersion: 2, namespace: 'targets',
})
export const markerProfile = Object.freeze({
  filename: marker.filename, originalHash: marker.originalHash,
  logName: 'marker.json', journalVersion: 2, namespace: 'marker',
})
export const barsProfile = Object.freeze({
  filename: bars.filename, originalHash: bars.originalHash,
  logName: 'bars.json', journalVersion: 2, namespace: 'bars',
})
export const vitalityProfile = Object.freeze({
  filename: vitality.filename, originalHash: vitality.originalHash,
  logName: 'vitality.json', journalVersion: 2, namespace: 'vitality',
})
export const chatProfile = Object.freeze({
  filename: chat.filename, originalHash: chat.originalHash,
  logName: 'chat.json', journalVersion: 2, namespace: 'chat',
})
function standaloneTheme(namespace: ExtraPackage) {
  const { filename, originalHash } = extraProfiles[namespace]
  return Object.freeze({ filename, originalHash, logName: namespace + '.json', journalVersion: 2, namespace } as const)
}
export const communityProfile = standaloneTheme('community')
export const tabsProfile = standaloneTheme('tabs')
export const olympiadProfile = standaloneTheme('olympiad')

function systemMessages(language: GameLanguage, originalHash: string) {
  const filename = gameFiles[language].systemMessages
  const namespace = filename.replace(/\.dat$/, '')
  return Object.freeze({ filename, originalHash, namespace, logName: namespace + '.json', journalVersion: 2 } as const)
}

export const systemMessageProfiles = Object.freeze({
  ru: systemMessages('ru', 'ebc5c1c84a90ec7eb09f68a23a580eb9f0b963343469999c9c4bba3fb7dc14cc'),
  en: systemMessages('en', '7cf9fcfc2d65e478f161f26f22177b092798f1460b32e80e7cead52cbe545869'),
})

export type Profile = typeof communityProfile | typeof tabsProfile | typeof olympiadProfile |
  typeof cooldownProfile | typeof targetProfile | typeof barsProfile | typeof vitalityProfile |
  typeof chatProfile | typeof markerProfile | (typeof systemMessageProfiles)[GameLanguage]

export function isSystemMessageProfile(profile: Profile) {
  return profile === systemMessageProfiles.ru || profile === systemMessageProfiles.en
}
