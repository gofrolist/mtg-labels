"""The data a label can show, and text templates that use it.

A template is literal text with ``{field}`` or ``{field:format}`` tokens
(format only for ``released``). Every value is a string; an empty string means
the label has no such data (a set label has no card type, a plain set label no
rarity).
"""

import re
from dataclasses import dataclass
from datetime import datetime

from src.config import MAX_SET_NAME_LENGTH, RARITIES


def truncate_set_name(set_name: str) -> str:
    """The set's official name, cut with an ellipsis if it is too long for a label."""
    if len(set_name) > MAX_SET_NAME_LENGTH:
        return set_name[: MAX_SET_NAME_LENGTH - 3] + "..."
    return set_name


TEXT_FIELDS = frozenset(
    {
        "name",
        "short_name",
        "code",
        "released",
        "set_type",
        "card_count",
        "rarity",
        "rarity_code",
        "letter",
        "divider_color",
        "divider_type",
        "card_type",
        "color",
    }
)
ICON_FIELDS = frozenset({"set_symbol", "mana_symbol", "rarity_symbol"})
ALL_FIELDS = TEXT_FIELDS | ICON_FIELDS

DEFAULT_DATE_FORMAT = "MMMM yyyy"
MAX_DATE_FORMAT_LENGTH = 20
_TOKEN = re.compile(r"\{([a-z_]+)(?::([^{}]*))?\}")
_DATE_PART = re.compile(r"yyyy|yy|MMMM|MMM|MM|dd")
_MONTHS = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)


@dataclass(frozen=True)
class Token:
    field: str
    fmt: str | None


def _literal(text: str, template: str) -> str:
    if "{" in text or "}" in text:
        raise ValueError(f"Unmatched brace in {template!r}")
    return text


def parse_template(text: str) -> list[str | Token]:
    """Split a template into literal strings and tokens; ValueError if it's malformed."""
    parts: list[str | Token] = []
    position = 0
    for match in _TOKEN.finditer(text):
        literal = _literal(text[position : match.start()], text)
        if literal:
            parts.append(literal)
        field, fmt = match.group(1), match.group(2)
        if field not in TEXT_FIELDS:
            raise ValueError(f"Unknown field {{{field}}}")
        if fmt is not None and field != "released":
            raise ValueError(f"{{{field}}} takes no format")
        if fmt is not None and len(fmt) > MAX_DATE_FORMAT_LENGTH:
            raise ValueError("Date format too long")
        parts.append(Token(field, fmt))
        position = match.end()
    tail = _literal(text[position:], text)
    if tail:
        parts.append(tail)
    return parts


def format_date(raw: str, fmt: str) -> str:
    """Format a ``YYYY-MM-DD`` date; any other string is returned unchanged."""
    try:
        date = datetime.strptime(raw, "%Y-%m-%d")
    except ValueError:
        return raw
    month = _MONTHS[date.month - 1]
    replacements = {
        "yyyy": f"{date.year:04d}",
        "yy": f"{date.year % 100:02d}",
        "MMMM": month,
        "MMM": month[:3],
        "MM": f"{date.month:02d}",
        "dd": f"{date.day:02d}",
    }
    return _DATE_PART.sub(lambda match: replacements[match.group(0)], fmt)


def resolve_template(
    parts: list[str | Token], values: dict[str, str], limit: int | None = None
) -> str | None:
    """The template's text for these values, or None if it has tokens and all are empty.

    With ``limit``, the text is cut to that many characters (and isn't built further).
    """
    out: list[str] = []
    length = 0
    tokens = filled = 0
    for part in parts:
        if isinstance(part, str):
            value = part
        else:
            tokens += 1
            value = values.get(part.field, "")
            if part.field == "released" and value:
                value = format_date(value, part.fmt or DEFAULT_DATE_FORMAT)
            if value:
                filled += 1
        if limit is None or length < limit:
            out.append(value)
            length += len(value)
    if tokens and not filled:
        return None
    text = "".join(out)
    return text if limit is None else text[:limit]


def rarity_key(item: dict, view_mode: str) -> str | None:
    """The item's ``RARITIES`` key (sets view only), or None."""
    rarity = item.get("rarity") if view_mode == "sets" else None
    return rarity if rarity in RARITIES else None


def mana_color(item: dict, view_mode: str) -> str | None:
    """The color whose mana symbol the label shows, or None."""
    color = item.get("color") if view_mode == "types" else item.get("divider_color")
    return color or None


def label_fields(item: dict, view_mode: str) -> dict[str, str]:
    """Every text field's value for one label item (empty when it doesn't apply)."""
    values = dict.fromkeys(TEXT_FIELDS, "")
    if view_mode == "types":
        values["card_type"] = item.get("type") or item.get("name") or ""
        values["color"] = item.get("color") or ""
        return values

    name = item.get("name") or ""
    values["name"] = name
    # The name the request gave the set, whole: the layout fits it to the label.
    values["short_name"] = item.get("short_name") or truncate_set_name(name)
    values["code"] = (item.get("code") or "").upper()
    values["released"] = item.get("released_at") or ""
    set_type = item.get("set_type") or ""
    # Scryfall's are lowercase keys (draft_innovation); a series is a name already (XY).
    values["set_type"] = set_type.replace("_", " ").title() if set_type.islower() else set_type
    card_count = item.get("card_count")
    if isinstance(card_count, int) and not isinstance(card_count, bool):
        values["card_count"] = str(card_count)
    rarity = rarity_key(item, view_mode)
    if rarity:
        values["rarity"] = RARITIES[rarity].name
        values["rarity_code"] = RARITIES[rarity].code
    values["letter"] = item.get("letter") or ""
    values["divider_color"] = item.get("divider_color") or ""
    values["divider_type"] = item.get("divider_type") or ""
    return values
