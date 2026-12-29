import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(root, "docs");
const buildDir = path.join(root, "dist-docs");
const assetsDir = path.join(docsDir, "assets");

if (!fs.existsSync(path.join(buildDir, "index.html"))) {
  throw new Error("dist-docs/index.html is missing. Run the docs Vite build first.");
}

const staticApi = fs.readFileSync(path.join(docsDir, "static-api.js"));
const nojekyll = fs.existsSync(path.join(docsDir, ".nojekyll"))
  ? fs.readFileSync(path.join(docsDir, ".nojekyll"))
  : Buffer.from("");

fs.rmSync(assetsDir, { recursive: true, force: true });
fs.mkdirSync(assetsDir, { recursive: true });

for (const file of fs.readdirSync(path.join(buildDir, "assets"))) {
  fs.copyFileSync(path.join(buildDir, "assets", file), path.join(assetsDir, file));
}

let html = fs.readFileSync(path.join(buildDir, "index.html"), "utf8");
if (!html.includes("static-api.js")) {
  html = html.replace(
    '<script type="module"',
    '<script src="./static-api.js"></script>\n    <script type="module"',
  );
}
fs.writeFileSync(path.join(docsDir, "index.html"), html);
fs.writeFileSync(path.join(docsDir, "static-api.js"), staticApi);
fs.writeFileSync(path.join(docsDir, ".nojekyll"), nojekyll);

fs.rmSync(buildDir, { recursive: true, force: true });
console.log("Published GitHub Pages demo to docs/");
