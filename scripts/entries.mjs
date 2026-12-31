const foundation = (name) => ({
  subpath: `./${name}`,
  source: `src/foundation/${name}/index.ts`,
  out: `${name}/index`,
  client: false,
});

const client = (subpath, source, out) => ({
  subpath,
  source,
  out,
  client: true,
});

const moduleEntry = (name) =>
  client(`./${name}`, `src/modules/${name}/index.ts`, `${name}/index`);

export const ENTRIES = [
  client(".", "src/index.ts", "index"),
  foundation("result"),
  foundation("events"),
  foundation("utils"),
  foundation("recipes"),
  foundation("server"),
  foundation("persist"),
  client("./router", "src/react/router/index.ts", "router/index"),
  client("./hooks", "src/react/hooks/index.ts", "hooks/index"),
  client("./theme", "src/react/theme/index.ts", "theme/index"),
  client(
    "./preferences",
    "src/react/preferences/index.ts",
    "preferences/index",
  ),
  client("./kernel", "src/core/kernel/index.ts", "kernel/index"),
  client("./error", "src/core/error/index.ts", "error/index"),
  client("./provider", "src/core/provider/index.ts", "provider/index"),
  client("./modules", "src/modules/index.ts", "modules/index"),
  moduleEntry("action"),
  moduleEntry("ambient"),
  {
    subpath: "./ambient/server",
    source: "src/modules/ambient/server/index.ts",
    out: "ambient/server/index",
    client: false,
  },
  {
    subpath: "./ambient/worker",
    source: "src/modules/ambient/worker/index.ts",
    out: "ambient/worker/index",
    client: false,
  },
  moduleEntry("controls"),
  moduleEntry("data"),
  moduleEntry("dock"),
  moduleEntry("media"),
  moduleEntry("navigation"),
  moduleEntry("scene"),
  moduleEntry("spotlight"),
];

export function buildExports() {
  return Object.fromEntries(
    ENTRIES.map((entry) => [
      entry.subpath,
      {
        types: `./dist/${entry.out}.d.ts`,
        import: `./dist/${entry.out}.js`,
        default: `./dist/${entry.out}.js`,
      },
    ]),
  );
}
