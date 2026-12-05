// Build with a fresh build id written to public/version.json, so open pages can
// notice a new deploy and refresh themselves.
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const build = String(Date.now());
writeFileSync(path.join(root, "public", "version.json"), JSON.stringify({ build }) + "\n");

const result = spawnSync("npx", ["vite", "build"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, VITE_BUILD_ID: build },
});
process.exit(result.status ?? 1);
