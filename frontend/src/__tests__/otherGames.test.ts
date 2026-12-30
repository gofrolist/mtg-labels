/** A game's site says nothing of the other games: each is a separate site to its visitors. */
import { expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'

const GAME_ID: string = import.meta.env.VITE_GAME || 'mtg'
const OTHERS: Record<string, RegExp> = {
  mtg: /pok[eé]/i,
  pokemon: /\bmagic\b|\bmtg\b|scryfall|wizards/i,
}

const publicFiles = Object.entries(
  import.meta.glob<string>('../games/*/public/*.{html,txt,xml}', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
).filter(([path]) => path.startsWith(`../games/${GAME_ID}/`))

it('the page mentions no other game', () => {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html')
  // The theme script holds a storage key, not text.
  page.querySelectorAll('script:not([type])').forEach(script => script.remove())
  const attributes = [...page.querySelectorAll('[content], [href]')].flatMap(element => [
    element.getAttribute('content'),
    element.getAttribute('href'),
  ])
  const text = [page.documentElement.textContent, ...attributes].join('\n')
  expect(text).toContain('Labels')
  expect(text).not.toMatch(OTHERS[GAME_ID])
})

it('nor do its 404 page, robots.txt and sitemap', () => {
  expect(publicFiles).toHaveLength(3)
  for (const [path, text] of publicFiles) expect(text, path).not.toMatch(OTHERS[GAME_ID])
})
