/* Generated from shared/schema/recipe.schema.json by npm run gen:types. Do not edit. */

/**
 * The ONE standard recipe format. Every recipe (library or uploaded) is converted to this before the cooking assistant sees it. Fields marked server-filled are added by the server, not the AI.
 */
export interface Recipe {
  /**
   * server-filled: unique recipe id
   */
  id: string;
  /**
   * server-filled
   */
  schema_version: 1;
  /**
   * Short dish name
   */
  title: string;
  /**
   * One or two appealing sentences about the dish (shown under the title)
   */
  description?: string;
  servings: number;
  /**
   * Total time in minutes, prep + cook
   */
  total_time_min: number;
  difficulty: "easy" | "medium" | "hard";
  /**
   * Categories for browsing
   */
  tags?: (
    | "quick"
    | "pasta"
    | "knife_skills"
    | "one_pan"
    | "breakfast"
    | "vegetarian"
    | "vegan"
    | "baking"
    | "soup"
    | "salad"
    | "meat"
    | "fish"
    | "dessert"
  )[];
  /**
   * server-filled: where the recipe came from (for attribution)
   */
  source: {
    type: "library" | "link" | "pdf" | "photo" | "video" | "text" | "youtube" | "tiktok" | "instagram" | "idea" | "recreation";
    url?: string;
    filename?: string;
    /**
     * Human-readable credit, e.g. 'Adapted from Jane Doe, example.com'
     */
    attribution: string;
  };
  /**
   * @minItems 1
   */
  ingredients: {
    name: string;
    /**
     * Numeric amount, e.g. 0.5. Omit for 'to taste'.
     */
    quantity?: number;
    /**
     * e.g. g, ml, tbsp, tsp, cup, clove, pinch, whole
     */
    unit?: string;
    /**
     * e.g. 'finely diced', 'room temperature'
     */
    prep_note?: string;
    /**
     * true if the AI guessed the quantity/unit/ingredient because the source was vague or missing it
     */
    inferred: boolean;
    /**
     * Role of the ingredient in the dish (shown as a tag)
     */
    group?: "base" | "protein" | "vegetable" | "aromatics" | "sauce" | "dairy" | "seasoning" | "garnish" | "other";
  }[];
  equipment: {
    name: string;
    inferred: boolean;
  }[];
  /**
   * @minItems 1
   */
  steps: {
    /**
     * Stable step id: s1, s2, ...
     */
    id: string;
    /**
     * Rewritten in our own words, never copied verbatim from the source
     */
    instruction: string;
    /**
     * Where the step happens, i.e. where the phone camera should look: board = counter/prep area (chopping, mixing, assembling), stove, oven, sink, other. Optional for older recipes (treated as other).
     */
    location?: "board" | "stove" | "oven" | "sink" | "other";
    /**
     * How long this step takes, if it has a duration
     */
    duration_min?: number;
    timer_needed: boolean;
    techniques: {
      /**
       * Set ONLY when one of the core technique ids matches
       */
      core_id?:
        | "claw_grip"
        | "halve_peel_onion"
        | "dice_onion"
        | "mince_garlic"
        | "slice"
        | "smash_peel_garlic"
        | "chop_herbs"
        | "stir_saute"
        | "toss_in_pan"
        | "fold"
        | "whisk"
        | "flip"
        | "sear"
        | "boil_vs_simmer"
        | "heat_levels";
      /**
       * Short plain technique name, e.g. 'dice onion', 'deglaze'
       */
      name: string;
    }[];
    /**
     * What the assistant should ask to see after this step, and what 'right' looks like
     */
    check_moment?: {
      ask_to_see: string;
      looks_right: string;
    };
    stove_moment: {
      needed: boolean;
      /**
       * What to point the camera at and what to look for
       */
      show?: string;
    };
    common_mistakes: string[];
    /**
     * Which parts of this step the AI filled in because the source was vague
     */
    inferred_fields: ("instruction" | "duration_min" | "check_moment" | "stove_moment" | "techniques")[];
  }[];
  /**
   * server-filled: references to saved Diagram Specs for this recipe
   */
  diagrams: {
    diagram_id: string;
    kind: "technique" | "reference";
    /**
     * Technique core_id/name, or step id for reference cards
     */
    for: string;
  }[];
  /**
   * Anything the AI was unsure about or had to fill in
   */
  warnings: {
    step_id?: string;
    message: string;
  }[];
}
