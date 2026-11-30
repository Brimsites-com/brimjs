import { defineBlock } from "@brimsites/brimjs";
import Quote from "./Quote.astro";

/** The site's own blocks: the owner adds them to blocks fields beside Brim's (see the project's content). */
export const quote = defineBlock({
  type: "quote",
  label: "Quote",
  description: "A quote and who said it",
  fields: [
    { name: "text", label: "Quote", type: "textarea" },
    { name: "author", label: "Author", type: "text" },
    { name: "highlight", label: "Bigger", type: "checkbox" },
  ],
  component: Quote,
});

export const blocks = [quote];
