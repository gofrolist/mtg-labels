/**
 * index.html paints a static copy of the header before the JS bundle loads (it
 * is the page's LCP element). These tests keep that copy in step with the real
 * markup, so the swap to React on mount doesn't visibly change or shift it.
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Header } from '../components/Layout/Header'
import indexHtml from '../../index.html?raw'
import appSource from '../App.tsx?raw'

const shell = new DOMParser().parseFromString(indexHtml, 'text/html').getElementById('root')!

function renderHeader() {
  const noop = () => {}
  return render(
    <Header
      searchQuery=""
      onSearchChange={noop}
      templateCustomizerOpen={false}
      onTemplateToggle={noop}
      selectedSetIds={[]}
      selectedTypeIds={[]}
      viewMode="sets"
      quantities={{}}
      useCustomQuantity={false}
      templateId={null}
      placeholders={0}
      customTemplate={null}
      useCustomTemplate={false}
      alphabet={{ mode: 'off', customInput: '' }}
      setFilterOpen={false}
      onSetFilterToggle={noop}
      setFilterModified={false}
    />
  )
}

describe('index.html static shell', () => {
  it('wraps the header in the same root container as App', () => {
    const wrapper = shell.firstElementChild!

    expect(appSource).toContain(`<div className="${wrapper.className}">`)
  })

  it('matches the rendered header nav, row and brand', () => {
    const { container } = renderHeader()
    const nav = container.querySelector('nav')!
    const row = nav.firstElementChild!
    const left = row.firstElementChild!
    const brand = container.querySelector('.navbar-brand')!

    const shellNav = shell.querySelector('nav')!
    const shellRow = shellNav.firstElementChild!
    const shellLeft = shellRow.firstElementChild!
    const shellBrand = shell.querySelector('.navbar-brand')!

    expect(shellNav.className).toBe(nav.className)
    expect(shellRow.className).toBe(row.className)
    expect(shellLeft.className).toBe(left.className)
    expect(shellBrand.className).toBe(brand.className)
    expect(shellBrand.textContent).toBe(brand.textContent)
    expect(shellBrand.getAttribute('href')).toBe(brand.getAttribute('href'))
  })
})
