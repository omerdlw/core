import type { AmbientPalette, AmbientPoolEntry } from "../types";
import { readableOn } from "./ground";
import { reliability, round3, skinLikeness } from "./measures";
import { clamp, formatOklch, hueDistance, labToLch, maxChroma } from "./oklab";
import { buildSwatch, fitTone } from "./swatches";

const BUCKET = 10;
const BUCKETS = 360 / BUCKET;
const FAMILY_REACH = 2;
const FAMILY_GAP = 3;
const MAX_FAMILIES = 6;
const MIN_SHARE = 0.01;
const POOL_MIN_CHROMA = 0.04;

/* Pale colours: light ones of any hue, and cool ones down into the shadows. */
const MUTED_MIN_CHROMA = 0.012;
const MUTED_MIN_SHARE = 0.08;
const MUTED_MIN_LIGHTNESS = 0.72;
const MUTED_COOL_MIN_LIGHTNESS = 0.3;
const MUTED_HUE_GAP = 25;
const MUTED_CHROMA_GAIN = 2.5;
const MUTED_TONE_CHROMA: [number, number] = [0.04, 0.08];
const MUTED_TONE_LIGHTNESS: [number, number] = [0.8, 0.88];

const GREY_MIN_SHARE = 0.15;
const GREY_LIGHTNESS: [number, number] = [0.3, 0.97];
const GREY_TONE_LIGHTNESS = 0.82;

const BROWN_HUE = 55;
const BROWN_REACH = 35;
const BROWN_MAX_LIGHTNESS = 0.62;
const BROWN_MAX_CHROMA = 0.09;
const BROWN_PALE_LIGHTNESS = 0.75;

const COOL_BOOST = 3;
const YELLOW_BOOST = 2;
const SHARE_EXPONENT = 0.3;

const TONE_CHROMA_GAIN = 1.35;
const TONE_MIN_CHROMA = 0.1;
const TONE_MAX_CHROMA = 0.18;
const PAGE_CHROMA_SHARE = 0.5;
const PAGE_CHROMA_CAP = 0.1;

export interface PoolInput {
  /** Summed l, a, b and weight of each colour bin. */
  binSums: readonly number[];
  total: number;
  pageLightness: number;
  minContrast: number;
  roleContrast: number;
}

interface Family {
  l: number;
  c: number;
  h: number;
  share: number;
  muted?: boolean;
}

interface Wanted {
  minShare: number;
  accepts: (l: number, c: number, h: number) => boolean;
}

const isCool = (h: number) => h >= 120 && h < 345;

const VIVID: Wanted = {
  minShare: MIN_SHARE,
  accepts: (_, c) => c >= POOL_MIN_CHROMA,
};

const MUTED: Wanted = {
  minShare: MUTED_MIN_SHARE,
  accepts: (l, c, h) =>
    c >= MUTED_MIN_CHROMA &&
    c < POOL_MIN_CHROMA &&
    l >= (isCool(h) ? MUTED_COOL_MIN_LIGHTNESS : MUTED_MIN_LIGHTNESS),
};

const wrap = (bucket: number) => (bucket + BUCKETS) % BUCKETS;

/** The hues of a picture, each family by its most colourful pixels. */
function findFamilies(
  binSums: readonly number[],
  total: number,
  { accepts, minShare }: Wanted,
): Family[] {
  const buckets = Array.from({ length: BUCKETS }, () => ({
    count: 0,
    heft: 0,
    l: 0,
    a: 0,
    b: 0,
  }));
  for (let i = 0; i < binSums.length; i += 4) {
    const w = binSums[i + 3];
    const l = binSums[i] / w;
    const a = binSums[i + 1] / w;
    const b = binSums[i + 2] / w;
    const { c, h } = labToLch([l, a, b]);
    const rely = reliability(l);
    if (rely <= 0 || !accepts(l, c, h)) continue;
    const bucket = buckets[Math.floor(h / BUCKET) % BUCKETS];
    const heft = w * rely * c;
    bucket.count += w * rely;
    bucket.heft += heft;
    bucket.l += l * heft;
    bucket.a += a * heft;
    bucket.b += b * heft;
  }

  const taken = new Set<number>();
  const families: Family[] = [];
  const around = (at: number) =>
    buckets[wrap(at - 1)].heft + buckets[at].heft + buckets[wrap(at + 1)].heft;

  while (families.length < MAX_FAMILIES) {
    let peak = -1;
    for (let at = 0; at < BUCKETS; at++) {
      if (taken.has(at) || buckets[at].heft <= 0) continue;
      if (peak < 0 || around(at) > around(peak)) peak = at;
    }
    if (peak < 0) break;

    const sum = { count: 0, heft: 0, l: 0, a: 0, b: 0 };
    for (let step = -FAMILY_GAP; step <= FAMILY_GAP; step++) {
      const at = wrap(peak + step);
      if (Math.abs(step) <= FAMILY_REACH && !taken.has(at)) {
        for (const key of ["count", "heft", "l", "a", "b"] as const) {
          sum[key] += buckets[at][key];
        }
      }
      taken.add(at);
    }
    const share = sum.count / total;
    if (share < minShare) continue;
    families.push({
      ...labToLch([sum.l / sum.heft, sum.a / sum.heft, sum.b / sum.heft]),
      share,
    });
  }
  return families;
}

