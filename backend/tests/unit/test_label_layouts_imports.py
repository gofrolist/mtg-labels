"""label_layouts must not depend on the services package (no import cycle)."""

import subprocess
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[2]


def _run(code: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND_DIR,
        check=False,
        capture_output=True,
        text=True,
    )


@pytest.mark.unit
def test_label_layouts_does_not_load_services():
    result = _run(
        "import src.label_layouts.export, sys; "
        "assert not any(m.startswith('src.services') for m in sys.modules), "
        "sorted(m for m in sys.modules if m.startswith('src.services'))"
    )
    assert result.returncode == 0, result.stderr


@pytest.mark.unit
def test_pdf_generator_imports_alone():
    result = _run("import src.services.pdf_generator")
    assert result.returncode == 0, result.stderr
