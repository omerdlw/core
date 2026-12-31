import { defineSurface } from "../../src/modules/dock";
import type {
  DockActions,
  UseSurfaceInput,
} from "../../src/modules/dock/types";

declare const openSurface: DockActions["openSurface"];

const acceptsName: string extends UseSurfaceInput ? true : false = false;

const film = defineSurface<{ id: number; note?: string }>({
  resident: ({ id }) => ({ key: `film:${id}` }),
  title: ({ id }) => `Film ${id}`,
});
const typed = defineSurface<{ id: number }>({
  title: ({ id }) => id.toFixed(),
});
const loose = defineSurface({ title: "Loose" });

void film.open(openSurface, { id: 1 });
void film.open(openSurface, { id: 1, note: "seen" }, { title: "Seen" });
void loose.open(openSurface);
void loose.open(openSurface, { anything: true });
// @ts-expect-error the surface asks for an id
void typed.open(openSurface);
// @ts-expect-error the id is a number
void typed.open(openSurface, { id: "1" });
// @ts-expect-error the props have no such field
defineSurface<{ id: number }>({ title: ({ name }) => name });

const input: UseSurfaceInput = typed;

export { acceptsName, input };
