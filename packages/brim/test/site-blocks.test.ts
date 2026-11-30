import { afterEach, describe, expect, it } from "vitest";
import { code } from "../src/blocks/schemas/code.ts";
import {
  blockDefinitionOf,
  defineBlock,
  offeredBlocks,
  unknownOfferedBlock,
  useSiteBlocks,
} from "../src/blocks/site-blocks.ts";
import { BLOCK_TYPES, defineContentType } from "../src/content/content-types.ts";
import { parseItem } from "../src/content/items.ts";

const component = () => "";

const callout = defineBlock({
  type: "callout",
  label: "Callout",
  description: "A boxed note",
  fields: [
    { name: "title", label: "Title", type: "text", default: "Note" },
    { name: "body", type: "textarea" },
    { name: "tone", type: "select", options: ["info", { value: "warn", label: "Warning" }] },
    { name: "open", type: "checkbox" },
  ],
  component,
});

function article(blocks?: string[]) {
  return defineContentType({
    key: "article",
    label: "Articles",
    singular: "Article",
    slug: "blog",
    component,
    fields: [{ name: "body", label: "Body", type: "blocks", ...(blocks && { blocks }) }],
  });
}

function save(type: ReturnType<typeof article>, entries: unknown[]) {
  return parseItem(type, { title: "Hello", visibility: "published", data: { body: entries } });
}

afterEach(() => useSiteBlocks([]));

describe("the code block", () => {
  it("is one of the blocks a stack holds", () => {
    expect(BLOCK_TYPES).toContain("code");
    expect(blockDefinitionOf("code")).toBe(code);
  });

  it("keeps the code, its language and its file name as written", () => {
    const value = { language: "ts", filename: "a.ts", code: 'const a = "<b>";\n  return a;' };
    const draft = save(article(), [{ id: "b1", type: "code", value }]);
    expect((draft.data.body as { value: unknown }[])[0]!.value).toEqual(value);
  });
});

describe("defineBlock", () => {
  it("describes its fields the way Brim's blocks describe their settings", () => {
    expect(callout.definition.schema.fieldsets[0]!.fields).toEqual(["title", "body", "tone", "open"]);
    expect(callout.definition.schema.properties.tone).toMatchObject({
      widget: "select",
      options: [
        { value: "info", label: "info" },
        { value: "warn", label: "Warning" },
      ],
      default: "info",
    });
    expect(callout.definition.defaults).toEqual({ title: "Note", body: "", tone: "info", open: false });
  });

  it("refuses a name Brim already uses, or one that is not a plain name", () => {
    expect(() => defineBlock({ type: "image", label: "X", fields: [], component })).toThrow(/Brim's own/);
    expect(() => defineBlock({ type: "listing", label: "X", fields: [], component })).toThrow(/Brim's own/);
    expect(() => defineBlock({ type: "My Block", label: "X", fields: [], component })).toThrow(/lowercase/);
  });

  it("refuses two fields of one name, a select without options, and a type a block cannot hold", () => {
    const twice = [
      { name: "a", type: "text" as const },
      { name: "a", type: "text" as const },
    ];
    expect(() => defineBlock({ type: "x", label: "X", fields: twice, component })).toThrow(/two fields/);
    expect(() => defineBlock({ type: "x", label: "X", fields: [{ name: "a", type: "select" }], component })).toThrow(
      /without options/,
    );
    const odd = [{ name: "a", type: "gallery" }] as unknown as Parameters<typeof defineBlock>[0]["fields"];
    expect(() => defineBlock({ type: "x", label: "X", fields: odd, component })).toThrow(/cannot hold/);
  });
});

describe("the site's blocks in a blocks field", () => {
  it("are offered beside Brim's when the field lists none", () => {
    useSiteBlocks([callout]);
    expect(offeredBlocks({})).toEqual([...BLOCK_TYPES, "callout"]);
    expect(offeredBlocks({ blocks: ["richtext", "callout"] })).toEqual(["richtext", "callout"]);
  });

  it("are saved checked against their fields", () => {
    useSiteBlocks([callout]);
    const draft = save(article(["richtext", "callout"]), [
      { id: "b1", type: "callout", value: { title: "Careful", tone: "warn", open: true, extra: "dropped" } },
    ]);
    expect((draft.data.body as { value: unknown }[])[0]!.value).toEqual({ title: "Careful", tone: "warn", open: true });
    expect(() => save(article(), [{ id: "b1", type: "callout", value: { open: "yes" } }])).toThrow();
  });

  it("are refused once the site no longer declares them", () => {
    expect(() => save(article(), [{ id: "b1", type: "callout", value: {} }])).toThrow(/does not offer/);
    expect(() => save(article(["callout"]), [{ id: "b1", type: "callout", value: {} }])).toThrow(/no longer declares/);
  });

  it("let a field name one of them, and say which name nobody declared", () => {
    expect(() => article(["richtext", "callout"])).not.toThrow();
    expect(() => article(["form"])).toThrow(/"form"/);
    const types = [article(["callout"])];
    expect(unknownOfferedBlock(types)).toMatch(/"callout"/);
    useSiteBlocks([callout]);
    expect(unknownOfferedBlock(types)).toBeUndefined();
  });

  it("refuses two site blocks of one name", () => {
    expect(() => useSiteBlocks([callout, callout])).toThrow(/Two blocks/);
  });
});
