"""Validation of the ``custom_template`` form field: every bad input is a 400."""

import json

import pytest
from fastapi import HTTPException

from src.api.form_parsing import parse_custom_template

VALID = {
    "page_width": 612,
    "page_height": 792,
    "labels_per_row": 3,
    "label_rows": 10,
    "label_width": 189,
    "label_height": 72,
    "left_margin": 13.5,
    "top_margin": 36,
    "horizontal_gap": 9,
    "vertical_gap": 0,
}


def parse(**overrides: object) -> dict[str, float]:
    return parse_custom_template(json.dumps({**VALID, **overrides}))


def rejects(raw: str) -> str:
    with pytest.raises(HTTPException) as exc:
        parse_custom_template(raw)
    assert exc.value.status_code == 400
    return str(exc.value.detail)


def test_valid_template_parses_with_default_label_padding():
    config = parse()
    assert config["labels_per_row"] == 3.0
    assert config["label_margin_x"] == 7.2


@pytest.mark.parametrize("raw", ["1", "null", "[]", '"text"'])
def test_non_object_json_is_rejected(raw):
    assert "JSON object" in rejects(raw)


@pytest.mark.parametrize("value", ["NaN", "Infinity", "-Infinity"])
def test_non_finite_numbers_are_rejected(value):
    raw = json.dumps(VALID).replace('"label_width": 189', f'"label_width": {value}')
    assert "finite" in rejects(raw)


@pytest.mark.parametrize("value", [True, "189", None, [189]])
def test_non_numeric_values_are_rejected(value):
    assert "numeric" in rejects(json.dumps({**VALID, "label_width": value}))


def test_a_fractional_grid_is_rejected():
    assert "whole number" in rejects(json.dumps({**VALID, "labels_per_row": 2.5}))


def test_a_whole_number_float_grid_is_fine():
    assert parse(labels_per_row=3.0)["labels_per_row"] == 3.0


@pytest.mark.parametrize("field", ["left_margin", "top_margin", "horizontal_gap", "vertical_gap"])
def test_margins_and_gaps_may_be_zero(field):
    assert parse(**{field: 0})[field] == 0.0


@pytest.mark.parametrize("field", ["left_margin", "horizontal_gap"])
def test_margins_and_gaps_may_not_be_negative(field):
    assert "zero or positive" in rejects(json.dumps({**VALID, field: -1}))


@pytest.mark.parametrize("field", ["label_width", "page_height", "labels_per_row"])
def test_sizes_and_grid_must_be_positive(field):
    assert "must be positive" in rejects(json.dumps({**VALID, field: 0}))


def test_optional_label_padding_is_validated_too():
    assert "must be positive" in rejects(json.dumps({**VALID, "label_margin_x": 0}))
