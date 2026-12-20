# Changelog

## [0.7.0](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.6.2...frontend-v0.7.0) (2026-12-20)


### Features

* **frontend:** put page size and margins before the label layout on phones ([#548](https://github.com/gofrolist/mtg-labels/issues/548)) ([6b751f7](https://github.com/gofrolist/mtg-labels/commit/6b751f7cf2b53496f66fb223b9e4837df637a4c1))

## [0.6.2](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.6.1...frontend-v0.6.2) (2026-12-20)


### Bug Fixes

* **frontend:** show the donate modal before the PDF opens on phones ([#545](https://github.com/gofrolist/mtg-labels/issues/545)) ([46419de](https://github.com/gofrolist/mtg-labels/commit/46419de97d7882c66f4eddd44cfe0278e7aa25f2))

## [0.6.1](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.6.0...frontend-v0.6.1) (2026-12-20)


### Bug Fixes

* **frontend:** keep the donate modal's images when iOS opens the PDF ([#543](https://github.com/gofrolist/mtg-labels/issues/543)) ([7c2a4d4](https://github.com/gofrolist/mtg-labels/commit/7c2a4d413d9e5df0906768c794191b0d5a636b17))

## [0.6.0](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.5.1...frontend-v0.6.0) (2026-12-19)


### Features

* **frontend:** add a link preview, a real sitemap and a 404 page ([#537](https://github.com/gofrolist/mtg-labels/issues/537)) ([7164a12](https://github.com/gofrolist/mtg-labels/commit/7164a1210e4446985332a97bfb7974d6686272fa))
* **frontend:** add an About section readable without JavaScript ([#539](https://github.com/gofrolist/mtg-labels/issues/539)) ([1b29f2f](https://github.com/gofrolist/mtg-labels/commit/1b29f2fd253390ee75498dc7996b0358aa67542a))


### Performance Improvements

* **frontend:** serve the label fonts as cached WOFF2 ([#536](https://github.com/gofrolist/mtg-labels/issues/536)) ([c760404](https://github.com/gofrolist/mtg-labels/commit/c7604045a053150bc375f37687ce8804d0fc9ffd))

## [0.5.1](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.5.0...frontend-v0.5.1) (2026-12-19)


### Bug Fixes

* **frontend:** align the header with the page content ([#532](https://github.com/gofrolist/mtg-labels/issues/532)) ([de0af94](https://github.com/gofrolist/mtg-labels/commit/de0af94cf9cbb7f805cb7a5ef5385be32aba4b47))

## [0.5.0](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.4.0...frontend-v0.5.0) (2026-12-18)


### Features

* **frontend:** label layout editor ([#530](https://github.com/gofrolist/mtg-labels/issues/530)) ([c41371a](https://github.com/gofrolist/mtg-labels/commit/c41371a8c16beeba56d3fe31bf066637dc09e434))
* **frontend:** label layouts — preview, import/export, print ([#529](https://github.com/gofrolist/mtg-labels/issues/529)) ([27027a9](https://github.com/gofrolist/mtg-labels/commit/27027a953e4ec06b4b310c88268acdd60c230b16))
* **frontend:** preview every selected label in the layout editor ([#531](https://github.com/gofrolist/mtg-labels/issues/531)) ([5e09fe3](https://github.com/gofrolist/mtg-labels/commit/5e09fe34738601d47ac9fd2b4518a95f2d294071))

## [0.4.0](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.3.0...frontend-v0.4.0) (2026-12-17)


### Features

* add rarity labels to the matrix ([#525](https://github.com/gofrolist/mtg-labels/issues/525)) ([86a67f7](https://github.com/gofrolist/mtg-labels/commit/86a67f795490ec2553329a55049dcf24fa28b5e2))

## [0.3.0](https://github.com/gofrolist/mtg-labels/compare/frontend-v0.2.0...frontend-v0.3.0) (2026-12-17)


### Features

* print crop marks for hand-cut sticker paper ([6d67a90](https://github.com/gofrolist/mtg-labels/commit/6d67a90e00da8970bb484f66fff2ea993ea1b85a))
* show the minimum label height in the template settings ([6d67a90](https://github.com/gofrolist/mtg-labels/commit/6d67a90e00da8970bb484f66fff2ea993ea1b85a))


### Bug Fixes

* keep label text and symbols inside the label's top edge; saved custom templates now print their content 11pt (about 4 mm) lower, so re-check them before printing a full batch ([6d67a90](https://github.com/gofrolist/mtg-labels/commit/6d67a90e00da8970bb484f66fff2ea993ea1b85a))


### Dependencies

* bump @sentry/react in /frontend in the frontend group ([#519](https://github.com/gofrolist/mtg-labels/issues/519)) ([3269caf](https://github.com/gofrolist/mtg-labels/commit/3269caf3f59d6af76e4309d73e374d55ab060a3e))
