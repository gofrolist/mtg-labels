"""Write the fixtures the frontend uses to match the backend exactly.

uv run python -m src.label_layouts.export tests/fixtures/label_layouts
"""

import json
import os
import sys
from pathlib import Path

from reportlab.pdfbase import pdfmetrics

from src.config import LABEL_TEMPLATES, MAX_SET_NAME_LENGTH
from src.label_layouts.classic import classic_layout
from src.label_layouts.fields import ICON_FIELDS, MAX_DATE_FORMAT_LENGTH, TEXT_FIELDS
from src.label_layouts.fonts import FONTS, TAILED_CAPITALS, capital_bottom
from src.label_layouts.model import (
    MAX_LAYOUT_JSON_LENGTH,
    MAX_NAME_LENGTH,
    MAX_RESOLVED_TEXT_LENGTH,
    MAX_TEMPLATE_LENGTH,
    LabelLayout,
)
from src.label_layouts.planner import IconOp, TextOp, plan_label

# Basic Latin, Latin-1, Latin Extended-A, general punctuation, trade mark.
_CODEPOINTS = [*range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x2010, 0x2028), 0x2122]

_BASE = dict(LABEL_TEMPLATES["avery5160"])
EXTRA_TEMPLATES: dict[str, dict[str, float]] = {
    "custom-narrow": {
        **_BASE,
        "label_width": 50,
        "label_height": 40,
        "label_margin_x": 5,
        "label_margin_y": 5,
    },
    "custom-tall": {
        **_BASE,
        "label_width": 250,
        "label_height": 150,
        "label_margin_x": 7.2,
        "label_margin_y": 7.2,
    },
}


def _round(value: float) -> float:
    return round(value, 4)


def font_metrics_table() -> dict:
    table: dict[str, dict] = {}
    for face in FONTS.values():
        font_face = pdfmetrics.getFont(face.id).face  # type: ignore[attr-defined]
        # Advances go out unrounded: each is a multiple of 1/256 (exact in JSON
        # and in a double), and the frontend sums them exactly like text_fit
        # does. Rounding (Inter's 2048-unit advances need 8 decimals) would let
        # its fitting decisions drift from the backend's at the boundary.
        widths = {
            str(codepoint): font_face.charWidths[codepoint]
            for codepoint in _CODEPOINTS
            if codepoint in font_face.charWidths
        }
        table[face.id] = {
            "label": face.label,
            "file": os.path.basename(face.path),
            "ascent": _round(font_face.ascent / 1000),
            "descent": _round(font_face.descent / 1000),
            "capHeight": _round(font_face.capHeight / 1000),
            "capitalBottoms": {c: capital_bottom(face.id, c) for c in TAILED_CAPITALS},
            "defaultWidth": font_face.defaultWidth,
            "widths": widths,
        }
    return table


def label_field_data() -> dict:
    """What the frontend needs to resolve fields and validate layouts like the backend."""
    return {
        "maxSetNameLength": MAX_SET_NAME_LENGTH,
        "textFields": sorted(TEXT_FIELDS),
        "iconFields": sorted(ICON_FIELDS),
        "limits": {
            "maxTemplateLength": MAX_TEMPLATE_LENGTH,
            "maxResolvedTextLength": MAX_RESOLVED_TEXT_LENGTH,
            "maxLayoutJsonLength": MAX_LAYOUT_JSON_LENGTH,
            "maxDateFormatLength": MAX_DATE_FORMAT_LENGTH,
            "maxNameLength": MAX_NAME_LENGTH,
        },
    }


def layout_schema() -> dict:
    """The layout model's JSON schema: the frontend checks its validation bounds against it."""
    return LabelLayout.model_json_schema(by_alias=True)


def _templates() -> dict[str, dict[str, float]]:
    return {**LABEL_TEMPLATES, **EXTRA_TEMPLATES}


def classic_layouts() -> dict:
    templates = _templates()
    return {
        "templates": templates,
        "layouts": {
            template_id: classic_layout(template, rarity_symbols=False).model_dump(mode="json")
            for template_id, template in templates.items()
        },
        "raritySymbolLayouts": {
            template_id: classic_layout(template, rarity_symbols=True).model_dump(mode="json")
            for template_id, template in templates.items()
        },
    }


_ITEMS: dict[str, dict[str, str]] = {
    "plain": {
        "short_name": "Duskmourn",
        "name": "Duskmourn",
        "code": "DSK",
        "released": "2024-09-27",
    },
    "long": {
        "short_name": "The Extremely Long Fictional S...",
        "name": "The Extremely Long Fictional Set Name Of Testing",
        "code": "XLN",
        "released": "2017-09-29",
    },
    "rarity": {
        "short_name": "Duskmourn",
        "code": "DSK",
        "released": "2024-09-27",
        "rarity": "Rare",
        "rarity_code": "R",
    },
    "letter-divider": {
        "short_name": "Wilds of Eldraine",
        "code": "WOE",
        "released": "2023-09-08",
        "letter": "W",
        "divider_color": "Blue",
        "divider_type": "Instant",
    },
    # The tail of the Q hangs below the baseline: past the edge of a short label.
    "letter-tail": {
        "short_name": "Wilds of Eldraine",
        "code": "WOE",
        "released": "2023-09-08",
        "letter": "Q",
    },
    "types": {"card_type": "Creature", "color": "White"},
    "types-multicolor": {"card_type": "Planeswalker", "color": "Multicolor"},
}
_ICONS = {"set_symbol": (10.0, 10.0), "mana_symbol": (10.0, 10.0)}
# Multicolor's mana symbol is taller than wide (mana_multicolor_PW.svg as parsed).
_TALL_MANA = (40.5, 75.0)


