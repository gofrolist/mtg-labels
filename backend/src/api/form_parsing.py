"""Parse and validate the ``/generate-pdf`` form fields.

Each function raises ``HTTPException(400)`` with a user-facing message on bad
input, and bounds sizes so a small request can't turn into a huge PDF.
"""

import json
import math
import unicodedata

from fastapi import HTTPException

from src.config import (
    MAX_INPUT_ITEMS,
    MAX_ITEM_LENGTH,
    MAX_LABELS_PER_AXIS,
    MAX_SET_NAME_INPUT_LENGTH,
    MAX_TEMPLATE_DIMENSION,
    RARITIES,
    logger,
)
from src.label_layouts.model import LabelLayout, LabelLayoutError, parse_label_layout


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


def parse_set_names(raw: str | None) -> dict[str, str]:
    """Parse the ``set_names`` form value: a JSON object of set ID to printed name.

    Control characters and lone surrogates, which a PDF can't print, are removed.

    Raises:
        HTTPException: 400 if it isn't such an object, or has too many entries,
            an over-length ID, or a blank or over-length name.
    """
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
    except ValueError, RecursionError:
        raise HTTPException(status_code=400, detail="Invalid JSON in set_names field.") from None
    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="set_names must be a JSON object.")
    validate_id_list(list(parsed), "Set ID", "set names")

    names: dict[str, str] = {}
    for set_id, value in parsed.items():
        if not isinstance(value, str):
            raise HTTPException(status_code=400, detail="Every name in set_names must be text.")
        name = "".join(c for c in value if unicodedata.category(c) not in ("Cc", "Cs")).strip()
        if not name:
            raise HTTPException(status_code=400, detail="A name in set_names is blank.")
        if len(name) > MAX_SET_NAME_INPUT_LENGTH:
            raise HTTPException(
                status_code=400,
                detail=f"Set name too long. Maximum is {MAX_SET_NAME_INPUT_LENGTH} characters.",
            )
        names[set_id] = name
    return names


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


# Room for every rarity of a game (Pokémon's 16 take 212 characters).
_MAX_RARITIES_LENGTH = 500


def parse_rarities(raw: str | None) -> list[str]:
    """Parse the ``rarities`` form value into rarity keys, in print order.

    The value is a comma-separated list of ``RARITIES`` keys (for MTG ``common``,
    ``uncommon``, ``rare`` and ``mythic``), case-insensitive. The result follows
    ``RARITIES`` order whatever order they were sent in, so a set's rarity
    dividers always print common first.

    Args:
        raw: Comma-separated rarity keys, or ``None``/empty.

    Returns:
        The distinct rarities in ``RARITIES`` order (empty if no input).

    Raises:
        HTTPException: 400 if the value is too long or names an unknown rarity.
    """
    if not raw:
        return []
    if len(raw) > _MAX_RARITIES_LENGTH:
        raise HTTPException(status_code=400, detail="Rarities value too long.")
    requested: set[str] = set()
    for raw_token in raw.split(","):
        token = raw_token.strip().lower()
        if not token:
            continue
        if token not in RARITIES:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid rarity '{raw_token.strip()}'. Use {', '.join(RARITIES)}.",
            )
        requested.add(token)
    return [rarity for rarity in RARITIES if rarity in requested]


_CUSTOM_TEMPLATE_REQUIRED = (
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
)
_CUSTOM_TEMPLATE_OPTIONAL = ("label_margin_x", "label_margin_y")
_CUSTOM_TEMPLATE_DEFAULTS: dict[str, object] = {"label_margin_x": 7.2, "label_margin_y": 7.2}
_GRID_FIELDS = ("labels_per_row", "label_rows")
_MAY_BE_ZERO = ("horizontal_gap", "vertical_gap", "left_margin", "top_margin")


def parse_custom_template(custom_template: str) -> dict[str, float]:
    """Parse and validate the ``custom_template`` JSON blob into a config dict.

    Raises:
        HTTPException(400): on invalid JSON or a non-object, missing,
            non-numeric or non-finite fields, a fractional grid, a negative
            (or, outside gaps and margins, zero) measurement, or values
            exceeding the safe maximums.
    """
    try:
        parsed = json.loads(custom_template)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON in custom_template field.")

    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="custom_template must be a JSON object.")

    missing = [f for f in _CUSTOM_TEMPLATE_REQUIRED if f not in parsed]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Custom template missing fields: {', '.join(missing)}",
        )

    raw = {**_CUSTOM_TEMPLATE_DEFAULTS, **{f: parsed[f] for f in _CUSTOM_TEMPLATE_REQUIRED}}
    for field in _CUSTOM_TEMPLATE_OPTIONAL:
        if field in parsed:
            raw[field] = parsed[field]

    config: dict[str, float] = {}
    for field, value in raw.items():
        # bool is an int subclass, and json.loads accepts NaN / Infinity:
        # neither is a usable measurement.
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise HTTPException(status_code=400, detail="Custom template fields must be numeric.")
        if not math.isfinite(value):
            raise HTTPException(
                status_code=400, detail=f"Custom template field '{field}' must be a finite number."
            )
        config[field] = float(value)

    # The grid is a count of labels: a fractional count never fills a page.
    for field in _GRID_FIELDS:
        if not config[field].is_integer():
            raise HTTPException(
                status_code=400, detail=f"Custom template field '{field}' must be a whole number."
            )

    # Gaps and outer margins may be zero (a sheet can start at its edge);
    # every other measurement must be strictly positive.
    for field, value in config.items():
        minimum_ok = value >= 0 if field in _MAY_BE_ZERO else value > 0
        if not minimum_ok:
            qualifier = "zero or positive" if field in _MAY_BE_ZERO else "positive"
            raise HTTPException(
                status_code=400, detail=f"Custom template field '{field}' must be {qualifier}."
            )

    # Bound every dimension to prevent resource exhaustion (DoS): an oversized
    # page/label or a huge grid would force the PDF generator into an enormous
    # label layout. Grid counts and physical dimensions have separate ceilings.
    for field in _GRID_FIELDS:
        if config[field] > MAX_LABELS_PER_AXIS:
            raise HTTPException(
                status_code=400,
                detail=f"Custom template field '{field}' exceeds maximum "
                f"of {int(MAX_LABELS_PER_AXIS)}.",
            )
    for field, value in config.items():
        if field not in _GRID_FIELDS and value > MAX_TEMPLATE_DIMENSION:
            raise HTTPException(
                status_code=400,
                detail=f"Custom template field '{field}' exceeds maximum "
                f"of {MAX_TEMPLATE_DIMENSION} points.",
            )

    logger.info(f"Using custom template: {config}")
    return config


def parse_label_layout_field(raw: str | None) -> LabelLayout | None:
    """Parse the optional ``label_layout`` JSON; None means Classic.

    Raises:
        HTTPException(400): with the first problem, e.g. "Invalid label layout
            at blocks.2.text.size: Input should be less than or equal to 72".
    """
    if not raw:
        return None
    try:
        return parse_label_layout(raw)
    except LabelLayoutError as error:
        raise HTTPException(status_code=400, detail=str(error)) from None
