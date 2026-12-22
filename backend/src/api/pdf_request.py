"""Turn a validated ``/generate-pdf`` request into what PDFGenerator renders."""

from src.services.scryfall_client import ScryfallClient


def build_label_items(
    scryfall_client: ScryfallClient,
    view_mode: str,
    set_ids: list[str] | None,
    card_type_ids: list[str] | None,
    placeholder_count: int,
    letters: list[str] | None = None,
    divider_types: list[tuple[str, str]] | None = None,
    rarities: list[str] | None = None,
    set_names: dict[str, str] | None = None,
) -> list[dict]:
    """Build the ordered list of label entries to render.

    Leading placeholders shift the first printed label; the remainder are the
    resolved card-type or set entries. In the "sets" view, rarities, divider
    letters and divider types expand each set into the set x rarity x letter x
    type cross-product, ordered set-major, then rarity, then letter, then type.
    Rarity comes first because collections are usually split by rarity before
    anything else (rares and mythics in a binder, the bulk in a box).
    ``set_names`` gives sets the name to print as ``short_name``.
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
        short_name = (set_names or {}).get(set_id)
        if short_name:
            # A new dict: the cached set must keep no user's name.
            set_dict = {**set_dict, "short_name": short_name}
        if not letters and not divider_types and not rarities:
            items.append(set_dict)
            continue
        # One label per rarity x letter x divider type; build a new dict per
        # label so the cached set is never mutated. An empty axis contributes a
        # single pass, so any mix of axes falls out of the same loops.
        for rarity in rarities or [None]:
            for letter in letters or [None]:
                for color, card_type in divider_types or [(None, None)]:
                    item = {**set_dict}
                    if rarity:
                        item["rarity"] = rarity
                    if letter:
                        item["letter"] = letter
                    if card_type:
                        item["divider_color"] = color
                        item["divider_type"] = card_type
                    items.append(item)
    return items
