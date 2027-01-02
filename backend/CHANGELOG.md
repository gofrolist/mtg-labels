# Changelog

## [0.9.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.8.1...backend-v0.9.0) (2027-01-02)


### Features

* add card-sized dividers ([#604](https://github.com/gofrolist/mtg-labels/issues/604)) ([4bc3c54](https://github.com/gofrolist/mtg-labels/commit/4bc3c541cd2ef880f065b0e678d58c9d6698b6b8))

## [0.8.1](https://github.com/gofrolist/mtg-labels/compare/backend-v0.8.0...backend-v0.8.1) (2027-01-02)


### Bug Fixes

* correct Pokémon set data and add 12 sets ([#600](https://github.com/gofrolist/mtg-labels/issues/600)) ([0688137](https://github.com/gofrolist/mtg-labels/commit/0688137a838a2aba16c617e1f3afc2aaf73f9dad))


### Dependencies

* Bump python in /backend in the docker group ([#597](https://github.com/gofrolist/mtg-labels/issues/597)) ([3502d86](https://github.com/gofrolist/mtg-labels/commit/3502d86025d09aee1c293609a613a7557882b102))
* Bump the backend group in /backend with 2 updates ([#594](https://github.com/gofrolist/mtg-labels/issues/594)) ([f2bf9df](https://github.com/gofrolist/mtg-labels/commit/f2bf9dfec2acddc7c3759dbd40aafb154681848b))

## [0.8.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.7.1...backend-v0.8.0) (2026-12-30)


### Features

* add sticky sheet templates for A4 and Letter ([#583](https://github.com/gofrolist/mtg-labels/issues/583)) ([bbe4d37](https://github.com/gofrolist/mtg-labels/commit/bbe4d37a016d5a7825e03376dc315d7ae98b83c2))

## [0.7.1](https://github.com/gofrolist/mtg-labels/compare/backend-v0.7.0...backend-v0.7.1) (2026-12-27)


### Dependencies

* Bump the backend group across 1 directory with 8 updates ([#572](https://github.com/gofrolist/mtg-labels/issues/572)) ([ae6d4e1](https://github.com/gofrolist/mtg-labels/commit/ae6d4e1c3cb0d7be0a6623185327a388e0c43111))

## [0.7.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.6.0...backend-v0.7.0) (2026-12-27)


### Features

* refresh the app's look ([#571](https://github.com/gofrolist/mtg-labels/issues/571)) ([3c5058e](https://github.com/gofrolist/mtg-labels/commit/3c5058e1f07f9a7e14bc83909e82517e6b9ff1af))


### Dependencies

* Bump astral-sh/uv in /backend in the docker group ([#568](https://github.com/gofrolist/mtg-labels/issues/568)) ([5b71f03](https://github.com/gofrolist/mtg-labels/commit/5b71f03307ff00e8e01d21bbf3836fd07f815222))

## [0.6.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.5.0...backend-v0.6.0) (2026-12-22)


### Features

* let users rename sets and print their names ([#564](https://github.com/gofrolist/mtg-labels/issues/564)) ([c074a9d](https://github.com/gofrolist/mtg-labels/commit/c074a9d70fe2df76abfa18c7a263b9bb54ad8820))

## [0.5.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.4.0...backend-v0.5.0) (2026-12-19)


### Features

* **backend:** report errors to Sentry ([#535](https://github.com/gofrolist/mtg-labels/issues/535)) ([ab0ab4f](https://github.com/gofrolist/mtg-labels/commit/ab0ab4f386f6696b5eeb51f4f3c13f5d4ae21d44))


### Performance Improvements

* **frontend:** serve the label fonts as cached WOFF2 ([#536](https://github.com/gofrolist/mtg-labels/issues/536)) ([c760404](https://github.com/gofrolist/mtg-labels/commit/c7604045a053150bc375f37687ce8804d0fc9ffd))

## [0.4.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.3.0...backend-v0.4.0) (2026-12-18)


### Features

* **backend:** draw labels from block layouts ([#527](https://github.com/gofrolist/mtg-labels/issues/527)) ([81033c1](https://github.com/gofrolist/mtg-labels/commit/81033c18c4e67f0fec753e254bc17c0c46d4ff26))
* **frontend:** label layout editor ([#530](https://github.com/gofrolist/mtg-labels/issues/530)) ([c41371a](https://github.com/gofrolist/mtg-labels/commit/c41371a8c16beeba56d3fe31bf066637dc09e434))
* **frontend:** label layouts — preview, import/export, print ([#529](https://github.com/gofrolist/mtg-labels/issues/529)) ([27027a9](https://github.com/gofrolist/mtg-labels/commit/27027a953e4ec06b4b310c88268acdd60c230b16))

## [0.3.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.2.0...backend-v0.3.0) (2026-12-17)


### Features

* add rarity labels to the matrix ([#525](https://github.com/gofrolist/mtg-labels/issues/525)) ([86a67f7](https://github.com/gofrolist/mtg-labels/commit/86a67f795490ec2553329a55049dcf24fa28b5e2))

## [0.2.0](https://github.com/gofrolist/mtg-labels/compare/backend-v0.1.0...backend-v0.2.0) (2026-12-17)


### Features

* print crop marks for hand-cut sticker paper ([6d67a90](https://github.com/gofrolist/mtg-labels/commit/6d67a90e00da8970bb484f66fff2ea993ea1b85a))
* show the minimum label height in the template settings ([6d67a90](https://github.com/gofrolist/mtg-labels/commit/6d67a90e00da8970bb484f66fff2ea993ea1b85a))


### Bug Fixes

* keep label text and symbols inside the label's top edge; saved custom templates now print their content 11pt (about 4 mm) lower, so re-check them before printing a full batch ([6d67a90](https://github.com/gofrolist/mtg-labels/commit/6d67a90e00da8970bb484f66fff2ea993ea1b85a))


### Dependencies

* bump astral-sh/uv in /backend in the docker group ([#520](https://github.com/gofrolist/mtg-labels/issues/520)) ([30d05e5](https://github.com/gofrolist/mtg-labels/commit/30d05e578fdab435dc96b08d4d1cabc72c281151))
* Bump astral-sh/uv in /backend in the docker group ([#523](https://github.com/gofrolist/mtg-labels/issues/523)) ([1d15356](https://github.com/gofrolist/mtg-labels/commit/1d1535645c00fca3e14b4ea50cda7ee051db7bd7))
