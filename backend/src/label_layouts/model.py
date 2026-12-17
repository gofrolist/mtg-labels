"""The label layout document: blocks placed on a label, as the frontend sends it.

Geometry is in fractions of the label (0–1) so one layout fits any template;
font sizes are in points. JSON keys are camelCase; attributes are snake_case.
"""

from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    field_validator,
    model_validator,
)
from pydantic.alias_generators import to_camel

from src.label_layouts.fields import ALL_FIELDS, parse_template
from src.label_layouts.fonts import FONTS

MAX_LAYOUT_JSON_LENGTH = 64_000
MAX_TEMPLATE_LENGTH = 200  # a text block's template, and each fallback
# A candidate's text after its tokens are filled in and upper-cased is cut to
# this many characters before it is fitted: ``{name}`` repeated in a short
# template can otherwise resolve to thousands.
MAX_RESOLVED_TEXT_LENGTH = 200
MAX_NAME_LENGTH = 64  # font ids and condition fields, so an unknown one is short to echo
# An error message is cut to this many characters: it is sent back and logged.
MAX_ERROR_MESSAGE_LENGTH = 300
_EDGE_TOLERANCE = 1e-6


class _Model(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
        extra="forbid",
        frozen=True,
    )


class Condition(_Model):
    field: str = Field(max_length=MAX_NAME_LENGTH)
    present: bool

    @field_validator("field")
    @classmethod
    def _known_field(cls, value: str) -> str:
        if value not in ALL_FIELDS:
            raise ValueError(f"Unknown field {value}")
        return value


class _BlockBase(_Model):
    id: str = Field(min_length=1, max_length=40)
    x: float = Field(ge=0, lt=1)
    y: float = Field(ge=0, lt=1)
    w: float = Field(gt=0, le=1)
    h: float = Field(gt=0, le=1)
    align: Literal["left", "center", "right"] = "left"
    valign: Literal["top", "middle", "bottom"] = "top"
    show_when: list[Condition] = Field(default_factory=list, max_length=4)
    locked: bool = False

    @model_validator(mode="after")
    def _inside_label(self):
        if self.x + self.w > 1 + _EDGE_TOLERANCE or self.y + self.h > 1 + _EDGE_TOLERANCE:
            raise ValueError("Block runs off the label")
        return self


class TextBlock(_BlockBase):
    type: Literal["text"]
    text: str = Field(min_length=1, max_length=MAX_TEMPLATE_LENGTH)
    fallbacks: list[Annotated[str, Field(min_length=1, max_length=MAX_TEMPLATE_LENGTH)]] = Field(
        default_factory=list, max_length=5
    )
    font: str = Field(max_length=MAX_NAME_LENGTH)
    size: float = Field(ge=4, le=72)
    min_size: float = Field(default=4, ge=4, le=72)
    uppercase: bool = False
    overflow: Literal["shrink", "fit", "truncate", "wrap", "hide"] = "shrink"
    line_height: float = Field(default=1.2, ge=1, le=3)
    avoid: bool = True

    @field_validator("font")
    @classmethod
    def _known_font(cls, value: str) -> str:
        if value not in FONTS:
            raise ValueError(f"Unknown font {value}")
        return value

    @field_validator("text")
    @classmethod
    def _valid_text(cls, value: str) -> str:
        parse_template(value)
        return value

    @field_validator("fallbacks")
    @classmethod
    def _valid_fallbacks(cls, value: list[str]) -> list[str]:
        for fallback in value:
            parse_template(fallback)
        return value

    @model_validator(mode="after")
    def _sizes(self):
        if self.min_size > self.size:
            raise ValueError("minSize must not exceed size")
        return self


class IconBlock(_BlockBase):
    type: Literal["icon"]
    source: Literal["set_symbol", "mana_symbol"]


Block = Annotated[TextBlock | IconBlock, Field(discriminator="type")]


class LabelLayout(_Model):
    version: Literal[1]
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=80)
    gap: float = Field(default=5, ge=0, le=20)
    blocks: list[Block] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def _unique_ids(self):
        ids = [block.id for block in self.blocks]
        if len(set(ids)) != len(ids):
            raise ValueError("Block ids must be unique")
        return self


class LabelLayoutError(ValueError):
    """A label layout the backend can't use; the message is for the user."""


def _clean(text: str, limit: int) -> str:
    """``text`` safe to echo and log: control characters replaced, cut to ``limit``."""
    printable = "".join(char if char.isprintable() else "?" for char in text)
    return printable if len(printable) <= limit else printable[: limit - 3] + "..."


def parse_label_layout(raw: str) -> LabelLayout:
    """Parse and validate a layout sent as JSON."""
    if len(raw) > MAX_LAYOUT_JSON_LENGTH:
        raise LabelLayoutError("Label layout too large.")
    try:
        return LabelLayout.model_validate_json(raw)
    except ValidationError as error:
        first = error.errors()[0]
        # The location can hold a key the user sent (an unknown key), and some
        # messages quote the user's input (an unknown block type): both are
        # user text, of any length and with newlines.
        where = ".".join(_clean(str(part), MAX_NAME_LENGTH) for part in first["loc"])
        if first["type"] == "union_tag_invalid":
            expected = first.get("ctx", {}).get("expected_tags", "")
            message = f"Unknown block type; expected one of {expected}"
        else:
            message = first["msg"].removeprefix("Value error, ")
        message = _clean(message, MAX_ERROR_MESSAGE_LENGTH)
        raise LabelLayoutError(
            f"Invalid label layout{f' at {where}' if where else ''}: {message}"
        ) from None
