import { isPlainObject, isStorable, report } from "@/foundation/utils";

export { isStorable };

const STORAGE_KEY = "dock_residents";
const MAX_FAILED_RESTORES = 2;

export interface StoredSurface {
  id: string;
  isOpen: boolean;
  place: number | null;
  props: Record<string, unknown>;
  sharedAt: number | null;
  stamps: Record<string, number>;
  state: Record<string, unknown>;
  stays: boolean;
  tries: number;
  uid: string | null;
}

function parseStamps(value: unknown): Record<string, number> {
  if (!isPlainObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] => typeof entry[1] === "number",
    ),
  );
}

export function parseStoredSurface(value: unknown): StoredSurface | null {
  if (!isPlainObject(value) || typeof value.id !== "string") return null;
  const tries = typeof value.tries === "number" ? value.tries : 0;
  if (tries >= MAX_FAILED_RESTORES) return null;
  return {
    id: value.id,
    isOpen: value.isOpen === true,
    place: typeof value.place === "number" ? value.place : null,
    props: isPlainObject(value.props) ? value.props : {},
    sharedAt: typeof value.sharedAt === "number" ? value.sharedAt : null,
    stamps: parseStamps(value.stamps),
    state: isPlainObject(value.state) ? value.state : {},
    stays: value.stays !== false,
    tries,
    uid: typeof value.uid === "string" ? value.uid : null,
  };
}

export function readStoredSurfaces(): StoredSurface[] {
  try {
    const stored: unknown = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? "[]",
    );
    return Array.isArray(stored)
      ? stored.map(parseStoredSurface).filter((entry) => entry !== null)
      : [];
  } catch {
    return [];
  }
}

export function writeStoredSurfaces(surfaces: StoredSurface[]): void {
  try {
    if (surfaces.length === 0) window.sessionStorage.removeItem(STORAGE_KEY);
    else window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(surfaces));
  } catch (error) {
    report("Dock resident storage", error, "warn");
  }
}
