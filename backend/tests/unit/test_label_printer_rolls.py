"""Label printer rolls: a page is one label, and its content stays where the printer can print."""

from io import BytesIO
from string import ascii_uppercase

import pytest
from pypdf import PdfReader
from reportlab.pdfbase.pdfmetrics import stringWidth

from src.config import LABEL_TEMPLATES
from src.label_layouts.classic import classic_layout
from src.label_layouts.planner import TextOp, plan_label
from src.services.pdf_generator import PDFGenerator

ROLLS = ["dymo-30252", "dymo-30334", "brother-dk1201", "roll-50x30"]
MM = 72 / 25.4
# What the printer can't reach, in points: (left and right, top and bottom) of the label as read.
UNPRINTABLE = {
    "dymo-30252": (14.9, 2.0),
    "dymo-30334": (2.0, 14.9),
    "brother-dk1201": (3 * MM, 1.5 * MM),
    "roll-50x30": (1 * MM, 0.0),  # a 48mm print head
}


@pytest.mark.parametrize("template_id", ROLLS)
def test_every_label_is_a_page_of_its_size(template_id):
    template = LABEL_TEMPLATES[template_id]
    sets = [{"id": f"s{i}", "name": f"Set {i}", "code": f"S{i}"} for i in range(3)]
    pdf = PDFGenerator(sets, template_name=template_id).generate()
    pages = PdfReader(BytesIO(pdf.getvalue())).pages
    assert [page.extract_text().split("\n")[0] for page in pages] == ["Set 0", "Set 1", "Set 2"]
    for page in pages:
        size = float(page.mediabox.width), float(page.mediabox.height)
        assert size == pytest.approx((template["label_width"], template["label_height"]), abs=0.01)


@pytest.mark.parametrize("rarity", [None, "Rare"])
@pytest.mark.parametrize("letter", ["", *ascii_uppercase])
@pytest.mark.parametrize("template_id", ROLLS)
def test_content_stays_where_the_printer_prints(template_id, letter, rarity):
    template = LABEL_TEMPLATES[template_id]
    width, height = template["label_width"], template["label_height"]
    edge_x, edge_y = UNPRINTABLE[template_id]
    values = {
        "short_name": "The Extremely Long Fictional Set Name",
        "code": "XLN",
        "released": "2017-09-29",
        "letter": letter,
        **({"rarity": rarity, "rarity_code": "R"} if rarity else {}),
    }
    ops = plan_label(classic_layout(template), width, height, values, {"set_symbol": (200, 100)})
    assert ops
    for op in ops:
        if isinstance(op, TextOp):
            left, right = op.x, op.x + stringWidth(op.text, op.font, op.size)
            top, bottom = op.baseline - 0.75 * op.size, op.baseline + 0.3 * op.size
        else:
            left, right, top, bottom = op.x, op.x + op.w, op.y, op.y + op.h
        assert left >= edge_x and right <= width - edge_x + 1e-6, op
        assert top >= edge_y and bottom <= height - edge_y, op
