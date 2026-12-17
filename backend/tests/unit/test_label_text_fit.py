import pytest

from src.label_layouts.fonts import font_metrics, string_width
from src.label_layouts.text_fit import fit_text, truncate, wrap_lines
from src.services.helpers import fit_text_to_width

pytestmark = pytest.mark.unit
FONT = "SourceSansProRegular"


def _width(text: str, size: float = 10) -> float:
    return string_width(text, FONT, size)


class TestTruncate:
    @pytest.mark.parametrize("max_width", [0, 5, 20, 40, 1000])
    def test_matches_the_legacy_truncation(self, max_width):
        from reportlab.pdfgen.canvas import Canvas

        text = "Secrets of Strixhaven"
        legacy = fit_text_to_width(text, FONT, 10, max_width, Canvas("unused.pdf"))
        assert truncate(text, FONT, 10, max_width) == legacy


class TestWrapLines:
    def test_greedy(self):
        width = _width("Secrets of") + 0.01
        assert wrap_lines("Secrets of Strixhaven", FONT, 10, width) == ["Secrets of", "Strixhaven"]

    def test_long_word_gets_its_own_line(self):
        assert wrap_lines("a Strixhaven b", FONT, 10, _width("a b")) == ["a", "Strixhaven", "b"]


class TestFitText:
    def test_first_candidate_that_fits(self):
        candidates = ["DSK - September 2024", "DSK - Sep 2024", "DSK - 2024"]
        fitted = fit_text(candidates, FONT, 10, 4, "truncate", 1.2, _width("DSK - Sep 2024"), 20)
        assert fitted.lines == ("DSK - Sep 2024",) and fitted.size == 10

    def test_truncate_takes_the_last_candidate(self):
        fitted = fit_text(["long text here", "short one"], FONT, 10, 4, "truncate", 1.2, 20, 20)
        assert fitted.lines == (truncate("short one", FONT, 10, 20),)

    def test_shrink_tries_every_candidate_per_size(self):
        target = _width("abcdef", 9)
        fitted = fit_text(["abcdefgh", "abcdef"], FONT, 10, 4, "shrink", 1.2, target, 20)
        assert fitted == fitted.__class__(("abcdef",), 9.0)

    def test_shrink_truncates_at_min_size(self):
        fitted = fit_text(["a very long line of text"], FONT, 10, 8, "shrink", 1.2, 20, 20)
        assert fitted.size == 8
        assert fitted.lines[0].endswith("...")

    def test_fit_grows_to_the_box_height(self):
        metrics = font_metrics(FONT)
        height = 30
        fitted = fit_text(["A"], FONT, 10, 4, "fit", 1.2, 1000, height)
        line = (metrics.ascent - metrics.descent) * fitted.size
        assert line <= height
        assert (metrics.ascent - metrics.descent) * (fitted.size + 0.5) > height

    def test_fit_is_capped_at_72(self):
        assert fit_text(["A"], FONT, 10, 4, "fit", 1.2, 10_000, 10_000).size == 72

    def test_wrap_fits_lines_in_the_height(self):
        width = max(_width("Secrets of"), _width("Strixhaven")) + 0.01
        fitted = fit_text(["Secrets of Strixhaven"], FONT, 10, 4, "wrap", 1.2, width, 100)
        assert fitted.lines == ("Secrets of", "Strixhaven")

    def test_wrap_drops_lines_that_dont_fit_and_marks_the_cut(self):
        width = _width("Secrets of") + 0.01
        metrics = font_metrics(FONT)
        one_line = (metrics.ascent - metrics.descent) * 10
        fitted = fit_text(["Secrets of Strixhaven"], FONT, 10, 4, "wrap", 1.2, width, one_line)
        assert len(fitted.lines) == 1
        assert fitted.lines[0].endswith("...")
        assert _width(fitted.lines[0]) <= width
