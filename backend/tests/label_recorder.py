"""Record what a PDFGenerator draws on each label: its strings and its icons.

Strings come from ``canvas.drawString``. Icons are recorded where they are
painted — ``PDFGenerator._draw_svg_at_origin`` (inline) or ``canvas.doForm``
(a form XObject) — from the canvas transform at that moment, so the record is
the same whichever way an icon is written. Painting inside a form definition
(``beginForm`` … ``endForm``) is not a placement and is skipped.

Positions are relative to the label's bottom-left corner, in PDF points.
"""

from typing import Any
from unittest.mock import patch

from src.services.pdf_generator import PDFGenerator


def _label_origin(generator: PDFGenerator, index: int) -> tuple[float, float]:
    t = generator.template
    row = index // int(t["labels_per_row"])
    col = index % int(t["labels_per_row"])
    x = t["left_margin"] + col * (t["label_width"] + t["horizontal_gap"])
    top = t["page_height"] - t["top_margin"] - row * (t["label_height"] + t["vertical_gap"])
    return x, top - t["label_height"]


def record_labels(generator: PDFGenerator, icon_names: dict[str, str]) -> list[list[dict]]:
    """Generate the PDF and return the items drawn on each label, in label order.

    Args:
        generator: A generator over items that fit on one page.
        icon_names: SVG path -> short name to record icons by (paths are temp files).
    """
    canvas = generator.canvas
    labels: list[list[dict]] = []
    font: dict[str, Any] = {}
    in_form = False
    original_draw_label = generator._draw_label
    original_draw_string = canvas.drawString
    original_set_font = canvas.setFont
    original_begin_form = canvas.beginForm
    original_end_form = canvas.endForm
    original_do_form = canvas.doForm
    original_at_origin = generator._draw_svg_at_origin
    form_icons: dict[str, str] = {}
    current_icon: dict[str, str] = {}

    def draw_label(item: dict) -> None:
        labels.append([])
        original_draw_label(item)

    def origin() -> tuple[float, float]:
        return _label_origin(generator, generator.current_label)

    def set_font(name: str, size: float, *args: Any, **kwargs: Any) -> None:
        font.update(name=name, size=size)
        original_set_font(name, size, *args, **kwargs)

    def draw_string(x: float, y: float, text: str, *args: Any, **kwargs: Any) -> None:
        ox, oy = origin()
        labels[-1].append(
            {
                "kind": "text",
                "text": text,
                "font": font["name"],
                "size": round(float(font["size"]), 4),
                "x": round(x - ox, 4),
                "y": round(y - oy, 4),
            }
        )
        original_draw_string(x, y, text, *args, **kwargs)

    def record_icon(name: str) -> None:
        a, _, _, _, e, f = canvas._currentMatrix  # type: ignore[attr-defined]
        ox, oy = origin()
        labels[-1].append(
            {
                "kind": "icon",
                "icon": name,
                "x": round(e - ox, 4),
                "y": round(f - oy, 4),
                "scale": round(a, 6),
            }
        )

    def begin_form(name: str, *args: Any, **kwargs: Any) -> None:
        nonlocal in_form
        in_form = True
        form_icons[name] = current_icon["name"]
        original_begin_form(name, *args, **kwargs)

    def end_form(*args: Any, **kwargs: Any) -> None:
        nonlocal in_form
        original_end_form(*args, **kwargs)
        in_form = False

    def do_form(name: str) -> None:
        record_icon(form_icons[name])
        original_do_form(name)

    def at_origin(drawing: Any, box: Any) -> None:
        if not in_form:
            record_icon(current_icon["name"])
        original_at_origin(drawing, box)

    original_svg_form = generator._svg_form

    def svg_form(icon_key: str, drawing: Any, set_name: str) -> str | None:
        path, _, rarity = icon_key.partition("#")
        name = icon_names.get(path, path)
        current_icon["name"] = f"{name}#{rarity}" if rarity else name
        return original_svg_form(icon_key, drawing, set_name)

    with (
        patch.object(generator, "_draw_label", side_effect=draw_label),
        patch.object(canvas, "drawString", side_effect=draw_string),
        patch.object(canvas, "setFont", side_effect=set_font),
        patch.object(canvas, "beginForm", side_effect=begin_form),
        patch.object(canvas, "endForm", side_effect=end_form),
        patch.object(canvas, "doForm", side_effect=do_form),
        patch.object(generator, "_draw_svg_at_origin", side_effect=at_origin),
        patch.object(generator, "_svg_form", side_effect=svg_form),
    ):
        generator.generate()
    return labels
