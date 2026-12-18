/**
 * Maximum number of label items a single PDF request may generate.
 *
 * Mirrors the backend `MAX_INPUT_ITEMS` cap (see backend `src/config.py`), which
 * bounds both the number of selected sets/types and the set x divider-letter
 * cross-product. The backend rejects anything larger with HTTP 400, so the
 * frontend guards against it up front. Backend CI fails if the two differ
 * (backend/tests/unit/test_frontend_contract.py).
 */
export const MAX_LABEL_ITEMS = 500

/**
 * Custom template bounds, mirroring the backend's `MAX_LABELS_PER_AXIS` and
 * `MAX_TEMPLATE_DIMENSION` (points) in `src/config.py`; checked by the same test.
 */
export const MAX_LABELS_PER_AXIS = 100
export const MAX_TEMPLATE_DIMENSION_PT = 5000

/**
 * Shortest custom label (points) whose content fits with the same space below
 * it as above: the 7.2pt top inset, the set name (11pt) and the second line
 * (10pt, 4pt below it, with its descenders), then 7.2pt again. Shorter labels
 * still print, but the second line runs toward, then past, the bottom edge.
 * Backend CI recomputes it from the font sizes (test_frontend_contract.py).
 */
export const MIN_LABEL_HEIGHT_PT = 42.9

/** A custom label's inner margins (points): the backend's defaults in `api/form_parsing.py`. */
export const CUSTOM_LABEL_MARGIN_PT = 7.2
