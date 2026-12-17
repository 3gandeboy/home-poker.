const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const htmlPath = path.join(__dirname, "../public/index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const scripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)]
  .map((match) => match[1])
  .filter((source) => source.trim());

if (!scripts.length) throw new Error("No inline browser script found");
scripts.forEach((source, index) => new vm.Script(source, { filename: `public/index.html:inline-${index + 1}` }));
process.stdout.write(`Validated ${scripts.length} inline browser script(s).\\n`);
