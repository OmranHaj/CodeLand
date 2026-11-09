// Bundles React + React DOM into one plain script for the React lessons' preview iframe:
// public/react-preview-runtime.js (generated, not committed). Runs before `npm run dev` and `npm run build`.
import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";

const here = dirname(fileURLToPath(import.meta.url));
const entry = resolve(here, "../src/services/reactPreview/runtimeEntry.js");
const target = resolve(here, "../public/react-preview-runtime.js");

const bundle = await rolldown({
  input: entry,
  platform: "browser",
  logLevel: "warn",
  transform: { define: { "process.env.NODE_ENV": '"production"' } },
});
const { output } = await bundle.generate({ format: "iife", minify: true });
await bundle.close();

await writeFile(target, output[0].code);
console.log(`Wrote ${target} (${(output[0].code.length / 1024).toFixed(0)} KB)`);