def _icons(item_name: str) -> dict[str, tuple[float, float]]:
    if item_name.startswith("types"):
        tall = item_name == "types-multicolor"
        return {"mana_symbol": _TALL_MANA if tall else _ICONS["mana_symbol"]}
    return dict(_ICONS)


# A layout that exercises wrap, shrink, fit and hide, centre/right/bottom alignment, avoid
# both on and off, and every pin: drawn on Avery 5160, planned on every template (Classic
# covers truncate, shrink, fallbacks, showWhen, left/top).
_FEATURE_LAYOUT = LabelLayout.model_validate(
    {
        "version": 2,
        "id": "features",
        "name": "Features",
        "width": 189,
        "height": 72,
        "marginX": 7.2,
        "marginY": 8,
        "gap": 4,
        "blocks": [
            {
                "id": "wrap",
                "type": "text",
                "x": 0,
                "y": 36,
                "w": 113.4,
                "h": 36,
                "pinX": "left",
                "pinY": "bottom",
                "text": "{name}",
                "font": "EBGaramondRegular",
                "size": 9,
                "overflow": "wrap",
                "lineHeight": 1.1,
            },
            {
                "id": "shrink",
                "type": "text",
                "x": 0,
                "y": 0,
                "w": 132.3,
                "h": 21.6,
                "pinX": "stretch",
                "pinY": "top",
                "text": "{name}",
                "font": "CinzelBold",
                "size": 14,
                "minSize": 6,
                "overflow": "shrink",
                "uppercase": True,
            },
            {
                "id": "fit",
                "type": "text",
                "x": 132.3,
                "y": 28.8,
                "w": 56.7,
                "h": 43.2,
                "pinX": "right",
                "pinY": "stretch",
                "text": "{rarity_code}",
                "font": "OswaldRegular",
                "size": 10,
                "overflow": "fit",
                "align": "center",
                "valign": "middle",
            },
            {
                "id": "date",
                "type": "text",
                "x": 56.7,
                "y": 21.6,
                "w": 132.3,
                "h": 14.4,
                "pinX": "stretch",
                "pinY": "middle",
                "text": "{released:dd.MM.yyyy} {code}",
                "font": "JetBrainsMonoRegular",
                "size": 7,
                "align": "right",
                "valign": "bottom",
                "avoid": False,
            },
            {
                "id": "hide",
                "type": "text",
                "x": 0,
                "y": 21.6,
                "w": 66.15,
                "h": 14.4,
                "pinX": "center",
                "pinY": "middle",
                "text": "{name}",
                "fallbacks": ["{code} {released:yyyy}"],
                "font": "SourceSans3Bold",
                "size": 8,
                "overflow": "hide",
            },
            {
                "id": "icon",
                "type": "icon",
                "x": 160.65,
                "y": 0,
                "w": 28.35,
                "h": 28.8,
                "pinX": "right",
                "pinY": "top",
                "source": "set_symbol",
                "align": "center",
                "valign": "middle",
            },
        ],
    }
)


def _op_json(op: TextOp | IconOp) -> dict:
    if isinstance(op, TextOp):
        return {
            "kind": "text",
            "blockId": op.block_id,
            "font": op.font,
            "size": _round(op.size),
            "text": op.text,
            "x": _round(op.x),
            "baseline": _round(op.baseline),
        }
    return {
        "kind": "icon",
        "blockId": op.block_id,
        "source": op.source,
        "x": _round(op.x),
        "y": _round(op.y),
        "w": _round(op.w),
        "h": _round(op.h),
        "scale": _round(op.scale),
    }


def planner_cases() -> list[dict]:
    cases: list[dict] = []
    copy = classic_layout(_templates()["avery5160"], rarity_symbols=False)
    labels = [
        (
            template_id,
            template["label_width"],
            template["label_height"],
            (template["label_margin_x"], template["label_margin_y"]),
            [
                ("classic", classic_layout(template, rarity_symbols=False)),
                ("classic-copy", copy),
                ("features", _FEATURE_LAYOUT),
            ],
        )
        for template_id, template in _templates().items()
    ]
    # Shorter than the label the layouts were drawn on, so boxes are cut to it.
    layouts = [("classic-copy", copy), ("features", _FEATURE_LAYOUT)]
    labels.append(("short", 180.0, 36.5, (7.2, 7.2), layouts))
    for template_id, width, height, margins, layouts in labels:
        for layout_name, layout in layouts:
            for item_name, values in _ITEMS.items():
                icons = _icons(item_name)
                ops = plan_label(layout, width, height, values, icons, margins)
                cases.append(
                    {
                        "name": f"{template_id}/{layout_name}/{item_name}",
                        "layout": layout.model_dump(mode="json"),
                        "width": width,
                        "height": height,
                        "margins": list(margins),
                        "values": values,
                        "iconSizes": {k: list(v) for k, v in icons.items()},
                        "ops": [_op_json(op) for op in ops],
                    }
                )
    return cases


def write(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for name, data in (
        ("font-metrics.json", font_metrics_table()),
        ("classic-layouts.json", classic_layouts()),
        ("planner-cases.json", planner_cases()),
        ("label-fields.json", label_field_data()),
        ("layout-schema.json", layout_schema()),
    ):
        (directory / name).write_text(json.dumps(data, indent=1, sort_keys=True) + "\n")


if __name__ == "__main__":
    write(Path(sys.argv[1]))
