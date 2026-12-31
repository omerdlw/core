import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { createElement as hh } from "react";

import {
  EVENT_TYPES,
  globalEvents,
} from "../../../src/foundation/events/index.ts";
import { USER_MESSAGES } from "../../../src/foundation/utils/index.ts";
import { OVERLAY_STATUS_STORAGE_KEY } from "../../../src/modules/dock/constants.ts";
import {
  subscribeToApiErrorStatusEvents,
  subscribeToApplicationErrorStatusEvents,
} from "../../../src/modules/dock/status/events.tsx";
import {
  applyStatusOverlay,
  clearPersistedOverlayStatus,
  createConnectionStatus,
  createOverlayStatus,
  isEquivalentOverlayStatus,
  isErrorStatus,
  isPersistableOverlayStatus,
  persistOverlayStatus,
  resolveStatusPriority,
  restorePersistedOverlayStatus,
} from "../../../src/modules/dock/status/model.tsx";

describe("dock status", () => {
  const offs: any[] = [];
  afterEach(() => {
    offs.splice(0).forEach((off) => off());
    mock.timers.reset();
  });

  function watchAppErrors() {
    const statuses: any[] = [];
    offs.push(
      subscribeToApplicationErrorStatusEvents({
        clearStatus: () => {},
        dispatchOfflineEvent: () => {},
        updateStatus: (status) => statuses.push(status),
      }),
    );
    return statuses;
  }

  function watchApiErrors() {
    const statuses: any[] = [];
    const timer = { current: null };
    offs.push(
      subscribeToApiErrorStatusEvents({
        apiErrorQueueRef: { current: [] as any[] },
        batchTimerRef: timer,
        clearStatus: () => {},
        clearTimer: (ref) => (clearTimeout as any)(ref.current),
        updateStatus: (status) => statuses.push(status),
      }),
    );
    return statuses;
  }

  describe("dock application error status", () => {
    test("shows the supplied user-safe message, never the raw error", () => {
      const statuses = watchAppErrors();

      globalEvents.emit(EVENT_TYPES.APP_ERROR, {
        error: new TypeError(
          "Cannot read properties of undefined (reading 'x')",
        ),
        message: "Couldn't save your changes",
      });

      assert.equal(statuses.length, 1);
      assert.equal(statuses[0].title, "Something went wrong");
      assert.equal(statuses[0].description, "Couldn't save your changes");
    });

    test("without a message it derives one that hides internals", () => {
      const statuses = watchAppErrors();

      globalEvents.emit(EVENT_TYPES.APP_ERROR, {
        error: new Error("ECONNREFUSED 10.0.0.4:5432"),
      });

      assert.equal(statuses[0].description, "Please try again");
      assert.ok(!String(statuses[0].description).includes("ECONNREFUSED"));
    });

    test("the status is an overlay with a retry action", () => {
      const statuses = watchAppErrors();

      globalEvents.emit(EVENT_TYPES.APP_ERROR, {
        message: "x",
        resetError: () => {},
      });

      assert.equal(statuses[0].type, "APP_ERROR");
      assert.equal(typeof statuses[0].action, "function");
    });
  });

  describe("dock API error status", () => {
    test("non-critical errors are ignored", async () => {
      const statuses = watchApiErrors();

      mock.timers.enable({ apis: ["setTimeout"] });
      globalEvents.emit(EVENT_TYPES.API_ERROR, {
        error: new Error("x"),
        status: 500,
      });
      mock.timers.tick(350);

      assert.equal(statuses.length, 0);
    });

    test("a critical error becomes a plain-language status", async () => {
      const statuses = watchApiErrors();

      mock.timers.enable({ apis: ["setTimeout"] });
      globalEvents.emit(EVENT_TYPES.API_ERROR, {
        error: new Error("x"),
        isCritical: true,
        status: 500,
      });
      mock.timers.tick(350);

      assert.equal(statuses.length, 1);
      assert.equal(statuses[0].title, "Request failed");
      assert.equal(statuses[0].description, USER_MESSAGES.server);
    });

    test("a burst is collapsed into one status that counts the failures", async () => {
      const statuses = watchApiErrors();

      mock.timers.enable({ apis: ["setTimeout"] });
      for (let i = 0; i < 3; i++) {
        globalEvents.emit(EVENT_TYPES.API_ERROR, {
          isCritical: true,
          status: 500,
        });
      }
      mock.timers.tick(350);

      assert.equal(statuses.length, 1);
      assert.equal(statuses[0].title, "Some requests failed");
      assert.match(statuses[0].description, /3 requests/);
    });
  });
});

