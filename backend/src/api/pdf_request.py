"""Turn a validated ``/generate-pdf`` request into what PDFGenerator renders."""

from pathlib import Path

from src.config import TEMPLATE_PDF_FILES, logger
from src.services.scryfall_client import ScryfallClient


def build_label_items(
    scryfall_client: ScryfallClient,
    view_mode: str,
    set_ids: list[str] | None,
    card_type_ids: list[str] | None,
    placeholder_count: int,
    letters: list[str] | None = None,
    divider_types: list[tuple[str, str]] | None = None,
) -> list[dict]:
    """Build the ordered list of label entries to render.

    Leading placeholders shift the first printed label; the remainder are the
    resolved card-type or set entries. In the "sets" view, divider letters and
    divider types expand each set into the set x letter x type cross-product,
    ordered set-major then letter then type.
    """
    items: list[dict] = [{"__placeholder__": True} for _ in range(placeholder_count)]

    if view_mode == "types":
        # card_type_ids format: "color:type" (e.g. "White:Creature").
        for card_type_id in card_type_ids or []:
            if ":" in card_type_id:
                color, card_type = card_type_id.split(":", 1)
                items.append(
                    {
                        "color": color,
                        "type": card_type,
                        "name": card_type,
                        "id": card_type_id,
                    }
                )
        return items

    # Sets (default): resolve each requested ID against the non-digital sets.
    all_sets = scryfall_client.fetch_sets()
    filtered = scryfall_client.filter_non_digital(all_sets)
    sets_by_id: dict[str, dict] = {s["id"]: s for s in filtered if isinstance(s.get("id"), str)}
    for set_id in set_ids or []:
        if set_id not in sets_by_id:
            continue
        set_dict = sets_by_id[set_id]
        if not letters and not divider_types:
            items.append(set_dict)
            continue
        # One label per letter x divider type; build a new dict per label so the
        # cached set is never mutated. An empty axis contributes a single pass,
        # so letters-only and types-only both fall out of the same loop.
        for letter in letters or [None]:
            for color, card_type in divider_types or [(None, None)]:
                item = {**set_dict}
                if letter:
                    item["letter"] = letter
                if card_type:
                    item["divider_color"] = color
                    item["divider_type"] = card_type
                items.append(item)
    return items


def resolve_template_path(use_template: bool, label_template: str) -> str | None:
    """Return the overlay PDF path for debug mode, or ``None`` if unavailable."""
    if not use_template:
        return None
    template_pdf_filename = TEMPLATE_PDF_FILES.get(label_template)
    if not template_pdf_filename:
        logger.warning(
            f"No template PDF mapping found for template '{label_template}', "
            "generating without template overlay"
        )
        return None
    template_file = Path(template_pdf_filename)
    if not template_file.exists():
        logger.warning(
            f"Template PDF not found: {template_file} "
            f"for template '{label_template}', generating without template"
        )
        return None
    logger.info(f"Using template PDF '{template_pdf_filename}' for template '{label_template}'")
    return str(template_file)
