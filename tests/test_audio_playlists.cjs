"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../assets/js/audio-catalog.js"), "utf8");
const start = source.indexOf('  const PLAYLIST_FILE_FORMAT =');
const end = source.indexOf('  /** An A–B practice loop');
assert.ok(start >= 0 && end > start);
const playlistCode = `${source.slice(start, end)}\nthis.exports = { PlaylistFile, PlaylistStore, PlaybackQueue };`;

function setup(initial = {}) {
  const data = new Map(Object.entries(initial));
  const localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  const context = { window: { localStorage }, console, Date, Math, Set, JSON };
  vm.runInNewContext(playlistCode, context);
  return { ...context.exports, data, localStorage };
}

test("legacy playlist migrates without removing the original and survives reload", () => {
  const legacy = JSON.stringify(["001", "missing"]);
  const { PlaylistStore, data } = setup({ old: legacy });
  const store = new PlaylistStore("new", "old");
  assert.deepEqual(Array.from(store.ids), ["001", "missing"]);
  store.create("Dans");
  store.select(store.lists[0].id);
  assert.equal(data.get("old"), legacy);
  const restored = new PlaylistStore("new", "old");
  assert.deepEqual(Array.from(restored.ids), ["001", "missing"]);
  assert.equal(restored.lists.length, 2);
});

test("JSON preserves empty lists, unknown IDs and names; rejects malformed input", () => {
  const { PlaylistFile } = setup();
  const lists = [{ name: "Tom", ids: [] }, { name: "Dans", ids: ["001", "missing"] }];
  const parsed = PlaylistFile.parse(PlaylistFile.serialize(lists, () => ({})));
  assert.deepEqual(JSON.parse(JSON.stringify(parsed)), lists);
  assert.throws(() => PlaylistFile.parse('{"playlists":[{"name":"Feil","recordings":["ok",null]}]}'), /ugyldig/);
  assert.throws(() => PlaylistFile.parse('{"playlists":[{"recordings":["x","x"]}]}'), /fleire gonger/);
  assert.throws(() => PlaylistFile.parse('{"format":"anna","playlists":[]}'), /ukjent format/);
  assert.throws(() => PlaylistFile.parse('{"version":2,"playlists":[]}'), /ukjend versjon/);
  assert.throws(() => PlaylistFile.parse(JSON.stringify({ playlists: Array(51).fill({ recordings: [] }) })), /meir enn/);
});

test("multi-list import is atomic when capacity is insufficient", () => {
  const { PlaylistStore, data } = setup();
  const store = new PlaylistStore("new", "old");
  for (let i = 0; i < 48; i += 1) store.create(`Liste ${i}`);
  const before = data.get("new");
  assert.throws(() => store.importLists([{ name: "A", ids: [] }, { name: "B", ids: [] }]), /Ingen vart importerte/);
  assert.equal(store.lists.length, 49);
  assert.equal(data.get("new"), before);
});

test("unreadable saved data is never overwritten", () => {
  const original = '{"version":2,"activeId":"a","lists":[{"id":"a","name":"A","ids":["x",null]}]}';
  const { PlaylistStore, data } = setup({ new: original });
  const store = new PlaylistStore("new", "old");
  store.add(["new"]);
  assert.equal(data.get("new"), original);
  assert.match(store.error, /ikkje lagra/);
});

test("write failures are visible and do not claim persistence", () => {
  const { PlaylistStore, localStorage } = setup();
  const store = new PlaylistStore("new", "old");
  localStorage.setItem = () => { throw new Error("quota"); };
  store.add(["001"]);
  assert.match(store.error, /ikkje lagrast/);
});

test("a playback queue is independent of subsequent list selection", () => {
  const { PlaylistStore, PlaybackQueue } = setup();
  const store = new PlaylistStore("new", "old");
  store.add(["first", "second"]);
  const queue = new PlaybackQueue();
  queue.load("playlist", store.name, store.ids);
  queue.sourceId = store.activeId;
  store.onChange(() => {
    if (queue.sourceId === store.activeId) queue.replaceIds(store.ids);
  });
  store.create("Anna");
  store.add(["third"]);
  assert.deepEqual(Array.from(queue.order), ["first", "second"]);
  store.select(queue.sourceId);
  store.remove("second");
  assert.deepEqual(Array.from(queue.order), ["first"]);
});
