declare const THEME_SKY: string

// Share the decoded city between editors, but allow retry after a load error.
let sky: Promise<HTMLImageElement> | undefined
export function skyCity() {
  if (!sky) {
    const image = new Image()
    image.src = THEME_SKY
    sky = image.decode().then(() => image).catch(error => {
      sky = undefined
      throw error
    })
  }
  return sky
}
