import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { act } from "react";

import {
  analyzeAmbientPixels,
  configureAmbient,
  extractPaletteFromImage,
  primeAmbientPalette,
  useAmbientColor,
} from "../../../src/modules/ambient/index.ts";
import type { AmbientPalette } from "../../../src/modules/ambient/types.ts";
import { serveAmbientWorker } from "../../../src/modules/ambient/worker/index.ts";
import { NAVY, ORANGE, type RGB, solid, TEAL } from "../../support/ambient.ts";
import { renderHook } from "../../support/render.ts";

function override(name: string, value: unknown): () => void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value,
    writable: true,
  });
  return () => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else delete (globalThis as any)[name];
  };
}

function fakeDecoding(rgb: RGB): () => void {
  const restoreBitmap = override("createImageBitmap", async () => ({
    close() {},
    height: 20,
    width: 30,
  }));
  const restoreCanvas = override(
    "OffscreenCanvas",
    class {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext() {
        return {
          drawImage() {},
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: solid(rgb, w, h).data,
          }),
        };
      }
    },
  );
  return () => {
    restoreBitmap();
    restoreCanvas();
  };
}

describe("ambient: client extraction", () => {
  let calls: { init?: RequestInit; url: string }[];
  let restoreSettings: () => void;
  let restoreDecoding: () => void;
  let restoreFetch: () => void;
  let counter = 0;
  const unique = () => `https://cdn.example/still-${++counter}.jpg`;

  beforeEach(() => {
    calls = [];
    restoreSettings = configureAmbient({});
    restoreDecoding = fakeDecoding(ORANGE);
    restoreFetch = override(
      "fetch",
      async (url: string, init?: RequestInit) => {
        calls.push({ init, url: String(url) });
        return new Response(
          new Blob([new Uint8Array(4)], { type: "image/jpeg" }),
          { status: 200 },
        );
      },
    );
  });

  afterEach(() => {
    restoreSettings();
    restoreDecoding();
    restoreFetch();
  });

  test("fetches the image as is: no ?cors=1, one request", async () => {
    const src = unique();
    const palette = await extractPaletteFromImage(src);
    assert.deepEqual(
      calls.map((call) => call.url),
      [src],
    );
    assert.equal(calls[0].init?.mode, "cors");
    assert.ok(palette);
    assert.equal(palette.source, src);
  });

  test("a blocked request is retried past the cache, then through the proxy", async () => {
    configureAmbient({ proxy: "/img-proxy?src={url}" });
    const src = unique();
    (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
      calls.push({ init, url: String(url) });
      if (String(url) === src) throw new TypeError("CORS");
      return new Response(new Blob([new Uint8Array(4)], { type: "image/png" }));
    };
    const palette = await extractPaletteFromImage(src);
    assert.deepEqual(
      calls.map((call) => call.url),
      [src, src, `http://localhost/img-proxy?src=${encodeURIComponent(src)}`],
    );
    assert.equal(calls[0].init?.cache, undefined);
    assert.equal(calls[1].init?.cache, "reload");
    assert.ok(palette?.roles);
  });

  test("an image cached without CORS headers is fetched once more, not proxied", async () => {
    const src = unique();
    (globalThis as any).fetch = async (url: string, init?: RequestInit) => {
      calls.push({ init, url: String(url) });
      if (init?.cache !== "reload") throw new TypeError("CORS");
      return new Response(
        new Blob([new Uint8Array(4)], { type: "image/jpeg" }),
      );
    };
    await extractPaletteFromImage(src);
    assert.deepEqual(
      calls.map((call) => call.url),
      [src, src],
    );
  });

  test("a same-origin image is not retried or proxied", async () => {
    (globalThis as any).fetch = async (url: string) => {
      calls.push({ url: String(url) });
      throw new TypeError("offline");
    };
    const palette = await extractPaletteFromImage(`/local-${++counter}.jpg`);
    assert.equal(calls.length, 1);
    assert.equal(palette, null);
  });

  test('strategy "none" never fetches and returns null when nothing is cached', async () => {
    const palette = await extractPaletteFromImage(unique(), {
      strategy: "none",
    });
    assert.equal(palette, null);
    assert.equal(calls.length, 0);
  });

  test("a primed palette is reused without fetching", async () => {
    const src = unique();
    const server = analyzeAmbientPixels(solid(TEAL));
    primeAmbientPalette(src, server);
    const palette = await extractPaletteFromImage(src);
    assert.deepEqual(palette?.roles, server.roles);
    assert.equal(calls.length, 0);
  });

  test("runs in the configured worker and answers the same palette", async () => {
    let created = 0;
    const message = (data: unknown) =>
      Object.assign(new Event("message"), { data }) as unknown as MessageEvent;
    class FakeWorker extends EventTarget {
      private scope = new EventTarget() as EventTarget & {
        postMessage: (m: unknown) => void;
      };
      constructor() {
        super();
        created++;
        this.scope.postMessage = (data) => this.dispatchEvent(message(data));
        serveAmbientWorker(this.scope as any);
      }
      postMessage(data: unknown) {
        this.scope.dispatchEvent(message(data));
      }
      terminate() {}
    }
    const restoreWorker = override("Worker", FakeWorker);
    const factory = () => new FakeWorker() as unknown as Worker;
    configureAmbient({ worker: factory });
    try {
      const inWorker = await extractPaletteFromImage(unique());
      const onMain = await extractPaletteFromImage(unique(), {
        strategy: "main",
      });
      assert.equal(created, 1);
      assert.equal(inWorker?.page, onMain?.page);
      assert.deepEqual(inWorker?.roles, onMain?.roles);
    } finally {
      restoreWorker();
    }
  });

  test("a palette handed over later wins over the one read from the image", async () => {
    const src = unique();
    const server = {
      ...analyzeAmbientPixels(solid(TEAL)),
      page: "oklch(0.2 0.02 90)",
    };
    // A second place lighting the same picture, without the server's choice.
    const bare = await renderHook(() => useAmbientColor(src));
    await act(async () => primeAmbientPalette(src, server));
    await act(async () => {
      await extractPaletteFromImage(src);
    });
    assert.equal(bare.result.current.palette?.page, server.page);

    await act(async () =>
      primeAmbientPalette(src, { ...server, page: "oklch(0.2 0.02 200)" }),
    );
    assert.equal(bare.result.current.palette?.page, "oklch(0.2 0.02 200)");
  });

  test("useAmbientColor uses a server palette for the same image without extracting", async () => {
    const src = unique();
    const server = {
      ...analyzeAmbientPixels(solid(NAVY)),
      source: src,
    } as AmbientPalette;
    const { result } = await renderHook(() =>
      useAmbientColor(src, { initialPalette: server }),
    );
    await act(async () => {});
    assert.equal(result.current.isExtracting, false);
    assert.equal(result.current.palette, server);
    assert.equal(calls.length, 0);
  });
});
