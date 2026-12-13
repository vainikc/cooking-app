"""Look up recipe amounts without guessing units or doing math in the model."""

import re
from fractions import Fraction


def _words(value: str) -> tuple[str, ...]:
    return tuple(re.findall(r"\w+", value.casefold()))


def _amount(value: Fraction) -> str:
    whole, remainder = divmod(value.numerator, value.denominator)
    if not remainder:
        return str(whole)
    part = f"{remainder}/{value.denominator}"
    return f"{whole} {part}" if whole else part


def recipe_measurement(recipe: dict, ingredient_name: str, servings: int | None = None) -> dict:
    """Return a known amount, a choice of names, or the reason it's not exact."""
    query = _words(ingredient_name)
    ingredients = recipe["ingredients"]
    matches = [i for i in ingredients if query and _words(i["name"]) == query]
    if query and not matches:
        for i in ingredients:
            words = _words(i["name"])
            if any(words[j:j + len(query)] == query for j in range(len(words))):
                matches.append(i)
    if not matches:
        return {"status": "not_found"}
    if len(matches) > 1:
        return {"status": "ambiguous", "choices": [i["name"] for i in matches]}

    ingredient = matches[0]
    name = ingredient["name"]
    recreation = recipe.get("source", {}).get("type") == "recreation"
    if ingredient["inferred"] and not recreation:
        return {"status": "estimated", "ingredient": name}
    quantity = ingredient.get("quantity")
    unit = (ingredient.get("unit") or "").strip()
    if quantity is None:
        return {"status": "to_taste" if unit.casefold() == "to taste" else "not_specified", "ingredient": name}
    if not unit:
        return {"status": "unit_not_specified", "ingredient": name}

    original_servings = recipe["servings"]
    target = original_servings if servings is None else servings
    if target < 1:
        return {"status": "invalid_servings", "ingredient": name}
    amount = _amount(Fraction(str(quantity)) * target / original_servings)
    return {
        "status": "suggested" if recreation else "exact",
        "ingredient": name,
        "amount": f"{amount} {unit}",
        "servings": target,
        "scaled": target != original_servings,
    }
