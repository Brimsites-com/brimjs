#!/usr/bin/env node
/**
 * Copies the documentation (`docs/` at the root of the repository) into the package before it is packed, so a site
 * has it at node_modules/@brimsites/brimjs/docs/: AI agents working on a site read it there instead of the source.
 * The copy is not kept in git.
 */
import { cpSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../../docs/", import.meta.url));
const target = fileURLToPath(new URL("../docs/", import.meta.url));
if (!existsSync(source)) throw new Error(`There is no documentation at ${source}.`);
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true, filter: (path) => !path.includes("/.") });
console.log("Copied the documentation into docs/.");
