import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { makeTempDir, node, removeDir, write } from "./support/fixture.ts";

const SCRIPT = path.resolve("scripts/check-architecture.mjs");
const STRUCTURE = path.resolve("scripts/check-structure.mjs");

function runFixture(files: Record<string, string>, script = SCRIPT) {
  const dir = makeTempDir("arch");
  try {
    for (const [file, content] of Object.entries(files)) {
      write(dir, file, content);
    }
    return node(dir, script);
  } finally {
    removeDir(dir);
  }
}

describe("layers and module isolation", () => {
  test("rejects an upward import", () => {
    const result = runFixture({
      "src/core/kernel/index.ts": "export const k = 1;\n",
      "src/react/x.ts": 'import { k } from "@/core/kernel";\nexport { k };\n',
    });
    assert.equal(result.code, 1);
    assert.ok(
      result.stderr.includes(
        "Layer violation: src/react/x.ts (react) imports src/core/kernel/index.ts (core)",
      ),
      result.stderr,
    );
  });

  test("rejects a type-only upward import", () => {
    const result = runFixture({
      "src/core/kernel/index.ts": "export type K = 1;\n",
      "src/react/x.ts":
        'import type { K } from "@/core/kernel";\nexport type X = K;\n',
    });
    assert.equal(result.code, 1);
    assert.ok(result.stderr.includes("Layer violation"), result.stderr);
  });

  test("rejects a cross-module deep import even when declared in uses", () => {
    const result = runFixture({
      "src/modules/a/module.tsx":
        'export const a = { id: "a", uses: ["b"] };\nimport { x } from "../b/x";\nexport { x };\n',
      "src/modules/b/x.ts": "export const x = 1;\n",
    });
    assert.equal(result.code, 1);
    assert.ok(
      result.stderr.includes(
        'Module isolation: src/modules/a/module.tsx imports internals of module "b"; import "@/modules/b" and declare it in uses',
      ),
      result.stderr,
    );
  });

  test("allows a declared import of another module's public barrel", () => {
    const result = runFixture({
      "src/modules/a/module.tsx":
        'import { x } from "@/modules/b";\nexport const a = { id: "a", uses: ["b"], x };\n',
      "src/modules/b/index.ts": 'export { x } from "./x";\n',
      "src/modules/b/x.ts": "export const x = 1;\n",
    });
    assert.equal(result.code, 0, result.stderr);
  });

  test("rejects an undeclared import of another module's public barrel", () => {
    const result = runFixture({
      "src/modules/a/module.tsx":
        'import { x } from "@/modules/b";\nexport const a = { id: "a", x };\n',
      "src/modules/b/index.ts": 'export { x } from "./x";\n',
      "src/modules/b/x.ts": "export const x = 1;\n",
    });
    assert.equal(result.code, 1);
    assert.ok(
      result.stderr.includes(
        'Module "a" reads "b" but does not list it in `uses`',
      ),
      result.stderr,
    );
  });

  test("allows the barrels to import anything", () => {
    const result = runFixture({
      "src/core/kernel/index.ts": "export const k = 1;\n",
      "src/modules/a/x.ts": "export const a = 1;\n",
      "src/modules/b/x.ts": "export const b = 1;\n",
      "src/modules/index.ts":
        'export { a } from "./a/x";\nexport { b } from "./b/x";\n',
      "src/index.ts":
        'export { k } from "@/core/kernel";\nexport { a, b } from "@/modules";\n',
    });
    assert.equal(result.code, 0, result.stderr);
  });

  test("rejects react in foundation", () => {
    const result = runFixture({
      "src/foundation/x.ts":
        'import { useState } from "react";\nexport { useState };\n',
    });
    assert.equal(result.code, 1);
    assert.ok(
      result.stderr.includes(
        "Foundation purity: src/foundation/x.ts imports react",
      ),
      result.stderr,
    );
  });
});

