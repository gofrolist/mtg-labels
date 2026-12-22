"""Integration tests for PDF generation endpoint."""

import json
import logging
from io import BytesIO
from unittest.mock import Mock, patch

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from src.api.rate_limit import RateLimiter
from src.api.routes import create_app
from src.label_layouts.model import MAX_LAYOUT_JSON_LENGTH

# These tests focus on PDF generation correctness, not rate limiting, and the
# module-level app is shared by 18+ tests all driving /generate-pdf from the
# same client IP. Use a permissive limiter so the rate-limit middleware does
# not turn these tests into rate-limit tests.
app = create_app(
    pdf_limiter=RateLimiter(max_requests=10_000, window_seconds=60),
    api_limiter=RateLimiter(max_requests=10_000, window_seconds=60),
)


@pytest.fixture
def client():
    """Create a test client for the FastAPI app."""
    return TestClient(app)


class TestGeneratePdfEndpoint:
    """Tests for POST /generate-pdf endpoint."""

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_success(self, mock_fetch, mock_pdf_gen, client, sample_set_data):
        """Test successful PDF generation."""
        mock_fetch.return_value = sample_set_data

        # Mock PDF generator - return BytesIO that can be iterated
        mock_generator_instance = Mock()
        mock_buffer = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_generator_instance.generate.return_value = mock_buffer
        mock_pdf_gen.return_value = mock_generator_instance

        response = client.post("/generate-pdf", data={"set_ids": ["test-set-1", "test-set-2"]})

        assert response.status_code == 200
        assert response.headers["content-type"] == "application/pdf"
        assert "attachment" in response.headers["content-disposition"]
        assert "mtg_labels.pdf" in response.headers["content-disposition"]

    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_no_valid_sets(self, mock_fetch, client, sample_set_data):
        """Test PDF generation with no valid sets."""
        mock_fetch.return_value = sample_set_data

        response = client.post("/generate-pdf", data={"set_ids": ["nonexistent-set"]})

        assert response.status_code == 400
        response_json = response.json()
        # Error handler returns nested structure: {"error": {"detail": ...}}
        assert "No valid sets selected" in response_json["error"]["detail"]

    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_empty_set_ids(self, mock_fetch, client):
        """Test PDF generation with empty set_ids."""
        mock_fetch.return_value = []

        response = client.post("/generate-pdf", data={"set_ids": []})

        # Should return 400 or handle gracefully
        assert response.status_code in [400, 422]

    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_api_error(self, mock_fetch, client):
        """Test PDF generation when API fails."""
        from fastapi import HTTPException

        mock_fetch.side_effect = HTTPException(status_code=500, detail="API Error")

        response = client.post("/generate-pdf", data={"set_ids": ["test-set-1"]})

        assert response.status_code == 500

    @patch("src.api.routes.PDFGenerator")
    def test_generate_pdf_types_view_success(self, mock_pdf_gen, client):
        """Test successful PDF generation for types view."""
        # Mock PDF generator - return BytesIO that can be iterated
        mock_generator_instance = Mock()
        mock_buffer = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_generator_instance.generate.return_value = mock_buffer
        mock_pdf_gen.return_value = mock_generator_instance

        response = client.post(
            "/generate-pdf",
            data={
                "card_type_ids": ["White:Creature", "Blue:Instant"],
                "view_mode": "types",
            },
        )

        assert response.status_code == 200
        assert response.headers["content-type"] == "application/pdf"
        assert "attachment" in response.headers["content-disposition"]
        # Verify PDFGenerator was called with correct data
        mock_pdf_gen.assert_called_once()
        call_args = mock_pdf_gen.call_args
        assert call_args[1]["view_mode"] == "types"
        # Check that card type data was passed
        items_data = call_args[0][0]
        assert len(items_data) >= 2  # At least 2 items (the selected types)
        # Find the actual type items (skip placeholders)
        type_items = [item for item in items_data if not item.get("__placeholder__")]
        assert len(type_items) == 2
        assert type_items[0]["type"] == "Creature"
        assert type_items[0]["color"] == "White"
        assert type_items[1]["type"] == "Instant"
        assert type_items[1]["color"] == "Blue"

    def test_generate_pdf_types_view_empty_card_type_ids(self, client):
        """Test PDF generation with empty card_type_ids for types view."""
        response = client.post(
            "/generate-pdf",
            data={"card_type_ids": [], "view_mode": "types"},
        )

        assert response.status_code == 400
        response_json = response.json()
        assert "Please select at least one card type" in response_json["error"]["detail"]

    @patch("src.api.routes.PDFGenerator")
    def test_generate_pdf_types_view_with_placeholders(self, mock_pdf_gen, client):
        """Test PDF generation for types view with placeholders."""
        mock_generator_instance = Mock()
        mock_buffer = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_generator_instance.generate.return_value = mock_buffer
        mock_pdf_gen.return_value = mock_generator_instance

        response = client.post(
            "/generate-pdf",
            data={
                "card_type_ids": ["White:Creature"],
                "view_mode": "types",
                "placeholders": "3",
            },
        )

        assert response.status_code == 200
        # Verify placeholders were added
        call_args = mock_pdf_gen.call_args
        items_data = call_args[0][0]
        # Should have 3 placeholders + 1 type item
        placeholder_count = sum(1 for item in items_data if item.get("__placeholder__"))
        assert placeholder_count == 3

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_sets_view_no_valid_sets(
        self, mock_fetch, mock_pdf_gen, client, sample_set_data
    ):
        """Test PDF generation with sets view when no valid sets are selected."""
        mock_fetch.return_value = sample_set_data

        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["nonexistent-set"], "view_mode": "sets"},
        )

        assert response.status_code == 400
        response_json = response.json()
        assert "No valid sets selected" in response_json["error"]["detail"]

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_sets_view_success(
        self, mock_fetch, mock_pdf_gen, client, sample_set_data
    ):
        """Test successful PDF generation for sets view."""
        mock_fetch.return_value = sample_set_data

        mock_generator_instance = Mock()
        mock_buffer = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_generator_instance.generate.return_value = mock_buffer
        mock_pdf_gen.return_value = mock_generator_instance

        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "view_mode": "sets"},
        )

        assert response.status_code == 200
        # Verify PDFGenerator was called with sets view
        call_args = mock_pdf_gen.call_args
        assert call_args[1]["view_mode"] == "sets"

    @patch("src.api.routes.PDFGenerator")
    def test_generate_pdf_invalid_template(self, mock_pdf_gen, client):
        """Test PDF generation with invalid template name."""
        mock_generator_instance = Mock()
        mock_buffer = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_generator_instance.generate.return_value = mock_buffer
        mock_pdf_gen.return_value = mock_generator_instance

        response = client.post(
            "/generate-pdf",
            data={
                "card_type_ids": ["White:Creature"],
                "view_mode": "types",
                "template": "invalid_template_name",
            },
        )

        # Should still succeed, using default template
        assert response.status_code == 200

    @patch("src.api.routes.PDFGenerator")
    def test_generate_pdf_with_custom_template(self, mock_pdf_gen, client):
        """Test PDF generation with custom_template JSON field."""
        mock_generator_instance = Mock()
        mock_buffer = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_generator_instance.generate.return_value = mock_buffer
        mock_pdf_gen.return_value = mock_generator_instance

        custom_template = json.dumps(
            {
                "page_width": 612,
                "page_height": 792,
                "labels_per_row": 2,
                "label_rows": 5,
                "label_width": 250,
                "label_height": 144,
                "left_margin": 31,
                "top_margin": 36,
                "horizontal_gap": 10,
                "vertical_gap": 0,
            }
        )

        response = client.post(
            "/generate-pdf",
            data={
                "card_type_ids": ["White:Creature"],
                "view_mode": "types",
                "custom_template": custom_template,
            },
        )

        assert response.status_code == 200
        # Verify PDFGenerator was called with template_config
        call_args = mock_pdf_gen.call_args
        assert call_args[1]["template_config"] is not None
        assert call_args[1]["template_config"]["page_width"] == 612
        assert call_args[1]["template_config"]["labels_per_row"] == 2

    def test_generate_pdf_with_invalid_custom_template_json(self, client):
        """Test PDF generation with invalid custom_template JSON."""
        response = client.post(
            "/generate-pdf",
            data={
                "card_type_ids": ["White:Creature"],
                "view_mode": "types",
                "custom_template": "not-valid-json",
            },
        )

        assert response.status_code == 400
        response_json = response.json()
        assert "Invalid JSON" in response_json["error"]["detail"]

    def test_generate_pdf_with_missing_custom_template_fields(self, client):
        """Test PDF generation with missing required fields in custom_template."""
        response = client.post(
            "/generate-pdf",
            data={
                "card_type_ids": ["White:Creature"],
                "view_mode": "types",
                "custom_template": json.dumps({"page_width": 612}),
            },
        )

        assert response.status_code == 400
        response_json = response.json()
        assert "missing fields" in response_json["error"]["detail"]

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_accepts_previously_excluded_set(self, mock_fetch, mock_pdf_gen, client):
        """A set that the old filter excluded (e.g., promo type) can now be printed."""
        mock_fetch.return_value = [
            {
                "id": "promo-1",
                "name": "Promo One",
                "code": "promo1",
                "set_type": "promo",
                "card_count": 100,
                "released_at": "2024-01-01",
                "icon_svg_uri": "https://example.com/p.svg",
                "digital": False,
            },
        ]
        mock_generator_instance = Mock()
        mock_generator_instance.generate.return_value = BytesIO(b"%PDF-1.4 fake")
        mock_pdf_gen.return_value = mock_generator_instance

        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["promo-1"], "view_mode": "sets"},
        )

        assert response.status_code == 200
        # PDFGenerator was invoked with the promo set in the items list.
        items = mock_pdf_gen.call_args.args[0]
        assert any(item.get("id") == "promo-1" for item in items)

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_with_letters_expands_items(
        self, mock_fetch, mock_pdf_gen, client, sample_set_data
    ):
        """letters form field expands each set into one item per letter."""
        mock_fetch.return_value = sample_set_data

        mock_instance = Mock()
        mock_instance.generate.return_value = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_pdf_gen.return_value = mock_instance

        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "letters": "A,B,C"},
        )

        assert response.status_code == 200
        # First positional arg to PDFGenerator(...) is the list of label items.
        passed_items = mock_pdf_gen.call_args.args[0]
        assert [item["letter"] for item in passed_items] == ["A", "B", "C"]

    def test_generate_pdf_invalid_letters_returns_400(self, client):
        """Non-letter tokens are rejected before any work happens."""
        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "letters": "1,2"},
        )
        assert response.status_code == 400

    def test_generate_pdf_letters_cross_product_capped(self, client):
        """The set x letter expansion is capped at MAX_INPUT_ITEMS (default 500)."""
        # 26 set IDs x 26 letters = 676 label items > 500 -> rejected before work.
        set_ids = [f"id-{i}" for i in range(26)]
        all_letters = ",".join(chr(c) for c in range(ord("A"), ord("Z") + 1))
        response = client.post(
            "/generate-pdf",
            data={"set_ids": set_ids, "letters": all_letters},
        )
        assert response.status_code == 400
        assert "Too many label items" in response.text

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_with_divider_types_expands_items(
        self, mock_fetch, mock_pdf_gen, client, sample_set_data
    ):
        """divider_types expands each set into one item per color/type."""
        mock_fetch.return_value = sample_set_data

        mock_instance = Mock()
        mock_instance.generate.return_value = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_pdf_gen.return_value = mock_instance

        response = client.post(
            "/generate-pdf",
            data={
                "set_ids": ["test-set-1"],
                "divider_types": "White:Creature,Blue:Instant",
            },
        )

        assert response.status_code == 200
        passed_items = mock_pdf_gen.call_args.args[0]
        assert [(i["divider_color"], i["divider_type"]) for i in passed_items] == [
            ("White", "Creature"),
            ("Blue", "Instant"),
        ]

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_crosses_letters_and_divider_types(
        self, mock_fetch, mock_pdf_gen, client, sample_set_data
    ):
        """Both divider axes together produce the letter x type cross-product."""
        mock_fetch.return_value = sample_set_data

        mock_instance = Mock()
        mock_instance.generate.return_value = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_pdf_gen.return_value = mock_instance

        response = client.post(
            "/generate-pdf",
            data={
                "set_ids": ["test-set-1"],
                "letters": "A,B",
                "divider_types": "White:Creature",
            },
        )

        assert response.status_code == 200
        passed_items = mock_pdf_gen.call_args.args[0]
        assert [(i["letter"], i["divider_type"]) for i in passed_items] == [
            ("A", "Creature"),
            ("B", "Creature"),
        ]

    def test_generate_pdf_invalid_divider_types_returns_400(self, client):
        """A token without a 'Color:Type' separator is rejected."""
        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "divider_types": "Creature"},
        )
        assert response.status_code == 400

    def test_generate_pdf_divider_cross_product_capped(self, client):
        """The set x letter x type expansion is capped at MAX_INPUT_ITEMS."""
        # 10 sets x 26 letters x 3 types = 780 label items > 500 -> rejected.
        set_ids = [f"id-{i}" for i in range(10)]
        all_letters = ",".join(chr(c) for c in range(ord("A"), ord("Z") + 1))
        response = client.post(
            "/generate-pdf",
            data={
                "set_ids": set_ids,
                "letters": all_letters,
                "divider_types": "White:Creature,Blue:Instant,Red:Sorcery",
            },
        )
        assert response.status_code == 400
        assert "Too many label items" in response.text

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_generate_pdf_with_rarities_expands_items(
        self, mock_fetch, mock_pdf_gen, client, sample_set_data
    ):
        """rarities expands each set into one item per rarity, in print order."""
        mock_fetch.return_value = sample_set_data

        mock_instance = Mock()
        mock_instance.generate.return_value = BytesIO(b"%PDF-1.4 fake pdf content")
        mock_pdf_gen.return_value = mock_instance

        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "rarities": "mythic,common", "letters": "A"},
        )

        assert response.status_code == 200
        passed_items = mock_pdf_gen.call_args.args[0]
        assert [(i["rarity"], i["letter"]) for i in passed_items] == [
            ("common", "A"),
            ("mythic", "A"),
        ]

    def test_generate_pdf_invalid_rarities_returns_400(self, client):
        """A rarity outside common/uncommon/rare/mythic is rejected."""
        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "rarities": "legendary"},
        )
        assert response.status_code == 400

    def test_generate_pdf_rarity_cross_product_capped(self, client):
        """Rarities count toward the MAX_INPUT_ITEMS cap like the other axes."""
        # 5 sets x 26 letters x 4 rarities = 520 label items > 500 -> rejected,
        # though 5 x 26 = 130 alone is fine.
        set_ids = [f"id-{i}" for i in range(5)]
        all_letters = ",".join(chr(c) for c in range(ord("A"), ord("Z") + 1))
        response = client.post(
            "/generate-pdf",
            data={
                "set_ids": set_ids,
                "letters": all_letters,
                "rarities": "common,uncommon,rare,mythic",
            },
        )
        assert response.status_code == 400
        assert "Too many label items" in response.text


