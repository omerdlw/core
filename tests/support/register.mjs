import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "node:util";
import ts from "typescript";

import { ENTRIES } from "../../scripts/entries.mjs";

const SRC_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../src",
);
const CANDIDATE_SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  "/index.ts",
  "/index.tsx",
  ".js",
  "/index.js",
];

const PUBLIC_SOURCES = new Map(
  ENTRIES.map((entry) => [
    entry.subpath,
    path.resolve(SRC_ROOT, "..", entry.source),
  ]),
);
const USE_DIST = process.env.CORE_TARGET === "dist";

function resolveFile(basePath) {
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = basePath + suffix;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const SERVER_ONLY_STUB_URL = "core-test:server-only";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: SERVER_ONLY_STUB_URL, shortCircuit: true };
    }
    let basePath = null;
    if (
      !USE_DIST &&
      (specifier === "@omerdlw/core" || specifier.startsWith("@omerdlw/core/"))
    ) {
      const subpath =
        specifier === "@omerdlw/core"
          ? "."
          : `./${specifier.slice("@omerdlw/core/".length)}`;
      const source = PUBLIC_SOURCES.get(subpath);
      if (!source) {
        throw new Error(`"${specifier}" is not a public entry point.`);
      }
      return { url: pathToFileURL(source).href, shortCircuit: true };
    } else if (specifier.startsWith("@/")) {
      basePath = path.join(SRC_ROOT, specifier.slice(2));
    } else if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      basePath = path.resolve(
        path.dirname(fileURLToPath(context.parentURL)),
        specifier,
      );
    }

    if (basePath) {
      const file = resolveFile(basePath);
      if (file) {
        return { url: pathToFileURL(file).href, shortCircuit: true };
      }
    }

    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (!specifier.startsWith(".") && !specifier.endsWith(".js")) {
        return nextResolve(`${specifier}.js`, context);
      }
      throw error;
    }
  },

  load(url, context, nextLoad) {
    if (url === SERVER_ONLY_STUB_URL) {
      return { format: "module", source: "export {};", shortCircuit: true };
    }
    if (!/\.tsx?$/.test(url) || !url.startsWith("file:")) {
      return nextLoad(url, context);
    }
    const filename = fileURLToPath(url);
    const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        sourceMap: false,
        inlineSourceMap: true,
      },
      fileName: filename,
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});

// A console error or warning nobody asked for fails the file that caused it.
// A test that provokes one on purpose names it with expectConsole().
// Node 22 and 24 announce their own experimental APIs, such as MockTimers, here.
globalThis.expectedConsole = [/^\(node:\d+\) ExperimentalWarning:/];
for (const level of ["error", "warn"]) {
  console[level] = (...args) => {
    const text = format(...args);
    if (globalThis.expectedConsole.some((pattern) => pattern.test(text)))
      return;
    process.exitCode = 1;
    process.stderr.write(`UNEXPECTED console.${level}: ${text}\n`);
  };
}
