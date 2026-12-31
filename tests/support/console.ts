declare global {
  var expectedConsole: RegExp[];
}

/** Lets this test file's own, deliberate console errors and warnings pass. */
export function expectConsole(...patterns: RegExp[]): void {
  globalThis.expectedConsole.push(...patterns);
}
