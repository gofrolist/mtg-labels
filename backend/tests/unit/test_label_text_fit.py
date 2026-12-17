import pytest

from src.label_layouts.fonts import font_metrics, string_width
from src.label_layouts.text_fit import fit_text, truncate, wrap_lines
from src.services.helpers import fit_text_to_width

pytestmark = pytest.mark.unit
FONT = "SourceSansProRegular"


def _width(text: str, size: float = 10) -> float:
    return string_width(text, FONT, size)


class TestTruncate:
    @pytest.mark.parametrize("max_width", [-1, 0, 5, 20, 40, 1000])
    @pytest.mark.parametrize("text", ["Secrets of Strixhaven", "", "W", "Æther… ™ Łódź"])
    def test_matches_the_legacy_truncation(self, text, max_width):
        from reportlab.pdfgen.canvas import Canvas

        legacy = fit_text_to_width(text, FONT, 10, max_width, Canvas("unused.pdf"))
        assert truncate(text, FONT, 10, max_width) == legacy

    def test_every_cut_matches_the_legacy_truncation(self):
        from reportlab.pdfgen.canvas import Canvas

        text = "The Extremely Long Fictional Set Name Of Testing"
        canvas = Canvas("unused.pdf")
        for tenth in range(0, 2600, 7):
            max_width = tenth / 10
            legacy = fit_text_to_width(text, FONT, 10, max_width, canvas)
            assert truncate(text, FONT, 10, max_width) == legacy, max_width

    def test_ellipsis_alone_may_be_wider_than_the_box(self):
        assert truncate("Strixhaven", FONT, 10, 1) == "..."
        assert _width("...") > 1


class TestWrapLines:
    def test_greedy(self):
        width = _width("Secrets of") + 0.01
        assert wrap_lines("Secrets of Strixhaven", FONT, 10, width) == ["Secrets of", "Strixhaven"]

    def test_long_word_gets_its_own_line(self):
        assert wrap_lines("a Strixhaven b", FONT, 10, _width("a b")) == ["a", "Strixhaven", "b"]


class TestFitText:
    @pytest.mark.parametrize("overflow", ["shrink", "fit", "truncate", "wrap", "hide"])
    def test_widths_are_the_reportlab_widths_of_the_lines(self, overflow):
        fitted = fit_text(["Secrets of Strixhaven"], FONT, 10, 4, overflow, 1.2, 30, 30)
        assert fitted.widths == tuple(
            string_width(line, FONT, fitted.size) for line in fitted.lines
        )

    def test_hide_prints_the_first_candidate_that_fits(self):
        width = _width("DSK - 2024")
        fitted = fit_text(
            ["DSK - September 2024", "DSK - 2024"], FONT, 10, 4, "hide", 1.2, width, 20
        )
        assert (fitted.lines, fitted.size) == (("DSK - 2024",), 10)

    def test_hide_prints_nothing_when_no_candidate_fits(self):
        fitted = fit_text(["DSK - September 2024", "DSK"], FONT, 10, 4, "hide", 1.2, 5, 20)
        assert (fitted.lines, fitted.widths) == ((), ())

    def test_fit_too_short_for_one_line_takes_the_first_that_fits_the_width_at_min_size(self):
        width = _width("DSK - 2024", 6)
        candidates = ["DSK - September 2024", "DSK - 2024", "DSK"]
        fitted = fit_text(candidates, FONT, 10, 6, "fit", 1.2, width, 1)
        assert (fitted.lines, fitted.size) == (("DSK - 2024",), 6)

    def test_fit_too_short_and_too_narrow_truncates_the_last_at_min_size(self):
        fitted = fit_text(["DSK - September 2024", "DSK - 2024"], FONT, 10, 6, "fit", 1.2, 15, 1)
        assert fitted.lines == (truncate("DSK - 2024", FONT, 6, 15),) and fitted.size == 6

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
        assert (fitted.lines, fitted.size) == (("abcdef",), 9.0)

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
