#!/usr/bin/env node
/**
 * Copies the documentation (`docs/` at the root of the repository) into the package before it is packed, so a site
 * has it at node_modules/@brimsites/brimjs/docs/: AI agents working on a site read it there instead of the source.
 * It also writes `docs/reference.md` from the code itself, so it cannot fall behind: every component's props, the
 * functions that read content and their types, Brim's icon names and the CSS classes Brim's blocks draw.
 * The copy is not kept in git.
 */
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../../docs/", import.meta.url));
const target = fileURLToPath(new URL("../docs/", import.meta.url));
const src = fileURLToPath(new URL("../src/", import.meta.url));
if (!existsSync(source)) throw new Error(`There is no documentation at ${source}.`);
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true, filter: (path) => !path.includes("/.") });

/** The block that opens at `start` (an index of `{`), braces counted. */
function block(text, start) {
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    if (text[index] === "{") depth++;
    else if (text[index] === "}" && --depth === 0) return text.slice(start, index + 1);
  }
  return text.slice(start);
}

/** The doc comment right before `index`, if there is one. */
function commentBefore(text, index) {
  const before = text.slice(0, index).trimEnd();
  if (!before.endsWith("*/")) return "";
  const open = before.lastIndexOf("/**");
  return open === -1 ? "" : before.slice(open);
}

/** `interface Props {…}` of a component file, with the comment above it. */
function propsOf(file) {
  const text = readFileSync(file, "utf8");
  const at = text.search(/interface Props\b[^{]*\{/);
  if (at === -1) return undefined;
  const open = text.indexOf("{", at);
  return [commentBefore(text, at), text.slice(at, open) + block(text, open)].filter(Boolean).join("\n");
}

/** An exported declaration of a module (`export interface X`, `export type X`, `export async function x`), with its comment. */
function declaration(file, name) {
  const text = readFileSync(file, "utf8");
  const match = new RegExp(`export (?:async )?(?:interface|type|function) ${name}\\b`).exec(text);
  if (!match) throw new Error(`${name} is not exported from ${file}: update scripts/copy-docs.mjs.`);
  const comment = commentBefore(text, match.index);
  const rest = text.slice(match.index);
  let code;
  if (/^export (?:async )?function/.test(rest)) {
    // A function's signature, up to its body.
    let depth = 0;
    let end = 0;
    for (; end < rest.length; end++) {
      const char = rest[end];
      if (char === "(" || char === "<") depth++;
      else if (char === ")" || char === ">") depth--;
      else if (char === "{" && depth === 0) break;
    }
    code = `${rest.slice(0, end).trim()};`;
  } else if (/^export interface/.test(rest)) code = rest.slice(0, rest.indexOf("{")) + block(rest, rest.indexOf("{"));
  else {
    // A type, up to the `;` that ends it outside any braces.
    let depth = 0;
    let end = 0;
    for (; end < rest.length; end++) {
      if (rest[end] === "{") depth++;
      else if (rest[end] === "}") depth--;
      else if (rest[end] === ";" && depth === 0) break;
    }
    code = rest.slice(0, end + 1);
  }
  return [comment, code].filter(Boolean).join("\n");
}

const lines = [
  "---",
  "title: Reference",
  "lead: Written from Brim's code when the package is made, so it is always this version's: props, content functions, icons and CSS classes.",
  "---",
  "",
  "# Reference",
  "",
  "Read the guides first (`components.md`, `blocks.md`, `listing-and-search.md`…): this page only lists what the code declares.",
  "",
  "## Components",
  "",
  "Every component of `@brimsites/brimjs/components`, with its props. A prop with `[attribute: string]` passes other attributes (`class`, `id`, `data-*`) to the element it draws.",
  "",
];
const index = readFileSync(join(src, "components/index.ts"), "utf8");
const seen = new Set();
for (const [, name, path] of index.matchAll(/export \{ default as (\w+) \} from "(.+?)";/g)) {
  const file = join(src, "components", path);
  if (seen.has(file)) {
    lines.push(`### ${name}`, "", `The same component as the one above it.`, "");
    continue;
  }
  seen.add(file);
  const props = propsOf(file);
  lines.push(`### ${name}`, "");
  lines.push(props ? ["```ts", props, "```", ""].join("\n") : "No props of its own.\n");
}

lines.push(
  "## Reading content",
  "",
  "From `@brimsites/brimjs/content`, in a page's or component's frontmatter.",
  "",
  "```ts",
);
for (const name of [
  "ContentItem",
  "ItemOf",
  "ItemQuery",
  "getItems",
  "getItem",
  "getReferences",
  "getTerms",
  "getTranslations",
  "getSiteSettings",
]) {
  lines.push(declaration(join(src, "runtime/content.ts"), name), "");
}
lines.push(
  declaration(join(src, "content/items.ts"), "Item"),
  "",
  declaration(join(src, "content/list-rows.ts"), "ListRowProps"),
);
lines.push("```", "");

const icons = readFileSync(join(src, "blocks/data/icons.ts"), "utf8");
const names = [...icons.matchAll(/^\s+"?([a-z0-9-]+)"?:\s*`/gm)].map((match) => match[1]);
lines.push(
  "## Icons",
  "",
  `The ${names.length} names \`icon\` takes (on \`Icon\`, \`Button\` and the rest), Lucide's drawings. A site adds more with an icon pack ([Blocks](./blocks.md)).`,
  "",
  names.map((name) => `\`${name}\``).join(" "),
  "",
);

lines.push(
  "## CSS classes",
  "",
  "The classes Brim's blocks draw, by file. Brim's own CSS is in the `brim` layer, so any rule of the site wins over it.",
  "",
);
function cssFiles(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? cssFiles(join(folder, entry.name))
      : entry.name.endsWith(".css")
        ? [join(folder, entry.name)]
        : [],
  );
}
for (const file of [...cssFiles(join(src, "blocks")), ...cssFiles(join(src, "components"))].sort()) {
  const classes = [
    ...new Set([...readFileSync(file, "utf8").matchAll(/\.(brim-[a-z0-9_-]+)/g)].map((match) => match[1])),
  ];
  if (classes.length === 0) continue;
  lines.push(`- **${basename(dirname(file))}/${basename(file)}**: ${classes.map((name) => `\`.${name}\``).join(", ")}`);
}
lines.push("");

writeFileSync(join(target, "reference.md"), lines.join("\n"));
console.log("Copied the documentation into docs/ and wrote docs/reference.md.");