class TestGeneratePdfCropMarks:
    """The crop_marks form field reaches PDFGenerator."""

    @staticmethod
    def _post(client, extra: dict) -> Mock:
        with patch("src.api.routes.PDFGenerator") as mock_pdf_gen:
            mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4 fake")
            response = client.post(
                "/generate-pdf",
                data={"card_type_ids": ["White:Creature"], "view_mode": "types", **extra},
            )
        assert response.status_code == 200
        return mock_pdf_gen

    def test_crop_marks_on(self, client):
        mock_pdf_gen = self._post(client, {"crop_marks": "true"})
        assert mock_pdf_gen.call_args.kwargs["crop_marks"] is True

    def test_crop_marks_off_by_default(self, client):
        mock_pdf_gen = self._post(client, {})
        assert mock_pdf_gen.call_args.kwargs["crop_marks"] is False

    def test_crop_marks_rejects_a_non_boolean(self, client):
        response = client.post(
            "/generate-pdf",
            data={"card_type_ids": ["White:Creature"], "view_mode": "types", "crop_marks": "maybe"},
        )
        assert response.status_code == 422


_LAYOUT = (
    '{"version":2,"id":"mine","name":"Mine","width":189,"height":72,"marginX":7.2,"marginY":8,'
    '"blocks":[{"id":"c",'
    '"type":"text","x":0,"y":0,"w":189,"h":36,"text":"{code}","font":"InterRegular","size":12}]}'
)


