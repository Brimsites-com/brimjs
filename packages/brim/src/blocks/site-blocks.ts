import { BLOCK_TYPES } from "../content/content-types.ts";
import type { PageComponent } from "../content/page-templates.ts";
import { blockDefinitions } from "./schemas/index.ts";
import type { BlockDefinition, SchemaProperty } from "./types.ts";

/**
 * Blocks a site declares itself (`src/blocks/index.ts`), which the owner can add to `blocks` fields beside Brim's own:
 * a callout, a pricing row, a quote with a photo. The site writes the component and lists the fields the owner fills
 * in the side panel; Brim keeps the values in the item, checks them on save, and hands them to the component as props.
 */

/** What the owner fills in for a site block, one widget each in the side panel. */
export type BlockFieldType = "text" | "textarea" | "code" | "number" | "checkbox" | "select" | "url" | "image";

export interface BlockField {
  /** The prop the component receives. Letters, digits and `_`, starting with a letter. */
  name: string;
  label?: string;
  type: BlockFieldType;
  /** The choices of a `select`: plain values, or `{ value, label }`. */
  options?: readonly (string | { value: string; label: string })[];
  /** The value of a new block, before the owner changes it. */
  default?: string | number | boolean;
  /** One line under the field's label. */
  help?: string;
}

export interface BlockInput {
  /** Its name in stored content and in a field's `blocks` list. Lowercase letters, digits and `-`. */
  type: string;
  /** Its name in the editor's "Add a block" menu. */
  label: string;
  description?: string;
  fields: readonly BlockField[];
  /** The Astro component that draws it. It receives each field as a prop of the same name. */
  component: PageComponent;
}

export interface SiteBlock {
  type: string;
  /** Its settings as Brim's own blocks describe theirs: what the editor, the server and the MCP read. */
  definition: BlockDefinition;
  component: PageComponent;
}

const TYPE_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
const FIELD_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
const FIELD_TYPES: readonly BlockFieldType[] = [
  "text",
  "textarea",
  "code",
  "number",
  "checkbox",
  "select",
  "url",
  "image",
];

/** A name Brim already uses for a block or an element, which a site block may not take. */
function isTaken(type: string): boolean {
  return (BLOCK_TYPES as readonly string[]).includes(type) || Object.hasOwn(blockDefinitions, type);
}

function propertyOf(type: string, field: BlockField): SchemaProperty {
  const title = field.label ?? field.name;
  const help = field.help ? { description: field.help } : {};
  switch (field.type) {
    case "number":
      return { title, ...help, type: "number", widget: "number", default: field.default ?? 0 };
    case "checkbox":
      return { title, ...help, type: "boolean", widget: "checkbox", default: field.default ?? false };
    case "select": {
      const options = (field.options ?? []).map((option) =>
        typeof option === "string" ? { value: option, label: option } : option,
      );
      if (options.length === 0)
        throw new Error(`Field "${field.name}" of block "${type}" is a select without options.`);
      return { title, ...help, type: "string", widget: "select", options, default: field.default ?? options[0]!.value };
    }
    default:
      return { title, ...help, type: "string", widget: field.type, default: field.default ?? "" };
  }
}

/**
 * Declares a block the owner can add to the site's `blocks` fields. List it in `src/blocks/index.ts`:
 *
 * ```ts
 * export const blocks = [callout];
 * ```
 */
export function defineBlock(input: BlockInput): SiteBlock {
  const { type, label, description = "", fields, component } = input;
  if (!TYPE_PATTERN.test(type))
    throw new Error(`Block "${type}" needs a name of lowercase letters, digits and "-", starting with a letter.`);
  if (isTaken(type)) throw new Error(`Block "${type}" has the name of one of Brim's own blocks: choose another.`);
  if (typeof component !== "function") throw new Error(`Block "${type}" needs a component that draws it.`);
  if (!label?.trim()) throw new Error(`Block "${type}" needs a label, its name in the editor.`);
  const names = new Set<string>();
  const properties: Record<string, SchemaProperty> = {};
  const defaults: Record<string, unknown> = {};
  for (const field of fields) {
    if (!FIELD_PATTERN.test(field.name))
      throw new Error(`Field "${field.name}" of block "${type}" needs a name of letters, digits and "_".`);
    if (names.has(field.name)) throw new Error(`Block "${type}" has two fields named "${field.name}".`);
    if (!FIELD_TYPES.includes(field.type))
      throw new Error(
        `Field "${field.name}" of block "${type}" has the type "${field.type}", which a block cannot hold.`,
      );
    names.add(field.name);
    properties[field.name] = propertyOf(type, field);
    defaults[field.name] = properties[field.name]!.default;
  }
  return {
    type,
    component,
    definition: {
      type,
      label,
      description,
      schema: { fieldsets: [{ id: "default", title: label, fields: [...names] }], properties },
      defaults,
    },
  };
}

// The site's blocks, for the code that checks and lists blocks without a page at hand (saving an item, the MCP, the
// editor's list). Set from the site's declaration on each request to /admin, so a change shows up at once in dev.
let current: readonly SiteBlock[] = [];

/** Takes the site's blocks as declared, refusing two of the same name. */
export function useSiteBlocks(blocks: readonly SiteBlock[] | undefined): void {
  const list = blocks ?? [];
  const seen = new Set<string>();
  for (const block of list) {
    if (seen.has(block.type)) throw new Error(`Two blocks of the site are named "${block.type}".`);
    seen.add(block.type);
  }
  current = list;
}

export function siteBlocks(): readonly SiteBlock[] {
  return current;
}

/** The settings of a block, Brim's own or the site's; undefined for a name neither has. */
export function blockDefinitionOf(type: string): BlockDefinition | undefined {
  if (Object.hasOwn(blockDefinitions, type)) return blockDefinitions[type];
  return current.find((block) => block.type === type)?.definition;
}

/** The blocks a `blocks` field offers: those it lists, or else all of Brim's and the site's. */
export function offeredBlocks(field: { blocks?: readonly string[] | undefined }): readonly string[] {
  return field.blocks ?? [...BLOCK_TYPES, ...current.map((block) => block.type)];
}

/** A field that offers a block nobody declared: named when the site's declarations are read together. */
export function unknownOfferedBlock(
  types: readonly { key: string; fields: readonly { name: string; blocks?: readonly string[] | undefined }[] }[],
): string | undefined {
  for (const type of types) {
    for (const field of type.fields) {
      const unknown = field.blocks?.find(
        (block) => !(BLOCK_TYPES as readonly string[]).includes(block) && !current.some((own) => own.type === block),
      );
      if (unknown)
        return `Field "${field.name}" in "${type.key}" offers "${unknown}", which is neither one of Brim's blocks nor one in src/blocks/index.ts.`;
    }
  }
  return undefined;
}
