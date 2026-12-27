import type { Page } from 'playwright'

/** The native close event resolves after the click. The main switch may or
 * may not change, but a completed reset always leaves no settings to reset. */
export async function resetMod(page: Page) {
  await page.locator('[data-action=reset]').click()
  await page.locator('dialog[open] [value=ok]').click()
  await page.locator('[data-action=reset]:disabled').waitFor()
}
