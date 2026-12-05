import type { ListRow } from "./types.ts";

/** What the function drawing a row of a `<List>` is given besides its item. */
export interface ListRowProps {
  /** Stays with the row as it moves, so its elements keep their saved words. */
  key: string;
  /** Its place in the list, from 0. */
  index: number;
  /** A node id for an element of this row: `<list nodeId>-<row key>-<name>`. */
  id: (name: string) => string;
}

/**
 * The rows a `<List>` draws: the owner's, each pointing at an item the code still has, or else one per item of the
 * code, keyed by its position from 1 ("1", "2"…), so the elements of the code's rows keep stable node ids.
 */
export function listRows(itemCount: number, saved: readonly ListRow[] | undefined): ListRow[] {
  if (itemCount === 0) return [];
  if (!saved) return Array.from({ length: itemCount }, (_, from) => ({ key: String(from + 1), from }));
  return saved.map((row) => ({ key: row.key, from: Math.min(row.from, itemCount - 1) }));
}

/** Marks the first element of a row's markup with its key, for the editor. Text before it is left as it is. */
export function markRow(html: string, key: string): string {
  return html.replace(/^(\s*(?:<!--[\s\S]*?-->\s*)*<[a-zA-Z][\w-]*)/, `$1 data-brim-row="${key}"`);
}

/** A key for a row the owner adds, not used by another row of the list. */
export function newRowKey(taken: readonly string[]): string {
  for (;;) {
    const key = `n${Math.random().toString(36).slice(2, 8)}`;
    if (!taken.includes(key)) return key;
  }
}
