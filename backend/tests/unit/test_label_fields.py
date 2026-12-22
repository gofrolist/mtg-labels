import pytest

from src.label_layouts.fields import (
    Token,
    format_date,
    label_fields,
    mana_color,
    parse_template,
    rarity_key,
    resolve_template,
)

pytestmark = pytest.mark.unit


class TestParseTemplate:
    def test_literal_and_tokens(self):
        assert parse_template("{code} - {released:MMM yyyy}") == [
            Token("code", None),
            " - ",
            Token("released", "MMM yyyy"),
        ]

    def test_literal_only(self):
        assert parse_template("Bulk") == ["Bulk"]

    @pytest.mark.parametrize(
        "text, message",
        [
            ("{nope}", "Unknown field {nope}"),
            ("{set_symbol}", "Unknown field {set_symbol}"),
            ("{code:yyyy}", "{code} takes no format"),
            ("{released:" + "y" * 21 + "}", "Date format too long"),
            ("open { brace", "Unmatched brace"),
            ("close } brace", "Unmatched brace"),
        ],
    )
    def test_rejects(self, text, message):
        with pytest.raises(ValueError, match=message.replace("{", r"\{").replace("}", r"\}")):
            parse_template(text)


class TestResolveTemplate:
    def test_fills_tokens(self):
        parts = parse_template("{code} - {released}")
        assert resolve_template(parts, {"code": "DSK", "released": "2024-09-27"}) == (
            "DSK - September 2024"
        )

    def test_all_tokens_empty_is_none(self):
        assert resolve_template(parse_template("{rarity} ({rarity_code})"), {}) is None

    def test_some_tokens_empty_keeps_literals(self):
        assert resolve_template(parse_template("{code} - {released}"), {"code": "DSK"}) == "DSK - "

    def test_literal_only_always_prints(self):
        assert resolve_template(parse_template("Bulk"), {}) == "Bulk"

    def test_limit_cuts_the_text(self):
        parts = parse_template("{name}" * 30)
        full = resolve_template(parts, {"name": "abcdefg"})
        assert resolve_template(parts, {"name": "abcdefg"}, 200) == full[:200]  # pyright: ignore[reportOptionalSubscript]
        assert resolve_template(parse_template("x{code}"), {"code": "D"}, 0) == ""

    def test_limit_still_sees_tokens_past_the_cut(self):
        parts = parse_template("ab{rarity}{code}")
        assert resolve_template(parts, {"code": "DSK"}, 1) == "a"
        assert resolve_template(parts, {}, 1) is None


class TestFormatDate:
    @pytest.mark.parametrize(
        "fmt, expected",
        [
            ("MMMM yyyy", "September 2024"),
            ("MMM yyyy", "Sep 2024"),
            ("yyyy", "2024"),
            ("yy", "24"),
            ("dd.MM.yyyy", "07.09.2024"),
            ("Released yyyy", "Released 2024"),
        ],
    )
    def test_formats(self, fmt, expected):
        assert format_date("2024-09-07", fmt) == expected

    def test_unparsable_date_is_returned_as_is(self):
        assert format_date("2024", "MMMM yyyy") == "2024"


class TestLabelFields:
    def test_set_label(self):
        item = {
            "name": "Duskmourn: House of Horror",
            "code": "dsk",
            "released_at": "2024-09-27",
            "set_type": "draft_innovation",
            "card_count": 286,
        }
        values = label_fields(item, "sets")
        assert values["name"] == "Duskmourn: House of Horror"
        assert values["short_name"] == "Duskmourn: House of Horror"
        assert values["code"] == "DSK"
        assert values["released"] == "2024-09-27"
        assert values["set_type"] == "Draft Innovation"
        assert values["card_count"] == "286"
        for empty in ("rarity", "rarity_code", "letter", "divider_color", "divider_type"):
            assert values[empty] == ""
        assert values["card_type"] == values["color"] == ""

    def test_sent_short_name_is_not_cut(self):
        long = "My very own and rather long name for this set"
        values = label_fields({"name": "Final Fantasy Commander", "short_name": long}, "sets")
        assert values["short_name"] == long
        assert values["name"] == "Final Fantasy Commander"

    def test_long_official_name_is_cut(self):
        values = label_fields({"name": "The Extremely Long Fictional Set Name"}, "sets")
        assert values["short_name"] == "The Extremely Long Fictional ..."

    def test_dividers(self):
        item = {
            "name": "Set",
            "code": "s",
            "rarity": "mythic",
            "letter": "Q",
            "divider_color": "White",
            "divider_type": "Creature",
        }
        values = label_fields(item, "sets")
        assert (values["rarity"], values["rarity_code"]) == ("Mythic", "M")
        assert values["letter"] == "Q"
        assert (values["divider_color"], values["divider_type"]) == ("White", "Creature")

    def test_unknown_rarity_is_empty(self):
        assert label_fields({"name": "Set", "rarity": "legendary"}, "sets")["rarity"] == ""

    def test_types_view(self):
        item = {"color": "White", "type": "Creature", "name": "Creature", "rarity": "rare"}
        values = label_fields(item, "types")
        assert (values["card_type"], values["color"]) == ("Creature", "White")
        assert values["name"] == values["short_name"] == values["code"] == values["rarity"] == ""

    def test_mana_color_and_rarity_key(self):
        divider = {"name": "S", "divider_color": "Red", "divider_type": "Sorcery", "rarity": "rare"}
        assert mana_color(divider, "sets") == "Red"
        assert rarity_key(divider, "sets") == "rare"
        card_type = {"color": "Green", "type": "Land", "rarity": "rare"}
        assert mana_color(card_type, "types") == "Green"
        assert rarity_key(card_type, "types") is None
        assert mana_color({"name": "S"}, "sets") is None