/* A light, pale one is sand or cream, not brown. */
const isBrown = ({ l, c, h }: Family) =>
  hueDistance(h, BROWN_HUE) <= BROWN_REACH &&
  (l < BROWN_MAX_LIGHTNESS ||
    (c < BROWN_MAX_CHROMA && l < BROWN_PALE_LIGHTNESS));

/** How much of the picture is grey: silver, stone, mist. */
function greyShare(binSums: readonly number[], total: number): number {
  let count = 0;
  for (let i = 0; i < binSums.length; i += 4) {
    const w = binSums[i + 3];
    const l = binSums[i] / w;
    const c = Math.hypot(binSums[i + 1] / w, binSums[i + 2] / w);
    const [min, max] = GREY_LIGHTNESS;
    if (c < MUTED_MIN_CHROMA && l >= min && l <= max) count += w;
  }
  return count / total;
}

/** The vivid families, then the pale ones they do not already speak for. */
function gatherFamilies(binSums: readonly number[], total: number): Family[] {
  const vivid = findFamilies(binSums, total, VIVID);
  const muted = findFamilies(binSums, total, MUTED)
    .filter((pale) =>
      vivid.every((family) => hueDistance(pale.h, family.h) > MUTED_HUE_GAP),
    )
    .map((pale) => ({ ...pale, muted: true }));
  const families = [...vivid, ...muted];
  const share = greyShare(binSums, total);
  if (families.length > 0 && share >= GREY_MIN_SHARE) {
    families.push({ l: GREY_TONE_LIGHTNESS, c: 0, h: 0, share, muted: true });
  }
  return families;
}

const hueBoost = ({ c, h }: Family) => {
  if (c === 0) return 1;
  if (isCool(h)) return COOL_BOOST;
  return h >= 80 && h < 120 ? YELLOW_BOOST : 1;
};

/** Yellow and lime are only themselves when light; darker they read as olive. */
const lightnessRange = (h: number): [number, number] => {
  if (h >= 80 && h < 115) return [0.86, 0.9];
  if (h >= 115 && h < 140) return [0.82, 0.86];
  return [0.7, 0.82];
};

export function buildPool({
  binSums,
  total,
  pageLightness,
  minContrast,
  roleContrast,
}: PoolInput): AmbientPoolEntry[] {
  const families = gatherFamilies(binSums, total);
  const onlyBrown = families.every(isBrown);
  return families
    .map((family) => {
      const { h, share } = family;
      const page = {
        h,
        l: pageLightness,
        c: Math.min(
          family.c * PAGE_CHROMA_SHARE,
          PAGE_CHROMA_CAP,
          maxChroma(pageLightness, h) * 0.8,
        ),
      };
      const [min, max] = family.muted
        ? MUTED_TONE_LIGHTNESS
        : lightnessRange(h);
      const chroma = family.muted
        ? family.c && clamp(family.c * MUTED_CHROMA_GAIN, ...MUTED_TONE_CHROMA)
        : clamp(family.c * TONE_CHROMA_GAIN, TONE_MIN_CHROMA, TONE_MAX_CHROMA);
      const tone = fitTone(h, clamp(family.l, min, max), chroma);
      const weight =
        !onlyBrown && isBrown(family)
          ? 0
          : Math.pow(share, SHARE_EXPONENT) *
            hueBoost(family) *
            (1 - 0.65 * skinLikeness(family));
      return {
        h: Math.round(h * 10) / 10,
        share: round3(share),
        weight: round3(weight),
        page: formatOklch(page),
        swatch: buildSwatch(
          readableOn(tone, page, roleContrast, "light"),
          share,
          true,
          minContrast,
        ),
      };
    })
    .sort((a, b) => b.weight - a.weight);
}

const painted = (
  palette: AmbientPalette,
  { page, swatch }: AmbientPoolEntry,
): AmbientPalette => ({
  ...palette,
  page,
  roles: { ...palette.roles, vibrant: swatch },
});

/**
 * The palette in one of the picture's own colours: the same `seed`, between 0 and
 * 1, gives the same one, and a random seed a different one each time. Every
 * colour has the same chance, however little of the picture it covers; one of no
 * weight is left out.
 */
export function pickAmbientPalette(
  palette: AmbientPalette,
  seed: number = Math.random(),
): AmbientPalette {
  const choices = palette.pool.filter((entry) => entry.weight > 0);
  if (choices.length === 0) return palette;
  const at = Math.floor(clamp(seed, 0, 0.999999) * choices.length);
  return painted(palette, choices[at]);
}
