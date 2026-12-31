import assert from "node:assert/strict";
import { test } from "node:test";

import { expectConsole } from "../../../support/console.ts";
import {
  AWAY,
  button,
  carried,
  carry,
  find,
  fire,
  landed,
  mount,
  note,
  ON_DOCK,
  ON_SAVE,
  pointer,
  spoken,
  wait,
} from "../../../support/hold.ts";

expectConsole(/Reduced Motion enabled/);

window.matchMedia = ((query: string) =>
  Object.assign(new EventTarget(), {
    matches: query.includes("reduce"),
    media: query,
  })) as never;

test("with reduced motion a carry fades in place and nothing flows", async () => {
  const { dock } = await mount([{ thing: note("a") }]);
  await carry("a", ...AWAY);
  assert.ok(carried());
  assert.ok(!find("[data-dock-hold-halo]"));
  await fire(window, pointer("pointermove", AWAY[0] + 60, AWAY[1]));
  await wait(40);
  assert.match(carried()!.style.transform, /rotate\(0deg\)/);

  const before = carried()!.style.transform;
  await fire(window, pointer("pointerup", AWAY[0] + 60, AWAY[1]));
  await wait(40);
  assert.equal(carried()?.style.transform ?? before, before);
  await landed();

  await carry("a", ...ON_SAVE);
  await fire(window, pointer("pointerup", ...ON_SAVE));
  await landed();
  assert.match(spoken(), /Saved/);

  await carry("a", ...ON_DOCK);
  await fire(window, pointer("pointerup", ...ON_DOCK));
  await landed();
  assert.equal(dock.hold.things.length, 1);
  assert.equal(button("Undo"), undefined);
});
