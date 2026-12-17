# pyright: reportMissingImports=false
# (fontTools is not a project dependency; the script runs with `uv run --with fonttools`.)
"""Fetch the label-layout fonts as static TTFs into backend/fonts/.

google/fonts ships these families as variable fonts, which ReportLab can't
instance, so each face is instanced at a fixed weight with fontTools. Pinned
to one google/fonts commit so a re-run produces the same files.

Run from backend/:  uv run --with fonttools python scripts/fetch_fonts.py
"""

import io
import urllib.parse
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

COMMIT = "731277002495d04cd9790f1ae3eddd88ec55a887"
RAW = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/"
FONTS_DIR = Path(__file__).resolve().parents[1] / "fonts"

# (google/fonts path, axis values, output file)
FACES = [
    ("ofl/ebgaramond/EBGaramond[wght].ttf", {"wght": 400}, "EBGaramond-Regular.ttf"),
    ("ofl/ebgaramond/EBGaramond-Italic[wght].ttf", {"wght": 400}, "EBGaramond-Italic.ttf"),
    ("ofl/sourcesans3/SourceSans3[wght].ttf", {"wght": 700}, "SourceSans3-Bold.ttf"),
    ("ofl/cinzel/Cinzel[wght].ttf", {"wght": 700}, "Cinzel-Bold.ttf"),
    ("ofl/oswald/Oswald[wght].ttf", {"wght": 400}, "Oswald-Regular.ttf"),
    (
        "ofl/librebaskerville/LibreBaskerville[wght].ttf",
        {"wght": 400},
        "LibreBaskerville-Regular.ttf",
    ),
    ("ofl/inter/Inter[opsz,wght].ttf", {"opsz": 14, "wght": 400}, "Inter-Regular.ttf"),
    ("ofl/jetbrainsmono/JetBrainsMono[wght].ttf", {"wght": 400}, "JetBrainsMono-Regular.ttf"),
]
LICENSES = {
    "ebgaramond": "OFL-EBGaramond.txt",
    "sourcesans3": "OFL-SourceSans3.txt",
    "cinzel": "OFL-Cinzel.txt",
    "oswald": "OFL-Oswald.txt",
    "librebaskerville": "OFL-LibreBaskerville.txt",
    "inter": "OFL-Inter.txt",
    "jetbrainsmono": "OFL-JetBrainsMono.txt",
}


def fetch(path: str) -> bytes:
    url = RAW + urllib.parse.quote(path)
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


def main() -> None:
    for source, axes, target in FACES:
        variable = TTFont(io.BytesIO(fetch(source)))
        static = instancer.instantiateVariableFont(variable, axes)
        static.save(FONTS_DIR / target)
        print(f"{target}: {(FONTS_DIR / target).stat().st_size} bytes")
    for family, target in LICENSES.items():
        (FONTS_DIR / target).write_bytes(fetch(f"ofl/{family}/OFL.txt"))
        print(target)


if __name__ == "__main__":
    main()
