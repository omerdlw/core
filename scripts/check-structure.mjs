import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

import { ENTRIES } from "./entries.mjs";

const LAYERS = ["foundation", "react", "core", "modules"];
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HOOK = /^use[A-Z]/;
const HOOK_FILES = new Set(["hooks", "motion"]);

const problems = [];
const posix = (file) => file.split(path.sep).join("/");
const stem = (file) => path.basename(file).split(".")[0];
const isCode = (name) => /\.tsx?$/.test(name);

function readTree(root, tree = new Map()) {
  if (!fs.existsSync(root)) return tree;
  const entries = fs
    .readdirSync(root, { withFileTypes: true })
    .filter(({ name }) => !name.startsWith("."));
  tree.set(posix(root), entries);
  for (const entry of entries)
    if (entry.isDirectory()) readTree(path.join(root, entry.name), tree);
  return tree;
}

const hasExport = (node) =>
  node.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) ??
  false;

const isTypeOnly = (node) =>
  ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node);

const isDirective = (node) =>
  ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression);

function declaredNames(node) {
  if (node.name) return [node.name.text];
  return (node.declarationList?.declarations ?? []).map(({ name }) =>
    name.getText(),
  );
}

function hasJsx(node) {
  if (
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node)
  )
    return true;
  return ts.forEachChild(node, (child) => hasJsx(child) || undefined) ?? false;
}

const parse = (file) =>
  ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );

const src = readTree("src");
const codeFiles = [...src].flatMap(([dir, entries]) =>
  entries
    .filter((entry) => entry.isFile() && isCode(entry.name))
    .map(({ name }) => `${dir}/${name}`),
);
const fileSet = new Set(codeFiles);

for (const root of ["src", "tests", "docs", "scripts"]) {
  for (const [dir, entries] of readTree(root)) {
    for (const entry of entries) {
      if (!KEBAB.test(stem(entry.name)) && entry.name !== "README.md")
        problems.push(`Name: ${dir}/${entry.name} is not kebab-case.`);
    }
  }
}

const units = new Map();
for (const layer of LAYERS) {
  for (const entry of src.get(`src/${layer}`) ?? []) {
    const unit = `src/${layer}/${entry.name}`;
    if (!entry.isDirectory()) {
      if (layer !== "modules")
        problems.push(`Unit: ${unit} stands outside a unit folder.`);
      continue;
    }
    if (units.has(entry.name))
      problems.push(
        `Unit: "${entry.name}" is in two layers, ${units.get(entry.name)} and ${unit}.`,
      );
    else units.set(entry.name, unit);
    if (!fileSet.has(`${unit}/index.ts`))
      problems.push(`Door: ${unit} has no index.ts.`);
    if (layer === "modules" && !fileSet.has(`${unit}/module.tsx`))
      problems.push(`Module: ${unit} has no module.tsx.`);
  }
}

for (const [dir, entries] of src) {
  const byPrefix = Map.groupBy(
    entries.filter(({ name }) => !name.startsWith("use-")),
    ({ name }) => stem(name).split("-")[0],
  );
  for (const [prefix, group] of byPrefix) {
    if (dir === "src/modules" || group.length < 2) continue;
    problems.push(
      `Shared prefix: ${group.map(({ name }) => name).join(", ")} in ${dir} belong in ${prefix}/.`,
    );
  }
}

for (const file of codeFiles) {
  const source = parse(file);
  const name = stem(file);
  const code = source.statements.filter(
    (node) =>
      !ts.isImportDeclaration(node) &&
      !ts.isExportDeclaration(node) &&
      !isDirective(node),
  );
  if (name === "index") {
    if (file.endsWith(".tsx") || code.length > 0)
      problems.push(`Door: ${file} holds code; an index only exports.`);
    continue;
  }
  const values = code
    .filter((node) => hasExport(node) && !isTypeOnly(node))
    .flatMap(declaredNames);
  const hooks = values.filter((value) => HOOK.test(value));
  if (name.startsWith("use-") && hooks.length === 0)
    problems.push(`Hook file: ${file} exports no hook.`);
  if (
    hooks.length > 0 &&
    hooks.length === values.length &&
    !name.startsWith("use-") &&
    !HOOK_FILES.has(name)
  )
    problems.push(
      `Hook file: ${file} exports only hooks; name it use-*.ts or hooks.ts.`,
    );
  if (file.endsWith(".ts") && hasJsx(source))
    problems.push(`JSX: ${file} holds JSX; name it .tsx.`);
}

const unitOf = (file) => {
  const parts = file.split("/");
  return parts.length > 3 ? parts.slice(0, 3).join("/") : null;
};

const resolve = (base) =>
  [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((candidate) =>
    fileSet.has(candidate),
  );

const target = (file, specifier) => {
  if (specifier.startsWith("@/")) return resolve(`src/${specifier.slice(2)}`);
  if (specifier.startsWith("."))
    return resolve(posix(path.join(path.dirname(file), specifier)));
  return undefined;
};

function exportedNames(file, seen = new Set()) {
  if (!fileSet.has(file) || seen.has(file)) return new Set();
  seen.add(file);
  const names = new Set();
  for (const node of parse(file).statements) {
    if (ts.isExportDeclaration(node)) {
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const { name } of node.exportClause.elements) names.add(name.text);
      } else if (node.moduleSpecifier) {
        const next = target(file, node.moduleSpecifier.text);
        for (const name of exportedNames(next, seen)) names.add(name);
      }
    } else if (hasExport(node)) {
      for (const name of declaredNames(node)) names.add(name);
    }
  }
  return names;
}

const doors = new Map();
const doorOf = (unit) => {
  if (!doors.has(unit)) doors.set(unit, exportedNames(`${unit}/index.ts`));
  return doors.get(unit);
};

for (const file of codeFiles) {
  const own = unitOf(file);
  if (!own) continue;
  for (const node of parse(file).statements) {
    const specifier = node.moduleSpecifier?.text;
    const to = specifier && target(file, specifier);
    const unit = to && unitOf(to);
    if (!unit) continue;
    if (unit === own) {
      if (specifier.startsWith("@/"))
        problems.push(
          `Inside a unit: ${file} imports "${specifier}"; use a relative path.`,
        );
      continue;
    }
    if (to === `${unit}/index.ts`) continue;
    const names = (node.importClause?.namedBindings ?? node.exportClause)
      ?.elements;
    if (!names?.length) continue;
    const door = doorOf(unit);
    if (
      names.every(({ name, propertyName }) =>
        door.has((propertyName ?? name).text),
      )
    )
      problems.push(
        `Door: ${file} imports "${specifier}"; "@/${unit.slice(4)}" exports the same names.`,
      );
  }
}

for (const layer of LAYERS) {
  for (const entry of readTree(`tests/${layer}`).get(`tests/${layer}`) ?? []) {
    if (!fs.existsSync(`src/${layer}/${stem(entry.name)}`))
      problems.push(
        `Tests: tests/${layer}/${entry.name} has no source at src/${layer}/${stem(entry.name)}.`,
      );
  }
}

if (fs.existsSync("docs/reference")) {
  const subpaths = new Set(ENTRIES.map(({ subpath }) => subpath.slice(2)));
  for (const name of fs.readdirSync("docs/reference")) {
    if (name !== "README.md" && !subpaths.has(stem(name)))
      problems.push(`Reference: docs/reference/${name} matches no entry.`);
  }
}

if (problems.length > 0) {
  console.error(`Structure check failed:\n\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(
  `Structure check passed (${codeFiles.length} files, ${units.size} units, one door each).`,
);
