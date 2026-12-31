import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { analyzeAmbientPixels } from "../../../src/modules/ambient/index.ts";
import {
  type AmbientDecoder,
  extractAmbientPalette,
  extractAmbientPaletteFromBytes,
  isPrivateAddress,
  isPublicImageUrl,
} from "../../../src/modules/ambient/server/index.ts";
import { hueDistance, solid, TEAL } from "../../support/ambient.ts";

describe("ambient: server", () => {
  const decode: AmbientDecoder = async (_bytes, size) =>
    solid(TEAL, size, Math.round(size / 2));
  const resolve = async () => ["93.184.216.34"];
  const imageResponse = (init: ResponseInit = {}) =>
    new Response(new Uint8Array(16), {
      ...init,
      headers: { "content-type": "image/jpeg", ...(init.headers as object) },
    });

  test("extracts from bytes with any decoder", async () => {
    const palette = await extractAmbientPaletteFromBytes(new Uint8Array(4), {
      decode,
    });
    assert.ok(
      hueDistance(
        palette.roles.dominant.h,
        analyzeAmbientPixels(solid(TEAL)).roles.vibrant.h,
      ) < 5,
    );
  });

  test("fetches, sets source to the URL and caches", async () => {
    let fetches = 0;
    const url = "https://image.example/t/p/w780/a.jpg";
    const options = {
      decode,
      resolve,
      fetch: (async () => {
        fetches++;
        return imageResponse();
      }) as typeof fetch,
    };
    const first = await extractAmbientPalette(url, options);
    const second = await extractAmbientPalette(url, options);
    assert.equal(first?.source, url);
    assert.equal(second, first);
    assert.equal(fetches, 1);
  });

  test("refuses private hosts in every spelling the URL parser accepts", () => {
    for (const url of [
      "http://localhost/x.jpg",
      "http://LOCALHOST./x.jpg",
      "http://app.localhost/x.jpg",
      "http://printer.local/x.jpg",
      "http://intranet/x.jpg",
      "http://10.0.0.8/x.jpg",
      "http://127.1/x.jpg",
      "http://2130706433/x.jpg",
      "http://0x7f000001/x.jpg",
      "http://0.1.2.3/x.jpg",
      "http://100.64.0.1/x.jpg",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/x.jpg",
      "http://[::]/x.jpg",
      "http://[::ffff:127.0.0.1]/x.jpg",
      "http://[::ffff:a9fe:a9fe]/x.jpg",
      "http://[64:ff9b::10.0.0.1]/x.jpg",
      "http://[fd12:3456::1]/x.jpg",
      "http://[fe80::1]/x.jpg",
      "http://user:pass@image.example/x.jpg",
      "ftp://image.example/x.jpg",
    ]) {
      assert.equal(isPublicImageUrl(new URL(url)), false, url);
    }
    assert.equal(
      isPublicImageUrl(new URL("https://image.tmdb.org/t/p/w780/a.jpg")),
      true,
    );
    assert.equal(isPublicImageUrl(new URL("https://8.8.8.8/a.jpg")), true);
    assert.equal(
      isPublicImageUrl(new URL("https://[2606:4700::1111]/a.jpg")),
      true,
    );
    assert.equal(isPrivateAddress("::ffff:192.168.1.1"), true);
    assert.equal(isPrivateAddress("172.32.0.1"), false);
  });

  test("a public name that resolves to a private address is refused", async () => {
    let fetches = 0;
    const palette = await extractAmbientPalette(
      "https://rebind.example/a.jpg",
      {
        cache: false,
        decode,
        fetch: async () => {
          fetches++;
          return imageResponse();
        },
        resolve: async () => ["93.184.216.34", "10.0.0.5"],
      },
    );
    assert.equal(palette, null);
    assert.equal(fetches, 0);
  });

  test("a private address is refused even behind a custom allow list", async () => {
    const palette = await extractAmbientPalette("http://127.0.0.1/a.jpg", {
      allow: () => true,
      cache: false,
      decode,
      fetch: async () => imageResponse(),
    });
    assert.equal(palette, null);
  });

  test("redirects are checked hop by hop", async () => {
    const seen: string[] = [];
    const palette = await extractAmbientPalette(
      "https://image.example/redirect.jpg",
      {
        cache: false,
        decode,
        resolve,
        fetch: (async (url: URL) => {
          seen.push(String(url));
          return new Response(null, {
            headers: { location: "http://127.0.0.1/secret" },
            status: 302,
          });
        }) as typeof fetch,
      },
    );
    assert.equal(palette, null);
    assert.deepEqual(seen, ["https://image.example/redirect.jpg"]);
  });

  test("returns null for non-images and oversized bodies", async () => {
    const html = await extractAmbientPalette("https://image.example/page", {
      cache: false,
      decode,
      resolve,
      fetch: async () =>
        new Response("<html>", {
          headers: { "content-type": "text/html" },
        }),
    });
    assert.equal(html, null);

    const big = await extractAmbientPalette("https://image.example/big.jpg", {
      cache: false,
      decode,
      resolve,
      fetch: async () => imageResponse(),
      maxBytes: 8,
    });
    assert.equal(big, null);
  });

  test("an allow list narrows what may be fetched", async () => {
    let fetches = 0;
    const palette = await extractAmbientPalette(
      "https://elsewhere.example/a.jpg",
      {
        allow: (url) => url.hostname === "image.tmdb.org",
        cache: false,
        decode,
        resolve,
        fetch: async () => {
          fetches++;
          return imageResponse();
        },
      },
    );
    assert.equal(palette, null);
    assert.equal(fetches, 0);
  });
});
