import type { Page } from 'playwright'

// Only the picker is stubbed. All file handles, backup writes and directory persistence use
// Chromium's origin-private filesystem inside the disposable Playwright profile.
export async function fixture(page: Page, { monitorIcons = true } = {}) {
  function picker(monitorIcons:boolean) {
    const get = FileSystemDirectoryHandle.prototype.getFileHandle
    FileSystemDirectoryHandle.prototype.getFileHandle = function(name, options) {
      if (monitorIcons && name === 'Icon.utx') {
        if (options?.create) throw Error('Unexpected game asset write')
        sessionStorage.setItem('icons', String(Number(sessionStorage.getItem('icons')) + 1))
      }
      return get.call(this, name, options)
    }
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true, value: async () => {
        const root = await navigator.storage.getDirectory()
        return root.getDirectoryHandle('Scryde-test', { create: true })
      }
    })
  }
  await page.addInitScript(picker,monitorIcons)
  await page.reload()
  await page.locator('#active-set').waitFor()
  return {
    install: async (path: string, dir: 'SysTextures' | 'Scryde' = 'SysTextures') => {
      await page.evaluate(() => {
        const input = document.createElement('input')
        input.type = 'file'
        input.id = 'fixture-source'
        input.hidden = true
        document.body.append(input)
      })
      await page.locator('#fixture-source').setInputFiles(path)
      await page.locator('#fixture-source').evaluate(async (input: HTMLInputElement, dir) => {
        const file = input.files![0]!
        const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test', { create: true })
        const folder = await root.getDirectoryHandle(dir, { create: true })
        const stream = await (await folder.getFileHandle(file.name, { create: true })).createWritable()
        await stream.write(file)
        await stream.close()
        input.remove()
      }, dir)
    },
    iconReads: () => page.evaluate(() => Number(sessionStorage.getItem('icons'))),
    write: async (data: Buffer, filename = 'L2_SkillTime.utx') => page.evaluate(async ({ text, filename }) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test', { create: true })
      const folder = await root.getDirectoryHandle('SysTextures', { create: true })
      const handle = await folder.getFileHandle(filename, { create: true })
      const stream = await handle.createWritable()
      await stream.write(Uint8Array.from(atob(text), ch => ch.charCodeAt(0)))
      await stream.close()
    }, { text: data.toString('base64'), filename }),
    hash: async (filename = 'L2_SkillTime.utx', dir: 'SysTextures' | 'Scryde' = 'SysTextures') => page.evaluate(async ({filename,dir}) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test')
      const folder = await root.getDirectoryHandle(dir)
      const file = await (await folder.getFileHandle(filename)).getFile()
      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
      return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
    }, {filename,dir}),
    root: async () => page.evaluate(async () => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('Scryde-test')
      const names: string[] = []
      for await (const name of (root as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }).keys()) names.push(name)
      return names.sort()
    }),
  }
}
