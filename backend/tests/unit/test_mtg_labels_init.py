"""Unit tests for mtg_labels package __init__.py."""

import tomllib
from pathlib import Path


def test_package_version():
    """The package version is the one in pyproject.toml (release-please bumps it there)."""
    from src.mtg_labels import __version__

    pyproject = Path(__file__).resolve().parents[2] / "pyproject.toml"
    with pyproject.open("rb") as f:
        assert __version__ == tomllib.load(f)["project"]["version"]