describe("dock status model", () => {
  const status = (over: any = {}) =>
    createOverlayStatus({
      description: "d",
      title: "t",
      type: "LOGIN",
      ...over,
    });

  test("error statuses are the ones that block or fail", () => {
    for (const type of [
      "GUARD",
      "APP_ERROR",
      "API_ERROR",
      "NOT_FOUND",
      "ACCOUNT_DELETE",
    ]) {
      assert.equal(isErrorStatus(type), true, type);
    }
    assert.equal(isErrorStatus("LOGIN"), false);
    assert.equal(isErrorStatus("ONLINE"), false);
  });

  test("priority comes from the status type unless given explicitly", () => {
    assert.equal(resolveStatusPriority(status({ type: "GUARD" })), 120);
    assert.equal(resolveStatusPriority(status({ type: "APP_ERROR" })), 100);
    assert.equal(resolveStatusPriority(status({ type: "UNKNOWN" })), 0);
    assert.equal(
      resolveStatusPriority(status({ priority: 7, type: "GUARD" })),
      7,
    );
    assert.equal(resolveStatusPriority(null), 0);
  });

  test("a guard outranks errors, errors outrank offline, offline outranks online", () => {
    const rank = (type: string) => resolveStatusPriority(status({ type }));

    assert.ok(rank("GUARD") > rank("APP_ERROR"));
    assert.ok(rank("APP_ERROR") > rank("API_ERROR"));
    assert.ok(rank("API_ERROR") > rank("OFFLINE"));
    assert.ok(rank("OFFLINE") > rank("ONLINE"));
  });

  test("createOverlayStatus fills overlay defaults", () => {
    const created = status();

    assert.equal(created.isOverlay, true);
    assert.equal(created.flow, null);
    assert.equal(created.priority, null);
    assert.equal(created.hideScroll, true);
    assert.equal(created.action, null);
  });

  test("equivalent statuses are recognised by what the user would see", () => {
    const a = status();

    assert.equal(isEquivalentOverlayStatus(a, status()), true);
    assert.equal(
      isEquivalentOverlayStatus(a, status({ title: "other" })),
      false,
    );
    assert.equal(
      isEquivalentOverlayStatus(a, status({ description: "other" })),
      false,
    );
    assert.equal(isEquivalentOverlayStatus(a, status({ flow: "f" })), false);
    assert.equal(isEquivalentOverlayStatus(null, a), false);
    assert.equal(isEquivalentOverlayStatus(a, null), false);
  });

  test("connection statuses are plain-language and only OFFLINE is an overlay", () => {
    const offline = createConnectionStatus("OFFLINE");
    const online = createConnectionStatus("anything else");

    assert.equal(offline.type, "OFFLINE");
    assert.equal(offline.title, "Connection Lost");
    assert.equal(offline.isOverlay, true);
    assert.equal(online.type, "ONLINE");
    assert.equal(online.title, "Connection Restored");
    assert.equal(online.isOverlay, false);
  });

  test("applyStatusOverlay turns the active item into a status card", () => {
    const item: any = {
      hasActiveChild: true,
      isParent: true,
      name: "home",
      path: "/",
    };

    const applied: any = applyStatusOverlay(
      item,
      status({ type: "APP_ERROR", title: "Boom" }),
    );

    assert.equal(applied.isStatus, true);
    assert.equal(applied.title, "Boom");
    assert.equal(applied.path, "/");
    assert.equal(applied.isParent, false);
    assert.equal(applied.hasActiveChild, false);
    assert.equal(applied.badge, null);
  });

  test("status actions show for errors and guards only, or when one was given", () => {
    const action = () => null;
    const item: any = { name: "home" };

    assert.equal(
      (applyStatusOverlay(item, status({ action, type: "APP_ERROR" })) as any)
        .action,
      action,
    );
    assert.equal(
      (applyStatusOverlay(item, status({ action, type: "LOGIN" })) as any)
        .action,
      action,
    );
    assert.equal(
      (applyStatusOverlay(item, status({ type: "LOGIN" })) as any).action,
      null,
    );
  });

  test("applyStatusOverlay leaves missing inputs alone", () => {
    const item: any = { name: "home" };

    assert.equal(applyStatusOverlay(item, null), item);
    assert.equal(applyStatusOverlay(null, status()), null);
  });

  describe("persistence across reloads", () => {
    beforeEach(() => {
      clearPersistedOverlayStatus();
    });

    test("only non-error statuses with plain icons are persistable", () => {
      assert.equal(isPersistableOverlayStatus(status()), true);
      assert.equal(
        isPersistableOverlayStatus(status({ type: "APP_ERROR" })),
        false,
      );
      assert.equal(
        isPersistableOverlayStatus(status({ icon: hh("i") })),
        false,
      );
      assert.equal(isPersistableOverlayStatus(null), false);
    });

    test("a persisted status is restored with its remaining time", () => {
      persistOverlayStatus(
        status({ flow: "login", icon: "solar:x", title: "Signing in" }),
        5000,
      );

      const restored = restorePersistedOverlayStatus()!;

      assert.equal(restored.status.type, "LOGIN");
      assert.equal(restored.status.title, "Signing in");
      assert.equal(restored.status.flow, "login");
      assert.ok(restored.remainingMs > 0 && restored.remainingMs <= 5000);
    });

    test("expired or corrupt entries are discarded and cleared", () => {
      persistOverlayStatus(status(), 0);
      assert.equal(restorePersistedOverlayStatus(), null);
      assert.equal(sessionStorage.getItem(OVERLAY_STATUS_STORAGE_KEY), null);

      sessionStorage.setItem(OVERLAY_STATUS_STORAGE_KEY, "{broken");
      assert.equal(restorePersistedOverlayStatus(), null);
      assert.equal(sessionStorage.getItem(OVERLAY_STATUS_STORAGE_KEY), null);
    });

    test("error statuses are never written", () => {
      persistOverlayStatus(status({ type: "API_ERROR" }), 5000);

      assert.equal(sessionStorage.getItem(OVERLAY_STATUS_STORAGE_KEY), null);
    });

    test("clearing removes the stored status", () => {
      persistOverlayStatus(status(), 5000);
      clearPersistedOverlayStatus();

      assert.equal(restorePersistedOverlayStatus(), null);
    });
  });
});
