import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { createDockGuardRegistry } from "../../../../src/modules/dock/routing/guards.ts";

describe("dock guards", () => {
  let guards;
  beforeEach(() => (guards = createDockGuardRegistry()));
  const registerGuard = (guard) => guards.register(guard);
  const checkGuards = (to, from) => guards.check(to, from);
  const getDockGuardCount = () => guards.count();

  describe("dock navigation guards", () => {
    test("no guards: navigation is allowed", async () => {
      assert.deepEqual(await checkGuards("/to", "/from"), { blocked: false });
    });

    test("a boolean guard blocks while true", async () => {
      registerGuard({ when: true, message: "Unsaved changes" });
      const result = await checkGuards("/to", "/from");
      assert.equal(result.blocked, true);
      assert.equal(result.message, "Unsaved changes");
      assert.equal(result.reason, "blocked");
      assert.equal(typeof result.guardId, "number");
    });

    test("a guard without a message uses the default prompt", async () => {
      registerGuard({ when: true });
      const result = await checkGuards("/to", "/from");
      assert.equal(result.message, "Are you sure you want to leave this page?");
    });

    test("predicate guards receive the destination and origin, sync or async", async () => {
      const seen: any[] = [];
      registerGuard({
        when: (to, from) => {
          seen.push([to, from]);
          return to === "/blocked";
        },
      });
      registerGuard({ when: async (to) => to === "/async-blocked" });

      assert.equal((await checkGuards("/ok", "/here")).blocked, false);
      assert.equal((await checkGuards("/blocked", "/here")).blocked, true);
      assert.equal(
        (await checkGuards("/async-blocked", "/here")).blocked,
        true,
      );
      assert.deepEqual(seen[0], ["/ok", "/here"]);
    });

    test("the first blocking guard wins and later guards are not evaluated", async () => {
      let secondEvaluated = false;
      const firstUnregister = registerGuard({ when: true, message: "first" });
      registerGuard({
        when: () => {
          secondEvaluated = true;
          return true;
        },
        message: "second",
      });
      assert.equal((await checkGuards("/to", "/from")).message, "first");
      assert.equal(secondEvaluated, false);

      firstUnregister();
      assert.equal((await checkGuards("/to", "/from")).message, "second");
    });

    test("onBlock is told which navigation was blocked", async () => {
      const blocked: any[] = [];
      registerGuard({
        when: true,
        message: "m",
        onBlock: (info) => blocked.push(info),
      });
      const { guardId } = await checkGuards("/to", "/from");
      assert.deepEqual(blocked, [
        { from: "/from", guardId, message: "m", to: "/to" },
      ]);
    });

    test("a throwing onBlock still blocks", async (t) => {
      t.mock.method(console, "error", () => {});
      registerGuard({
        when: true,
        onBlock: () => {
          throw new Error("handler failed");
        },
      });
      assert.equal((await checkGuards("/to", "/from")).blocked, true);
    });

    test("a guard whose predicate throws fails closed and reports why", async (t) => {
      t.mock.method(console, "error", () => {});
      const blocked: any[] = [];
      registerGuard({
        when: () => {
          throw new Error("predicate failed");
        },
        message: "Unsaved changes",
        onBlock: (info) => blocked.push(info.message),
      });
      const result = await checkGuards("/to", "/from");
      assert.equal(result.blocked, true);
      assert.equal(result.reason, "error");
      assert.equal(result.message, "Unsaved changes");
      assert.deepEqual(
        blocked,
        ["Unsaved changes"],
        "the block is surfaced like any other",
      );
      assert.equal(
        (console.error as any).mock.callCount(),
        1,
        "the failure is logged",
      );
    });

    test("an async predicate that rejects also fails closed", async (t) => {
      t.mock.method(console, "error", () => {});
      registerGuard({ when: async () => Promise.reject(new Error("offline")) });
      const result = await checkGuards("/to", "/from");
      assert.deepEqual([result.blocked, result.reason], [true, "error"]);
    });

    test("unregister removes exactly one guard and is idempotent", async () => {
      const unregister = registerGuard({ when: true });
      registerGuard({ when: false });
      assert.equal(getDockGuardCount(), 2);
      unregister();
      unregister();
      assert.equal(getDockGuardCount(), 1);
      assert.equal((await checkGuards("/to", "/from")).blocked, false);
    });
  });
});
