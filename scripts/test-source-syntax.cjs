const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const sourceRoots = ["app", "components", "lib", "workers"];
const extraSourceFiles = ["next.config.ts"];
const declarationFiles = ["next-env.d.ts"];
const files = [];
const declarations = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) files.push(absolute);
    else if (entry.name.endsWith(".d.ts")) declarations.push(absolute);
  }
}

for (const directory of sourceRoots) walk(path.join(root, directory));
for (const file of extraSourceFiles) files.push(path.join(root, file));
for (const file of declarationFiles) declarations.push(path.join(root, file));

const failures = [];
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  const result = ts.transpileModule(source, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.Preserve,
      isolatedModules: true
    }
  });
  for (const diagnostic of result.diagnostics ?? []) {
    if (diagnostic.category !== ts.DiagnosticCategory.Error) continue;
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");
    failures.push(`${path.relative(root, file)}: ${message}`);
  }
}

// Declaration files are parsed directly; transpileModule is intended for source
// modules and can throw an internal Debug Failure when given .d.ts input.
for (const file of declarations) {
  const source = fs.readFileSync(file, "utf8");
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  for (const diagnostic of parsed.parseDiagnostics ?? []) {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");
    failures.push(`${path.relative(root, file)}: ${message}`);
  }
}

assert.equal(files.length + declarations.length > 0, true, "source files should be discovered");
assert.deepEqual(failures, [], failures.join("\n"));
const declarationLabel = declarations.length === 1 ? "declaration file" : "declaration files";
console.log(`Source syntax tests passed (${files.length} TypeScript/TSX modules and ${declarations.length} ${declarationLabel}; zero syntax diagnostics).`);
