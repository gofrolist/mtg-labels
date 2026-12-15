"""Parse and validate the ``/generate-pdf`` form fields.

Each function raises ``HTTPException(400)`` with a user-facing message on bad
input, and bounds sizes so a small request can't turn into a huge PDF.
"""

import json

from fastapi import HTTPException

from src.config import (
    MAX_INPUT_ITEMS,
    MAX_ITEM_LENGTH,
    MAX_LABELS_PER_AXIS,
    MAX_TEMPLATE_DIMENSION,
    logger,
)


def validate_id_list(ids: list[str] | None, singular: str, plural: str) -> None:
    """Reject an ID list that is too long or contains an over-length entry.

    Args:
        ids: The submitted list (may be ``None``/empty — both are no-ops here).
        singular: Noun for the per-item message, e.g. ``"Set ID"``.
        plural: Noun for the list-size message, e.g. ``"set IDs"``.
    """
    if not ids:
        return
    if len(ids) > MAX_INPUT_ITEMS:
        raise HTTPException(
            status_code=400, detail=f"Too many {plural}. Maximum is {MAX_INPUT_ITEMS}."
        )
    for item in ids:
        if len(item) > MAX_ITEM_LENGTH:
            raise HTTPException(
                status_code=400,
                detail=f"{singular} too long. Maximum is {MAX_ITEM_LENGTH} characters.",
            )


def parse_letters(raw: str | None) -> list[str]:
    """Parse the alphabet-divider ``letters`` form value into single letters.

    The frontend expands ranges (``A-F, H, L-Z``) before sending, so the value
    here is a comma-separated list of single letters. Each token is validated as
    a single A-Z letter, uppercased, and de-duplicated while preserving order.

    Args:
        raw: Comma-separated single letters, or ``None``/empty.

    Returns:
        Ordered, de-duplicated list of uppercase letters (empty if no input).

    Raises:
        HTTPException: 400 if the value is too long or has a non-letter token.
    """
    if not raw:
        return []
    if len(raw) > 200:
        raise HTTPException(status_code=400, detail="Letters value too long.")
    letters: list[str] = []
    seen: set[str] = set()
    for token in raw.split(","):
        token = token.strip().upper()
        if not token:
            continue
        if len(token) != 1 or not ("A" <= token <= "Z"):
            raise HTTPException(
                status_code=400,
                detail=f"Invalid letter '{token}'. Use single letters A-Z.",
            )
        if token not in seen:
            seen.add(token)
            letters.append(token)
    return letters


def parse_divider_types(raw: str | None) -> list[tuple[str, str]]:
    """Parse the ``divider_types`` form value into ``(color, card_type)`` pairs.

    The value is a comma-separated list of ``"Color:Type"`` tokens — the same
    ``color:type`` identifiers the "types" view already uses, joined the way
    ``letters`` is. Tokens are de-duplicated while preserving order.

    Args:
        raw: Comma-separated ``"Color:Type"`` tokens, or ``None``/empty.

    Returns:
        Ordered, de-duplicated list of ``(color, card_type)`` pairs (empty if
        no input).

    Raises:
        HTTPException: 400 if the value is too long or a token is malformed.
    """
    if not raw:
        return []
    if len(raw) > MAX_INPUT_ITEMS * (MAX_ITEM_LENGTH + 1):
        raise HTTPException(status_code=400, detail="Divider types value too long.")
    pairs: list[tuple[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for raw_token in raw.split(","):
        token = raw_token.strip()
        if not token:
            continue
        if len(token) > MAX_ITEM_LENGTH:
            raise HTTPException(
                status_code=400,
                detail=f"Divider type too long. Maximum is {MAX_ITEM_LENGTH} characters.",
            )
        color, separator, card_type = token.partition(":")
        color, card_type = color.strip(), card_type.strip()
        if not separator or not color or not card_type:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid divider type '{token}'. Use the form 'Color:Type'.",
            )
        pair = (color, card_type)
        if pair not in seen:
            seen.add(pair)
            pairs.append(pair)
    if len(pairs) > MAX_INPUT_ITEMS:
        raise HTTPException(
            status_code=400,
            detail=f"Too many divider types. Maximum is {MAX_INPUT_ITEMS}.",
        )
    return pairs


def parse_custom_template(custom_template: str) -> dict[str, float]:
    """Parse and validate the ``custom_template`` JSON blob into a config dict.

    Raises:
        HTTPException(400): on invalid JSON, missing/non-numeric fields,
            non-positive dimensions, or values exceeding the safe maximums.
    """
    try:
        parsed = json.loads(custom_template)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON in custom_template field.")

    required_fields = [
        "page_width",
        "page_height",
        "labels_per_row",
        "label_rows",
        "label_width",
        "label_height",
        "left_margin",
        "top_margin",
        "horizontal_gap",
        "vertical_gap",
    ]
    missing = [f for f in required_fields if f not in parsed]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Custom template missing fields: {', '.join(missing)}",
        )

    try:
        config: dict[str, float] = {
            "page_width": float(parsed["page_width"]),
            "page_height": float(parsed["page_height"]),
            "labels_per_row": float(parsed["labels_per_row"]),
            "label_rows": float(parsed["label_rows"]),
            "label_width": float(parsed["label_width"]),
            "label_height": float(parsed["label_height"]),
            "left_margin": float(parsed["left_margin"]),
            "top_margin": float(parsed["top_margin"]),
            "horizontal_gap": float(parsed["horizontal_gap"]),
            "vertical_gap": float(parsed["vertical_gap"]),
            "label_margin_x": float(parsed.get("label_margin_x", 7.2)),
            "label_margin_y": float(parsed.get("label_margin_y", 7.2)),
        }
    except TypeError, ValueError:
        raise HTTPException(status_code=400, detail="Custom template fields must be numeric.")

    # Gaps may legitimately be zero; everything else must be strictly positive.
    gap_fields = ("horizontal_gap", "vertical_gap")
    for field, value in config.items():
        if field not in gap_fields and value <= 0:
            raise HTTPException(
                status_code=400, detail=f"Custom template field '{field}' must be positive."
            )

    # Bound every dimension to prevent resource exhaustion (DoS): an oversized
    # page/label or a huge grid would force the PDF generator into an enormous
    # label layout. Grid counts and physical dimensions have separate ceilings.
    grid_fields = ("labels_per_row", "label_rows")
    for field in grid_fields:
        if config[field] > MAX_LABELS_PER_AXIS:
            raise HTTPException(
                status_code=400,
                detail=f"Custom template field '{field}' exceeds maximum "
                f"of {int(MAX_LABELS_PER_AXIS)}.",
            )
    for field, value in config.items():
        if field not in grid_fields and value > MAX_TEMPLATE_DIMENSION:
            raise HTTPException(
                status_code=400,
                detail=f"Custom template field '{field}' exceeds maximum "
                f"of {MAX_TEMPLATE_DIMENSION} points.",
            )

    logger.info(f"Using custom template: {config}")
    return config
