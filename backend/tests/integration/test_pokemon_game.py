"""The app as a Pokémon deployment, run on a few made-up sets.

The game is chosen when ``src.config`` is imported, so the requests run in a
process of their own, with the network blocked: this game needs none.
"""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

pytestmark = pytest.mark.integration

_DATA = Path(__file__).resolve().parents[1] / "fixtures" / "pokemon-data"

_SCRIPT = """
import json, socket
from fastapi.testclient import TestClient

def blocked(*args, **kwargs):
    raise RuntimeError("the Pokémon app used the network")
socket.getaddrinfo = blocked

from src.api.routes import create_app
from src.config import GAME_DATA_DIR, RARITIES
from src.services.pdf_generator import PDFGenerator
from tests.label_recorder import record_labels

client = TestClient(create_app())

def pdf(**form):
    r = client.post("/generate-pdf", data=form)
    ok = r.status_code == 200
    return {
        "status": r.status_code,
        "body": r.content[:5].decode() if ok else r.json(),
        "file": r.headers.get("content-disposition"),
    }

def labels(*rarities):
    # What is printed on the newest set's label for each rarity.
    newest = client.get("/api/sets").json()[0]
    items = [{**newest, "rarity": r} if r else newest for r in rarities]
    names = {str(p): p.stem for p in GAME_DATA_DIR.glob("*/*.svg")}
    return record_labels(PDFGenerator(items, template_name="avery5160"), names)

print("RESULT" + json.dumps({
    "sets": client.get("/api/sets").json(),
    "types": client.get("/api/card-types").json(),
    "icons": client.get("/api/set-icons?v=2").json(),
    "root": client.get(
        "/", headers={"user-agent": "Mozilla"}, follow_redirects=False
    ).headers["location"],
    "sets_pdf": pdf(set_ids=["aa1", "bb1"]),
    "matrix_pdf": pdf(set_ids=["aa1"], rarities=",".join(RARITIES), letters="A,B"),
    "types_pdf": pdf(view_mode="types", card_type_ids=["White:Creature"]),
    "divider_pdf": pdf(set_ids=["aa1"], divider_types="White:Creature"),
    "plain": labels(None),
    "rarities": labels("common", "special-illustration-rare", "ultra-rare"),
}, default=str))
"""


@pytest.fixture(scope="module")
def pokemon() -> dict:
    env = {k: v for k, v in os.environ.items() if k not in ("APP_NAME", "SYMBOL_CACHE_DIR")}
    env |= {"GAME": "pokemon", "GAME_DATA_DIR": str(_DATA)}
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-c", _SCRIPT], env=env, capture_output=True, text=True, check=False
    )
    lines = [line for line in result.stdout.splitlines() if line.startswith("RESULT")]
    assert lines, result.stderr[-3000:]
    return json.loads(lines[0].removeprefix("RESULT"))


def _drawn(label: list[dict], kind: str) -> list[str]:
    return [op["text" if kind == "text" else "icon"] for op in label if op["kind"] == kind]


def test_lists_the_shipped_sets_newest_first(pokemon):
    assert [(s["id"], s["code"], s["set_type"]) for s in pokemon["sets"]] == [
        ("cc1", "GSF", "Scarlet & Violet"),
        ("bb1", "BB1", "XY"),
        ("aa1", "AAM", "EX"),
    ]


def test_serves_the_shipped_symbols(pokemon):
    assert sorted(pokemon["icons"]["sets"]) == ["aa1", "bb1", "cc1"]
    assert all(svg.startswith("<svg") for svg in pokemon["icons"]["icons"])
    assert sorted(pokemon["icons"]["rarities"]) == ["common", "special-illustration-rare"]


def test_visitors_are_sent_to_this_games_site(pokemon):
    assert pokemon["root"].rstrip("/") == "https://poke-labels.vercel.app"


@pytest.mark.parametrize("name", ["sets_pdf", "matrix_pdf"])
def test_makes_pdfs(pokemon, name):
    assert pokemon[name] == {
        "status": 200,
        "body": "%PDF-",
        "file": "attachment;filename=poke_labels.pdf",
    }


def test_has_no_card_types(pokemon):
    assert pokemon["types"] == {}
    for name in ("types_pdf", "divider_pdf"):
        assert pokemon[name]["status"] == 400
        assert pokemon[name]["body"]["error"]["detail"] == "This game has no card types."


def test_a_set_label_has_only_the_sets_symbol(pokemon):
    [label] = pokemon["plain"]
    assert _drawn(label, "icon") == ["cc1"]


def test_a_rarity_label_adds_the_raritys_symbol_and_leaves_the_sets_black(pokemon):
    common, special, no_file = pokemon["rarities"]
    assert sorted(_drawn(common, "icon")) == ["cc1", "common"]
    assert sorted(_drawn(special, "icon")) == ["cc1", "special-illustration-rare"]
    # A rarity without a symbol file still prints its name.
    assert _drawn(no_file, "icon") == ["cc1"]
    left = {op["icon"]: op["x"] for op in common if op["kind"] == "icon"}
    assert left["common"] < left["cc1"]


def test_a_long_rarity_name_is_printed_whole(pokemon):
    texts = _drawn(pokemon["rarities"][1], "text")
    assert any("Special Illustration Rare" in text for text in texts), texts