class TestGeneratePdfLabelLayout:
    @pytest.fixture(autouse=True)
    def _sets(self, sample_set_data):
        with patch("src.api.routes.scryfall_client.fetch_sets", return_value=sample_set_data):
            yield

    @patch("src.api.routes.PDFGenerator")
    def test_layout_is_passed_to_the_generator(self, mock_pdf_gen, client):
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4")
        response = client.post(
            "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": _LAYOUT}
        )
        assert response.status_code == 200
        layout = mock_pdf_gen.call_args.kwargs["label_layout"]
        assert layout.id == "mine" and layout.blocks[0].font == "InterRegular"

    @patch("src.api.routes.PDFGenerator")
    def test_no_layout_means_classic(self, mock_pdf_gen, client):
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4")
        response = client.post("/generate-pdf", data={"set_ids": ["test-set-1"]})
        assert response.status_code == 200
        assert mock_pdf_gen.call_args.kwargs["label_layout"] is None

    def test_real_pdf_with_a_layout(self, client):
        with patch("src.services.pdf_generator.get_symbol_file", return_value=None):
            response = client.post(
                "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": _LAYOUT}
            )
        assert response.status_code == 200
        assert response.content.startswith(b"%PDF")

    @pytest.mark.parametrize(
        "raw, fragment",
        [
            ("{", "Invalid label layout"),
            (_LAYOUT.replace('"InterRegular"', '"Nope"'), "Unknown font Nope"),
            (_LAYOUT.replace("{code}", "{nope}"), "Unknown field {nope}"),
        ],
    )
    def test_bad_layout_is_a_400(self, client, raw, fragment):
        response = client.post(
            "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": raw}
        )
        assert response.status_code == 400
        assert fragment in response.text

    @pytest.mark.parametrize(
        "raw, fragment",
        [
            (_LAYOUT + " " * MAX_LAYOUT_JSON_LENGTH, "Label layout too large"),
            ("   \n\t ", "Invalid label layout"),
        ],
    )
    def test_oversize_or_blank_layout_is_a_400(self, client, raw, fragment):
        response = client.post(
            "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": raw}
        )
        assert response.status_code == 400
        assert fragment in response.text

    @patch("src.api.routes.PDFGenerator")
    def test_empty_layout_means_classic(self, mock_pdf_gen, client):
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4")
        response = client.post(
            "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": ""}
        )
        assert response.status_code == 200
        assert mock_pdf_gen.call_args.kwargs["label_layout"] is None

    @patch("src.api.routes.PDFGenerator")
    def test_the_layouts_own_id_is_not_logged(self, mock_pdf_gen, client, caplog):
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4")
        layout = _LAYOUT.replace('"id":"mine"', '"id":"x\\nFAKE LOG LINE"')
        with caplog.at_level(logging.INFO):
            response = client.post(
                "/generate-pdf", data={"set_ids": ["test-set-1"], "label_layout": layout}
            )
        assert response.status_code == 200
        assert mock_pdf_gen.call_args.kwargs["label_layout"].id == "x\nFAKE LOG LINE"
        assert "FAKE LOG LINE" not in caplog.text
        assert "label layout: custom" in caplog.text


