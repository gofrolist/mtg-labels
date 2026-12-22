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

/** A custom label's inner margins (points): the backend's defaults in `api/form_parsing.py`. */
export const CUSTOM_LABEL_MARGIN_PT = 7.2

/**
 * The longest name a set can be given (code points); the backend's limit, checked by the same test.
 */
export const MAX_SET_NAME_INPUT_LENGTH = 64
