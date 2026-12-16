/**
 * Maximum number of label items a single PDF request may generate.
 *
 * Mirrors the backend `MAX_INPUT_ITEMS` cap (see backend `src/config.py`), which
 * bounds both the number of selected sets/types and the set x divider-letter
 * cross-product. The backend rejects anything larger with HTTP 400, so the
 * frontend guards against it up front. Keep this value in sync with the backend.
 */
export const MAX_LABEL_ITEMS = 500

/**
 * Custom template bounds, mirroring the backend's `MAX_LABELS_PER_AXIS` and
 * `MAX_TEMPLATE_DIMENSION` (points) in `src/config.py`. Keep in sync.
 */
export const MAX_LABELS_PER_AXIS = 100
export const MAX_TEMPLATE_DIMENSION_PT = 5000
