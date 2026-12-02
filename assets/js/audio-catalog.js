"use strict";

(() => {
  const AUDIO_ENDPOINT = "https://folkedans-redaksjon.vercel.app/api/audio";
  const PLAYLIST_STORAGE_KEY = "balladearkiv-audio-playlist-v1";
  const PLAYLISTS_STORAGE_KEY = "balladearkiv-audio-playlists-v2";
  const SETTINGS_STORAGE_KEY = "balladearkiv-audio-settings-v1";
  const DRAG_TYPE = "application/x-balladearkiv-recording";
  const PLAYBACK_RATES = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
  const MIN_LOOP_SECONDS = 0.3;
  const TSB_PATTERN = /^(?:TSB\s*)?([A-F])\s*(\d{1,3})([A-Z]?)$/i;
  const GENRE_NAMES = {
    A: "Naturmytiske balladar",
    B: "Legendeviser",
    C: "Historiske balladar",
    D: "Riddarballadar",
    E: "Kjempe- og trollballadar",
    F: "Skjemteballadar",
  };

  const ICONS = {
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
    pause:
      '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/>',
    previous:
      '<path d="M6 5h2v14H6zM19 5.5v13L9.5 12z" fill="currentColor" stroke="none"/>',
    next: '<path d="M16 5h2v14h-2zM5 5.5v13L14.5 12z" fill="currentColor" stroke="none"/>',
    shuffle:
      '<path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 3.8C14.3 15 15.5 16 17.5 16H21M18 13l3 3-3 3M3 16h3.5c1.3 0 2.2-.4 3-1.2M13.5 8.2c.8-.8 1.7-1.2 3-1.2H21M18 4l3 3-3 3"/>',
    repeat:
      '<path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/>',
    repeatOne:
      '<path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3M11 10.5l1.5-1v5"/>',
    library:
      '<path d="M4 6h11M4 12h11M4 18h7"/><path d="M17 18.5V8l4-1"/><circle cx="15.3" cy="18.5" r="1.8"/>',
    chevron: '<path d="m6 15 6-6 6 6"/>',
    settings:
      '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    volume:
      '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></g>',
    back: '<path d="m15 18-6-6 6-6"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/>',
    upload: '<path d="M12 16V5M7 9.5l5-5 5 5M5 19.5h14"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    listPlus: '<path d="M4 6h11M4 11h11M4 16h7M18 13v6M15 16h6"/>',
    queue: '<path d="M4 6h12M4 11h12M4 16h7"/><path d="M15 15.5v4l3.5-2z" fill="currentColor"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.4"/>',
    book: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>',
    speed: '<path d="M4.5 16a8 8 0 1 1 15 0"/><path d="m12 15 4-5"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor"/>',
    person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    pin: '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.3"/>',
    tag: '<path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="8" cy="9" r="1.4"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  };

  function normalizeTsb(value) {
    const match = TSB_PATTERN.exec(String(value ?? "").trim());
    if (!match) return null;
    return `${match[1].toUpperCase()}${Number(match[2]).toString().padStart(3, "0")}${match[3].toUpperCase()}`;
  }

  function safeExternalUrl(value, field, required = false) {
    if (typeof value !== "string" || !value.trim()) {
      if (required) throw new Error(`Lydregisteret manglar ${field}.`);
      return null;
    }
    let url;
    try {
      url = new URL(value);
    } catch {
      throw new Error(`Lydregisteret har ei ugyldig lenkje for ${field}.`);
    }
    if (url.protocol !== "https:") {
      throw new Error(`Lydregisteret har ei utrygg lenkje for ${field}.`);
    }
    return url.href;
  }

  function textValue(value) {
    return typeof value === "string" ? value : "";
  }

  function searchKey(value) {
    return String(value ?? "")
      .toLocaleLowerCase("nn")
      .replace(/æ/g, "ae")
      .replace(/ø/g, "o")
      .normalize("NFD")
      .replace(/\p{M}/gu, "");
  }

  function queryWords(query) {
    const key = searchKey(query).trim();
    const tsb = key.match(/^(?:tsb[:\s]*)?([a-f])\s*0*(\d{1,3})([a-z]?)$/i);
    if (tsb) {
      return [`${tsb[1]}${Number(tsb[2]).toString().padStart(3, "0")}${tsb[3]}`];
    }
    return key.split(/\s+/).filter(Boolean);
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
  }

  function formatPreciseTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00,0";
    const tenths = Math.floor(seconds * 10);
    const whole = Math.floor(tenths / 10);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")},${tenths % 10}`;
  }

  function shuffled(values) {
    const result = [...values];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function externalLink(label, url, className) {
    const link = element("a", label, className);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = `${label} (opnar i ny fane)`;
    return link;
  }

  function icon(name) {
    const holder = element("span", undefined, "amp-icon");
    holder.setAttribute("aria-hidden", "true");
    holder.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">${ICONS[name]}</svg>`;
    return holder;
  }

  function iconButton(name, label, className = "") {
    const button = element("button", undefined, `amp-icon-button ${className}`.trim());
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.append(icon(name));
    return button;
  }

  function setIcon(button, name, label) {
    button.replaceChildren(icon(name));
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function pillButton(label, iconName, className = "") {
    const button = element("button", undefined, `amp-pill ${className}`.trim());
    button.type = "button";
    if (iconName) button.append(icon(iconName));
    button.append(element("span", label));
    return button;
  }

  function caveat(text, label) {
    if (typeof window.createCaveat === "function") return window.createCaveat(text, label);
    return element("span", text, "audio-note");
  }

  function playingBars() {
    const bars = element("span", undefined, "amp-bars");
    bars.setAttribute("aria-hidden", "true");
    bars.append(element("i"), element("i"), element("i"));
    return bars;
  }

  class AudioRecording {
    constructor(value) {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("Lydregisteret inneheld ei ugyldig opptakspost.");
      }
      if (typeof value.id !== "string" || !value.id.trim()) {
        throw new Error("Lydregisteret inneheld eit opptak utan identifikator.");
      }
      if (typeof value.title !== "string" || !value.title.trim()) {
        throw new Error(`Opptaket ${value.id} manglar tittel.`);
      }
      const tsb = normalizeTsb(value.tsb);
      if (!tsb) throw new Error(`Opptaket ${value.id} manglar gyldig TSB-kode.`);

      this.id = value.id;
      this.title = value.title;
      this.singer = textValue(value.singer);
      this.place = textValue(value.place);
      this.tsb = tsb;
      this.sourceTsb = textValue(value.source_tsb);
      this.fileUrl = safeExternalUrl(value.file_url, "lydfil", true);
      this.sourceUrl = safeExternalUrl(value.source_url, "originalopptak");
      this.sourcePage = safeExternalUrl(value.source_page, "kjeldeside");
      this.sourceName = textValue(value.source_name);
      this.reviewed = typeof value.reviewed === "boolean" ? value.reviewed : null;
      this.note = textValue(value.note);
      this.searchText = searchKey(
        [
          this.title,
          this.singer,
          this.place,
          `TSB ${this.tsb}`,
          this.tsb,
          this.genreName,
          this.sourceName,
          this.note,
        ].join(" "),
      );
      Object.freeze(this);
    }

    get genre() {
      return this.tsb[0];
    }

    get genreName() {
      return GENRE_NAMES[this.genre] ?? `TSB ${this.genre}`;
    }

    get summary() {
      return [this.singer, this.place, `TSB ${this.tsb}`].filter(Boolean).join(" · ");
    }

    get byline() {
      return [this.singer, this.place].filter(Boolean).join(" · ") || "Utøvar ikkje oppgjeven";
    }

    matches(words) {
      return words.every((word) => this.searchText.includes(word));
    }
  }

  /** A way of grouping the register, e.g. by performer or place. Values are kept exactly as given by the register. */
  class RecordingCategory {
    constructor({ key, label, pluralLabel, valueOf, describe, order = "count" }) {
      this.key = key;
      this.label = label;
      this.pluralLabel = pluralLabel;
      this.valueOf = valueOf;
      this.describe = describe ?? ((value) => value);
      this.order = order;
    }

    groups(recordings) {
      const groups = new Map();
      for (const recording of recordings) {
        const value = this.valueOf(recording);
        if (!value) continue;
        if (!groups.has(value)) groups.set(value, []);
        groups.get(value).push(recording);
      }
      return [...groups]
        .map(([value, items]) => ({
          value,
          label: this.describe(value, items),
          recordings: items,
        }))
        .sort((left, right) =>
          this.order === "code"
            ? left.value.localeCompare(right.value, "nn-NO", { numeric: true })
            : right.recordings.length - left.recordings.length ||
              left.label.localeCompare(right.label, "nn-NO"),
        );
    }
  }

  const CATEGORIES = [
    new RecordingCategory({
      key: "performer",
      label: "Utøvar",
      pluralLabel: "Utøvarar",
      valueOf: (recording) => recording.singer || null,
    }),
    new RecordingCategory({
      key: "place",
      label: "Stad",
      pluralLabel: "Stader",
      valueOf: (recording) => recording.place || null,
    }),
    new RecordingCategory({
      key: "genre",
      label: "Sjanger",
      pluralLabel: "Sjangrar",
      valueOf: (recording) => recording.genre,
      describe: (value) => GENRE_NAMES[value] ?? `TSB ${value}`,
      order: "code",
    }),
    new RecordingCategory({
      key: "type",
      label: "Balladetype",
      pluralLabel: "Balladetypar",
      valueOf: (recording) => recording.tsb,
      describe: (value, items) => `TSB ${value} · ${items[0].title}`,
      order: "code",
    }),
    new RecordingCategory({
      key: "archive",
      label: "Arkiv",
      pluralLabel: "Arkiv",
      valueOf: (recording) => recording.sourceName || null,
    }),
  ];
  const CATEGORY_BY_KEY = new Map(CATEGORIES.map((category) => [category.key, category]));

  const PLAYLIST_FILE_FORMAT = "balladearkivet-spelelister";
  const PLAYLIST_FILE_VERSION = 1;
  const MAX_PLAYLISTS = 50;
  const MAX_PLAYLIST_ITEMS = 1000;
  const MAX_PLAYLIST_NAME = 80;
  const MAX_IMPORT_BYTES = 1024 * 1024;

  function cleanListName(value, fallback = "Speleliste") {
    const name = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_PLAYLIST_NAME);
    return name || fallback;
  }

  function newListId() {
    return `liste-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function readRecordingIds(values, limit = Infinity) {
    if (!Array.isArray(values)) throw new Error("Spelelista manglar ei gyldig opptaksliste.");
    if (values.length > limit) throw new Error(`Ei speleliste kan ha høgst ${limit} opptak.`);
    const ids = values.map((value) => (typeof value === "string" ? value : value?.id));
    if (ids.some((id) => typeof id !== "string" || !id.trim())) {
      throw new Error("Spelelista inneheld ein ugyldig opptaks-ID.");
    }
    if (new Set(ids).size !== ids.length) {
      throw new Error("Spelelista inneheld same opptaks-ID fleire gonger.");
    }
    return ids;
  }

  /**
   * File format for sharing playlists between people. Only recording IDs are read back; titles,
   * performers and TSB are written alongside as a human-readable reference and are ignored on import.
   */
  const PlaylistFile = {
    serialize(lists, describe) {
      return JSON.stringify(
        {
          format: PLAYLIST_FILE_FORMAT,
          version: PLAYLIST_FILE_VERSION,
          exported: new Date().toISOString(),
          note: "Spelelister frå Balladearkivet. Opptaka er identifiserte med ID frå lydregisteret; titlar og utøvarar er berre til informasjon.",
          playlists: lists.map((list) => ({
            name: list.name,
            recordings: list.ids.map((id) => ({ id, ...describe(id) })),
          })),
        },
        null,
        2,
      );
    },

    parse(text) {
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("Fila er ikkje gyldig JSON.");
      }
      // A bare array of IDs, or a single list object, is accepted too.
      if (Array.isArray(data)) data = { playlists: [{ name: "Importert speleliste", recordings: data }] };
      if (data && !data.playlists && Array.isArray(data.recordings)) data = { playlists: [data] };
      if (!data || typeof data !== "object" || !Array.isArray(data.playlists)) {
        throw new Error("Fila inneheld ingen spelelister frå Balladearkivet.");
      }
      if (data.format !== undefined && data.format !== PLAYLIST_FILE_FORMAT) {
        throw new Error("Fila har eit ukjent format.");
      }
      if (data.version !== undefined && data.version !== PLAYLIST_FILE_VERSION) {
        throw new Error("Fila har ein ukjend versjon.");
      }
      if (!data.playlists.length) throw new Error("Fila inneheld ingen spelelister.");
      if (data.playlists.length > MAX_PLAYLISTS) {
        throw new Error(`Fila inneheld meir enn ${MAX_PLAYLISTS} spelelister.`);
      }
      return data.playlists.map((list, index) => {
        if (!list || typeof list !== "object" || Array.isArray(list)) {
          throw new Error(`Speleliste ${index + 1} har eit ugyldig format.`);
        }
        if (list.name !== undefined && (typeof list.name !== "string" || !list.name.trim())) {
          throw new Error(`Speleliste ${index + 1} har eit ugyldig namn.`);
        }
        return {
          name: list.name ?? `Importert speleliste ${index + 1}`,
          ids: readRecordingIds(list.recordings ?? list.ids),
        };
      });
    },
  };

  /**
   * The reader's own playlists, stored in this browser as recording IDs only. One list is active;
   * add/remove/move act on that list. The single list from earlier versions becomes the first list.
   */
  class PlaylistStore {
    constructor(storageKey, legacyKey) {
      this.storageKey = storageKey;
      this.legacyKey = legacyKey;
      this.lists = [];
      this.activeId = null;
      this.error = "";
      this.readFailed = false;
      this.readError = "";
      this.listeners = new Set();
      this.load();
    }

    load() {
      try {
        const saved = window.localStorage.getItem(this.storageKey);
        if (saved !== null) {
          const parsed = JSON.parse(saved);
          if (!parsed || parsed.version !== 2 || !Array.isArray(parsed.lists) || !parsed.lists.length) {
            throw new Error("Spelelistene har eit ugyldig format.");
          }
          const lists = parsed.lists.map((list) => {
            if (!list || typeof list.id !== "string" || !list.id || typeof list.name !== "string" || !list.name.trim()) {
              throw new Error("Spelelistene har eit ugyldig format.");
            }
            return { id: list.id, name: list.name, ids: readRecordingIds(list.ids) };
          });
          if (new Set(lists.map((list) => list.id)).size !== lists.length ||
              !lists.some((list) => list.id === parsed.activeId)) {
            throw new Error("Spelelistene har eit ugyldig format.");
          }
          this.lists = lists;
          this.activeId = parsed.activeId;
        } else {
          const legacy = window.localStorage.getItem(this.legacyKey);
          const ids = legacy === null ? [] : readRecordingIds(JSON.parse(legacy));
          this.lists = [{ id: newListId(), name: "Mi speleliste", ids }];
        }
      } catch (error) {
        console.error("Kunne ikkje lese spelelistene frå nettlesaren.", error);
        this.readFailed = true;
        this.error = this.readError =
          "Dei lagra spelelistene kunne ikkje lesast. Endringar vert ikkje lagra, slik at eksisterande data ikkje vert overskrivne.";
      }
      if (!this.lists.length) this.lists = [{ id: newListId(), name: "Mi speleliste", ids: [] }];
      if (!this.lists.some((list) => list.id === this.activeId)) this.activeId = this.lists[0].id;
    }

    get active() {
      return this.lists.find((list) => list.id === this.activeId) ?? this.lists[0];
    }

    get ids() {
      return this.active.ids;
    }

    set ids(value) {
      this.active.ids = value;
    }

    get name() {
      return this.active.name;
    }

    onChange(listener) {
      this.listeners.add(listener);
    }

    commit(message) {
      try {
        if (this.readFailed) {
          this.error = this.readError;
          this.listeners.forEach((listener) => listener(this.error, true));
          return;
        }
        window.localStorage.setItem(
          this.storageKey,
          JSON.stringify({ version: 2, activeId: this.activeId, lists: this.lists }),
        );
        this.error = "";
      } catch (error) {
        console.error("Kunne ikkje lagre spelelistene i nettlesaren.", error);
        this.error = "Spelelistene kan ikkje lagrast lokalt i denne nettlesaren.";
      }
      this.listeners.forEach((listener) => listener(this.error || message, Boolean(this.error)));
    }

    has(id) {
      return this.ids.includes(id);
    }

    add(ids, index = this.ids.length) {
      const fresh = [...new Set(ids)].filter((id) => !this.has(id));
      const room = MAX_PLAYLIST_ITEMS - this.ids.length;
      if (!fresh.length) return 0;
      if (fresh.length > room) {
        this.error = `Lista kan ha høgst ${MAX_PLAYLIST_ITEMS} opptak. Ingen opptak vart lagde til.`;
        this.listeners.forEach((listener) => listener(this.error, true));
        return 0;
      }
      const added = fresh.slice(0, room);
      const position = Math.max(0, Math.min(index, this.ids.length));
      this.ids.splice(position, 0, ...added);
      this.commit(
        added.length === 1
          ? `Opptaket er lagt i «${this.name}».`
          : `${added.length} opptak er lagde i «${this.name}».`,
      );
      return added.length;
    }

    remove(id) {
      if (!this.has(id)) return;
      this.ids = this.ids.filter((item) => item !== id);
      this.commit(`Opptaket er fjerna frå «${this.name}».`);
    }

    move(from, to) {
      if (from === to || from < 0 || to < 0 || from >= this.ids.length || to >= this.ids.length) {
        return false;
      }
      const [id] = this.ids.splice(from, 1);
      this.ids.splice(to, 0, id);
      this.commit("Rekkjefølgja er oppdatert.");
      return true;
    }

    setOrder(ids) {
      const same =
        ids.length === this.ids.length && ids.every((id) => this.has(id));
      if (!same || ids.every((id, index) => id === this.ids[index])) return;
      this.ids = [...ids];
      this.commit("Rekkjefølgja er oppdatert.");
    }

    clear() {
      if (!this.ids.length) return;
      this.ids = [];
      this.commit(`«${this.name}» er tømd.`);
    }

    uniqueName(name) {
      const base = name;
      const taken = new Set(this.lists.map((list) => list.name));
      if (!taken.has(base)) return base;
      for (let number = 2; ; number += 1) {
        const candidate = `${base} ${number}`;
        if (!taken.has(candidate)) return candidate;
      }
    }

    select(id) {
      if (!this.lists.some((list) => list.id === id) || id === this.activeId) return;
      this.activeId = id;
      this.commit(`«${this.name}» er vald.`);
    }

    create(name, ids = []) {
      if (this.lists.length >= MAX_PLAYLISTS) {
        this.error = `Du kan ha opptil ${MAX_PLAYLISTS} spelelister.`;
        this.listeners.forEach((listener) => listener(this.error, true));
        return null;
      }
      const list = { id: newListId(), name: this.uniqueName(cleanListName(name)), ids: readRecordingIds(ids, MAX_PLAYLIST_ITEMS) };
      this.lists.push(list);
      this.activeId = list.id;
      this.commit(`«${list.name}» er oppretta.`);
      return list;
    }

    rename(name) {
      const next = cleanListName(name, this.name);
      if (next === this.name) return;
      this.active.name = this.lists.some((list) => list !== this.active && list.name === next)
        ? this.uniqueName(next)
        : next;
      this.commit(`Lista heiter no «${this.name}».`);
    }

    removeActive() {
      const removed = this.name;
      this.lists = this.lists.filter((list) => list.id !== this.activeId);
      if (!this.lists.length) this.lists = [{ id: newListId(), name: "Mi speleliste", ids: [] }];
      this.activeId = this.lists[0].id;
      this.commit(`«${removed}» er sletta.`);
    }

    importLists(lists) {
      const room = MAX_PLAYLISTS - this.lists.length;
      if (lists.length > room) {
        throw new Error(`Det er berre plass til ${Math.max(0, room)} fleire spelelister. Ingen vart importerte.`);
      }
      let firstId = null;
      for (const incoming of lists) {
        const list = { id: newListId(), name: this.uniqueName(incoming.name), ids: incoming.ids };
        this.lists.push(list);
        firstId ??= list.id;
      }
      if (firstId) this.activeId = firstId;
      this.commit(
        lists.length === 1
          ? `«${this.name}» er importert.`
          : `${lists.length} spelelister er importerte.`,
      );
      return lists.length;
    }
  }

  /** What plays next: a list of recording IDs with optional shuffle and repeat. */
  class PlaybackQueue {
    constructor() {
      this.kind = null;
      this.label = "";
      this.baseIds = [];
      this.order = [];
      this.currentId = null;
      this.shuffle = false;
      this.repeat = "all";
    }

    get size() {
      return this.order.length;
    }

    get position() {
      return this.order.indexOf(this.currentId);
    }

    load(kind, label, ids, startId = null) {
      this.kind = kind;
      this.label = label;
      this.baseIds = [...ids];
      this.currentId =
        startId && ids.includes(startId)
          ? startId
          : this.shuffle
            ? ids[Math.floor(Math.random() * ids.length)]
            : ids[0];
      this.reorder();
      return this.currentId;
    }

    reorder() {
      if (!this.shuffle) {
        this.order = [...this.baseIds];
        return;
      }
      const rest = shuffled(this.baseIds.filter((id) => id !== this.currentId));
      this.order = this.baseIds.includes(this.currentId) ? [this.currentId, ...rest] : rest;
    }

    setShuffle(on) {
      this.shuffle = on;
      this.reorder();
    }

    replaceIds(ids) {
      this.baseIds = [...ids];
      if (!this.shuffle) {
        this.order = [...ids];
        return;
      }
      const kept = this.order.filter((id) => ids.includes(id));
      this.order = [...kept, ...shuffled(ids.filter((id) => !kept.includes(id)))];
    }

    select(id) {
      this.currentId = id;
    }

    peek(offset, wrap) {
      if (!this.order.length) return null;
      const position = this.position;
      if (position < 0) return offset > 0 ? this.order[0] : this.order[this.order.length - 1];
      let target = position + offset;
      if (target < 0 || target >= this.order.length) {
        if (!wrap) return null;
        target = (target + this.order.length) % this.order.length;
      }
      return this.order[target];
    }
  }

  /** An A–B practice loop within the current recording. Points are seconds and are never saved. */
  class PracticeLoop {
    constructor() {
      this.a = null;
      this.b = null;
    }

    get isComplete() {
      return this.a !== null && this.b !== null;
    }

    set(point, time, duration) {
      const value = Math.max(0, Math.min(time, duration));
      if (point === "a") {
        this.a = value;
        if (this.b !== null && this.b - this.a < MIN_LOOP_SECONDS) {
          this.b = null;
          return `A er sett ved ${formatPreciseTime(value)}. B låg før A og er fjerna; set B på nytt.`;
        }
      } else {
        if (this.a !== null && value - this.a < MIN_LOOP_SECONDS) {
          return "B må liggje etter A. Spel vidare og set B seinare.";
        }
        this.b = value;
      }
      if (this.isComplete) {
        return `Loopar ${formatPreciseTime(this.a)}–${formatPreciseTime(this.b)}.`;
      }
      return `${point.toUpperCase()} er sett ved ${formatPreciseTime(value)}.`;
    }

    clear() {
      this.a = null;
      this.b = null;
    }
  }

  function loadSettings() {
    const defaults = { shuffle: false, repeat: "all", volume: 1, muted: false, rate: 1 };
    try {
      const saved = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "null");
      if (!saved || typeof saved !== "object") return defaults;
      return {
        shuffle: saved.shuffle === true,
        repeat: ["off", "all", "one"].includes(saved.repeat) ? saved.repeat : "all",
        volume:
          typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1
            ? saved.volume
            : 1,
        muted: saved.muted === true,
        rate: PLAYBACK_RATES.includes(saved.rate) ? saved.rate : 1,
      };
    } catch {
      return defaults;
    }
  }

  /** The floating player: compact transport row, extra options, and a library/playlist panel. */
  class MiniPlayer {
    constructor(catalog) {
      this.catalog = catalog;
      this.playlist = new PlaylistStore(PLAYLISTS_STORAGE_KEY, PLAYLIST_STORAGE_KEY);
      this.queue = new PlaybackQueue();
      this.settings = loadSettings();
      this.queue.shuffle = this.settings.shuffle;
      this.queue.repeat = this.settings.repeat;
      this.view = { tab: "library", category: "all", group: null, query: "", listMode: "queue" };
      this.root = null;
      this.attempt = 0;
      this.loading = false;
      this.loadError = null;
      this.libraryFrame = null;
      this.playlist.onChange((message, isError) => {
        if (this.queue.kind === "playlist" && this.queue.sourceId === this.playlist.activeId) {
          this.queue.replaceIds(this.playlist.ids.filter((id) => this.catalog.findRecording(id)));
        }
        this.setStatus(message, isError);
        this.renderPanel();
        this.renderTransport();
        this.catalog.updateAddButtons();
      });
    }

    get recordings() {
      return this.catalog.catalog?.enabled ? this.catalog.catalog.recordings : [];
    }

    get current() {
      return this.catalog.findRecording(this.queue.currentId);
    }

    get isPlaying() {
      return Boolean(this.audio && !this.audio.paused && !this.audio.ended);
    }

    saveSettings() {
      this.settings.shuffle = this.queue.shuffle;
      this.settings.repeat = this.queue.repeat;
      this.settings.rate = PLAYBACK_RATES.includes(this.settings.rate) ? this.settings.rate : 1;
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
      } catch {
        // Settings are a convenience; playback works without them.
      }
    }

    build() {
      if (this.root) return;
      const root = element("section", undefined, "audio-mini-player");
      root.hidden = true;
      root.setAttribute("aria-label", "Lydspelar");

      this.audio = element("audio");
      this.audio.preload = "metadata";
      this.audio.volume = this.settings.volume;
      this.audio.muted = this.settings.muted;
      this.audio.defaultPlaybackRate = this.settings.rate;
      this.audio.playbackRate = this.settings.rate;
      this.loop = new PracticeLoop();
      this.audio.addEventListener("play", () => {
        this.catalog.pauseAll();
        this.watchLoop();
        this.renderTransport();
        this.renderPlayingMarkers();
      });
      this.audio.addEventListener("pause", () => {
        this.renderTransport();
        this.renderPlayingMarkers();
      });
      ["timeupdate", "durationchange", "loadedmetadata", "emptied"].forEach((name) =>
        this.audio.addEventListener(name, () => this.renderProgress()),
      );
      this.audio.addEventListener("timeupdate", () => this.enforceLoop());
      // Browsers reset the rate when a new source loads; keep the chosen practice tempo.
      this.audio.addEventListener("loadedmetadata", () => {
        this.audio.playbackRate = this.settings.rate;
      });
      this.audio.addEventListener("ended", () => this.onEnded());
      this.failedInRow = 0;
      this.audio.addEventListener("playing", () => {
        this.failedInRow = 0;
      });
      this.audio.addEventListener("error", () => this.onMediaError());

      this.panel = this.buildPanel();
      this.extra = this.buildExtra();

      const row = element("div", undefined, "amp-row");
      this.previousButton = iconButton("previous", "Førre opptak", "amp-skip");
      this.previousButton.addEventListener("click", () => this.previous());
      this.playButton = iconButton("play", "Spel", "amp-play");
      this.playButton.addEventListener("click", () => this.togglePlay());
      this.nextButton = iconButton("next", "Neste opptak", "amp-skip");
      this.nextButton.addEventListener("click", () => this.next());

      this.nowButton = element("button", undefined, "amp-now");
      this.nowButton.type = "button";
      this.nowButton.title = "Om opptaket";
      const nowTop = element("span", undefined, "amp-now-top");
      this.kicker = element("span", "Lydspelar", "amp-kicker");
      this.time = element("span", "0:00 / 0:00", "amp-time");
      nowTop.append(this.kicker, this.time);
      this.titleText = element("span", "Ingen opptak valt", "amp-title");
      this.subtitleText = element("span", "", "amp-subtitle");
      this.nowButton.append(nowTop, this.titleText, this.subtitleText);
      this.nowButton.addEventListener("click", () => this.openPanel("about"));

      this.moreButton = iconButton("settings", "Innstillingar og øving", "amp-more");
      this.moreButton.setAttribute("aria-expanded", "false");
      this.moreButton.setAttribute("aria-controls", this.extra.id);
      this.moreButton.addEventListener("click", () => {
        const open = this.extra.hidden;
        this.extra.hidden = !open;
        this.moreButton.setAttribute("aria-expanded", String(open));
      });

      this.libraryButton = element("button", undefined, "amp-icon-button amp-library-button");
      this.libraryButton.type = "button";
      this.libraryButton.append(icon("library"));
      this.libraryButton.setAttribute("aria-label", "Opne bibliotek og speleliste");
      this.libraryButton.title = "Bibliotek og speleliste";
      this.libraryButton.setAttribute("aria-expanded", "false");
      this.libraryButton.setAttribute("aria-controls", this.panel.id);
      this.libraryButton.addEventListener("click", () =>
        this.panel.hidden ? this.openPanel() : this.closePanel(),
      );

      const closeButton = iconButton("close", "Lukk lydspelaren", "amp-close");
      closeButton.addEventListener("click", () => this.close());
      row.append(
        this.previousButton,
        this.playButton,
        this.nextButton,
        this.nowButton,
        this.moreButton,
        this.libraryButton,
        closeButton,
      );

      this.seek = element("input", undefined, "amp-seek");
      this.seek.type = "range";
      this.seek.min = "0";
      this.seek.max = "0";
      this.seek.step = "0.1";
      this.seek.value = "0";
      this.seek.setAttribute("aria-label", "Spol i opptaket");
      this.seek.addEventListener("input", () => {
        if (Number.isFinite(this.audio.duration)) this.audio.currentTime = Number(this.seek.value);
      });

      this.seekWrap = element("div", undefined, "amp-seek-wrap");
      this.loopRegion = element("span", undefined, "amp-loop-region");
      this.loopRegion.setAttribute("aria-hidden", "true");
      this.loopRegion.hidden = true;
      this.seekWrap.append(this.loopRegion, this.seek);

      this.status = element("p", "", "amp-status");
      this.status.setAttribute("role", "status");

      root.append(this.panel, this.extra, row, this.seekWrap, this.status, this.audio);
      root.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !this.panel.hidden) {
          event.stopPropagation();
          this.closePanel();
        }
      });
      root.addEventListener("dragend", () => root.classList.remove("is-dragging-recording"));
      this.launcher = element("button", undefined, "amp-launcher");
      this.launcher.type = "button";
      this.launcher.hidden = true;
      this.launcher.setAttribute("aria-label", "Opne lydspelaren");
      this.launcherText = element("span", "Opne lydspelaren", "visually-hidden");
      this.launcher.append(icon("play"), this.launcherText, icon("chevron"));
      this.launcher.addEventListener("click", () => {
        this.show();
        this.playButton.focus({ preventScroll: true });
      });

      document.body.append(root);
      // The collapsed player lives on the footer line; without a footer it floats at the bottom.
      const footer = document.querySelector(".foot");
      if (footer) {
        this.launcher.classList.add("is-in-footer");
        footer.append(this.launcher);
      } else {
        document.body.append(this.launcher);
      }
      this.root = root;
      if (typeof ResizeObserver === "function") {
        new ResizeObserver(() => this.updateReservedSpace()).observe(root);
      }
      this.setupMediaSession();
      this.renderTransport();
      this.renderProgress();
    }

    buildExtra() {
      const extra = element("div", undefined, "amp-extra");
      extra.id = "audioPlayerOptions";
      extra.hidden = true;
      this.shuffleButton = iconButton("shuffle", "Tilfeldig rekkjefølgje", "amp-mode");
      this.shuffleButton.addEventListener("click", () => this.setShuffle(!this.queue.shuffle));
      this.repeatButton = iconButton("repeat", "Gjenta", "amp-mode");
      this.repeatButton.addEventListener("click", () => {
        const order = ["off", "all", "one"];
        this.queue.repeat = order[(order.indexOf(this.queue.repeat) + 1) % order.length];
        this.saveSettings();
        this.renderTransport();
      });

      const volume = element("div", undefined, "amp-volume");
      this.muteButton = iconButton("volume", "Slå av lyden", "amp-mode");
      this.muteButton.addEventListener("click", () => {
        this.audio.muted = !this.audio.muted;
        this.settings.muted = this.audio.muted;
        this.saveSettings();
        this.renderTransport();
      });
      this.volumeRange = element("input");
      this.volumeRange.type = "range";
      this.volumeRange.min = "0";
      this.volumeRange.max = "1";
      this.volumeRange.step = "0.01";
      this.volumeRange.value = String(this.settings.volume);
      this.volumeRange.setAttribute("aria-label", "Lydstyrke");
      this.volumeRange.addEventListener("input", () => {
        this.audio.volume = Number(this.volumeRange.value);
        this.audio.muted = false;
        this.settings.volume = this.audio.volume;
        this.settings.muted = false;
        this.saveSettings();
        this.renderTransport();
      });
      volume.append(this.muteButton, this.volumeRange);

      this.queueLabel = element("p", "", "amp-queue-label");
      const playback = element("div", undefined, "amp-extra-row");
      playback.append(this.shuffleButton, this.repeatButton, volume, this.queueLabel);

      const practice = element("div", undefined, "amp-extra-row amp-practice");
      practice.setAttribute("role", "group");
      practice.setAttribute("aria-label", "Øving");
      this.loopAButton = element("button", "A", "amp-loop-point");
      this.loopAButton.type = "button";
      this.loopAButton.addEventListener("click", () => this.setLoopPoint("a"));
      this.loopBButton = element("button", "B", "amp-loop-point");
      this.loopBButton.type = "button";
      this.loopBButton.addEventListener("click", () => this.setLoopPoint("b"));
      this.loopClearButton = iconButton("close", "Fjern A–B-loopen", "amp-mode");
      this.loopClearButton.addEventListener("click", () => this.clearLoop(true));
      this.loopLabel = element("span", "", "amp-loop-label");
      const rateLabel = element("label", undefined, "amp-rate");
      rateLabel.title = "Avspelingsfart";
      rateLabel.append(icon("speed"));
      this.rateSelect = element("select");
      this.rateSelect.setAttribute("aria-label", "Avspelingsfart");
      for (const rate of PLAYBACK_RATES) {
        const option = element("option", `${String(rate).replace(".", ",")}×`);
        option.value = String(rate);
        this.rateSelect.append(option);
      }
      this.rateSelect.value = String(this.settings.rate);
      this.rateSelect.addEventListener("change", () => this.setRate(Number(this.rateSelect.value)));
      rateLabel.append(this.rateSelect);
      practice.append(
        this.loopAButton,
        this.loopBButton,
        this.loopClearButton,
        this.loopLabel,
        rateLabel,
      );

      extra.append(playback, practice);
      return extra;
    }

    buildPanel() {
      const panel = element("div", undefined, "amp-panel");
      panel.id = "audioPlayerPanel";
      panel.hidden = true;
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-label", "Opptaksbibliotek og speleliste");

      const head = element("div", undefined, "amp-panel-head");
      const tabs = element("div", undefined, "amp-tabs");
      tabs.setAttribute("role", "tablist");
      tabs.setAttribute("aria-label", "Lydspelaren");
      this.tabButtons = {};
      this.tabLabels = {};
      for (const [key, label, iconName] of [
        ["library", "Bibliotek", "library"],
        ["playlist", "Kø og speleliste", "queue"],
        ["about", "Om opptaket", "info"],
      ]) {
        const tab = element("button", undefined, "amp-tab");
        tab.append(icon(iconName), element("span", label, "amp-tab-label"));
        if (key === "playlist") {
          this.playlistCount = element("span", "0", "amp-count");
          tab.append(this.playlistCount);
        }
        tab.setAttribute("aria-label", label);
        tab.title = label;
        this.tabLabels[key] = label;
        tab.type = "button";
        tab.dataset.tab = key;
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-controls", "audioPlayerPanelBody");
        tab.addEventListener("click", () => this.openPanel(key));
        this.tabButtons[key] = tab;
        tabs.append(tab);
      }
      const playlistTab = this.tabButtons.playlist;
      playlistTab.addEventListener("dragover", (event) => {
        if (!event.dataTransfer?.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      });
      playlistTab.addEventListener("drop", (event) => {
        const id = event.dataTransfer?.getData(DRAG_TYPE);
        if (!id) return;
        event.preventDefault();
        this.root.classList.remove("is-dragging-recording");
        this.playlist.add([id]);
      });

      const close = iconButton("close", "Lukk biblioteket", "amp-panel-close");
      close.addEventListener("click", () => this.closePanel());
      head.append(tabs, close);

      this.panelBody = element("div", undefined, "amp-panel-body");
      this.panelBody.id = "audioPlayerPanelBody";
      this.panelBody.setAttribute("role", "tabpanel");
      panel.append(head, this.panelBody);
      return panel;
    }

    setStatus(message, isError = false) {
      if (!this.status) return;
      this.status.textContent = message ?? "";
      this.status.classList.toggle("is-error", Boolean(isError));
      // Confirmations fade out so the player keeps its compact height; errors stay until replaced.
      window.clearTimeout(this.statusTimer);
      if (message && !isError) {
        this.statusTimer = window.setTimeout(() => {
          if (this.status.textContent === message) this.status.textContent = "";
        }, 3500);
      }
    }

    show() {
      this.build();
      if (this.root.hidden) {
        this.root.classList.remove("is-opening");
        void this.root.offsetWidth;
        this.root.classList.add("is-opening");
      }
      this.root.hidden = false;
      this.launcher.hidden = true;
      this.updateReservedSpace();
    }

    /** Shown when the page opens: transport only, library closed. The register is fetched when the browser is idle so play starts at once. */
    showOnStartup() {
      this.show();
      const prefetch = () => this.ensureCatalog();
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(prefetch, { timeout: 4000 });
      } else {
        window.setTimeout(prefetch, 1500);
      }
    }

    /** The player floats over the page; scrolling panes get matching room at the bottom so nothing ends up hidden. */
    updateReservedSpace() {
      const visible = this.root && !this.root.hidden;
      document.body.classList.toggle("has-audio-player", Boolean(visible));
      if (!visible) return;
      const rect = this.root.getBoundingClientRect();
      const space = Math.max(0, window.innerHeight - rect.top) + 8;
      document.body.style.setProperty("--amp-reserved-space", `${Math.round(space)}px`);
    }

    async open(tab = "library") {
      this.show();
      this.openPanel(tab);
      window.requestAnimationFrame(() =>
        this.tabButtons[this.view.tab]?.focus({ preventScroll: true }),
      );
      await this.ensureCatalog();
    }

    close() {
      if (!this.root) return;
      this.attempt += 1;
      this.audio.pause();
      this.closePanel(false);
      this.root.hidden = true;
      this.launcher.hidden = false;
      const recording = this.current;
      const launcherLabel = recording ? `Opne lydspelaren (${recording.title})` : "Opne lydspelaren";
      this.launcherText.textContent = launcherLabel;
      this.launcher.setAttribute("aria-label", launcherLabel);
      this.launcher.title = launcherLabel;
      this.updateReservedSpace();
      this.launcher.focus({ preventScroll: true });
    }

    openPanel(tab = this.view.tab) {
      this.show();
      this.view.tab = tab;
      this.panel.hidden = false;
      this.libraryButton.setAttribute("aria-expanded", "true");
      this.renderPanel();
      if (!this.catalog.catalog && !this.loading) this.ensureCatalog();
    }

    closePanel(restoreFocus = true) {
      if (!this.panel || this.panel.hidden) return;
      this.panel.hidden = true;
      this.libraryButton.setAttribute("aria-expanded", "false");
      if (restoreFocus) this.libraryButton.focus({ preventScroll: true });
    }

    async ensureCatalog(retry = false) {
      if (this.catalog.catalog && !retry) return this.catalog.catalog;
      this.loading = true;
      this.loadError = null;
      this.renderPanel();
      try {
        const result = await this.catalog.load(retry);
        this.libraryFrame = null;
        return result;
      } catch (error) {
        console.error("Kunne ikkje hente lydregisteret til lydspelaren.", error);
        this.loadError = error;
        return null;
      } finally {
        this.loading = false;
        this.renderPanel();
        this.renderTransport();
      }
    }

    startQueue(kind, label, ids, startId = null) {
      if (kind === "playlist") ids = ids.filter((id) => this.catalog.findRecording(id));
      if (!ids.length) {
        this.setStatus("Det finst ingen tilgjengelege opptak å spele her.", true);
        return;
      }
      const id = this.queue.load(kind, label, ids, startId);
      // A playlist queue follows edits to the list it came from, not whichever list is shown later.
      this.queue.sourceId = kind === "playlist" ? this.playlist.activeId : null;
      this.playId(id);
      if (this.isShowingQueue) this.renderPanel();
    }

    get isShowingQueue() {
      return Boolean(
        this.panel && !this.panel.hidden && this.view.tab === "playlist" && this.view.listMode === "queue",
      );
    }

    showQueue() {
      this.view.listMode = "queue";
      this.openPanel("playlist");
      window.requestAnimationFrame(() => this.scrollCurrentIntoView());
    }

    scrollCurrentIntoView() {
      this.panelBody
        ?.querySelector('.amp-queue-list .amp-track[aria-current="true"]')
        ?.scrollIntoView({ block: "nearest" });
    }

    shufflePlay(kind, label, ids) {
      this.setShuffle(true, false);
      this.startQueue(kind, label, ids);
    }

    playId(id) {
      const recording = this.catalog.findRecording(id);
      if (!recording) {
        this.setStatus("Opptaket finst ikkje lenger i lydregisteret.", true);
        return;
      }
      this.show();
      this.queue.select(id);
      if (this.audio.getAttribute("src") !== recording.fileUrl) {
        this.clearLoop(false);
        this.audio.src = recording.fileUrl;
      } else if (this.audio.ended) {
        this.audio.currentTime = 0;
      }
      this.setStatus("");
      this.play();
      this.updateMediaSession(recording);
      this.renderTransport();
      // Rebuilding the lists here would interrupt scrolling, focus and drags in progress.
      if (this.view.tab === "about") this.renderPanel();
      else this.renderPlayingMarkers();
      if (this.isShowingQueue) {
        const progress = this.panelBody.querySelector(".amp-queue-view .amp-section-title p");
        if (progress) progress.textContent = this.queueProgressText();
        this.scrollCurrentIntoView();
      }
    }

    queueProgressText() {
      const position = Math.max(this.queue.position, 0) + 1;
      return `${position} av ${this.queue.size}${this.queue.shuffle ? " · tilfeldig" : ""}`;
    }

    play() {
      const attempt = ++this.attempt;
      const playback = this.audio.play();
      if (playback && typeof playback.catch === "function") {
        playback.catch((error) => {
          // Unsupported or broken files are handled by the media error event.
          if (attempt !== this.attempt || ["AbortError", "NotSupportedError"].includes(error?.name)) return;
          console.error("Kunne ikkje starte lydavspelinga.", error);
          this.setStatus("Avspelinga kunne ikkje starte. Trykk på spel for å prøve att.", true);
        });
      }
    }

    pause() {
      if (this.audio && !this.audio.paused) this.audio.pause();
    }

    async togglePlay() {
      if (this.queue.currentId && this.audio.getAttribute("src")) {
        if (this.audio.paused) this.play();
        else this.audio.pause();
        return;
      }
      const catalog = await this.ensureCatalog();
      if (!catalog?.enabled || !catalog.recordings.length) {
        this.setStatus("Lydregisteret er ikkje tilgjengeleg akkurat no.", true);
        return;
      }
      this.shufflePlay(
        "library",
        "Heile registeret",
        catalog.recordings.map((recording) => recording.id),
      );
    }

    next() {
      const id = this.queue.peek(1, this.queue.repeat !== "off");
      if (id) this.playId(id);
      else this.setStatus("Du er ved slutten av køen.");
    }

    previous() {
      if (this.audio.currentTime > 3) {
        this.audio.currentTime = 0;
        return;
      }
      const id = this.queue.peek(-1, this.queue.repeat !== "off");
      if (id) this.playId(id);
      else this.audio.currentTime = 0;
    }

    /** A file that cannot be played should not stop a running queue; skip it, but give up after a few failures in a row. */
    onMediaError() {
      if (!this.queue.currentId || !this.audio.getAttribute("src")) return;
      this.failedInRow += 1;
      const failedTitle = this.current?.title ?? "Opptaket";
      const canSkip = this.queue.size > 1 && this.failedInRow < Math.min(this.queue.size, 5);
      if (!canSkip) {
        this.setStatus(
          `${failedTitle} kunne ikkje spelast av i denne nettlesaren. Prøv neste opptak eller opne originalopptaket.`,
          true,
        );
        this.renderTransport();
        return;
      }
      this.setStatus(`${failedTitle} kunne ikkje spelast av i denne nettlesaren. Hoppar vidare …`, true);
      const attempt = this.attempt;
      window.setTimeout(() => {
        if (attempt !== this.attempt) return;
        const id = this.queue.peek(1, true);
        if (id) this.playId(id);
      }, 1200);
    }

    onEnded() {
      if (this.loop.isComplete) {
        this.audio.currentTime = this.loop.a;
        this.play();
        return;
      }
      if (this.queue.repeat === "one") {
        this.audio.currentTime = 0;
        this.play();
        return;
      }
      const id = this.queue.peek(1, this.queue.repeat === "all");
      if (id) this.playId(id);
      else {
        this.setStatus("Køen er ferdig spela.");
        this.renderTransport();
      }
    }

    setShuffle(on, announce = true) {
      this.queue.setShuffle(on);
      this.saveSettings();
      this.renderTransport();
      if (this.isShowingQueue) this.renderPanel();
      if (announce) {
        this.setStatus(on ? "Tilfeldig rekkjefølgje er på." : "Tilfeldig rekkjefølgje er av.");
      }
    }

    /** Lock screen, notification, headset and keyboard media keys: play/pause, previous/next track and scrubbing. */
    setupMediaSession() {
      if (!("mediaSession" in navigator)) return;
      this.registerMediaActions();
      // WebKit rebuilds the lock-screen command set when a media element becomes the active session,
      // so the handlers are registered again each time a recording starts.
      this.audio.addEventListener("playing", () => this.registerMediaActions());
      ["play", "pause", "durationchange", "seeked", "ratechange", "emptied"].forEach((name) =>
        this.audio.addEventListener(name, () => this.updatePositionState()),
      );
    }

    registerMediaActions() {
      const session = navigator.mediaSession;
      const set = (action, handler) => {
        try {
          session.setActionHandler(action, handler);
        } catch {
          // Unsupported actions are ignored by design.
        }
      };
      // Clear the ±10 s actions first so iOS and Android show track buttons instead.
      set("seekbackward", null);
      set("seekforward", null);
      set("play", () => (this.queue.currentId ? this.play() : this.togglePlay()));
      set("pause", () => this.pause());
      set("previoustrack", () => this.previous());
      set("nexttrack", () => this.next());
      set("seekto", (details) => {
        if (!Number.isFinite(details.seekTime)) return;
        this.audio.currentTime = details.seekTime;
        this.updatePositionState();
      });
    }

    updatePositionState() {
      const session = navigator.mediaSession;
      if (!session) return;
      session.playbackState = !this.queue.currentId ? "none" : this.audio.paused ? "paused" : "playing";
      if (typeof session.setPositionState !== "function") return;
      const duration = this.audio.duration;
      try {
        if (Number.isFinite(duration) && duration > 0) {
          session.setPositionState({
            duration,
            playbackRate: this.audio.playbackRate || 1,
            position: Math.min(this.audio.currentTime || 0, duration),
          });
        } else {
          session.setPositionState();
        }
      } catch {
        // Some browsers reject position updates while a source is loading.
      }
    }

    /** A plain square cover made on the fly, so lock screens show more than a grey note. */
    mediaArtwork() {
      if (this.artwork !== undefined) return this.artwork;
      this.artwork = [];
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        const context = canvas.getContext("2d");
        context.fillStyle = "#24584d";
        context.fillRect(0, 0, 512, 512);
        context.strokeStyle = "#946d37";
        context.lineWidth = 10;
        context.strokeRect(36, 36, 440, 440);
        context.fillStyle = "#f7f5ef";
        context.textAlign = "center";
        context.font = "700 300px Georgia, serif";
        context.fillText("B", 256, 360);
        context.font = "600 34px Georgia, serif";
        context.fillText("Balladearkivet", 256, 440);
        this.artwork = [{ src: canvas.toDataURL("image/png"), sizes: "512x512", type: "image/png" }];
      } catch {
        // Artwork is optional.
      }
      return this.artwork;
    }

    updateMediaSession(recording) {
      if (!("mediaSession" in navigator) || typeof window.MediaMetadata !== "function") return;
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: recording.title,
        artist: [recording.singer || "Ukjend utøvar", recording.place].filter(Boolean).join(" · "),
        album: `Balladearkivet · TSB ${recording.tsb}`,
        artwork: this.mediaArtwork(),
      });
      this.updatePositionState();
    }

    renderTransport() {
      if (!this.root) return;
      const recording = this.current;
      const playing = this.isPlaying;
      this.root.classList.toggle("is-playing", playing);
      setIcon(this.playButton, playing ? "pause" : "play", playing ? "Pause" : "Spel");
      const hasQueue = this.queue.size > 0;
      this.previousButton.disabled = !hasQueue;
      this.nextButton.disabled = !hasQueue;
      this.seek.disabled = !recording;

      this.kicker.textContent = recording ? `TSB ${recording.tsb}` : "Lydspelar";
      if (recording) {
        this.titleText.textContent = recording.title;
        this.subtitleText.textContent = recording.byline;
        this.nowButton.setAttribute("aria-label", `Om opptaket: ${recording.title}, ${recording.summary}`);
      } else {
        this.titleText.textContent = this.queue.currentId
          ? "Opptaket finst ikkje lenger i registeret"
          : "Ingen opptak valt";
        this.subtitleText.textContent = "Trykk ▶ for tilfeldige ballader";
        this.nowButton.setAttribute("aria-label", "Om opptaket");
      }

      this.shuffleButton.classList.toggle("is-on", this.queue.shuffle);
      this.shuffleButton.setAttribute("aria-pressed", String(this.queue.shuffle));
      const repeatLabels = {
        off: "Gjenta: av",
        all: "Gjenta heile køen",
        one: "Gjenta dette opptaket",
      };
      setIcon(
        this.repeatButton,
        this.queue.repeat === "one" ? "repeatOne" : "repeat",
        repeatLabels[this.queue.repeat],
      );
      this.repeatButton.classList.toggle("is-on", this.queue.repeat !== "off");
      const muted = this.audio.muted || this.audio.volume === 0;
      setIcon(this.muteButton, muted ? "mute" : "volume", muted ? "Slå på lyden" : "Slå av lyden");
      this.volumeRange.value = String(this.audio.muted ? 0 : this.audio.volume);
      this.queueLabel.textContent = hasQueue
        ? `${this.queue.label} · ${Math.max(this.queue.position, 0) + 1} av ${this.queue.size}${this.queue.shuffle ? " · tilfeldig" : ""}`
        : "Ingen kø er vald enno.";
      this.updatePlaylistCount();
    }

    updatePlaylistCount() {
      const count = this.playlist.ids.length;
      this.playlistCount.textContent = String(count);
      this.playlistCount.hidden = count === 0;
      this.tabButtons.playlist.setAttribute("aria-label", `Kø og speleliste, ${count} opptak i mi speleliste`);
    }

    renderProgress() {
      if (!this.root) return;
      const duration = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      const elapsed = this.audio.currentTime || 0;
      this.time.textContent = `${formatTime(elapsed)} / ${formatTime(duration)}`;
      this.seek.max = String(duration);
      this.seek.value = String(Math.min(elapsed, duration));
      this.seek.style.setProperty(
        "--amp-progress",
        `${duration ? Math.min(100, (elapsed / duration) * 100) : 0}%`,
      );
      this.renderLoop(duration);
    }

    setLoopPoint(point) {
      if (!this.current || !Number.isFinite(this.audio.duration)) {
        this.setStatus("Start eit opptak før du set A- og B-punkt.", true);
        return;
      }
      const time = this.audio.currentTime;
      const message = this.loop.set(point, time, this.audio.duration);
      this.setStatus(message, false);
      if (this.loop.isComplete && (time < this.loop.a || time > this.loop.b)) {
        this.audio.currentTime = this.loop.a;
      }
      this.watchLoop();
      this.renderProgress();
    }

    clearLoop(announce) {
      if (!this.loop) return;
      const had = this.loop.a !== null || this.loop.b !== null;
      this.loop.clear();
      if (announce && had) this.setStatus("A–B-loopen er fjerna.");
      if (this.root) this.renderProgress();
    }

    enforceLoop() {
      if (!this.loop.isComplete) return;
      if (this.audio.currentTime >= this.loop.b || this.audio.currentTime < this.loop.a - 0.25) {
        this.audio.currentTime = this.loop.a;
      }
    }

    /** timeupdate fires only a few times a second; check every frame while a loop plays so B is not overshot. */
    watchLoop() {
      if (this.loopFrame || !this.loop.isComplete || this.audio.paused) return;
      const tick = () => {
        this.loopFrame = null;
        if (!this.loop.isComplete || this.audio.paused) return;
        this.enforceLoop();
        this.loopFrame = window.requestAnimationFrame(tick);
      };
      this.loopFrame = window.requestAnimationFrame(tick);
    }

    setRate(rate) {
      if (!PLAYBACK_RATES.includes(rate)) return;
      this.settings.rate = rate;
      this.audio.defaultPlaybackRate = rate;
      this.audio.playbackRate = rate;
      if ("preservesPitch" in this.audio) this.audio.preservesPitch = true;
      this.saveSettings();
      this.setStatus(`Avspelingsfart: ${String(rate).replace(".", ",")}×. Tonehøgda vert halden der nettlesaren støttar det.`);
    }

    renderLoop(duration) {
      const { a, b } = this.loop;
      this.loopAButton.classList.toggle("is-set", a !== null);
      this.loopBButton.classList.toggle("is-set", b !== null);
      this.loopAButton.setAttribute(
        "aria-label",
        a === null ? "Set A-punkt (loopstart) her" : `Flytt A-punkt hit. No: ${formatPreciseTime(a)}`,
      );
      this.loopBButton.setAttribute(
        "aria-label",
        b === null ? "Set B-punkt (loopslutt) her" : `Flytt B-punkt hit. No: ${formatPreciseTime(b)}`,
      );
      this.loopAButton.title = this.loopAButton.getAttribute("aria-label");
      this.loopBButton.title = this.loopBButton.getAttribute("aria-label");
      this.loopClearButton.disabled = a === null && b === null;
      this.loopLabel.textContent = this.loop.isComplete
        ? `${formatPreciseTime(a)}–${formatPreciseTime(b)}`
        : a !== null
          ? `A ${formatPreciseTime(a)} → B`
          : b !== null
            ? `A → B ${formatPreciseTime(b)}`
            : "A–B-loop";
      this.root.classList.toggle("is-looping", this.loop.isComplete);
      const show = duration > 0 && (a !== null || b !== null);
      this.loopRegion.hidden = !show;
      if (!show) return;
      const start = a ?? 0;
      const end = b ?? duration;
      this.loopRegion.style.left = `${(start / duration) * 100}%`;
      this.loopRegion.style.width = `${Math.max(0.5, ((end - start) / duration) * 100)}%`;
    }

    renderPlayingMarkers() {
      if (!this.panel || this.panel.hidden) return;
      this.panelBody.querySelectorAll(".amp-track[data-recording-id]").forEach((row) => {
        const active = row.dataset.recordingId === this.queue.currentId;
        if (active) row.setAttribute("aria-current", "true");
        else row.removeAttribute("aria-current");
        const index = row.querySelector(".amp-track-index");
        if (!index) return;
        index.replaceChildren(
          active && this.isPlaying ? playingBars() : document.createTextNode(index.dataset.number),
        );
      });
    }

    renderPanel() {
      if (!this.panel) return;
      for (const [key, tab] of Object.entries(this.tabButtons)) {
        tab.setAttribute("aria-selected", String(key === this.view.tab));
        tab.tabIndex = key === this.view.tab ? 0 : -1;
      }
      this.updatePlaylistCount();
      if (this.panel.hidden) return;

      if (this.view.tab === "about") {
        this.panelBody.replaceChildren(this.renderAbout());
        return;
      }
      if (!this.catalog.catalog) {
        const state = element("div", undefined, "amp-empty");
        if (this.loadError) {
          state.append(element("p", "Lydregisteret kunne ikkje lastast."));
          const retry = pillButton("Prøv på nytt", null, "is-primary");
          retry.addEventListener("click", () => this.ensureCatalog(true));
          state.append(retry);
        } else {
          state.textContent = "Hentar lydregisteret …";
        }
        this.panelBody.replaceChildren(state);
        return;
      }
      if (!this.catalog.catalog.enabled) {
        const state = element("div", "Lydregisteret er slått av akkurat no.", "amp-empty");
        const retry = pillButton("Prøv på nytt", null, "is-primary");
        retry.addEventListener("click", () => this.ensureCatalog(true));
        state.append(retry);
        this.panelBody.replaceChildren(state);
        return;
      }
      if (this.view.tab === "playlist") {
        this.panelBody.replaceChildren(this.renderPlaylist());
        return;
      }
      if (!this.libraryFrame) this.buildLibraryFrame();
      if (this.libraryFrame.parentElement !== this.panelBody) {
        this.panelBody.replaceChildren(this.libraryFrame);
      }
      this.renderLibraryResults();
    }

    buildLibraryFrame() {
      const frame = element("div", undefined, "amp-library");
      const label = element("label", undefined, "amp-search-label");
      label.append(element("span", "Søk i opptaksregisteret", "visually-hidden"));
      const search = element("input", undefined, "amp-search");
      search.type = "search";
      search.autocomplete = "off";
      search.placeholder = "Søk: ballade, utøvar, stad, TSB";
      search.value = this.view.query;
      search.addEventListener("input", () => {
        this.view.query = search.value;
        this.renderLibraryResults();
      });
      label.append(search);

      const chips = element("div", undefined, "amp-chips");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", "Bla etter");
      this.chipButtons = new Map();
      for (const [key, text] of [
        ["all", "Alle opptak"],
        ...CATEGORIES.map((category) => [category.key, category.pluralLabel]),
      ]) {
        const chip = element("button", text, "amp-chip");
        chip.type = "button";
        chip.addEventListener("click", () => {
          this.view.category = key;
          this.view.group = null;
          this.renderLibraryResults();
        });
        this.chipButtons.set(key, chip);
        chips.append(chip);
      }
      this.libraryResults = element("div", undefined, "amp-library-results");
      frame.append(label, chips, this.libraryResults);
      this.libraryFrame = frame;
    }

    renderLibraryResults() {
      if (!this.libraryResults) return;
      this.chipButtons.forEach((chip, key) =>
        chip.setAttribute("aria-pressed", String(key === this.view.category)),
      );
      const words = queryWords(this.view.query);
      const matching = this.recordings.filter((recording) => recording.matches(words));
      const category = CATEGORY_BY_KEY.get(this.view.category);
      const content = [];

      if (category && this.view.group === null) {
        const groups = category.groups(matching);
        content.push(
          this.sectionHead(
            category.pluralLabel,
            `${groups.length} ${groups.length === 1 ? "gruppe" : "grupper"}`,
          ),
        );
        if (!groups.length) {
          content.push(element("p", "Ingen opptak passar søket.", "amp-empty"));
        } else {
          const grid = element("div", undefined, "amp-groups");
          for (const group of groups) {
            const card = element("div", undefined, "amp-group");
            const openGroup = element("button", undefined, "amp-group-open");
            openGroup.type = "button";
            openGroup.append(
              element("strong", group.label),
              element(
                "span",
                `${group.recordings.length} ${group.recordings.length === 1 ? "opptak" : "opptak"}`,
              ),
            );
            openGroup.addEventListener("click", () => {
              this.view.group = group.value;
              this.renderLibraryResults();
              this.panelBody.scrollTop = 0;
            });
            const play = iconButton("play", `Spel alle opptak: ${group.label}`, "amp-group-play");
            play.addEventListener("click", () =>
              this.startQueue(
                "library",
                `${category.label}: ${group.label}`,
                group.recordings.map((recording) => recording.id),
              ),
            );
            card.append(openGroup, play);
            grid.append(card);
          }
          content.push(grid);
        }
        this.libraryResults.replaceChildren(...content);
        return;
      }

      let list = matching;
      let heading = "Alle opptak";
      if (category) {
        list = matching.filter((recording) => category.valueOf(recording) === this.view.group);
        const label = category.describe(
          this.view.group,
          this.recordings.filter((recording) => category.valueOf(recording) === this.view.group),
        );
        heading = `${category.label}: ${label}`;
        const back = pillButton(category.pluralLabel, "back", "amp-back");
        back.addEventListener("click", () => {
          this.view.group = null;
          this.renderLibraryResults();
        });
        content.push(back);
      }
      const ids = list.map((recording) => recording.id);
      const actions = [];
      const playAll = iconButton("play", `Spel alle ${ids.length}`, "amp-round is-primary");
      playAll.disabled = !ids.length;
      playAll.addEventListener("click", () => this.startQueue("library", heading, ids));
      const shuffleAll = iconButton("shuffle", "Spel i tilfeldig rekkjefølgje", "amp-round");
      shuffleAll.disabled = !ids.length;
      shuffleAll.addEventListener("click", () => this.shufflePlay("library", heading, ids));
      const addAll = iconButton("plus", "Legg alle i spelelista", "amp-round");
      addAll.disabled = !ids.some((id) => !this.playlist.has(id));
      addAll.addEventListener("click", () => this.playlist.add(ids));
      actions.push(playAll, shuffleAll, addAll);
      content.push(
        this.sectionHead(
          heading,
          `${ids.length} opptak`,
          actions,
        ),
      );
      if (!list.length) {
        content.push(element("p", "Ingen opptak passar søket.", "amp-empty"));
      } else {
        const tracks = element("ol", undefined, "amp-tracks");
        list.forEach((recording, index) =>
          tracks.append(this.libraryRow(recording, index, heading, ids)),
        );
        content.push(tracks);
      }
      this.libraryResults.replaceChildren(...content);
    }

    sectionHead(title, description, actions = []) {
      const head = element("div", undefined, "amp-section-head");
      const text = element("div", undefined, "amp-section-title");
      text.append(element("h3", title));
      if (description) text.append(element("p", description));
      head.append(text);
      if (actions.length) {
        const group = element("div", undefined, "amp-section-actions");
        group.append(...actions);
        head.append(group);
      }
      return head;
    }

    trackMain(recording, number, onPlay) {
      const main = element("button", undefined, "amp-track-main");
      main.type = "button";
      main.setAttribute("aria-label", `Spel ${recording.title}, ${recording.summary}`);
      const index = element("span", undefined, "amp-track-index");
      index.dataset.number = String(number);
      const active = recording.id === this.queue.currentId;
      index.append(active && this.isPlaying ? playingBars() : document.createTextNode(String(number)));
      const text = element("span", undefined, "amp-track-text");
      text.append(element("strong", recording.title), element("small", recording.byline));
      main.append(index, text, element("span", recording.tsb, "amp-track-tsb"));
      main.addEventListener("click", onPlay);
      return main;
    }

    libraryRow(recording, index, heading, ids) {
      const row = element("li", undefined, "amp-track");
      row.dataset.recordingId = recording.id;
      if (recording.id === this.queue.currentId) row.setAttribute("aria-current", "true");
      row.draggable = true;
      row.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData(DRAG_TYPE, recording.id);
        event.dataTransfer.setData("text/plain", `${recording.title} (${recording.summary})`);
        event.dataTransfer.effectAllowed = "copy";
        this.root.classList.add("is-dragging-recording");
      });
      const main = this.trackMain(recording, index + 1, () =>
        this.startQueue("library", heading, ids, recording.id),
      );
      const added = this.playlist.has(recording.id);
      const add = iconButton(
        added ? "check" : "plus",
        added ? `${recording.title} ligg i spelelista` : `Legg ${recording.title} i spelelista`,
        `amp-track-add${added ? " is-added" : ""}`,
      );
      add.disabled = added;
      add.addEventListener("click", () => this.playlist.add([recording.id]));
      row.append(main, add);
      return row;
    }

    renderPlaylist() {
      const frame = element("div", undefined, "amp-lists");
      const switcher = element("div", undefined, "amp-segments");
      switcher.setAttribute("role", "group");
      switcher.setAttribute("aria-label", "Vel liste");
      for (const [mode, label, count] of [
        ["queue", "Spelar no", this.queue.size],
        ["own", "Mine lister", this.playlist.ids.length],
      ]) {
        const button = element("button", undefined, "amp-segment");
        button.type = "button";
        button.setAttribute("aria-pressed", String(this.view.listMode === mode));
        button.append(element("span", label));
        if (count) button.append(element("span", String(count), "amp-count"));
        button.addEventListener("click", () => {
          this.view.listMode = mode;
          this.renderPanel();
          if (mode === "queue") window.requestAnimationFrame(() => this.scrollCurrentIntoView());
        });
        switcher.append(button);
      }
      frame.append(switcher, this.view.listMode === "queue" ? this.renderQueue() : this.renderOwnPlaylist());
      return frame;
    }

    /** The list the player is going through right now, in play order (shuffled if shuffle is on). */
    renderQueue() {
      const frame = element("div", undefined, "amp-queue-view");
      const order = this.queue.order;
      if (!order.length) {
        frame.append(
          element("p", "Ingen kø enno. Trykk ▶, vel «Spel vidare» under «Om opptaket», eller spel ei gruppe frå biblioteket.", "amp-empty"),
        );
        return frame;
      }
      const shuffleButton = iconButton(
        "shuffle",
        this.queue.shuffle ? "Slå av tilfeldig rekkjefølgje" : "Slå på tilfeldig rekkjefølgje",
        `amp-round${this.queue.shuffle ? " is-on" : ""}`,
      );
      shuffleButton.setAttribute("aria-pressed", String(this.queue.shuffle));
      shuffleButton.addEventListener("click", () => this.setShuffle(!this.queue.shuffle));
      const addAll = iconButton("plus", "Legg heile køen i spelelista", "amp-round");
      addAll.disabled = order.every((id) => this.playlist.has(id));
      addAll.addEventListener("click", () => this.playlist.add(order));
      frame.append(
        this.sectionHead(
          this.queue.label || "Kø",
          this.queueProgressText(),
          [shuffleButton, addAll],
        ),
      );
      const list = element("ol", undefined, "amp-tracks amp-queue-list");
      order.forEach((id, index) => {
        const recording = this.catalog.findRecording(id);
        if (!recording) return;
        const row = element("li", undefined, "amp-track");
        row.dataset.recordingId = id;
        if (id === this.queue.currentId) row.setAttribute("aria-current", "true");
        const main = this.trackMain(recording, index + 1, () => this.playId(id));
        const added = this.playlist.has(id);
        const add = iconButton(
          added ? "check" : "plus",
          added ? `${recording.title} ligg i spelelista` : `Legg ${recording.title} i spelelista`,
          `amp-track-add${added ? " is-added" : ""}`,
        );
        add.disabled = added;
        add.addEventListener("click", () => this.playlist.add([id]));
        row.append(main, add);
        list.append(row);
      });
      frame.append(list);
      return frame;
    }

    renderListManager() {
      const bar = element("div", undefined, "amp-list-manager");
      const label = element("label", undefined, "amp-list-select");
      label.append(element("span", "Vel speleliste", "visually-hidden"));
      const select = element("select");
      for (const list of this.playlist.lists) {
        const option = element("option", `${list.name} · ${list.ids.length} opptak`);
        option.value = list.id;
        option.selected = list.id === this.playlist.activeId;
        select.append(option);
      }
      select.addEventListener("change", () => this.playlist.select(select.value));
      label.append(select);

      const create = iconButton("listPlus", "Ny speleliste", "amp-round");
      create.addEventListener("click", () => {
        const name = window.prompt("Namn på den nye spelelista:", this.playlist.uniqueName("Ny speleliste"));
        if (name !== null) this.playlist.create(name);
      });
      const rename = iconButton("pencil", "Endre namn på spelelista", "amp-round");
      rename.addEventListener("click", () => {
        const name = window.prompt("Nytt namn på spelelista:", this.playlist.name);
        if (name !== null) this.playlist.rename(name);
      });
      const remove = iconButton("trash", "Slett spelelista", "amp-round");
      remove.addEventListener("click", () => {
        const message = this.playlist.ids.length
          ? `Vil du slette «${this.playlist.name}» med ${this.playlist.ids.length} opptak? Lagre ho som fil først om du vil ta vare på ho.`
          : `Vil du slette «${this.playlist.name}»?`;
        if (window.confirm(message)) this.playlist.removeActive();
      });
      const exportButton = iconButton("download", "Lagre spelelista som JSON-fil", "amp-round");
      exportButton.addEventListener("click", () => this.exportPlaylists([this.playlist.active]));
      const importButton = iconButton("upload", "Importer spelelister frå JSON-fil", "amp-round");
      importButton.addEventListener("click", () => this.chooseImportFile());

      const actions = element("div", undefined, "amp-list-actions");
      actions.append(create, rename, remove, exportButton, importButton);
      bar.append(label, actions);
      return bar;
    }

    exportPlaylists(lists) {
      const describe = (id) => {
        const recording = this.catalog.findRecording(id);
        return recording
          ? { title: recording.title, singer: recording.singer || undefined, tsb: recording.tsb }
          : {};
      };
      const text = PlaylistFile.serialize(lists, describe);
      const slug =
        lists.length === 1
          ? lists[0].name.toLocaleLowerCase("nn").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")
          : "spelelister";
      const link = element("a");
      link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      link.download = `${slug || "speleliste"}.balladeliste.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      this.setStatus(
        lists.length === 1 ? `«${lists[0].name}» er lagra som fil.` : `${lists.length} spelelister er lagra som fil.`,
      );
    }

    chooseImportFile() {
      const input = element("input");
      input.type = "file";
      input.accept = "application/json,.json";
      input.addEventListener("change", () => {
        const [file] = input.files ?? [];
        if (file) this.importPlaylistFile(file);
      });
      input.click();
    }

    async importPlaylistFile(file) {
      try {
        if (file.size > MAX_IMPORT_BYTES) throw new Error("Fila er for stor til å vere ei speleliste.");
        const lists = PlaylistFile.parse(await file.text());
        const known = new Set(this.recordings.map((recording) => recording.id));
        const missing = this.recordings.length
          ? lists.reduce((count, list) => count + list.ids.filter((id) => !known.has(id)).length, 0)
          : 0;
        const imported = this.playlist.importLists(lists);
        if (!imported) throw new Error(`Du har alt ${MAX_PLAYLISTS} spelelister. Slett nokre først.`);
        this.view.listMode = "own";
        this.renderPanel();
        if (missing && !this.playlist.error) {
          this.setStatus(
            `${missing} opptak i fila finst ikkje i lydregisteret no og er merkte i lista.`,
            true,
          );
        }
      } catch (error) {
        console.error("Kunne ikkje importere spelelister.", error);
        this.setStatus(`Kunne ikkje importere: ${error.message}`, true);
      }
    }

    renderOwnPlaylist() {
      const frame = element("div", undefined, "amp-playlist-view");
      const ids = this.playlist.ids;
      const name = this.playlist.name;
      frame.append(this.renderListManager());
      const playAll = iconButton("play", `Spel «${name}»`, "amp-round is-primary");
      playAll.disabled = !ids.length;
      playAll.addEventListener("click", () =>
        this.startQueue("playlist", name, this.playlist.ids),
      );
      const shuffleAll = iconButton("shuffle", `Spel «${name}» i tilfeldig rekkjefølgje`, "amp-round");
      shuffleAll.disabled = !ids.length;
      shuffleAll.addEventListener("click", () =>
        this.shufflePlay("playlist", name, this.playlist.ids),
      );
      frame.append(
        this.sectionHead(
          name,
          ids.length ? `${ids.length} opptak · lagra i denne nettlesaren` : "Lagra i denne nettlesaren",
          [playAll, shuffleAll],
        ),
      );
      if (this.playlist.error) {
        frame.append(element("p", this.playlist.error, "amp-status is-error"));
      }

      const list = element("ol", undefined, "amp-tracks amp-playlist");
      if (!ids.length) {
        const empty = element(
          "li",
          "Trykk + ved eit opptak i biblioteket, eller dra det hit.",
          "amp-empty",
        );
        list.append(empty);
      }
      ids.forEach((id, index) => list.append(this.playlistRow(id, index, list)));
      this.enablePlaylistDrop(list);
      frame.append(list);
      return frame;
    }

    playlistRow(id, index, list) {
      const recording = this.catalog.findRecording(id);
      const row = element("li", undefined, "amp-track amp-playlist-item");
      row.dataset.recordingId = id;
      if (id === this.queue.currentId) row.setAttribute("aria-current", "true");
      const title = recording?.title ?? `Opptaket ${id}`;

      const grip = iconButton("grip", `Flytt ${title}. Bruk pil opp og pil ned.`, "amp-grip");
      grip.addEventListener("pointerdown", (event) => this.beginReorder(event, row, list));
      grip.addEventListener("keydown", (event) => {
        const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!offset) return;
        event.preventDefault();
        if (this.playlist.move(index, index + offset)) {
          this.panelBody
            .querySelector(`.amp-playlist-item[data-recording-id="${CSS.escape(id)}"] .amp-grip`)
            ?.focus();
        }
      });

      let main;
      if (recording) {
        main = this.trackMain(recording, index + 1, () =>
          this.startQueue("playlist", this.playlist.name, this.playlist.ids, id),
        );
      } else {
        main = element("p", `Opptaket ${id} finst ikkje i noverande register.`, "amp-missing");
      }
      const remove = iconButton("close", `Fjern ${title} frå spelelista`, "amp-track-remove");
      remove.addEventListener("click", () => this.playlist.remove(id));
      row.append(grip, main, remove);
      return row;
    }

    enablePlaylistDrop(list) {
      const clearMarkers = () => {
        list.querySelectorAll(".is-drop-before").forEach((row) => row.classList.remove("is-drop-before"));
        list.classList.remove("is-drop-end");
      };
      const dropIndex = (event) => {
        const rows = [...list.querySelectorAll(".amp-playlist-item")];
        const index = rows.findIndex((row) => {
          const rect = row.getBoundingClientRect();
          return event.clientY < rect.top + rect.height / 2;
        });
        return index < 0 ? rows.length : index;
      };
      list.addEventListener("dragover", (event) => {
        if (!event.dataTransfer?.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        clearMarkers();
        const index = dropIndex(event);
        const rows = list.querySelectorAll(".amp-playlist-item");
        if (rows[index]) rows[index].classList.add("is-drop-before");
        else list.classList.add("is-drop-end");
      });
      list.addEventListener("dragleave", (event) => {
        if (!list.contains(event.relatedTarget)) clearMarkers();
      });
      list.addEventListener("drop", (event) => {
        const id = event.dataTransfer?.getData(DRAG_TYPE);
        clearMarkers();
        if (!id) return;
        event.preventDefault();
        this.root.classList.remove("is-dragging-recording");
        if (this.playlist.has(id)) {
          this.setStatus("Opptaket ligg alt i spelelista.");
          return;
        }
        this.playlist.add([id], dropIndex(event));
      });
    }

    /** Pointer-based reordering so it works with mouse, pen and touch. The dragged row is never detached. */
    beginReorder(event, row, list) {
      if (event.button !== 0) return;
      event.preventDefault();
      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);
      row.classList.add("is-reordering");
      const scroller = this.panelBody;
      const move = (moveEvent) => {
        const y = moveEvent.clientY;
        let next = row.nextElementSibling;
        while (next?.classList.contains("amp-playlist-item")) {
          const rect = next.getBoundingClientRect();
          if (y <= rect.top + rect.height / 2) break;
          list.insertBefore(next, row);
          next = row.nextElementSibling;
        }
        let previous = row.previousElementSibling;
        while (previous?.classList.contains("amp-playlist-item")) {
          const rect = previous.getBoundingClientRect();
          if (y >= rect.top + rect.height / 2) break;
          list.insertBefore(previous, row.nextElementSibling);
          previous = row.previousElementSibling;
        }
        const bounds = scroller.getBoundingClientRect();
        if (y < bounds.top + 36) scroller.scrollTop -= 10;
        else if (y > bounds.bottom - 36) scroller.scrollTop += 10;
      };
      const end = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        row.classList.remove("is-reordering");
        const order = [...list.querySelectorAll(".amp-playlist-item")].map(
          (item) => item.dataset.recordingId,
        );
        this.playlist.setOrder(order);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    }

    renderAbout() {
      const about = element("div", undefined, "amp-about");
      const recording = this.current;
      if (!recording) {
        about.append(
          element("p", "Ingen opptak er valt enno. Opne biblioteket, eller trykk på spel for tilfeldige ballader frå heile registeret.", "amp-empty"),
        );
        return about;
      }
      const kicker = element("p", `TSB ${recording.tsb} · ${recording.genreName} `, "amp-kicker");
      kicker.append(
        caveat(
          "Opptaket er kopla til balladetypen gjennom TSB-kode i lydregisteret, ikkje til ei stadfesta oppskrift eller BIN. Lista over oppskrifter viser også typar med same nummer og anna bokstav.",
          "Om TSB-koplinga",
        ),
      );
      about.append(kicker);
      about.append(element("h3", recording.title));
      about.append(element("p", recording.byline, "amp-about-byline"));
      if (recording.sourceTsb && recording.sourceTsb !== recording.tsb) {
        about.append(element("p", `TSB i kjelda: ${recording.sourceTsb}`, "amp-about-meta"));
      }
      const source = element("p", undefined, "amp-about-meta");
      const sourceName = recording.sourceName || "Arkiv ikkje oppgjeve";
      source.append(recording.sourcePage ? externalLink(sourceName, recording.sourcePage) : sourceName);
      if (recording.reviewed !== null) {
        source.append(` · ${recording.reviewed ? "gjennomgått" : "ikkje gjennomgått"}`);
      }
      about.append(source);
      if (recording.note) about.append(element("p", recording.note, "amp-about-note"));

      const actions = element("div", undefined, "amp-about-actions");
      const recipes = this.catalog.createTypeButton(recording, "Oppskrifter", "amp-pill is-primary");
      recipes.prepend(icon("book"));
      const added = this.playlist.has(recording.id);
      const add = pillButton(added ? "I spelelista" : "Speleliste", added ? "check" : "plus");
      add.setAttribute("aria-label", added ? "Ligg i spelelista" : "Legg i spelelista");
      add.disabled = added;
      add.addEventListener("click", () => this.playlist.add([recording.id]));
      actions.append(recipes, add);
      about.append(actions);

      const related = [
        ["Same utøvar", "performer", recording.singer, "person"],
        ["Same stad", "place", recording.place, "pin"],
        ["Same TSB", "type", recording.tsb, "tag"],
        ["Same sjanger", "genre", recording.genre, "layers"],
      ].filter(([, , value]) => value);
      if (related.length) {
        const more = element("div", undefined, "amp-related");
        for (const [label, key, value, iconName] of related) {
          const category = CATEGORY_BY_KEY.get(key);
          const ids = this.recordings
            .filter((item) => category.valueOf(item) === value)
            .map((item) => item.id);
          if (ids.length < 2) continue;
          const button = pillButton(label, iconName, "amp-related-button");
          button.append(element("span", String(ids.length), "amp-count"));
          button.setAttribute("aria-label", `Spel ${ids.length} opptak: ${label.toLocaleLowerCase("nn")}`);
          button.addEventListener("click", () => {
            this.startQueue(
              "library",
              `${category.label}: ${category.describe(value, this.recordings.filter((item) => category.valueOf(item) === value))}`,
              ids,
              recording.id,
            );
            this.showQueue();
          });
          more.append(button);
        }
        if (more.childElementCount) {
          about.append(element("h4", "Spel vidare"), more);
        }
      }
      return about;
    }
  }

  class AudioCatalog {
    constructor(endpoint = AUDIO_ENDPOINT) {
      this.endpoint = endpoint;
      this.catalog = null;
      this.request = null;
      this.player = new MiniPlayer(this);
    }

    async load(retry = false) {
      if (this.catalog && !retry) return this.catalog;
      if (this.request) return this.request;

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      this.request = fetch(this.endpoint, {
        cache: "no-store",
        credentials: "omit",
        signal: controller.signal,
      })
        .then((response) => {
          if (!response.ok) {
            throw new Error(`Lydregisteret svara med HTTP ${response.status}.`);
          }
          return response.json();
        })
        .then((data) => {
          if (!data || typeof data.enabled !== "boolean") {
            throw new Error("Lydregisteret gav eit ugyldig svar.");
          }
          if (!data.enabled) return { enabled: false, recordings: [] };
          if (!Array.isArray(data.recordings)) {
            throw new Error("Lydregisteret manglar opptakslista.");
          }

          const ids = new Set();
          const recordings = data.recordings.map((item) => {
            const recording = new AudioRecording(item);
            if (ids.has(recording.id)) {
              throw new Error(`Lydregisteret har dobbel identifikator: ${recording.id}.`);
            }
            ids.add(recording.id);
            return recording;
          });
          return { enabled: true, recordings };
        })
        .then((catalog) => {
          this.catalog = catalog;
          return catalog;
        })
        .catch((error) => {
          this.catalog = null;
          throw error;
        })
        .finally(() => {
          window.clearTimeout(timeout);
          this.request = null;
        });
      return this.request;
    }

    findRecording(id) {
      return id ? this.catalog?.recordings.find((recording) => recording.id === id) : undefined;
    }

    recordingsForType(tsb) {
      const key = normalizeTsb(tsb);
      return key && this.catalog?.enabled
        ? this.catalog.recordings.filter((recording) => recording.tsb === key)
        : [];
    }

    openPlayer() {
      return this.player.open("library");
    }

    showPlayer() {
      this.player.showOnStartup();
    }

    pauseAll() {
      document.querySelectorAll(".audio-player").forEach((player) => player.pause());
    }

    pausePlayers(root) {
      root.querySelectorAll("audio").forEach((player) => player.pause());
    }

    createTypeButton(recording, label, className = "secondary") {
      const button = element("button", label, className);
      button.type = "button";
      button.setAttribute("aria-label", `${label}: vis oppskrifter med same balladetype`);
      button.disabled = typeof window.openBalladType !== "function";
      button.addEventListener("click", () => window.openBalladType?.(recording.tsb));
      return button;
    }

    updateAddButton(button) {
      const added = this.player.playlist.has(button.dataset.recordingId);
      button.disabled = added;
      button.textContent = added ? "Ligg i spelelista" : "Legg i speleliste";
    }

    updateAddButtons() {
      document
        .querySelectorAll(".audio-add-to-playlist")
        .forEach((button) => this.updateAddButton(button));
    }

    playType(tsb, startId = null) {
      const recordings = this.recordingsForType(tsb);
      this.player.startQueue(
        "type",
        `Balladetype TSB ${normalizeTsb(tsb)}`,
        recordings.map((recording) => recording.id),
        startId,
      );
    }

    createRecordingItem(recording) {
      const item = element("li", undefined, "audio-recording");
      const heading = element("h4", recording.title);
      const metadata = [
        recording.singer ? `Songar/utøvar: ${recording.singer}` : "",
        recording.place ? `Stad i lydregisteret: ${recording.place}` : "",
        `TSB ${recording.tsb}`,
      ].filter(Boolean);
      const description = element("p", metadata.join(" · "));
      const player = element("audio", undefined, "audio-player");
      player.controls = true;
      player.preload = "none";
      player.src = recording.fileUrl;
      player.setAttribute(
        "aria-label",
        `${recording.title}${recording.singer ? `, ${recording.singer}` : ""}`,
      );
      player.addEventListener("play", () => this.player.pause());

      const credit = element("p", undefined, "audio-credit");
      const sourceName = recording.sourceName || "Kjelde ikkje oppgjeven i lydregisteret";
      if (recording.sourcePage) {
        credit.append("Kjelde: ", externalLink(sourceName, recording.sourcePage));
      } else {
        credit.textContent = `Kjelde: ${sourceName}`;
      }
      if (recording.sourceUrl) {
        credit.append(" · ", externalLink("Originalopptaket", recording.sourceUrl));
      }

      const actions = element("div", undefined, "audio-recording-actions");
      const playInPlayer = element("button", "Spel i lydspelaren", "secondary");
      playInPlayer.type = "button";
      playInPlayer.addEventListener("click", () => {
        player.pause();
        this.playType(recording.tsb, recording.id);
      });
      const addToPlaylist = element("button", "Legg i speleliste", "secondary audio-add-to-playlist");
      addToPlaylist.type = "button";
      addToPlaylist.dataset.recordingId = recording.id;
      addToPlaylist.addEventListener("click", () => {
        this.player.show();
        this.player.playlist.add([recording.id]);
      });
      this.updateAddButton(addToPlaylist);
      actions.append(playInPlayer, addToPlaylist);

      item.append(heading, description, player, credit, actions);
      if (recording.reviewed !== null) {
        item.append(
          element(
            "p",
            recording.reviewed
              ? "Oppføringa er merkt som gjennomgått i lydregisteret."
              : "Oppføringa er ikkje merkt som gjennomgått i lydregisteret.",
            "audio-review-status",
          ),
        );
      }
      if (recording.note) item.append(element("p", recording.note, "audio-note"));
      return item;
    }

    createTypeSection(tsb) {
      const type = normalizeTsb(tsb);
      if (!type) return null;

      const details = element("details", undefined, "record-information audio-type-section");
      const summary = element("summary", "Lydopptak for same balladetype ");
      summary.append(
        caveat(
          `Opptaka er kopla til TSB ${type}. Det dokumenterer ikkje at eit opptak høyrer til denne konkrete oppskrifta eller BIN.`,
          "Om lydkoplinga",
        ),
      );
      const status = element("p", "Opna lista for å hente lydregisteret.", "audio-status");
      status.setAttribute("role", "status");
      const content = element("div", undefined, "audio-type-results");
      details.append(summary, status, content);

      let loaded = false;
      const load = async (retry = false) => {
        status.textContent = "Hentar lydregisteret …";
        content.replaceChildren();
        try {
          const catalog = await this.load(retry);
          if (!details.isConnected) return;
          if (!catalog.enabled) {
            status.textContent = "Lydregisteret er slått av akkurat no.";
            content.append(this.retryButton(load));
            loaded = false;
            return;
          }
          const recordings = this.recordingsForType(type);
          // Same number with another letter (e.g. D061 / D061B) is a different TSB type, but
          // registers sometimes differ on the letter, so these are shown separately and labelled.
          const related = this.catalog.recordings.filter(
            (recording) => recording.tsb !== type && recording.tsb.slice(0, 4) === type.slice(0, 4),
          );
          if (!recordings.length && !related.length) {
            status.textContent = `Lydregisteret har ingen registrerte opptak for TSB ${type}.`;
            loaded = true;
            return;
          }
          if (recordings.length) {
            const playAll = element(
              "button",
              recordings.length === 1 ? "Spel opptaket i lydspelaren" : `Spel alle ${recordings.length} i lydspelaren`,
              "secondary audio-play-type",
            );
            playAll.type = "button";
            playAll.addEventListener("click", () => {
              this.pausePlayers(details);
              this.playType(type);
            });
            const list = element("ul", undefined, "audio-recording-list");
            recordings.forEach((recording) => list.append(this.createRecordingItem(recording)));
            content.append(playAll, list);
          }
          if (related.length) {
            const relatedTypes = [...new Set(related.map((recording) => recording.tsb))].join(", ");
            content.append(element("h4", `Same nummer, anna bokstav: TSB ${relatedTypes}`, "audio-related-heading"));
            const list = element("ul", undefined, "audio-recording-list");
            related.forEach((recording) => list.append(this.createRecordingItem(recording)));
            content.append(list);
          }
          status.textContent = recordings.length
            ? `${recordings.length} opptak i lydregisteret for TSB ${type}.`
            : `Ingen opptak for TSB ${type}, men ${related.length} med same nummer og anna bokstav.`;
          loaded = true;
        } catch (error) {
          console.error("Kunne ikkje hente lydregisteret.", error);
          status.textContent = "Lydregisteret kunne ikkje lastast. Prøv på nytt.";
          content.replaceChildren(this.retryButton(load));
          loaded = false;
        }
      };

      details.addEventListener("toggle", () => {
        if (details.open && !loaded) load();
        if (!details.open) this.pausePlayers(details);
      });
      return details;
    }

    retryButton(retry) {
      const button = element("button", "Prøv på nytt", "secondary audio-retry");
      button.type = "button";
      button.addEventListener("click", () => retry(true));
      return button;
    }
  }

  window.balladearkivAudio = new AudioCatalog();
})();
