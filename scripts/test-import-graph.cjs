const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { builtinModules } = require("node:module");

const root = path.resolve(__dirname, "..");
const codeExtensions = new Set([".ts", ".tsx", ".js", ".jsx", ".cjs", ".mjs"]);
const sourceFiles = [];
const packageManifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const declaredPackages = new Set([...Object.keys(packageManifest.dependencies ?? {}), ...Object.keys(packageManifest.devDependencies ?? {})]);
const builtins = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));
const externalPackages = new Set();
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git") continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute);
    else if (entry.isFile() && codeExtensions.has(path.extname(entry.name))) sourceFiles.push(absolute);
  }
}
walk(root);

const unresolved = [];
let localImportCount = 0;
function resolveLocalImport(fromFile, specifier) {
  const base = specifier.startsWith("@/")
    ? path.join(root, specifier.slice(2))
    : path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base];
  for (const extension of [".ts", ".tsx", ".js", ".jsx", ".cjs", ".mjs", ".json", ".css"]) candidates.push(`${base}${extension}`);
  for (const extension of [".ts", ".tsx", ".js", ".jsx"]) candidates.push(path.join(base, `index${extension}`));
  return candidates.some((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
}

for (const file of sourceFiles) {
  const source = fs.readFileSync(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node) => {
    let specifier = null;
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      specifier = node.moduleSpecifier.text;
    } else if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) {
      const expression = node.expression;
      if (expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(expression) && expression.text === "require")) specifier = node.arguments[0].text;
    }
    if (specifier && (specifier.startsWith("@/") || specifier.startsWith("."))) {
      localImportCount += 1;
      if (!resolveLocalImport(file, specifier)) unresolved.push(`${path.relative(root, file)} -> ${specifier}`);
    } else if (specifier && !specifier.startsWith("@/")) {
      const externalName = specifier.startsWith("node:") ? specifier.slice(5) : specifier;
      const segments = externalName.split("/");
      const packageName = externalName.startsWith("@") ? segments.slice(0, 2).join("/") : segments[0];
      if (!builtins.has(packageName)) externalPackages.add(packageName);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.equal(ast.parseDiagnostics.length, 0, `TypeScript parser diagnostics in ${path.relative(root, file)}`);
}

assert.deepEqual(unresolved, [], `Unresolved local imports: ${unresolved.join(", ")}`);
const undeclaredPackages = [...externalPackages].filter((name) => !declaredPackages.has(name));
assert.deepEqual(undeclaredPackages, [], `External packages missing from package.json: ${undeclaredPackages.join(", ")}`);
console.log(`Import/dependency graph passed (${sourceFiles.length} source/script modules, ${localImportCount} local imports, ${externalPackages.size} declared external packages, 0 unresolved paths).`);