describe("file structure", () => {
  const check = (files: Record<string, string>) => {
    const { code, stderr } = runFixture(files, STRUCTURE);
    return { code, stderr };
  };
  const unit = {
    "src/core/kernel/index.ts": 'export { k } from "./kernel";\n',
    "src/core/kernel/kernel.ts": "export const k = 1;\n",
  };
  const rejects = (files: Record<string, string>, message: string) => {
    const { code, stderr } = check({ ...unit, ...files });
    assert.equal(code, 1);
    assert.ok(stderr.includes(message), stderr);
  };

  test("accepts a unit with a door and its test", () => {
    const { code, stderr } = check({
      ...unit,
      "tests/core/kernel.test.ts": "export {};\n",
    });
    assert.equal(code, 0, stderr);
  });

  test("rejects a unit without a door and a door with code", () => {
    rejects(
      { "src/core/error/error.ts": "export const e = 1;\n" },
      "Door: src/core/error has no index.ts.",
    );
    rejects(
      { "src/core/error/index.ts": "export const e = 1;\n" },
      "Door: src/core/error/index.ts holds code",
    );
  });

  test("rejects a unit name in two layers", () => {
    rejects(
      { "src/react/kernel/index.ts": 'export { k } from "./kernel";\n' },
      'Unit: "kernel" is in two layers',
    );
  });

  test("rejects a prefix shared by neighbours", () => {
    rejects(
      {
        "src/core/kernel/page.ts": "export const p = 1;\n",
        "src/core/kernel/page-state.ts": "export const s = 1;\n",
      },
      "belong in page/",
    );
  });

  test("rejects a hook file without a hook name and the reverse", () => {
    rejects(
      { "src/core/kernel/focus.ts": "export function useFocus() {}\n" },
      "Hook file: src/core/kernel/focus.ts exports only hooks",
    );
    rejects(
      { "src/core/kernel/use-focus.ts": "export const focus = 1;\n" },
      "Hook file: src/core/kernel/use-focus.ts exports no hook",
    );
  });

  test("rejects a deep import of what the door exports", () => {
    rejects(
      {
        "src/core/error/index.ts": 'export { e } from "./error";\n',
        "src/core/error/error.ts":
          'import { k } from "@/core/kernel/kernel";\nexport const e = k;\n',
      },
      '"@/core/kernel" exports the same names',
    );
  });

  test("allows a deep import of a helper the door leaves out", () => {
    const { code, stderr } = check({
      ...unit,
      "src/core/kernel/internal.ts": "export const i = 1;\n",
      "src/core/error/index.ts": 'export { e } from "./error";\n',
      "src/core/error/error.ts":
        'import { i } from "@/core/kernel/internal";\nexport const e = i;\n',
    });
    assert.equal(code, 0, stderr);
  });

  test("rejects a test without a source", () => {
    rejects(
      { "tests/core/gone.test.ts": "export {};\n" },
      "Tests: tests/core/gone.test.ts has no source",
    );
  });
});

describe("package architecture boundaries", () => {
  test("the server-safe ui entry never reaches React", () => {
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const content = fs.readFileSync(file, "utf8");
      assert.ok(
        !/from "react"|from "@omerdlw\/motion|"use client"/.test(content),
        `${file} pulls React into design/recipes`,
      );
      for (const match of content.matchAll(
        /^\s*(?:import|export)\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)"/gm,
      )) {
        const base = path.resolve(path.dirname(file), match[1]);
        const next = [
          `${base}.ts`,
          `${base}.tsx`,
          path.join(base, "index.ts"),
        ].find((candidate) => fs.existsSync(candidate));
        if (next) visit(next);
      }
    };
    visit(path.resolve("src/foundation/recipes/index.ts"));
    assert.ok(seen.has(path.resolve("src/foundation/recipes/recipes.ts")));
  });

  test("architecture check script runs without cycles or undeclared peers", () => {
    const result = execSync("node scripts/check-architecture.mjs", {
      encoding: "utf8",
    });
    assert.ok(result.includes("Architecture check passed"), result);
  });

  test("every unit follows the file structure", () => {
    const result = execSync("node scripts/check-structure.mjs", {
      encoding: "utf8",
    });
    assert.ok(result.includes("Structure check passed"), result);
  });

  test("tsconfig paths match scripts/entries.mjs", async () => {
    const { ENTRIES } = await import("../scripts/entries.mjs");
    const { compilerOptions } = JSON.parse(
      fs.readFileSync("tsconfig.json", "utf8"),
    );
    const { "@/*": _, ...paths } = compilerOptions.paths;
    assert.deepEqual(
      paths,
      Object.fromEntries(
        ENTRIES.map(({ source, subpath }) => [
          `@omerdlw/core${subpath.slice(1)}`,
          [`./${source}`],
        ]),
      ),
    );
  });

  test("package exports match scripts/entries.mjs", () => {
    execSync("node scripts/sync-exports.mjs --check", { encoding: "utf8" });
  });

  test("every non-client entry source is in foundation/ or an ambient server/worker entry", async () => {
    const { ENTRIES } = await import("../scripts/entries.mjs");
    for (const entry of ENTRIES.filter((e: { client: boolean }) => !e.client)) {
      assert.ok(
        entry.source.startsWith("src/foundation/") ||
          /^src\/modules\/ambient\/(server|worker)\//.test(entry.source),
        `${entry.subpath} is server-safe but lives in ${entry.source}`,
      );
    }
  });

  test("exports has exactly the 6.0 subpaths", () => {
    const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
    assert.deepEqual(
      Object.keys(pkg.exports).sort(),
      [
        ".",
        "./result",
        "./events",
        "./utils",
        "./recipes",
        "./server",
        "./persist",
        "./preferences",
        "./router",
        "./hooks",
        "./theme",
        "./kernel",
        "./error",
        "./provider",
        "./modules",
        "./action",
        "./ambient",
        "./ambient/server",
        "./ambient/worker",
        "./controls",
        "./data",
        "./dock",
        "./media",
        "./navigation",
        "./scene",
        "./spotlight",
      ].sort(),
    );
  });
});
