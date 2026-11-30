// Settings of the "code" block: a piece of code, the language it is highlighted as, and an optional file name above
// it. The colours are the highlighter's theme; the box around it is the site's CSS on `.brim-code`.
import type { BlockDefinition } from "../types.ts";

/** The languages the owner picks from. The value is the highlighter's name for it. */
export const CODE_LANGUAGES = [
  { value: "text", label: "Plain text" },
  { value: "bash", label: "Shell" },
  { value: "astro", label: "Astro" },
  { value: "ts", label: "TypeScript" },
  { value: "js", label: "JavaScript" },
  { value: "tsx", label: "TSX" },
  { value: "jsx", label: "JSX" },
  { value: "json", label: "JSON" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "python", label: "Python" },
  { value: "php", label: "PHP" },
  { value: "sql", label: "SQL" },
  { value: "yaml", label: "YAML" },
  { value: "md", label: "Markdown" },
  { value: "diff", label: "Diff" },
] as const;

export const code: BlockDefinition = {
  type: "code",
  label: "Code",
  description: "Code with syntax highlighting",
  schema: {
    fieldsets: [{ id: "default", title: "Code", fields: ["language", "filename", "code"] }],
    properties: {
      language: {
        title: "Language",
        type: "string",
        widget: "select",
        options: CODE_LANGUAGES.map(({ value, label }) => ({ value, label })),
        default: "text",
      },
      filename: {
        title: "File name",
        type: "string",
        widget: "text",
        default: "",
        placeholder: "astro.config.mjs",
        description: "Shown above the code. Optional.",
      },
      code: {
        title: "Code",
        type: "string",
        widget: "code",
        default: "",
      },
    },
  },
  defaults: {
    language: "text",
    filename: "",
    code: "",
  },
};
