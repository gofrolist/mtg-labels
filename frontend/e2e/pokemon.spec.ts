import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './fixtures'

test('prints a set split by rarity and letter', async ({ page, api }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Pokémon Card Label Generator')
  // Every set shows, however small, and there is no Types tab.
  await page.getByRole('button', { name: 'Select all', exact: true }).click()
  await expect(page.getByText('2 labels on 1 page')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Types', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Matrix', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: /Rare$/ })).toHaveCount(14)
  const ultraRare = page.locator('label', { hasText: /^Ultra Rare$/ })
  await expect(ultraRare.locator('img')).toHaveAttribute('src', /^data:image/)
  await ultraRare.click()
  await page.getByRole('combobox', { name: /Alphabet divider letters/ }).selectOption('custom')
  await page.getByRole('textbox', { name: 'Custom divider letters' }).fill('A-C')
  await expect(page.getByText('NEW - Ultra Rare')).toBeVisible()

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDF', exact: true }).click()
  expect((await downloading).suggestedFilename()).toBe('poke_labels.pdf')
  const [request] = api.pdfRequests
  expect(request.get('rarities')).toBe('ultra-rare')
  expect(request.get('letters')).toBe('A,B,C')
})

test('previews the rarity symbol in the layout editor', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /^Template/ }).click()
  await page
    .getByRole('button', { name: /^(Edit|Customize|New)/ })
    .first()
    .click()
  await expect(page.getByText('Rarity symbol').first()).toBeVisible()
  await expect(page.getByText('Mana symbol')).toHaveCount(0)
})

test('the built site has nothing of the other game', () => {
  const dist = 'node_modules/.cache/e2e-dist-pokemon'
  const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter(
    file => statSync(join(dist, file)).isFile() && !file.endsWith('.map')
  )
  expect(files.filter(file => file.startsWith('mana'))).toEqual([])
  const text = files.filter(file => /\.(html|js|css|txt|xml|svg)$/.test(file))
  expect(text.length).toBeGreaterThan(5)
  for (const file of text) {
    const found = readFileSync(join(dist, file), 'utf8').match(
      /Magic: The Gathering|\bMTG\b|Scryfall|Wizards of the Coast|mtg-labels\.(vercel|fly)/
    )
    expect(found?.[0], file).toBeUndefined()
  }
})
