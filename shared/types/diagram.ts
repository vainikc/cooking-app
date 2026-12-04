/* Generated from shared/schema/diagram.schema.json by npm run gen:types. Do not edit. */

/**
 * A simple animated instructional line diagram. The spec controls CONTENT and MOTION only. Look (stroke width, colors, fills, fonts) is fixed by the renderer: there are no color, stroke or effect fields on purpose. Canvas is 320 x 240 units, origin top-left.
 */
export interface DiagramSpec {
  id: string;
  schema_version: 1;
  kind: "technique" | "reference";
  /**
   * Short title shown on the card, e.g. 'Claw grip'
   */
  title: string;
  /**
   * One sentence: what this diagram must clearly show (used by the quality check)
   */
  intent: string;
  /**
   * Length of one smooth loop
   */
  duration_ms: number;
  /**
   * Optional reference-card template. The renderer draws the layout; the spec only supplies values.
   */
  template?: {
    type: "size_guide" | "doneness_strip" | "thickness_guide" | "bubble_guide";
    /**
     * size_guide: familiar object to compare against
     */
    compare_to?: "pea" | "chickpea" | "blueberry" | "grape" | "coin" | "fingertip" | "thumb";
    /**
     * size_guide: shape of the cut piece
     */
    piece?: "dice" | "slice" | "mince" | "chunk";
    /**
     * doneness_strip: number of swatches (pale -> dark)
     */
    steps?: number;
    /**
     * doneness_strip: which swatch is the goal (0 = palest)
     */
    target_index?: number;
    /**
     * thickness_guide: thin | coats_spoon | thick. bubble_guide: simmer | boil
     */
    target?: "thin" | "coats_spoon" | "thick" | "simmer" | "boil";
    /**
     * Short label for the target, e.g. 'about pea-sized'
     */
    caption?: string;
  };
  /**
   * Drawn in order (later = on top). Empty is allowed only when a template is used.
   *
   * @maxItems 24
   */
  elements: {
    id: string;
    type: "line" | "path" | "circle" | "ellipse" | "rect" | "polygon" | "prefab" | "arrow" | "label";
    /**
     * accent = the ACTION only (knife path, motion arrow, cut lines). Everything else is base.
     */
    role?: "base" | "accent";
    /**
     * light = flat light tint. No other fills exist.
     */
    fill?: "none" | "light";
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    cx?: number;
    cy?: number;
    r?: number;
    rx?: number;
    ry?: number;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
    /**
     * rect corner radius
     */
    corner?: number;
    /**
     * path data using ONLY absolute commands M L H V Q C Z (no arcs)
     */
    d?: string;
    /**
     * polygon/arrow points as [x, y] pairs
     *
     * @maxItems 16
     */
    points?: number[][];
    /**
     * arrow: smooth curve through points instead of straight segments
     */
    curve?: boolean;
    /**
     * arrow heads
     */
    head?: "end" | "both" | "none";
    /**
     * prefab: a simple pre-drawn outline, centered on (x, y), about `size` units wide
     */
    name?:
      | "knife"
      | "hand_claw"
      | "hand_flat"
      | "cutting_board"
      | "onion_whole"
      | "onion_half"
      | "garlic_bulb"
      | "garlic_clove"
      | "herb_sprig"
      | "carrot"
      | "tomato"
      | "egg"
      | "pan"
      | "pot"
      | "spatula"
      | "whisk"
      | "spoon"
      | "bowl"
      | "flame"
      | "pea"
      | "coin";
    size?: number;
    /**
     * label text (max 2 labels per diagram)
     */
    text?: string;
    anchor?: "start" | "middle" | "end";
    /**
     * pivot [x, y] for rotate/scale (canvas units). Default: element center.
     *
     * @minItems 2
     * @maxItems 2
     */
    origin?: number[];
    /**
     * static rotation in degrees
     */
    rotate?: number;
    /**
     * @maxItems 4
     */
    animate?: {
      /**
       * dx/dy: move offset; rotate: degrees added; scale: multiplier; opacity 0-1; draw: 0-1 how much of a line/path/arrow is drawn
       */
      prop: "dx" | "dy" | "rotate" | "scale" | "opacity" | "draw";
      /**
       * @minItems 2
       * @maxItems 8
       */
      keys: {
        /**
         * time as a fraction of the loop
         */
        t: number;
        v: number;
        /**
         * easing INTO this key
         */
        ease?: "ease-in-out" | "linear" | "ease-out";
      }[];
    }[];
  }[];
}
