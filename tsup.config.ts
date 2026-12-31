import path from "node:path";
import { defineConfig, type Options } from "tsup";

import { ENTRIES } from "./scripts/entries.mjs";
import { reactCompiler } from "./scripts/esbuild-react-compiler.mjs";

const entryMap = (client: boolean) =>
  Object.fromEntries(
    ENTRIES.filter((entry) => entry.client === client).map((entry) => [
      entry.out,
      entry.source,
    ]),
  );

interface CompilerEvent {
  filename: string;
  kind: string;
  reason?: string;
}

const COMPILE_INCLUDE = /src\/(react|core|modules)\/.*\.tsx?$/;

function createCompiler() {
  const events: CompilerEvent[] = [];
  return {
    plugin: reactCompiler({
      include: COMPILE_INCLUDE,
      report: (event: CompilerEvent) => events.push(event),
    }),
    print(label: string) {
      const compiled = events.filter((e) => e.kind === "CompileSuccess");
      // Any other failure stops the build (panicThreshold), so what is left
      // here was opted out with "use no memo".
      const optedOut = new Set(
        events
          .filter((e) => e.kind !== "CompileSuccess")
          .map((e) => path.relative(process.cwd(), e.filename)),
      );
      console.log(
        `React Compiler (${label}): ${compiled.length} compiled, ${optedOut.size} opted out`,
      );
      for (const location of optedOut) console.log(`  ${location}`);
    },
  };
}

const serverCompiler = createCompiler();
const clientCompiler = createCompiler();

const shared: Options = {
  format: ["esm"],
  dts: false,
  clean: false,
  splitting: true,
  external: [
    "react",
    "react-dom",
    "@omerdlw/motion",
    "@omerdlw/motion/drag",
    "@omerdlw/motion/react",
    "@omerdlw/motion/values",
    "tailwind-merge",
  ],
};

export default defineConfig([
  {
    ...shared,
    entry: entryMap(false),
    esbuildPlugins: [serverCompiler.plugin],
    onSuccess() {
      serverCompiler.print("server entries");
      return Promise.resolve();
    },
  },
  {
    ...shared,
    banner: {
      js: '"use client";',
    },
    entry: entryMap(true),
    esbuildPlugins: [clientCompiler.plugin],
    onSuccess() {
      clientCompiler.print("client entries");
      return Promise.resolve();
    },
  },
]);
