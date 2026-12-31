// Builds the package and fails on any warning, which tsup alone only prints.
import { spawn } from "node:child_process";

const WARNING = /\bwarn(ing)?\b|was ignored|▲/i;

const build = spawn("npm", ["run", "build"], {
  shell: process.platform === "win32",
});
let output = "";
for (const [stream, target] of [
  [build.stdout, process.stdout],
  [build.stderr, process.stderr],
]) {
  stream.on("data", (chunk) => {
    output += chunk;
    target.write(chunk);
  });
}
build.on("close", (code) => {
  const warnings = output.split("\n").filter((line) => WARNING.test(line));
  if (warnings.length > 0) {
    console.error(`\nBuild printed ${warnings.length} warning line(s):`);
    for (const line of warnings) console.error(`  ${line.trim()}`);
  }
  process.exit(code || (warnings.length > 0 ? 1 : 0));
});
