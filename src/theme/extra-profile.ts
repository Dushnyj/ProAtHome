// Additional Scryde High Five packages. All paths originate here, never
// from a set, layout field, imported HTML or the package's own directory.
export const extraProfiles = {
  community: {
    filename: 'L2UI_SCRYDE.utx', fileSize: 132_875_481,
    originalHash: '24250935c792b6a03dd671ec0f10c1c87aff83dbdab54e018e496b117453e3e3',
  },
  tabs: {
    filename: 'ScrydeUI_S.utx', fileSize: 22_217_816,
    originalHash: '42ce02d56271ade99b9da06123be5f516d32a17dfabdc0c54fac54fd86a6c430',
  },
  olympiad: {
    filename: 'ui.ugx', fileSize: 99_019_830,
    originalHash: 'b644b2ee5ab7b4bfe3e38c15a7db943d2affae10d823ec4b38fd6595c4c23849',
  },
} as const
export type ExtraPackage = keyof typeof extraProfiles
export const isExtra = (file: string): file is ExtraPackage => Object.hasOwn(extraProfiles, file)