class TestGeneratePdfSetNames:
    """The set_names form field reaches the printed labels."""

    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_prints_the_sent_name(self, mock_fetch, client, sample_set_data):
        mock_fetch.return_value = sample_set_data
        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "set_names": '{"test-set-1": "My Name"}'},
        )
        assert response.status_code == 200
        assert "My Name" in PdfReader(BytesIO(response.content)).pages[0].extract_text()

    def test_rejects_invalid_names(self, client):
        response = client.post("/generate-pdf", data={"set_ids": ["a"], "set_names": "[]"})
        assert response.status_code == 400
        assert "set_names" in response.json()["error"]["detail"]

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_accepts_the_largest_request(self, mock_fetch, mock_pdf_gen, client):
        """Every label a renamed set, with the longest names and a large layout."""
        ids = [f"{i:036d}" for i in range(500)]
        mock_fetch.return_value = [{"id": i, "name": "Set", "code": "s"} for i in ids]
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4 fake")
        # Multipart, as the browser sends it.
        fields = [("set_ids", (None, i)) for i in ids]
        fields.append(("set_names", (None, json.dumps({i: "n" * 64 for i in ids}))))
        # Whitespace pads the layout to its limit without changing it.
        layout = _LAYOUT.ljust(MAX_LAYOUT_JSON_LENGTH)
        fields.append(("label_layout", (None, layout)))
        response = client.post("/generate-pdf", files=fields)
        assert response.status_code == 200, response.text
