import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { expect, PDF_BODY, test } from './fixtures'

const checkbox = (page: Page, name: string) => page.getByRole('checkbox', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('prints the ticked sets as a PDF', async ({ page, api }) => {
  await page.goto('/')
  await button(page, 'Core').click()
  await checkbox(page, 'Gamma Core').check()
  await button(page, 'Expansion').click()
  await checkbox(page, 'Alpha Set').check()
  await expect(page.getByText('2 labels on 1 page')).toBeVisible()

  const downloading = page.waitForEvent('download')
  await button(page, 'PDF').click()
  const download = await downloading

  expect(download.suggestedFilename()).toBe('mtg_labels.pdf')
  expect(await readFile(await download.path(), 'utf8')).toBe(PDF_BODY)
  expect(api.pdfRequests).toHaveLength(1)
  // In the list's order, not the order they were ticked in.
  expect(api.pdfRequests[0].getAll('set_ids')).toEqual(['alp', 'gam'])

  await expect(page.getByRole('dialog', { name: 'Thank You!' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('prints on the template, skipped labels and crop marks chosen in the panel', async ({
  page,
  api,
}) => {
  await page.goto('/')
  await button(page, 'Select all').click()
  await page.getByRole('button', { name: /^Template/ }).click()
  await page.getByRole('combobox', { name: 'Load template' }).selectOption('averyl7160')
  await page.getByRole('spinbutton', { name: /Number of labels to skip/ }).fill('20')
  // The switch's own checkbox is visually hidden: click its label, as a user does.
  await page.getByText('Print Crop Marks').click()
  // 3 sets after 20 skipped labels don't fit the 21 labels of an L7160 page.
  await expect(page.getByText('3 labels on 2 pages')).toBeVisible()

  const downloading = page.waitForEvent('download')
  await button(page, 'PDF').click()
  await downloading

  const [request] = api.pdfRequests
  expect(request.get('template')).toBe('averyl7160')
  expect(request.get('placeholders')).toBe('20')
  expect(request.get('crop_marks')).toBe('true')
})

test('prints card dividers with their own layout', async ({ page, api }) => {
  await page.goto('/')
  await button(page, 'Select all').click()
  await page.getByRole('button', { name: /^Template/ }).click()
  await page.getByRole('combobox', { name: 'Load template' }).selectOption('cards-letter')
  const layouts = page.getByRole('combobox', { name: 'Label layout' })
  await expect(layouts.getByRole('option', { name: 'Card divider' })).toBeAttached()

  const downloading = page.waitForEvent('download')
  await button(page, 'PDF').click()
  await downloading

  const [request] = api.pdfRequests
  expect(request.get('template')).toBe('cards-letter')
  expect(request.get('crop_marks')).toBe('true')
  expect(JSON.parse(String(request.get('label_layout')))).toMatchObject({ id: 'card-divider' })
})

test('keeps the selection after a reload, and says when the filters hide it', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Expansion').click()
  await checkbox(page, 'Beta Set').check()

  await page.reload()
  await expect(checkbox(page, 'Beta Set')).toBeChecked()

  await button(page, 'Filters').click()
  await page.getByRole('checkbox', { name: 'Expansion', exact: true }).uncheck()
  await expect(page.getByText('1 selected set is hidden by your filters')).toBeVisible()
  await button(page, 'Deselect it').click()
  await expect(page.getByText('0 labels on 0 pages')).toBeVisible()
})

test('recovers from a lost connection', async ({ page, api }) => {
  const unreachable = page.getByText("Can't reach the server")

  api.down = true
  await page.goto('/')
  // The app retries for about 7 seconds before it gives up.
  await expect(unreachable).toBeVisible({ timeout: 15_000 })

  api.down = false
  await button(page, 'Try again').click()
  await button(page, 'Expansion').click()
  await checkbox(page, 'Alpha Set').check()

  api.down = true
  await button(page, 'PDF').click()
  await expect(unreachable).toBeVisible()

  api.down = false
  const downloading = page.waitForEvent('download')
  await button(page, 'PDF').click()
  await downloading
  await expect(unreachable).toBeHidden()
})

test('prints a set under the name the user gave it, also after a reload', async ({ page, api }) => {
  await page.goto('/')
  await button(page, 'Expansion').click()
  await button(page, 'Rename Alpha Set').click()
  await page.getByRole('textbox', { name: 'Name for Alpha Set' }).fill('My Alpha')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Rename My Alpha')).toBeFocused()
  await checkbox(page, 'My Alpha').check()

  await page.reload()
  await expect(checkbox(page, 'My Alpha')).toBeChecked()

  const downloading = page.waitForEvent('download')
  await button(page, 'PDF').click()
  await downloading
  expect(JSON.parse(String(api.pdfRequests[0].get('set_names')))).toEqual({ alp: 'My Alpha' })
})

test('a click that ends a rename still lands when the rename moves the rows', async ({
  page,
  api,
}) => {
  await page.goto('/')
  await button(page, 'Expansion').click()
  await page.getByRole('combobox', { name: 'Sort sets' }).selectOption('Name A–Z')
  await button(page, 'Rename Beta Set').click()
  await page.keyboard.type('Aardvark')
  await checkbox(page, 'Alpha Set').click()
  await expect(checkbox(page, 'Alpha Set')).toBeChecked()
  await expect(page.getByRole('checkbox').first()).toHaveAccessibleName(/Aardvark/)

  // The PDF button gets the new name and order from the same click.
  await checkbox(page, 'Aardvark').check()
  await button(page, 'Rename Alpha Set').click()
  await page.keyboard.type('AAA')
  const downloading = page.waitForEvent('download')
  await button(page, 'PDF').click()
  await downloading
  expect(api.pdfRequests[0].getAll('set_ids')).toEqual(['alp', 'bet'])
  expect(JSON.parse(String(api.pdfRequests[0].get('set_names')))).toEqual({
    alp: 'AAA',
    bet: 'Aardvark',
  })
})

test('reloads without an error screen when a deploy has replaced a panel', async ({ page }) => {
  // The page keeps the record itself: Playwright can't look at it while a reload is pending.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.textContent?.includes('Something went wrong'))
        sessionStorage.setItem('saw-error-screen', 'yes')
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/')
  await expect(button(page, 'Expansion')).toBeVisible()

  // The old build's file is gone, and the reload takes a moment to arrive.
  const panelChunk = /\/assets\/TemplateCustomizer-.*\.js/
  await page.route(panelChunk, route => route.fulfill({ status: 404 }))
  const reloaded = new Promise<void>(resolve => {
    void page.route('/', async route => {
      await new Promise(done => setTimeout(done, 500))
      await page.unroute(panelChunk)
      await route.continue()
      resolve()
    })
  })
  const openPanel = page.getByRole('button', { name: /^Template/ })
  await openPanel.click()
  await reloaded

  await expect(button(page, 'Expansion')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('saw-error-screen'))).toBeNull()
  await openPanel.click()
  await expect(page.getByRole('combobox', { name: 'Load template' })).toBeVisible()
})
