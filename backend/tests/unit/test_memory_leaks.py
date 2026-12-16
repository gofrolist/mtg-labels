"""PDF generation doesn't keep memory per PDF."""

import gc
import tracemalloc
from unittest.mock import patch

import pytest

from src.services.pdf_generator import PDFGenerator

SETS = [
    {"id": f"test-{i}", "name": f"Set {i}", "code": f"S{i}", "released_at": "2023-01-01"}
    for i in range(30)
]


def _generate() -> None:
    with patch("src.services.pdf_generator.get_symbol_file", return_value=None):
        PDFGenerator(SETS).generate().read()


@pytest.mark.unit
def test_repeated_pdfs_do_not_grow_memory():
    # Warm up first: fonts, subsetting and module caches fill once and stay.
    for _ in range(3):
        _generate()
    gc.collect()

    tracemalloc.start()
    try:
        baseline = tracemalloc.get_traced_memory()[0]
        for _ in range(20):
            _generate()
        gc.collect()
        growth = tracemalloc.get_traced_memory()[0] - baseline
    finally:
        tracemalloc.stop()

    # Measured at ~11 KB over 20 PDFs. A leak of even 50 KB per PDF (the
    # buffer of a one-page PDF) would be 1 MB here; the VM has 256 MB.
    assert growth < 1024 * 1024, f"memory grew {growth / 1024:.0f} KB over 20 PDFs"
