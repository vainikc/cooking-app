from measurements import recipe_measurement


RECIPE = {
    "servings": 2,
    "ingredients": [
        {"name": "Rose syrup", "quantity": 0.5, "unit": "tsp", "inferred": False},
        {"name": "Maple syrup", "quantity": 1, "unit": "tbsp", "inferred": False},
        {"name": "Milk", "quantity": 1, "unit": "cup", "inferred": False},
        {"name": "Vanilla", "quantity": 1, "unit": "tsp", "inferred": True},
        {"name": "Salt", "unit": "to taste", "inferred": False},
        {"name": "Cinnamon", "inferred": False},
        {"name": "Ice", "quantity": 4, "inferred": False},
    ],
}


def test_exact_amount_preserves_the_original_unit_and_scales_without_rounding():
    assert recipe_measurement(RECIPE, "  ROSE syrup ")["amount"] == "1/2 tsp"
    scaled = recipe_measurement(RECIPE, "rose syrup", 3)
    assert (scaled["amount"], scaled["servings"], scaled["scaled"]) == ("3/4 tsp", 3, True)
    assert recipe_measurement(RECIPE, "milk", 3)["amount"] == "1 1/2 cup"
    assert recipe_measurement(RECIPE, "maple syrup")["amount"] == "1 tbsp"


def test_ambiguous_names_and_unverified_amounts_are_never_guessed():
    assert recipe_measurement(RECIPE, "syrup") == {
        "status": "ambiguous", "choices": ["Rose syrup", "Maple syrup"],
    }
    for name, status in (
        ("vanilla", "estimated"), ("salt", "to_taste"), ("cinnamon", "not_specified"),
        ("ice", "unit_not_specified"), ("water", "not_found"),
    ):
        result = recipe_measurement(RECIPE, name)
        assert result["status"] == status and "amount" not in result
    assert recipe_measurement(RECIPE, "milk", 0)["status"] == "invalid_servings"


def test_recreation_amount_is_explicitly_suggested_not_original():
    result = recipe_measurement({**RECIPE, "source": {"type": "recreation"}}, "vanilla")
    assert result["status"] == "suggested"
    assert result["amount"] == "1 tsp"
