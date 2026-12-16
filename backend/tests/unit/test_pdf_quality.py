"""Unit tests for PDF output quality validation."""

from unittest.mock import patch

import pytest
from pypdf import PdfReader

from src.services.pdf_generator import PDFGenerator


def _render(sets: list[dict]) -> PdfReader:
    with patch("src.services.pdf_generator.get_symbol_file", return_value=None):
        return PdfReader(PDFGenerator(sets).generate())


def _sets(count: int) -> list[dict]:
    return [
        {"id": f"test-{i}", "name": f"Set {i}", "code": f"S{i}", "released_at": "2023-01-01"}
        for i in range(count)
    ]


class TestPDFQuality:
    """Tests for PDF output quality validation."""

    def test_pdf_has_valid_structure(self, sample_set_data):
        """Test that generated PDF has valid structure."""
        generator = PDFGenerator(sample_set_data)

        with patch("src.services.pdf_generator.get_symbol_file", return_value=None):
            result = generator.generate()

        pdf_content = result.read()
        # Check PDF header
        assert pdf_content.startswith(b"%PDF")
        # Check PDF footer
        assert b"%%EOF" in pdf_content

    def test_pdf_contains_set_names(self, sample_set_data):
        """Every set's name and its code line are printed."""
        text = _render(sample_set_data).pages[0].extract_text()
        for set_data in sample_set_data:
            assert set_data["name"] in text
            assert f"{set_data['code']} - " in text

    def test_pdf_has_reasonable_size(self, sample_set_data):
        """Test that PDF has reasonable file size."""
        generator = PDFGenerator(sample_set_data)

        with patch("src.services.pdf_generator.get_symbol_file", return_value=None):
            result = generator.generate()

        pdf_content = result.read()
        # PDF should be at least a few KB for valid content
        assert len(pdf_content) > 1000
        # PDF shouldn't be unreasonably large for a few sets
        assert len(pdf_content) < 10 * 1024 * 1024  # Less than 10MB

    @pytest.mark.parametrize(("labels", "pages"), [(1, 1), (30, 1), (31, 2), (35, 2)])
    def test_page_count_follows_labels_per_page(self, labels, pages):
        """Avery 5160 holds 30 labels; the 31st starts a second page."""
        assert len(_render(_sets(labels)).pages) == pages

    def test_pdf_handles_special_characters(self):
        """Characters that need escaping in PDF/XML are printed as is."""
        sets = [
            {"id": "test-1", "name": "Set & Name", "code": "S1", "released_at": "2023-01-01"},
            {"id": "test-2", "name": "Set <Name>", "code": "S2", "released_at": "2023-01-01"},
        ]
        text = _render(sets).pages[0].extract_text()
        assert "Set & Name" in text
        assert "Set <Name>" in text
