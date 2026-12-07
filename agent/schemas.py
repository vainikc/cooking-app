"""Loads the shared JSON Schemas (shared/schema) and validates against them.

The schema files are the single source of truth for app + server.
"""

import copy
import json
from functools import cache

from jsonschema import Draft202012Validator

from config import SHARED

SCHEMA_DIR = SHARED / "schema"

# Fields the server fills in; the AI never writes these.
SERVER_FILLED = ("id", "schema_version", "source", "diagrams")


@cache
def load(name: str) -> dict:
    return json.loads((SCHEMA_DIR / f"{name}.schema.json").read_text())


@cache
def validator(name: str) -> Draft202012Validator:
    schema = load(name)
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def errors(name: str, obj: dict) -> list[str]:
    """Human-readable validation errors ([] = valid)."""
    out = []
    for e in sorted(validator(name).iter_errors(obj), key=lambda e: list(e.absolute_path)):
        where = "/".join(str(p) for p in e.absolute_path) or "(root)"
        out.append(f"{where}: {e.message}")
    return out


def _strip_meta(node):
    """Remove keys Gemini's schema support doesn't need ($schema, $id)."""
    if isinstance(node, dict):
        return {k: _strip_meta(v) for k, v in node.items() if k not in ("$schema", "$id")}
    if isinstance(node, list):
        return [_strip_meta(v) for v in node]
    return node


@cache
def llm_recipe_schema() -> dict:
    """What we ask Gemini to output: an envelope that can also say 'not a recipe'."""
    recipe = _strip_meta(copy.deepcopy(load("recipe")))
    for key in SERVER_FILLED:
        recipe["properties"].pop(key, None)
        if key in recipe["required"]:
            recipe["required"].remove(key)
    recipe.pop("title", None)
    # Optional in stored recipes (older ones lack it), but always asked of Gemini.
    step = recipe["properties"]["steps"]["items"]
    if "location" not in step["required"]:
        step["required"].append("location")
    return {
        "type": "object",
        "additionalProperties": False,
        "required": ["is_recipe"],
        "properties": {
            "is_recipe": {
                "type": "boolean",
                "description": "false if the input is not a cooking recipe (or has no usable recipe content)",
            },
            "not_recipe_reason": {
                "type": "string",
                "description": "If is_recipe is false: a short, friendly explanation for the user",
            },
            "recipe": recipe,
        },
    }
