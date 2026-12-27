import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fixtureLibrary } from "./fixtures/library";
import type { Song } from "../src/song";

const api = vi.hoisted(() => ({
  change: (_event: string, _session: unknown) => {},
  get: vi.fn<typeof fetch>(),
  selected: "",
}));
vi.mock("../src/supabase", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: typeof api.change) => {
        api.change = cb;
      },
    },
  },
  firstName: () => "",
  signedInFetch: async () => api.get,
}));
vi.mock("../src/cloud", () => ({
  CloudSync: class {
    pull = async () => {};
    stop() {}
  },
  BrowserStorageError: Error,
}));
vi.mock("../src/storage", () => ({
  settings: () => ({ selected: api.selected }),
}));
vi.mock("../src/controller", () => ({
  Studio: class {
    settings = { learnerNameChosen: true };
    song: Song;
    constructor(public songs: Song[]) {
      this.song = songs.find((s) => s.id === api.selected) ?? songs[0];
    }
    emit() {}
    destroy() {}
  },
}));

const songs = fixtureLibrary();
const index = {
  version: 1,
  songs: songs.map(({ id, title }) => ({
    id,
    title,
    collection: "classes",
    song: "songs/" + id + ".json",
  })),
};
const requests: string[] = [];
const fail = new Set<string>();
let delay: Promise<void> | undefined;
function auth(id: string) {
  api.change("SIGNED_IN", id ? { user: { id } } : null);
  return vi.advanceTimersByTimeAsync(0);
}
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  requests.length = 0;
  fail.clear();
  delay = undefined;
  api.selected = songs[1].id;
  api.get.mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("index.json")) return Response.json(index);
    const song = songs.find((s) => url.endsWith("/" + s.id + ".json"))!;
    requests.push(song.id);
    if (song === songs[0]) await delay;
    return fail.has(song.id)
      ? new Response("", { status: 503 })
      : Response.json(song);
  });
});
afterEach(() => {
  vi.useRealTimers();
});

it("opens the selected piece first and restores only the failed file in book order", async () => {
  const session = await import("../src/session");
  let release!: () => void;
  delay = new Promise((resolve) => {
    release = resolve;
  });
  fail.add(songs[2].id);
  session.watchAuth();
  await auth("first");
  expect(session.getGate().status).toBe("ready");
  expect(requests[0]).toBe(api.selected);
  expect(session.pendingSongs).toBe(1);
  expect(session.studio.songs.map((s) => s.id)).toEqual([api.selected]);
  const retry = session.unavailableSongs[0].retry;
  retry();
  retry();
  expect(session.unavailableSongs[0].retrying).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(session.unavailableSongs[0].retrying).toBe(false);
  fail.clear();
  session.unavailableSongs[0].retry();
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(session.unavailableSongs).toEqual([]);
  expect(session.studio.songs.map((s) => s.id)).toEqual(songs.map((s) => s.id));
  expect(session.studio.song.id).toBe(api.selected);
  expect(requests).toEqual([
    api.selected,
    songs[0].id,
    songs[2].id,
    songs[2].id,
    songs[2].id,
  ]);
});
it("keeps a fallback playable and ignores stale retries after an account switch", async () => {
  const session = await import("../src/session");
  fail.add(api.selected);
  session.watchAuth();
  await auth("first");
  expect(session.getGate().status).toBe("ready");
  const oldRetry = session.unavailableSongs[0].retry;
  expect(session.studio.song.id).not.toBe(api.selected);
  fail.clear();
  await auth("second");
  const count = requests.length;
  oldRetry();
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toHaveLength(count);
  expect(session.unavailableSongs).toEqual([]);
});
it("retains the sign-in recovery screen when every file is unavailable", async () => {
  const session = await import("../src/session");
  songs.forEach((s) => fail.add(s.id));
  session.watchAuth();
  await auth("first");
  expect(session.getGate().status).toBe("failed");
});
