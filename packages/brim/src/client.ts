/**
 * For the site's own scripts (`<script>` in a component): what Brim's own scripts check before they move anything.
 *
 *   import { inEditor, prefersStill } from "@brimsites/brimjs/client";
 *   if (!prefersStill()) animate(…);
 */
import { inEditor } from "./blocks/in-editor.client.ts";

export { inEditor };

/** Nothing should move: the page is in Brim's editor, or the visitor asked their system for less motion. */
export function prefersStill(): boolean {
  return inEditor() || matchMedia("(prefers-reduced-motion: reduce)").matches;
}
