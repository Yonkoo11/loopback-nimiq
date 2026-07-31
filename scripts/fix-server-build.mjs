import { readFile, writeFile } from "node:fs/promises";

const path = new URL("../dist-server/index.js", import.meta.url);
const source = await readFile(path, "utf8");
const corrected = source.replace('from "sqlite";', 'from "node:sqlite";');
if (source === corrected)
  throw new Error("Expected tsup node:sqlite rewrite was not found.");
await writeFile(path, corrected);
