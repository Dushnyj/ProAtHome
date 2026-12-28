// The portable build already has every byte in the catalogue worker.
// tools/skill-art.ts supplies content-hashed imports for the web build.
export const skillArtSheets: readonly (()=>Promise<{default:string}>)[] = []
