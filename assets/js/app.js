"use strict";

(() => {
  const archiveDataset = window.archiveDataset;
  if (!Array.isArray(archiveDataset?.records)) {
    const message =
      "Den lokale arkivindeksen manglar. Køyr python3 tools/import_archive.py --apply frå prosjektmappa.";
    const notice = document.querySelector(".notice");
    if (notice) {
      notice.textContent = message;
      notice.setAttribute("role", "alert");
    }
    document.body.classList.remove("archive-loading");
    document.getElementById("archiveLoading")?.remove();
    document.getElementById("home")?.replaceChildren();
    throw new Error(message);
  }
  const records = archiveDataset.records;
  const audioCatalog = window.balladearkivAudio;
  const areaIndex = window.archiveAreaIndex ?? { areas: {}, placeAreas: {} };
  const groupNames = {
    a: "Naturmytiske balladar",
    b: "Legendeviser",
    c: "Historiske balladar",
    d: "Riddarballadar",
    e: "Kjempe- og trollballadar",
    f: "Skjemteviser",
  };
  const areaByKey = new Map(
    Object.values(areaIndex.areas ?? {}).map((area) => [
      area.key,
      { ...area, records: new Set(), directRecords: [], rawPlaces: new Set() },
    ]),
  );
  const areaLevelNames = {
    county: "fylke",
    region: "region",
    municipality: "kommune",
  };
  function recordAreaAssignment(record) {
    return record.place ? (areaIndex.placeAreas?.[record.place] ?? null) : null;
  }
  function recordAreaUncertain(record) {
    return Boolean(recordAreaAssignment(record)?.uncertain);
  }
  function recordArea(record) {
    const key = recordAreaAssignment(record)?.areaKey;
    return key ? (areaByKey.get(key) ?? null) : null;
  }
  function recordCounties(record) {
    const counties = new Set();
    const area = recordArea(record);
    if (area?.county) counties.add(area.county);
    for (const match of record.geographyMatches ?? []) {
      for (const county of match.counties ?? []) counties.add(county);
    }
    return [...counties];
  }
  for (const record of records) {
    const area = recordArea(record);
    if (!area) continue;
    area.directRecords.push(record);
    area.records.add(record);
    area.rawPlaces.add(record.place);
    const countyArea = area.county
      ? areaByKey.get(`county:${area.county}`)
      : null;
    if (countyArea && countyArea !== area) {
      countyArea.records.add(record);
      countyArea.rawPlaces.add(record.place);
    }
    if (area.level === "municipality") {
      for (const region of areaByKey.values()) {
        if (region.level === "region" && region.members?.includes(area.label)) {
          region.records.add(record);
          region.rawPlaces.add(record.place);
        }
      }
    }
  }
  const sortByBin = (left, right) =>
    left.bin.localeCompare(right.bin, "nn-NO", { numeric: true });
  window.initializeArchiveShell();
  const audioMenu = document.querySelector(".navigation-dialog nav");
  if (audioCatalog && audioMenu) {
    const audioMenuButton = document.createElement("button");
    audioMenuButton.type = "button";
    audioMenuButton.textContent = "Lydspelar og opptak";
    audioMenuButton.addEventListener("click", () => {
      audioMenuButton.closest("dialog")?.close();
      audioCatalog.openPlayer();
    });
    audioMenu.append(audioMenuButton);
  }
  document.title = "Balladearkivet · 2026";
  const home = document.getElementById("home");
  const hero = home.querySelector(".hero");
  hero.querySelector(".examples")?.remove();
  document.querySelector(".notice").textContent =
    "Digital rekonstruksjon under utvikling. Kjeldematerialet vert bevart; geografiske koplingar er automatiske og ikkje manuelt kontrollerte.";
  const mapButton = document.getElementById("mapBtn");
  const oldShow = window.show;
  const panes = ["home", "detail", "about", "geography", "classicArchive"];
  let browseLetter = "";
  let browsePeriod = "";
  let browseCentury = "";
  let browseTitle = "";
  let browseCollector = "";
  let browseUncertainDates = false;
  let currentPane = "home";
  let browseReturnState = null;
  // The view a header search started from; clearing or cancelling the search returns there.
  let searchOriginState = null;
  let lastHeaderQuery = "";
  let geographyReturnState = null;
  let classicReturnState = null;
  let detailReturnState = null;
  let selectedPlaceContext = null;
  let activeRecord = null;
  let map;
  let mapReady;
  let mapInitialization;
  let draftMarker;
  let draftPoint = null;
  let selectedPlaceRecord = records[0];
  const placeProposals = [];

  const normalizeSearch = (value) =>
    String(value ?? "")
      .normalize("NFC")
      .toLocaleLowerCase("nn")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();

  function listedTitle(record) {
    return (record.listAssertions ?? []).find(
      (assertion) =>
        typeof assertion.page_title === "string" &&
        assertion.page_title.trim().length > 0,
    )?.page_title;
  }

  // Source titles sometimes wrap the whole title in [ ] (editorial titles).
  // Lists, sorting and headings use a bracket-free form; the raw title is
  // still shown as the source title on the recipe page.
  function indexTitle(title) {
    if (typeof title !== "string") return title;
    const wrapped = title.match(/^\s*\[([^\[\]]+)\]\s*(.*)$/s);
    const cleaned = wrapped
      ? `${wrapped[1]} ${wrapped[2]}`
      : title.replace(/\[([^\[\]]+)\]/g, "($1)");
    return (
      cleaned
        .replace(/[ \t]+/g, " ")
        .replace(/\s*\?{2,}\s*$/, " (?)")
        .trim() || title
    );
  }

  function hasText(value) {
    return typeof value === "string" && value.trim().length > 0;
  }

  // Order of title sources: archive H2 title, title in the archive's lists,
  // and finally the singer's/collector's own title written in the recipe.
  function sourceTitle(record) {
    if (hasText(record.title)) return record.title;
    const listed = listedTitle(record);
    if (hasText(listed)) return listed;
    if (hasText(record.originalTitle)) return record.originalTitle;
    return null;
  }

  function displayTitle(record) {
    const title = sourceTitle(record);
    if (title) return indexTitle(title);
    const incipit = firstTextLine(record);
    return incipit
      ? `Utan tittel – «${incipit}»`
      : `Utan tittel (TSB ${record.id.toUpperCase()})`;
  }

  // The first text line identifies a recipe without a title. It is shown as a quote and is
  // never stored as a title.
  function firstTextLine(record, maxLength = 60) {
    for (const row of record.rows ?? []) {
      const line = String(row.text ?? "")
        .split(/\n/)
        .map((part) => part.replace(/\s+/g, " ").trim())
        .find((part) => /\p{L}/u.test(part));
      if (line) {
        const characters = Array.from(line);
        return characters.length > maxLength
          ? `${characters.slice(0, maxLength - 1).join("").trimEnd()}…`
          : line;
      }
    }
    return "";
  }

  function displayStanzaText(row) {
    if (typeof row.displayText === "string") return row.displayText;
    const characters = Array.from(String(row.text ?? ""));
    const explicitBreaks = new Set(row.displayBreaks ?? []);
    const lines = [""];
    let pendingSpace = false;
    for (let index = 0; index < characters.length; index += 1) {
      if (explicitBreaks.has(index)) {
        lines.push("");
        pendingSpace = false;
        continue;
      }
      const character = characters[index];
      if (" \t\r\n\f".includes(character)) {
        pendingSpace = true;
        continue;
      }
      if (pendingSpace && lines[lines.length - 1]) {
        lines[lines.length - 1] += " ";
      }
      lines[lines.length - 1] += character;
      pendingSpace = false;
    }
    return lines.join("\n");
  }

  function boundedEditDistance(left, right, limit) {
    if (Math.abs(left.length - right.length) > limit) return limit + 1;
    let previous = Array.from(
      { length: right.length + 1 },
      (_, index) => index,
    );
    for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
      const current = [leftIndex];
      let minimum = leftIndex;
      for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
        const cost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
        const value = Math.min(
          current[rightIndex - 1] + 1,
          previous[rightIndex] + 1,
          previous[rightIndex - 1] + cost,
        );
        current.push(value);
        minimum = Math.min(minimum, value);
      }
      if (minimum > limit) return limit + 1;
      previous = current;
    }
    return previous[right.length];
  }

  const indexedRecords = records.map((record) => {
    const listedTitles = (record.listAssertions ?? [])
      .map((assertion) => assertion.page_title)
      .filter(Boolean);
    const fields = [
      ["BIN", record.bin],
      ["TSB", record.id],
      ["Tittel", record.title],
      ["Tittel i register", listedTitles.join("\n")],
      ["Originaltittel", record.originalTitle],
      ["Samlar", record.collector],
      ["Kjeldeperson", record.person],
      ["Stad", record.place],
      ["Signatur", record.signature],
      ["Tekst", record.rows.map((row) => row.text).join("\n")],
      ["Kjeldeopplysningar", record.note],
    ].filter(([, value]) => value !== null && value !== undefined);
    const similarFields = fields
      .filter(([name]) =>
        [
          "Tittel",
          "Tittel i register",
          "Originaltittel",
          "Samlar",
          "Kjeldeperson",
          "Stad",
        ].includes(name),
      )
      .map(([name, value]) => ({
        name,
        tokens: [...new Set(normalizeSearch(value).split(" ").filter(Boolean))],
      }));
    return {
      record,
      fields: fields.map(([name, value]) => ({
        name,
        value: normalizeSearch(value),
      })),
      similarFields,
    };
  });

  function recordYears(record) {
    return [
      ...new Set(
        (record.dateDecades ?? [])
          .map((value) => Number.parseInt(value.match(/\d{4}/)?.[0] ?? "", 10))
          .filter(Number.isFinite),
      ),
    ];
  }

  const dateBuckets = new Map();
  const centuryBuckets = new Map();
  for (const record of records) {
    for (const year of recordYears(record)) {
      const decadeStart = Math.floor(year / 10) * 10;
      const decade = dateBuckets.get(decadeStart) ?? {
        start: decadeStart,
        end: decadeStart + 9,
        records: new Set(),
      };
      decade.records.add(record);
      dateBuckets.set(decadeStart, decade);

      const centuryStart = Math.floor(year / 100) * 100;
      const century = centuryBuckets.get(centuryStart) ?? {
        start: centuryStart,
        end: centuryStart + 99,
        records: new Set(),
      };
      century.records.add(record);
      centuryBuckets.set(centuryStart, century);
    }
  }

  const datePeriods = [...dateBuckets.values()].sort(
    (left, right) => left.start - right.start,
  );
  const dateCenturies = [...centuryBuckets.values()].sort(
    (left, right) => left.start - right.start,
  );

  // Innsamlarar: browsing groups spelling variants of the same collector name,
  // and splits multi-collector forms («Olea Crøger og Hans Seeberg»,
  // «M.B.Landstad/Olea Crøger») so the record is findable under each named
  // collector. The grouping is a derived view used only for navigation; every
  // record keeps and shows the raw SAMLAR value exactly as it stands in the
  // source.
  const UNKNOWN_COLLECTOR_KEY = "collector:unknown";
  const UNKNOWN_COLLECTOR_LABEL = "Ukjend innsamlar";
  // Documented same-person forms the initial+surname rule cannot join.
  const collectorAliasKeys = new Map([
    ["collector:name:i|egnund", "collector:name:i|mortensson"],
    ["collector:name:i|mortenson", "collector:name:i|mortensson"],
    ["collector:name:l|lindemann", "collector:name:l|lindeman"],
    ["collector:name:m|mo", "collector:name:m|moe"],
    ["collector:name:j|moes", "collector:name:j|moe"],
    ["collector:name:j|skard", "collector:name:j|skar"],
    ["collector:name:o|glasberg", "collector:name:o|grasberg"],
    ["collector:name:h|kalbast", "collector:name:h|kaldbast"],
    ["collector:name:h|kallbast", "collector:name:h|kaldbast"],
    ["collector:name:t|hanås", "collector:name:t|hannås"],
    ["collector:name:t|oftelie", "collector:name:t|oftelid"],
    ["collector:name:j|fretzner", "collector:name:j|fritzner"],
    ["collector:name:ÿ|vesås", "collector:name:ø|vesås"],
    ["collector:name:j|bugge", "collector:name:j|berge"],
    ["collector:name:g|schneider", "collector:name:a|schneider"],
    ["collector:name:a|rui", "collector:name:a|nordbø"],
  ]);
  // Initials-only forms that are documented abbreviations in this archive.
  const collectorInitialsAliases = new Map([
    ["l.m.l", "collector:name:l|lindeman"],
  ]);
  const collectorTitleWords = new Set([
    "fru",
    "frk",
    "pastor",
    "provst",
    "prost",
    "hr",
  ]);
  const collectorNonNamePattern =
    /\b(med|avskrift|samling\w*|oppskrift\w*|hand|hånd)\b/;

  function collectorDisplayForm(raw) {
    return String(raw ?? "")
      .replace(/\s+/g, " ")
      .replace(/[>,\s]+$/g, "")
      .trim();
  }

  function collectorFold(text) {
    return text
      .toLowerCase()
      .replace(/\(\?\)|[?()]/g, " ")
      .replace(/ö/g, "ø")
      .replace(/\s+/g, " ")
      .trim();
  }

  function collectorPartTokens(part) {
    return collectorFold(part.replace(/\([^)]*\)/g, " "))
      .split(/[\s.]+/)
      .filter((token) => token && !collectorTitleWords.has(token));
  }

  function collectorSplitParts(form) {
    let parts = null;
    let match = form.match(/^\((.+?)\)\s*(.+)$/);
    if (match) {
      parts = [match[1], match[2]];
    } else {
      match = form.match(/^(.+?)\s*\((?:el\.?\s+|eller\s+)?(.+?)\)$/);
      if (match) {
        const tokens = collectorPartTokens(match[2]);
        // «(Olea Crøger)» is a second collector; «(Egnund)», «(?)» are not.
        if (tokens.length >= 2 && tokens.at(-1).length >= 2) {
          parts = [match[1], match[2]];
        }
      }
    }
    if (!parts) parts = [form];
    return parts
      .flatMap((part) =>
        part.split(/\s*\/\s*|\s+og\s+|\s*&\s*|\s+etter\s+|\s+fra\s+|,/),
      )
      .map((part) =>
        part.replace(/^\s*(?:etter|el\.?|eller|fra)\s+/i, "").trim(),
      )
      .filter(Boolean);
  }

  function collectorPartKey(part, borrow) {
    const folded = collectorFold(part.replace(/\([^)]*\)/g, " "));
    if (!folded) return { kind: "drop" };
    if (/\bukjen[dt]\b/.test(folded)) return { kind: "unknown" };
    if (collectorNonNamePattern.test(folded)) return { kind: "drop" };
    const tokens = collectorPartTokens(part);
    if (!tokens.length) return { kind: "drop" };
    if (tokens.every((token) => token.length === 1)) {
      const key = collectorInitialsAliases.get(tokens.join("."));
      return key ? { kind: "key", key } : { kind: "drop" };
    }
    if (tokens.length === 1) {
      if (borrow) {
        const key = `collector:name:${tokens[0][0]}|${borrow.surname}`;
        return {
          kind: "key",
          key: collectorAliasKeys.get(key) ?? key,
          borrowed: borrow.text,
        };
      }
      return { kind: "key", key: `collector:form:${tokens[0]}` };
    }
    const surname = tokens.at(-1).replace(/aa/g, "å");
    const key = `collector:name:${tokens[0][0]}|${surname}`;
    return { kind: "key", key: collectorAliasKeys.get(key) ?? key };
  }

  function collectorMemberships(raw) {
    const form = collectorDisplayForm(raw);
    if (!form) {
      return {
        form,
        members: [
          { key: UNKNOWN_COLLECTOR_KEY, label: UNKNOWN_COLLECTOR_LABEL },
        ],
        multi: false,
      };
    }
    const parts = collectorSplitParts(form);
    // «Nils og Arne Magerøy»: the single first name borrows the surname.
    let borrow = null;
    for (const part of parts) {
      const folded = collectorFold(part.replace(/\([^)]*\)/g, " "));
      if (/\bukjen[dt]\b/.test(folded) || collectorNonNamePattern.test(folded))
        continue;
      const tokens = collectorPartTokens(part);
      if (tokens.length >= 2 && !tokens.every((token) => token.length === 1)) {
        borrow = {
          surname: tokens.at(-1).replace(/aa/g, "å"),
          text: part.trim().split(/\s+/).at(-1),
        };
      }
    }
    const members = [];
    for (const part of parts) {
      const result = collectorPartKey(part, parts.length > 1 ? borrow : null);
      if (result.kind !== "key") continue;
      const label = result.borrowed ? `${part} ${result.borrowed}` : part;
      if (!members.some((member) => member.key === result.key)) {
        members.push({ key: result.key, label });
      }
    }
    if (!members.length) {
      members.push({
        key: UNKNOWN_COLLECTOR_KEY,
        label: UNKNOWN_COLLECTOR_LABEL,
      });
    }
    return { form, members, multi: parts.length > 1 };
  }

  const collectorGroups = new Map();
  const collectorKeysByBin = new Map();
  for (const record of records) {
    const { form, members, multi } = collectorMemberships(record.collector);
    collectorKeysByBin.set(
      record.bin,
      members.map((member) => member.key),
    );
    for (const member of members) {
      const group = collectorGroups.get(member.key) ?? {
        key: member.key,
        count: 0,
        forms: new Map(),
        singleForms: new Map(),
        partLabels: new Map(),
      };
      group.count += 1;
      const displayForm = form || "Ikkje oppgjeve i merka felt";
      group.forms.set(displayForm, (group.forms.get(displayForm) ?? 0) + 1);
      if (multi) {
        group.partLabels.set(
          member.label,
          (group.partLabels.get(member.label) ?? 0) + 1,
        );
      } else {
        group.singleForms.set(
          displayForm,
          (group.singleForms.get(displayForm) ?? 0) + 1,
        );
      }
      collectorGroups.set(member.key, group);
    }
  }
  for (const group of collectorGroups.values()) {
    const topEntry = (map) =>
      [...map.entries()].sort(
        (left, right) => right[1] - left[1] || right[0].length - left[0].length,
      )[0]?.[0];
    group.label =
      group.key === UNKNOWN_COLLECTOR_KEY
        ? UNKNOWN_COLLECTOR_LABEL
        : (topEntry(group.singleForms) ??
          topEntry(group.partLabels) ??
          topEntry(group.forms));
    group.variants = [...group.forms.entries()]
      .sort(
        (left, right) =>
          right[1] - left[1] || left[0].localeCompare(right[0], "nn-NO"),
      )
      .map(([form]) => form);
  }

  const TSB_QUERY = /^(?:tsb\s*)?([a-f])?\s*0*(\d{1,3})\s*([a-z])?$/;
  function tsbQueryMatches(record, query) {
    const match = TSB_QUERY.exec(query);
    if (!match || (!match[1] && !query.startsWith("tsb"))) return false;
    const id = /^([a-f])(\d{3})([a-z]?)$/.exec(record.id.toLowerCase());
    if (!id) return false;
    if (match[1] && id[1] !== match[1]) return false;
    if (Number(id[2]) !== Number(match[2])) return false;
    return !match[3] || id[3] === match[3];
  }

  function findSearchMatch(entry, query, mode) {
    if (tsbQueryMatches(entry.record, query)) {
      return { score: 1000, reason: "Treff i TSB" };
    }
    for (const field of entry.fields) {
      if (field.value.includes(query)) {
        return {
          score: field.name === "BIN" || field.name === "TSB" ? 1000 : 100,
          reason: `Treff i ${field.name.toLocaleLowerCase("nn")}`,
        };
      }
    }
    if (mode !== "similar") return null;

    const queryTokens = query.split(" ").filter(Boolean);
    if (!queryTokens.length || queryTokens.length > 4) return null;
    let totalDistance = 0;
    let matchedField = "";
    for (const queryToken of queryTokens) {
      if (queryToken.length < 4) return null;
      const maxDistance = queryToken.length >= 8 ? 2 : 1;
      let bestDistance = maxDistance + 1;
      let bestField = "";
      for (const field of entry.similarFields) {
        for (const candidate of field.tokens) {
          const distance = boundedEditDistance(
            queryToken,
            candidate,
            maxDistance,
          );
          if (distance < bestDistance) {
            bestDistance = distance;
            bestField = field.name;
          }
        }
      }
      if (bestDistance > maxDistance) return null;
      totalDistance += bestDistance;
      matchedField = bestField;
    }
    return {
      score: 50 - totalDistance,
      reason: `Liknande skrivemåte i ${matchedField.toLocaleLowerCase("nn")}`,
    };
  }

  const modeSelect = document.getElementById("mode");
  modeSelect.replaceChildren(
    new Option("Finn liknande skrivemåtar", "similar"),
    new Option("Berre same skrivemåte", "exact"),
  );
  modeSelect.value = "similar";
  const resultCountFormatter = new Intl.NumberFormat(["nn-NO", "nb-NO"]);
  const countWithNoun = (count, singular, plural) =>
    `${resultCountFormatter.format(count)} ${count === 1 ? singular : plural}`;

  // Shared checkbox filter used in advanced search and above result lists. Several values can be
  // ticked; none ticked means all. Options (and their counts) can be replaced while keeping the choice.
  const openMultiChoices = new Set();
  function createMultiChoice({
    id,
    legend,
    allLabel,
    options = [],
    help = null,
    searchable = false,
    compact = false,
  }) {
    const field = document.createElement("div");
    field.className = `multi-choice${compact ? " is-compact" : ""}`;
    field.id = id;
    field.setAttribute("role", "group");
    const heading = document.createElement("span");
    heading.className = compact ? "visually-hidden" : "multi-choice-legend";
    heading.id = `${id}Legend`;
    heading.textContent = legend;
    field.setAttribute("aria-labelledby", heading.id);
    const legendRow = document.createElement("div");
    legendRow.className = compact ? "" : "multi-choice-head";
    legendRow.append(heading);
    if (help) legendRow.append(help);

    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.setAttribute("aria-describedby", heading.id);
    const panel = document.createElement("div");
    panel.className = "multi-choice-panel";
    let filterInput = null;
    if (searchable) {
      filterInput = document.createElement("input");
      filterInput.type = "search";
      filterInput.autocomplete = "off";
      filterInput.className = "multi-choice-filter";
      filterInput.placeholder = `Filtrer ${legend.toLocaleLowerCase("nn")} …`;
      filterInput.setAttribute("aria-label", `Filtrer ${legend.toLocaleLowerCase("nn")}`);
      panel.append(filterInput);
    }
    const list = document.createElement("div");
    list.className = "multi-choice-list";
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "secondary multi-choice-clear";
    clear.textContent = "Fjern val";
    panel.append(list, clear);
    details.append(summary, panel);
    field.append(legendRow, details);

    const chosen = new Set();
    const labels = new Map();
    let order = [];

    function applyFilter() {
      const query = filterInput ? normalizeSearch(filterInput.value) : "";
      for (const row of list.children) {
        if (row.classList.contains("multi-choice-group")) row.hidden = Boolean(query);
        else row.hidden = Boolean(query) && !row.dataset.search.includes(query);
      }
    }

    function renderOptions(nextOptions) {
      const known = new Set(nextOptions.map((option) => option.value));
      // A ticked value that no longer occurs in the hits stays visible (with 0) so it can be unticked.
      const kept = [...chosen]
        .filter((value) => !known.has(value))
        .map((value) => ({ value, label: labels.get(value) ?? value, count: 0 }));
      const all = [...nextOptions, ...kept];
      order = all.map((option) => option.value);
      for (const option of all) labels.set(option.value, option.label);
      const rows = [];
      let currentGroup = null;
      for (const option of all) {
        if (option.group && option.group !== currentGroup) {
          currentGroup = option.group;
          const group = document.createElement("div");
          group.className = "multi-choice-group";
          group.textContent = option.group;
          group.setAttribute("aria-hidden", "true");
          rows.push(group);
        }
        const row = document.createElement("label");
        row.className = `multi-choice-option${option.group ? " is-grouped" : ""}`;
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = option.value;
        box.checked = chosen.has(option.value);
        const text = document.createElement("span");
        text.textContent = option.label;
        row.append(box, text);
        if (option.count !== undefined) {
          const number = document.createElement("span");
          number.className = "multi-choice-count";
          number.textContent = resultCountFormatter.format(option.count);
          number.setAttribute("aria-label", countWithNoun(option.count, "oppskrift", "oppskrifter"));
          row.append(number);
        }
        if (option.title) row.title = option.title;
        row.dataset.search = normalizeSearch(`${option.label} ${option.search ?? ""}`);
        rows.push(row);
      }
      const scrollTop = list.scrollTop;
      const focusedValue = list.contains(document.activeElement) ? document.activeElement.value : null;
      list.replaceChildren(...rows);
      list.scrollTop = scrollTop;
      if (focusedValue !== null) {
        [...list.querySelectorAll("input")]
          .find((box) => box.value === focusedValue)
          ?.focus({ preventScroll: true });
      }
      applyFilter();
      update();
    }

    const api = {
      element: field,
      onchange: null,
      get values() {
        return order.filter((value) => chosen.has(value));
      },
      set values(values) {
        chosen.clear();
        for (const value of values ?? []) chosen.add(value);
        for (const box of list.querySelectorAll("input")) box.checked = chosen.has(box.value);
        if ([...chosen].some((value) => !order.includes(value))) {
          renderOptions(currentOptions);
        } else {
          update();
        }
      },
      setOptions(nextOptions) {
        currentOptions = nextOptions;
        renderOptions(nextOptions);
      },
      close() {
        details.open = false;
      },
    };
    let currentOptions = options;
    function update() {
      const values = api.values;
      summary.textContent = !values.length
        ? allLabel
        : values.length === 1
          ? labels.get(values[0])
          : compact
            ? `${legend} · ${values.length}`
            : `${labels.get(values[0])} + ${values.length - 1} til`;
      summary.title = values.map((value) => labels.get(value)).join(", ") || allLabel;
      field.classList.toggle("has-selection", values.length > 0);
      clear.disabled = !values.length;
    }
    list.addEventListener("change", (event) => {
      const box = event.target;
      if (!(box instanceof HTMLInputElement)) return;
      if (box.checked) chosen.add(box.value);
      else chosen.delete(box.value);
      update();
      api.onchange?.();
    });
    clear.addEventListener("click", () => {
      api.values = [];
      api.onchange?.();
    });
    filterInput?.addEventListener("input", applyFilter);
    details.addEventListener("toggle", () => {
      if (details.open) {
        for (const other of openMultiChoices) if (other !== details) other.open = false;
        openMultiChoices.add(details);
        // A scrolling container (such as the advanced search panel) brings the whole list into view.
        window.requestAnimationFrame(() =>
          panel.scrollIntoView({ block: "nearest", behavior: "smooth" }),
        );
      } else {
        openMultiChoices.delete(details);
      }
    });
    details.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !details.open) return;
      event.preventDefault();
      event.stopPropagation();
      details.open = false;
      summary.focus();
    });
    renderOptions(options);
    return api;
  }
  document.addEventListener("click", (event) => {
    if (!event.target.isConnected) return;
    for (const details of openMultiChoices) {
      if (!details.contains(event.target)) details.open = false;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !openMultiChoices.size) return;
    for (const details of openMultiChoices) details.open = false;
  });

  const countBy = (keysOf) => {
    const counts = new Map();
    for (const record of records) {
      for (const key of new Set(keysOf(record))) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };

  const groupSelect = document.getElementById("group");
  const genreCounts = countBy((record) => [record.id.toLowerCase()[0]]);
  const genreChoice = createMultiChoice({
    id: "groupChoice",
    legend: "Sjanger / TSB",
    allLabel: "Alle sjangrar",
    options: [...groupSelect.options]
      .filter((option) => option.value)
      .map((option) => ({
        value: option.value,
        label: `${option.value.toUpperCase()} · ${option.textContent.trim()}`,
        count: genreCounts.get(option.value) ?? 0,
      })),
    help: window.createCaveat(
      "TSB står for «The Types of the Scandinavian Medieval Ballads» (red. Bengt R. Jonsson, Svale Solheim og Eva Danielson, Oslo 1978), ein katalog som deler dei nordiske mellomalderballadane inn i typar. Bokstaven viser sjangeren (A–F), og talet viser balladetypen, til dømes D061. Ein TSB-kode viser kva type ei oppskrift er rekna til, ikkje ei einskild oppskrift.",
      "Kva er TSB?",
      "info",
    ),
  });
  groupSelect.previousElementSibling?.remove();
  groupSelect.replaceWith(genreChoice.element);

  const placeSelect = document.getElementById("place");
  const countyCounts = countBy(recordCounties);
  const countyNames = [...countyCounts.keys()].sort((left, right) =>
    left.localeCompare(right, "nn-NO"),
  );
  const placeChoice = createMultiChoice({
    id: "placeChoice",
    legend: "Fylke (automatisk stadkopling)",
    allLabel: "Alle fylke",
    options: [
      ...countyNames.map((county) => ({ value: county, label: county, count: countyCounts.get(county) })),
      {
        value: "__NO_COUNTY__",
        label: "Utan kartkopling",
        count: records.filter((record) => !recordCounties(record).length).length,
      },
    ],
  });
  placeSelect.previousElementSibling?.remove();
  placeSelect.replaceWith(placeChoice.element);

  const filterFields = document.querySelector(".filters");
  const dateRanges = dateCenturies.map((period) => ({
    ...period,
    label: `${period.start}–${period.end}`,
  }));
  dateRanges.push({
    unknown: true,
    records: new Set(records.filter((record) => !recordYears(record).length)),
    label: "Uvisst eller ikkje søkbart",
  });
  const dateChoice = createMultiChoice({
    id: "dateChoice",
    legend: "Hundreårsperiode",
    allLabel: "Alle hundreårsperiodar",
    options: dateRanges.map((range, index) => ({
      value: String(index),
      label: range.label,
      count: range.unknown
        ? range.records.size
        : records.filter((record) =>
            recordYears(record).some((year) => year >= range.start && year <= range.end),
          ).length,
    })),
  });

  // Same umbrella groups as the collector browse menu: spelling variants of one name are one
  // choice, and a record with several named collectors is found under each of them.
  const collectorChoice = createMultiChoice({
    id: "collectorChoice",
    legend: "Innsamlar",
    allLabel: "Alle innsamlarar",
    searchable: true,
    options: [...collectorGroups.values()]
      .sort((left, right) => left.label.localeCompare(right.label, "nn-NO"))
      .map((group) => {
        const variants = group.variants.filter((form) => form !== group.label);
        return {
          value: group.key,
          label: group.label,
          count: group.count,
          search: variants.join(" "),
          title: variants.length ? `Skrivemåtar i kjelda: ${variants.join(" · ")}` : undefined,
        };
      }),
  });
  const modeHelp = document.createElement("p");
  modeHelp.className = "muted search-mode-help";
  modeHelp.textContent =
    "Liknande skrivemåtar kan finne tittel-, person- og stadnamn som er stava litt annleis. Søket endrar aldri kjeldeteksten.";
  filterFields.append(dateChoice.element, collectorChoice.element, modeHelp);

  const layout = home.querySelector(".layout");
  const resultList = document.getElementById("results");
  resultList.tabIndex = -1;
  const count = document.getElementById("count");
  const browseBackButton = document.createElement("button");
  browseBackButton.className = "secondary browse-back";
  browseBackButton.type = "button";
  browseBackButton.textContent = "← Til utforskingsvala";
  browseBackButton.hidden = true;
  layout.before(browseBackButton);
  browseBackButton.addEventListener("click", () => {
    const previousView = browseReturnState;
    browseReturnState = null;
    restoreViewState(previousView);
  });
  // Refinement bar: narrows the current hit list by text, year, county and collector. It uses the
  // same checkbox filters as advanced search; county and collector share their choice with it.
  const refineBar = document.createElement("div");
  refineBar.className = "refine-bar";
  refineBar.setAttribute("role", "search");
  refineBar.setAttribute("aria-label", "Avgrens treffa");
  const refineText = document.createElement("input");
  refineText.type = "search";
  refineText.autocomplete = "off";
  refineText.placeholder = "Filtrer i treffa: tittel, stad, namn, BIN …";
  refineText.setAttribute("aria-label", "Filtrer i treffa");
  const refineYear = createMultiChoice({
    id: "refineYear",
    legend: "År",
    allLabel: "Alle år",
    compact: true,
  });
  const refineCounty = createMultiChoice({
    id: "refineCounty",
    legend: "Fylke",
    allLabel: "Alle fylke",
    compact: true,
  });
  const refineCollector = createMultiChoice({
    id: "refineCollector",
    legend: "Innsamlar",
    allLabel: "Alle innsamlarar",
    compact: true,
    searchable: true,
  });
  const refineClear = document.createElement("button");
  refineClear.type = "button";
  refineClear.className = "secondary refine-clear";
  refineClear.textContent = "Fjern avgrensing";
  refineBar.append(
    refineText,
    refineYear.element,
    refineCounty.element,
    refineCollector.element,
    refineClear,
  );
  resultList.before(refineBar);
  let refineTimer = null;
  refineText.addEventListener("input", () => {
    clearTimeout(refineTimer);
    refineTimer = setTimeout(() => window.render(), 120);
  });
  refineText.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && refineText.value) {
      event.preventDefault();
      refineText.value = "";
      window.render();
    }
  });
  refineYear.onchange = () => window.render();
  refineCounty.onchange = () => {
    placeChoice.values = refineCounty.values;
    window.render();
  };
  refineCollector.onchange = () => {
    collectorChoice.values = refineCollector.values;
    window.render();
  };
  refineClear.addEventListener("click", () => {
    refineText.value = "";
    refineYear.values = [];
    placeChoice.values = [];
    collectorChoice.values = [];
    window.render();
    refineText.focus();
  });

  function yearFacetMatches(years, values) {
    if (!values.length) return true;
    return values.some((value) => {
      if (value === "u") return !years.length;
      const [kind, startText] = value.split(":");
      const start = Number(startText);
      const end = kind === "c" ? start + 99 : start + 9;
      return years.some((year) => year >= start && year <= end);
    });
  }

  function refineTextMatches(record, text) {
    if (!text) return true;
    return [
      ...recordTitleCandidates(record),
      displayTitle(record),
      record.bin,
      record.id,
      record.place,
      record.person,
      record.collector,
      record.date,
      recordArea(record)?.label,
    ].some((value) => normalizeSearch(value).includes(text));
  }

  function renderRefineOptions(yearCounts, countyCounts, collectorCounts) {
    const centuries = new Map();
    for (const [key, value] of yearCounts) {
      if (!key.startsWith("d:")) continue;
      const decade = Number(key.slice(2));
      const century = Math.floor(decade / 100) * 100;
      const list = centuries.get(century) ?? [];
      list.push([decade, value]);
      centuries.set(century, list);
    }
    const yearOptions = [];
    for (const century of [...centuries.keys()].sort((a, b) => a - b)) {
      const group = `${century}–${century + 99}`;
      yearOptions.push({
        value: `c:${century}`,
        label: `Heile ${group}`,
        count: yearCounts.get(`c:${century}`) ?? 0,
        group,
      });
      for (const [decade, value] of centuries.get(century).sort((a, b) => a[0] - b[0])) {
        yearOptions.push({ value: `d:${decade}`, label: `${decade}–${decade + 9}`, count: value, group });
      }
    }
    if (yearCounts.get("u")) {
      yearOptions.push({ value: "u", label: "Uvisst årstal", count: yearCounts.get("u"), group: "Utan søkbart årstal" });
    }
    refineYear.setOptions(yearOptions);

    const countyOptions = [...countyCounts]
      .filter(([county]) => county !== "__NO_COUNTY__")
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "nn-NO"))
      .map(([county, value]) => ({ value: county, label: county, count: value }));
    if (countyCounts.get("__NO_COUNTY__")) {
      countyOptions.push({ value: "__NO_COUNTY__", label: "Utan stad", count: countyCounts.get("__NO_COUNTY__") });
    }
    refineCounty.setOptions(countyOptions);
    refineCounty.values = placeChoice.values;

    refineCollector.setOptions(
      [...collectorCounts]
        .sort((a, b) => b[1] - a[1] || collectorGroups.get(a[0]).label.localeCompare(collectorGroups.get(b[0]).label, "nn-NO"))
        .map(([key, value]) => {
          const group = collectorGroups.get(key);
          return {
            value: key,
            label: group.label,
            count: value,
            search: group.variants.join(" "),
          };
        }),
    );
    refineCollector.values = collectorChoice.values;

    const active = Boolean(
      refineText.value ||
        refineYear.values.length ||
        placeChoice.values.length ||
        collectorChoice.values.length,
    );
    refineClear.hidden = !active;
    refineBar.classList.toggle("is-active", active);
  }

  window.render = () => {
    const rawQuery = document.getElementById("query").value;
    const query = normalizeSearch(rawQuery);
    const genres = genreChoice.values;
    const places = placeChoice.values;
    const selectedDateRanges = dateChoice.values.map((index) => dateRanges[Number(index)]);
    const collectors = collectorChoice.values;
    const hasFilters = Boolean(
      query ||
      genres.length ||
      places.length ||
      selectedDateRanges.length ||
      collectors.length ||
      browseLetter ||
      browsePeriod ||
      browseCentury ||
      browseTitle ||
      browseCollector ||
      browseUncertainDates,
    );
    home.classList.toggle("search-active", hasFilters);
    layout.hidden = !hasFilters;
    if (browseBackButton) {
      browseBackButton.hidden = !browseReturnState || !hasFilters;
    }
    resultList.replaceChildren();
    refineBar.hidden = !hasFilters;
    if (!hasFilters) {
      count.textContent = `${resultCountFormatter.format(records.length)} oppskrifter i det bevarte kjeldearkivet`;
      return;
    }

    const matches = [];
    const candidates = [];
    const refineTextQuery = normalizeSearch(refineText.value);
    for (const entry of indexedRecords) {
      const { record } = entry;
      if (genres.length && !genres.includes(record.id.toLowerCase()[0])) continue;
      const counties = recordCounties(record);
      const placeOk =
        !places.length ||
        places.some((place) =>
          place === "__NO_COUNTY__" ? !counties.length : counties.includes(place),
        );
      const years = recordYears(record);
      if (
        selectedDateRanges.length &&
        !selectedDateRanges.some((range) =>
          range.unknown
            ? !years.length
            : years.some((year) => year >= range.start && year <= range.end),
        )
      )
        continue;
      const collectorKeys = collectorKeysByBin.get(record.bin) ?? [];
      if (browseLetter && !recordTitleMatchesLetter(record, browseLetter))
        continue;
      if (browseTitle && !recordTitleCandidates(record).includes(browseTitle))
        continue;
      if (
        browseCollector &&
        !(collectorKeysByBin.get(record.bin) ?? []).includes(browseCollector)
      )
        continue;
      if (
        browseCentury &&
        !years.some(
          (year) =>
            year >= Number(browseCentury) && year < Number(browseCentury) + 100,
        )
      )
        continue;
      if (browsePeriod) {
        const [periodStart, periodEnd] = browsePeriod.split("-").map(Number);
        if (
          !Number.isFinite(periodStart) ||
          !Number.isFinite(periodEnd) ||
          !years.some((year) => year >= periodStart && year <= periodEnd)
        ) {
          continue;
        }
      }
      if (browseUncertainDates && years.length) continue;

      const match = query
        ? findSearchMatch(entry, query, modeSelect.value)
        : { score: 0, reason: "" };
      if (query && !match) continue;
      candidates.push({
        record,
        match,
        counties,
        years,
        collectorKeys,
        placeOk,
        collectorOk:
          !collectors.length || collectorKeys.some((key) => collectors.includes(key)),
        yearOk: yearFacetMatches(years, refineYear.values),
        textOk: refineTextMatches(record, refineTextQuery),
      });
    }

    // Each facet counts the hits that pass every other filter, so a count says what ticking adds.
    const yearCounts = new Map();
    const countyCounts = new Map();
    const collectorCounts = new Map();
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (const candidate of candidates) {
      if (!candidate.textOk) continue;
      if (candidate.placeOk && candidate.collectorOk) {
        if (!candidate.years.length) bump(yearCounts, "u");
        const decades = new Set(
          candidate.years.map((year) => Math.floor(year / 10) * 10),
        );
        const centuriesSeen = new Set(
          candidate.years.map((year) => Math.floor(year / 100) * 100),
        );
        for (const decade of decades) bump(yearCounts, `d:${decade}`);
        for (const century of centuriesSeen) bump(yearCounts, `c:${century}`);
      }
      if (candidate.yearOk && candidate.collectorOk) {
        if (!candidate.counties.length) bump(countyCounts, "__NO_COUNTY__");
        for (const county of new Set(candidate.counties))
          bump(countyCounts, county);
      }
      if (candidate.yearOk && candidate.placeOk) {
        for (const key of new Set(candidate.collectorKeys)) bump(collectorCounts, key);
      }
      if (candidate.placeOk && candidate.yearOk && candidate.collectorOk) {
        matches.push({ record: candidate.record, match: candidate.match });
      }
    }
    renderRefineOptions(yearCounts, countyCounts, collectorCounts);

    matches.sort((left, right) => {
      if (query && left.match.score !== right.match.score) {
        return right.match.score - left.match.score;
      }
      return (
        displayTitle(left.record).localeCompare(
          displayTitle(right.record),
          "nn",
        ) || left.record.bin.localeCompare(right.record.bin)
      );
    });

    const groups = new Map();
    for (const match of matches) {
      const group = groups.get(match.record.id) ?? [];
      group.push(match);
      groups.set(match.record.id, group);
    }
    count.textContent =
      `${countWithNoun(groups.size, "TSB-gruppe", "TSB-grupper")} · ` +
      countWithNoun(matches.length, "oppskrift", "oppskrifter");
    if (!matches.length) {
      const emptyState = document.createElement("p");
      emptyState.textContent = candidates.length
        ? "Ingen treff med desse avgrensingane. Prøv eit anna år, fylke eller filterord."
        : "Ingen oppskrifter passar til søket. Endre søket eller juster avgrensingane.";
      resultList.append(emptyState);
      return;
    }

    let hitCount = 0;
    for (const [tsbCode, groupMatches] of groups) {
      const group = document.createElement("details");
      group.className = "result-group";
      group.dataset.tsb = tsbCode;
      group.open = true;
      group.style.setProperty(
        "--enter-index",
        String(Math.min(resultList.childElementCount, 14)),
      );
      const summary = document.createElement("summary");
      const titles = [
        ...new Set(groupMatches.map(({ record }) => displayTitle(record))),
      ];
      const groupTitle = document.createElement("span");
      groupTitle.className = "result-group-title";
      groupTitle.textContent = titles[0].replace(/\n/g, " / ");
      const groupType = document.createElement("span");
      groupType.className = "result-group-tsb";
      groupType.textContent = `TSB ${tsbCode.toUpperCase()}`;
      const groupCount = document.createElement("span");
      groupCount.className = "result-group-count";
      groupCount.textContent =
        titles.length > 1
          ? `${resultCountFormatter.format(groupMatches.length)} · ${titles.length} titlar`
          : resultCountFormatter.format(groupMatches.length);
      summary.append(groupTitle, groupType, groupCount);
      summary.setAttribute(
        "aria-label",
        `${groupTitle.textContent}, TSB ${tsbCode.toUpperCase()}, ` +
          countWithNoun(groupMatches.length, "oppskrift", "oppskrifter") +
          (titles.length > 1 ? `, ${titles.length} tittelpåstandar` : ""),
      );
      summary.title =
        "TSB er arkivet si historiske klassifisering, ikkje ein unik identifikator for kvar oppskrift.";
      group.append(summary);

      const variants = document.createElement("div");
      variants.className = "result-group-variants";
      for (const { record, match } of groupMatches) {
        hitCount += 1;
        variants.append(createHitRow(record, match, hitCount));
      }
      group.append(variants);
      resultList.append(group);
    }
  };

  function createHitRow(record, match, index) {
    const row = document.createElement("div");
    row.className = "hit";
    const title = displayTitle(record).replace(/\n/g, " / ");
    const untitled = !sourceTitle(record);

    const main = document.createElement("button");
    main.type = "button";
    main.className = "hit-main";
    const bin = document.createElement("span");
    bin.className = "hit-bin";
    bin.textContent = record.bin;
    const titleText = document.createElement("span");
    titleText.className = untitled ? "hit-title is-untitled" : "hit-title";
    titleText.textContent = title;
    const summaryParts = [record.place, record.date].filter(hasText);
    const meta = document.createElement("span");
    meta.className = "hit-meta";
    meta.textContent = summaryParts.join(" · ") || record.collector || "";
    main.append(bin, titleText, meta);
    main.setAttribute(
      "aria-label",
      `Opne BIN ${record.bin}: ${title}${summaryParts.length ? `, ${summaryParts.join(", ")}` : ""}`,
    );
    main.addEventListener("click", () => window.openRecord(record));

    const more = document.createElement("div");
    more.className = "hit-more";
    more.id = `hit-more-${index}`;
    more.hidden = true;

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "hit-toggle";
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", more.id);
    toggle.setAttribute("aria-label", `Vis meir om BIN ${record.bin}`);
    toggle.title = "Vis meir";
    toggle.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
    toggle.addEventListener("click", () => {
      const open = more.hidden;
      if (open && !more.childElementCount) fillHitDetails(more, record, match);
      more.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      row.classList.toggle("is-open", open);
    });

    row.append(main, toggle, more);
    return row;
  }

  // Details are built only when a row is opened, so long hit lists stay light.
  function fillHitDetails(more, record, match) {
    const list = document.createElement("dl");
    const add = (term, value) => {
      if (!hasText(value)) return;
      const dt = document.createElement("dt");
      dt.textContent = term;
      const dd = document.createElement("dd");
      dd.textContent = value;
      list.append(dt, dd);
    };
    add("Datering", record.date ?? "udatert");
    add("Samlar", record.collector);
    add("Kjeldeperson", record.person);
    add("Stad", record.place);
    add("Sjanger", groupNames[record.id[0]]);
    const sourceListTitle = listedTitle(record);
    if (sourceListTitle && sourceListTitle !== record.title) {
      add(
        "Tittel i kjelderegister",
        sourceListTitle + (record.title ? "" : " (H2-tittelen er ikkje fylt ut)"),
      );
    }
    if (!sourceTitle(record)) {
      add("Tittel", "Ingen tittel i kjelda. Første tekstline er vist i lista.");
    }
    add("Første linje", firstTextLine(record, 120));
    add("Treff", match.reason);
    more.append(list);
  }
  // The header search works from every view: it brings the hit list forward, starts at the
  // top, and searches the whole archive rather than inside an earlier A–Å/period/collector browse.
  function runHeaderSearch() {
    const queryInput = document.getElementById("query");
    const hasQuery = Boolean(queryInput.value.trim());
    if (!hasQuery && searchOriginState) {
      const origin = searchOriginState;
      searchOriginState = null;
      lastHeaderQuery = "";
      restoreViewState(origin);
      return;
    }
    if (hasQuery && !searchOriginState && (currentPane !== "home" || !lastHeaderQuery.trim())) {
      searchOriginState = { ...captureViewState(), query: lastHeaderQuery };
    }
    lastHeaderQuery = queryInput.value;
    if (
      hasQuery &&
      (browseLetter || browsePeriod || browseCentury || browseTitle || browseCollector || browseUncertainDates)
    ) {
      browseLetter = "";
      browsePeriod = "";
      browseCentury = "";
      browseTitle = "";
      browseCollector = "";
      browseUncertainDates = false;
      browseReturnState = null;
    }
    if (hasQuery && currentPane !== "home") window.show("home");
    window.render();
    resultList.scrollTop = 0;
    home.scrollTop = 0;
  }
  document.getElementById("searchForm").onsubmit = (event) => {
    event.preventDefault();
    runHeaderSearch();
  };
  document.getElementById("query").oninput = () => runHeaderSearch();
  document.getElementById("query").addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !searchOriginState) return;
    event.preventDefault();
    event.currentTarget.value = "";
    runHeaderSearch();
  });
  modeSelect.onchange = () => window.render();
  for (const choice of [genreChoice, placeChoice, dateChoice, collectorChoice]) {
    choice.onchange = () => window.render();
  }
  window.addEventListener("archive:home", () => resetArchiveSearch());
  window.addEventListener("archive:reset", () => resetArchiveSearch());
  document.getElementById("homeBtn").onclick = () => {
    window.show("home");
    window.dispatchEvent(new Event("archive:home"));
  };

  function groupReset() {
    genreChoice.values = [];
    placeChoice.values = [];
    dateChoice.values = [];
    collectorChoice.values = [];
    modeSelect.value = "similar";
    browseLetter = "";
    browsePeriod = "";
    browseCentury = "";
    browseTitle = "";
    browseCollector = "";
    browseUncertainDates = false;
    refineText.value = "";
    refineYear.values = [];
  }

  function captureViewState() {
    return {
      pane: currentPane,
      query: document.getElementById("query").value,
      group: genreChoice.values,
      place: placeChoice.values,
      date: dateChoice.values,
      collectors: collectorChoice.values,
      mode: modeSelect.value,
      browseLetter,
      browsePeriod,
      browseCentury,
      browseTitle,
      browseCollector,
      browseUncertainDates,
      homeScrollTop: home.scrollTop,
      resultsScrollTop: resultList.scrollTop,
      closedResultGroups: [
        ...resultList.querySelectorAll(".result-group:not([open])"),
      ].map((group) => group.dataset.tsb),
      refineText: refineText.value,
      refineYear: refineYear.values,
      detailScrollTop: document.getElementById("detail").scrollTop,
      readingScrollTop:
        document.querySelector("#detail .reading")?.scrollTop ?? 0,
      geographyScrollTop: geography?.scrollTop ?? 0,
      placeListScrollTop: recordList?.scrollTop ?? 0,
      placeSearch: placeSearchInput?.value ?? "",
      selectedPlaceBin: selectedPlaceRecord?.bin ?? null,
      selectedMapBin: selectedMapRecord?.bin ?? null,
      placeHeading: geographyHeading?.textContent ?? "",
      selectedPlaceContext,
      browseDialog: reopenDialogSpec,
    };
  }

  function restoreViewState(state) {
    if (!state) {
      resetArchiveSearch();
      return;
    }
    document.getElementById("query").value = state.query;
    genreChoice.values = state.group;
    placeChoice.values = state.place;
    dateChoice.values = state.date;
    collectorChoice.values = state.collectors;
    modeSelect.value = state.mode;
    browseLetter = state.browseLetter;
    browsePeriod = state.browsePeriod;
    browseCentury = state.browseCentury;
    browseTitle = state.browseTitle;
    browseCollector = state.browseCollector ?? "";
    browseUncertainDates = state.browseUncertainDates;
    refineText.value = state.refineText ?? "";
    refineYear.values = state.refineYear ?? [];
    window.render();
    resultList.classList.add("no-enter-animation");
    const closedResultGroups = new Set(state.closedResultGroups ?? []);
    for (const group of resultList.querySelectorAll(".result-group")) {
      group.open = !closedResultGroups.has(group.dataset.tsb);
    }
    requestAnimationFrame(() =>
      resultList.classList.remove("no-enter-animation"),
    );
    window.show(state.pane);

    if (state.pane === "geography") {
      placeSearchInput.value = state.placeSearch;
      renderMapPlaceList();
      const selectedRecord = records.find(
        (record) => record.bin === state.selectedPlaceBin,
      );
      if (selectedRecord) selectRecord(selectedRecord, { focusMap: false });
      selectedMapRecord =
        records.find((record) => record.bin === state.selectedMapBin) ?? null;
      updateMapStatus(selectedMapRecord);
      selectedPlaceContext = state.selectedPlaceContext;
      if (selectedPlaceContext) {
        showPlaceSelection(
          selectedPlaceContext.place,
          selectedPlaceContext.records,
          selectedPlaceContext.label,
          false,
        );
      } else {
        clearPlaceSelection();
        geographyHeading.textContent =
          state.placeHeading || defaultGeographyHeading;
      }
      const selectedMapRecord = records.find(
        (record) => record.bin === state.selectedMapBin,
      );
      window.requestAnimationFrame(() => {
        geography.scrollTop = state.geographyScrollTop;
        recordList.scrollTop = state.placeListScrollTop;
        if (selectedMapRecord && map) focusMapPlace(selectedMapRecord);
      });
    } else if (state.pane === "detail") {
      window.requestAnimationFrame(() => {
        const detail = document.getElementById("detail");
        detail.scrollTop = state.detailScrollTop;
        const reading = detail.querySelector(".reading");
        if (reading) reading.scrollTop = state.readingScrollTop;
      });
    } else {
      window.requestAnimationFrame(() => {
        home.scrollTop = state.homeScrollTop;
        resultList.scrollTop = state.resultsScrollTop;
      });
    }
    if (state.browseDialog) {
      const spec = dialogSpecFromKey(
        state.browseDialog.kind,
        state.browseDialog.key,
      );
      if (spec) openBrowseDialog(spec);
    }
  }

  function resetArchiveSearch() {
    document.getElementById("query").value = "";
    searchOriginState = null;
    lastHeaderQuery = "";
    groupReset();
    browseReturnState = null;
    geographyReturnState = null;
    classicReturnState = null;
    detailReturnState = null;
    selectedPlaceContext = null;
    selectedMapRecord = null;
    placeSearchInput.value = "";
    updateMapStatus(null);
    renderMapPlaceList();
    window.show("home");
    clearPlaceSelection();
    window.render();
    document.querySelector(".advanced-search")?.removeAttribute("open");
    home.scrollTop = 0;
    map?.easeTo({ center: [10.7, 61], zoom: 4.7, duration: 300 });
  }

  function firstTitleLetter(title) {
    const firstLetter = Array.from(title || "").find((character) =>
      /\p{L}/u.test(character),
    );
    return firstLetter ? firstLetter.toLocaleUpperCase("nn") : "#";
  }

  function recordTitleMatchesLetter(record, letter) {
    return recordTitleCandidates(record).some(
      (candidate) => firstTitleLetter(candidate) === letter,
    );
  }

  // Multi-line titles ("Horpa.\nDei to søstre") list alternative titles;
  // each line is indexed on its own so the register has no near-duplicates.
  function recordTitleCandidates(record) {
    const titles = [
      record.title,
      ...(record.listAssertions ?? []).map((assertion) => assertion.page_title),
    ].filter(hasText);
    if (!titles.length && hasText(record.originalTitle)) {
      titles.push(record.originalTitle);
    }
    return [
      ...new Set(
        titles
          .flatMap((title) => title.split(/\n+/))
          .map((line) => indexTitle(line).replace(/[\s.,;:]+$/, ""))
          .filter((line) => /\p{L}/u.test(line)),
      ),
    ];
  }

  function startBrowse(criteria = {}) {
    browseReturnState = captureViewState();
    groupReset();
    genreChoice.values = criteria.group ? [criteria.group] : [];
    browseLetter = criteria.letter || "";
    browsePeriod = criteria.period || "";
    browseCentury = criteria.century || "";
    browseTitle = criteria.title || "";
    browseCollector = criteria.collector || "";
    browseUncertainDates = Boolean(criteria.uncertainDates);
    document.getElementById("query").value = "";
    window.show("home");
    window.render();
    resultList.focus({ preventScroll: true });
  }

  let selectedMapRecord = null;

  // Fullscreen reading of the ballad text itself.
  const readingFullscreenExit = document.createElement("button");
  readingFullscreenExit.type = "button";
  readingFullscreenExit.className = "secondary reading-fullscreen-exit";
  readingFullscreenExit.textContent = "×";
  readingFullscreenExit.setAttribute("aria-label", "Lukk fullskjerm");
  readingFullscreenExit.title = "Lukk fullskjerm";
  readingFullscreenExit.addEventListener("click", () =>
    setReadingFullscreen(false),
  );
  document.body.append(readingFullscreenExit);

  // Previous/next stay available while reading in fullscreen, and moving keeps fullscreen on.
  const readingFullscreenNav = document.createElement("nav");
  readingFullscreenNav.className = "reading-fullscreen-nav";
  readingFullscreenNav.setAttribute("aria-label", "Førre og neste oppskrift");
  document.body.append(readingFullscreenNav);
  const readingFullscreenTargets = { previous: null, next: null };

  function openRecordInFullscreen(target, direction) {
    window.openRecord(target);
    setReadingFullscreen(true, false);
    document.querySelector("#detail .reading")?.scrollTo({ top: 0 });
    readingFullscreenNav
      .querySelector(`[data-direction="${direction}"]:not(:disabled)`)
      ?.focus();
  }

  function updateReadingFullscreenNav(targets) {
    readingFullscreenTargets.previous = targets.previous ?? null;
    readingFullscreenTargets.next = targets.next ?? null;
    readingFullscreenNav.replaceChildren();
    for (const direction of ["previous", "next"]) {
      const target = readingFullscreenTargets[direction];
      const previous = direction === "previous";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.dataset.direction = direction;
      button.disabled = !target;
      button.textContent = target
        ? previous
          ? `← BIN ${target.bin}`
          : `BIN ${target.bin} →`
        : previous
          ? "←"
          : "→";
      const label = target
        ? `${previous ? "Førre" : "Neste"} oppskrift: ${recordSummary(target)}`
        : `Ingen ${previous ? "førre" : "neste"} oppskrift i registeret`;
      button.setAttribute("aria-label", label);
      button.title = label;
      if (target) {
        button.addEventListener("click", () => openRecordInFullscreen(target, direction));
      }
      readingFullscreenNav.append(button);
    }
  }

  document.addEventListener("keydown", (event) => {
    if (!document.body.classList.contains("reading-fullscreen")) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable='true'], .audio-mini-player")) return;
    const direction = event.key === "ArrowLeft" ? "previous" : event.key === "ArrowRight" ? "next" : null;
    const target = direction && readingFullscreenTargets[direction];
    if (!target) return;
    event.preventDefault();
    openRecordInFullscreen(target, direction);
  });

  function setReadingFullscreen(active, moveFocus = true) {
    const wasActive = document.body.classList.contains("reading-fullscreen");
    if (active === wasActive) return;
    document.body.classList.toggle("reading-fullscreen", active);
    const toggle = document.querySelector(
      "#detail .tabs button[data-reading-fullscreen]",
    );
    toggle?.setAttribute("aria-pressed", String(active));
    if (!moveFocus) return;
    if (active) {
      readingFullscreenExit.focus();
    } else {
      toggle?.focus();
    }
  }

  window.show = (name) => {
    setReadingFullscreen(false);
    // Opening a hit or moving to another part of the site makes that the new starting point.
    if (name !== "home") {
      searchOriginState = null;
      lastHeaderQuery = document.getElementById("query").value;
    }
    if (name !== "detail") audioCatalog?.pauseAll();
    if (
      name === "geography" &&
      currentPane !== "geography" &&
      !geographyReturnState
    ) {
      geographyReturnState = captureViewState();
    }
    if (
      name === "classicArchive" &&
      currentPane !== "classicArchive" &&
      !classicReturnState
    ) {
      classicReturnState = captureViewState();
    }
    for (const id of panes) {
      const pane = document.getElementById(id);
      if (pane) pane.hidden = id !== name;
    }
    if (name === "geography") geographyMapSlot?.append(mapCanvas);
    if (name === "home") homeMapSlot?.append(mapCanvas);
    currentPane = name;
    if (name === "home") home.scrollTop = 0;
    if (name === "geography") geography.scrollTop = 0;
    document.body.classList.toggle("content-focus", name !== "home");
    if (typeof oldShow === "function") oldShow(name);
    if (name === "geography") ensureMap();
    requestAnimationFrame(() => map?.resize());
  };
  const footer = document.querySelector(".foot");
  if (footer) {
    const element = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    };
    const reconstruction = element("details", "reconstruction-details");
    const summary = element("summary");
    summary.append(
      element("span", "footer-wordmark", "Balladearkivet"),
      element("span", "footer-tagline", "· 2026"),
      element("span", "footer-toggle", "Om denne sida"),
    );
    summary.lastChild.setAttribute("aria-hidden", "true");

    const body = element("div", "footer-body");
    const column = (heading, ...paragraphs) => {
      const section = element("section", "footer-column");
      section.append(element("h2", "footer-heading", heading), ...paragraphs);
      return section;
    };
    const about = column(
      "Arkivet",
      element(
        "p",
        "",
        "Balladearkivet er modernisert for å halde tilfanget tilgjengeleg og leggje til rette for vidare arbeid. Kjeldetekstane frå den gamle nettløysinga er bevart og i det lengste urørt i den nye framstillinga; indeksering og geografisk kartlegging er under utvikling.",
      ),
      element(
        "p",
        "",
        "Vidare utvikling: Eg ser for meg at arkivet kunne utvidast med redaksjon og kuratert oppdatering likt SNL. Men då under offentleg kontroll På sikt kan arkivet knytast til lydopptak, forteljingar, melodinotasjonar og anna relevant kjeldemateriale.",
      ),
    );
    const statusFigure = element("p", "footer-figure");
    statusFigure.append(
      element("strong", "", resultCountFormatter.format(records.length)),
      element("span", "", "oppskrifter indekserte"),
    );
    const status = column(
      "Status",
      statusFigure,
      element(
        "p",
        "",
        "Dei geografiske koplingane er automatiske og førebels ikkje kvalitetssikra.",
      ),
    );
    const contactLink = element("a", "", "post@lurenstudio.no");
    contactLink.href = "mailto:post@lurenstudio.no";
    const contact = element("p", "footer-contact");
    contact.append("Kontakt: ", contactLink);
    const credit = column(
      "Rekonstruksjon",
      element(
        "p",
        "",
        "Digitalt rekonstruert av Hans Martin Sognefest Austestad – med respekt for det opphavlege arkivarbeidet frå 1997, og etter oppmoding frå Norsk Kvedarforum.",
      ),
      contact,
    );
    const motto = element("p", "footer-motto", "Attgjeve · tradert · bygd ut");
    body.append(about, status, credit, motto);
    reconstruction.append(summary, body);
    footer.replaceChildren(reconstruction);
  }

  const entrySection = document.createElement("section");
  entrySection.className = "entry-points";
  entrySection.setAttribute("aria-labelledby", "entryPointsTitle");
  const entryTitle = document.createElement("h2");
  entryTitle.id = "entryPointsTitle";
  entryTitle.textContent = "Arkivet for dei norske balladane";
  const entryIntro = document.createElement("p");
  entryIntro.textContent = `${resultCountFormatter.format(records.length)} balladeoppskrifter, skrivne ned frå 1500-talet og langt inn i 1900-talet. Start med ein sjanger, ein stad, ein tittel eller ei tid. Du kan òg høyre på tilgjengelege arkivopptak og bruke lydspelaren i bakgrunnen på mobiltelefonen.`;
  const entryGrid = document.createElement("div");
  entryGrid.className = "entry-grid";

  // The card heading itself opens the full overview, so the cards need no extra "see all" button.
  function makeCard(title, description, onOpen, openLabel) {
    const card = document.createElement("article");
    card.className = "entry-card";
    const heading = document.createElement("h3");
    const headingLink = document.createElement("button");
    headingLink.type = "button";
    headingLink.className = "entry-card-heading";
    headingLink.setAttribute("aria-label", `${title} – ${openLabel[0].toLocaleLowerCase("nn")}${openLabel.slice(1)}`);
    headingLink.title = openLabel;
    headingLink.setAttribute("aria-haspopup", onOpen.opensDialog === false ? "false" : "dialog");
    const headingText = document.createElement("span");
    headingText.textContent = title;
    const arrow = document.createElement("span");
    arrow.className = "entry-card-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "›";
    headingLink.append(headingText, arrow);
    headingLink.addEventListener("click", () => onOpen());
    heading.append(headingLink);
    const text = document.createElement("p");
    text.className = "muted";
    text.textContent = description;
    const links = document.createElement("div");
    links.className = "entry-links";
    card.append(heading, text, links);
    entryGrid.append(card);
    return links;
  }

  function makeEntryButton(label, action) {
    const button = document.createElement("button");
    button.className = "entry-link";
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", action);
    return button;
  }

  const typeLinks = makeCard(
    "Sjanger",
    "Frå naturmytiske balladar til skjemteviser.",
    () => openBrowseDialog(genreOverviewSpec()),
    "Oversikt over alle sjangrane",
  );
  const groups = [
    ["a", "Naturmytiske balladar"],
    ["b", "Legendeviser"],
    ["c", "Historiske balladar"],
    ["d", "Riddarballadar"],
    ["e", "Kjempe- og trollballadar"],
    ["f", "Skjemteballadar"],
  ];
  for (const [group, label] of groups) {
    const groupCount = records.filter(
      (record) => record.id.toLowerCase()[0] === group,
    ).length;
    const genreButton = makeEntryButton(
      `${label} (${countWithNoun(groupCount, "oppskrift", "oppskrifter")})`,
      () => openBrowseDialog(genreDialogSpec(group)),
    );
    genreButton.setAttribute("aria-haspopup", "dialog");
    typeLinks.append(genreButton);
  }

  const openGeographyFromCard = () => openGeography();
  openGeographyFromCard.opensDialog = false;
  const placeLinks = makeCard(
    "Geografi",
    "Klikk på eit fylke, ein region eller ein kommune for å sjå kva som er skrive ned der.",
    openGeographyFromCard,
    "Opne kart og stadliste",
  );
  const placeCard = placeLinks.parentElement;
  placeCard.classList.add("entry-card-geography");
  const homeMapSlot = document.createElement("div");
  homeMapSlot.className = "home-map-slot";
  placeCard.insertBefore(homeMapSlot, placeLinks);
  const homeGeographyCoverage = document.createElement("p");
  homeGeographyCoverage.className =
    "geography-coverage home-geography-coverage";
  homeGeographyCoverage.setAttribute("role", "status");
  placeCard.insertBefore(homeGeographyCoverage, placeLinks);
  const homeMapStatus = document.createElement("p");
  homeMapStatus.className = "map-status home-map-status";
  homeMapStatus.setAttribute("role", "status");
  placeCard.insertBefore(homeMapStatus, placeLinks);
  placeLinks.remove();

  const alphabetLinks = makeCard(
    "Alfabetisk",
    "Alle titlane, frå A til Å.",
    () => openBrowseDialog(alphabetOverviewSpec()),
    "Alle titlane frå A til Å",
  );
  const letterGroups = document.createElement("div");
  letterGroups.className = "browse-letter-groups";
  const titlesByLetter = new Map();
  for (const record of records) {
    for (const title of recordTitleCandidates(record)) {
      const letter = firstTitleLetter(title);
      const letterTitles = titlesByLetter.get(letter) ?? new Map();
      const titleGroup = letterTitles.get(title) ?? {
        title,
        records: new Set(),
      };
      titleGroup.records.add(record);
      letterTitles.set(title, titleGroup);
      titlesByLetter.set(letter, letterTitles);
    }
  }
  function titleItems(recordsToList, baseCriteria = {}) {
    const titleGroups = new Map();
    for (const record of recordsToList) {
      for (const title of recordTitleCandidates(record)) {
        const titleGroup = titleGroups.get(title) ?? {
          title,
          records: new Set(),
        };
        titleGroup.records.add(record);
        titleGroups.set(title, titleGroup);
      }
    }
    return [...titleGroups.values()]
      .sort((left, right) => left.title.localeCompare(right.title, "nn-NO"))
      .map((titleGroup) => {
        const types = [
          ...new Set(
            [...titleGroup.records].map((record) => record.id.toUpperCase()),
          ),
        ].sort();
        return {
          label: titleGroup.title,
          heading: firstTitleLetter(titleGroup.title),
          tsb:
            types.length > 1 ? `${types.length} TSB-typar` : `TSB ${types[0]}`,
          count: titleGroup.records.size,
          criteria: { ...baseCriteria, title: titleGroup.title },
        };
      });
  }

  function titleListSpec({
    kind,
    key,
    title,
    recordsToList,
    baseCriteria,
    scopeLabel,
  }) {
    const items = titleItems(recordsToList, baseCriteria);
    const count = recordsToList.length;
    return {
      kind,
      key,
      title,
      description:
        `${countWithNoun(items.length, "tittel", "titlar")} · ` +
        `${countWithNoun(count, "oppskrift", "oppskrifter")}.`,
      allLabel: `Vis alle ${countWithNoun(count, "oppskrift", "oppskrifter")} ${scopeLabel}`,
      allCriteria: baseCriteria,
      items,
      filterLabel: "Filtrer titlar",
      itemNouns: ["tittel", "titlar"],
      layout: "titles",
    };
  }

  function letterDialogSpec(letter) {
    const letterRecords = records.filter((record) =>
      recordTitleMatchesLetter(record, letter),
    );
    const spec = titleListSpec({
      kind: "letter",
      key: letter,
      title: `Titlar på ${letter}`,
      recordsToList: letterRecords,
      baseCriteria: { letter },
      scopeLabel: `på ${letter}`,
    });
    spec.items = spec.items.filter(
      (item) => firstTitleLetter(item.label) === letter,
    );
    spec.description =
      `${countWithNoun(spec.items.length, "tittel", "titlar")} · ` +
      `${countWithNoun(letterRecords.length, "oppskrift", "oppskrifter")}.`;
    // Long letters get two-letter guide headings; short lists read better without.
    for (const item of spec.items) {
      const prefix = Array.from(item.label).slice(0, 2).join("");
      item.heading =
        spec.items.length > 40
          ? prefix[0].toLocaleUpperCase("nn") +
            prefix.slice(1).toLocaleLowerCase("nn")
          : null;
    }
    return spec;
  }

  function genreDialogSpec(group) {
    const label = groups.find(([key]) => key === group)?.[1] ?? group;
    return titleListSpec({
      kind: "group",
      key: group,
      title: label,
      recordsToList: records.filter(
        (record) => record.id.toLowerCase()[0] === group,
      ),
      baseCriteria: { group },
      scopeLabel: "i sjangeren",
    });
  }

  function periodDialogSpec(periodKey) {
    const [start, end] = periodKey.split("-").map(Number);
    return titleListSpec({
      kind: "period",
      key: periodKey,
      title: `${start}–${end}`,
      recordsToList: records.filter((record) =>
        recordYears(record).some((year) => year >= start && year <= end),
      ),
      baseCriteria: { period: periodKey },
      scopeLabel: `frå ${start}–${end}`,
    });
  }

  function uncertainDateDialogSpec() {
    return titleListSpec({
      kind: "uncertain",
      key: "uncertain",
      title: "Uvisst årstal",
      recordsToList: records.filter((record) => !recordYears(record).length),
      baseCriteria: { uncertainDates: true },
      scopeLabel: "utan søkbart årstal",
    });
  }

  function untitledDialogSpec() {
    const list = records.filter((record) => !sourceTitle(record)).sort(sortByBin);
    const types = [...new Set(list.map((record) => record.id))];
    const titledTypes = types.filter((type) =>
      records.some((record) => record.id === type && sourceTitle(record)),
    );
    return {
      kind: "untitled",
      key: "untitled",
      title: "Oppskrifter utan tittel",
      description:
        `${countWithNoun(list.length, "oppskrift", "oppskrifter")} manglar tittel i alle kjeldefelt og er viste med første tekstline. ` +
        (titledTypes.length
          ? `TSB ${titledTypes.map((type) => type.toUpperCase()).join(", ")} har òg oppføringar med tittel.`
          : "TSB-typane deira har ingen andre oppføringar med tittel i arkivet. Kopling til andre balladar krev fagleg vurdering."),
      filterLabel: "Filtrer tekst eller BIN",
      itemNouns: ["oppskrift", "oppskrifter"],
      items: list.map((record) => ({
        label: displayTitle(record),
        meta: `BIN ${record.bin} · TSB ${record.id.toUpperCase()}${record.place ? ` · ${record.place}` : ""}`,
        onSelect: () => {
          browseDialog.close();
          window.openRecord(record);
        },
      })),
    };
  }

  function collectorDialogSpec() {
    const items = [...collectorGroups.values()]
      .sort(
        (left, right) =>
          right.count - left.count ||
          left.label.localeCompare(right.label, "nn-NO"),
      )
      .map((group) => {
        const variantForms = group.variants.filter(
          (form) => form !== group.label,
        );
        const variants = variantForms.length
          ? ` · skrivemåtar i kjelda: ${variantForms.slice(0, 6).join(" · ")}${variantForms.length > 6 ? " …" : ""}`
          : "";
        return {
          label: group.label,
          meta:
            countWithNoun(group.count, "oppskrift", "oppskrifter") + variants,
          criteria: { collector: group.key },
        };
      });
    return {
      kind: "collector",
      key: "all",
      title: "Innsamlarar",
      description:
        `${countWithNoun(items.length, "innsamlar", "innsamlarar")}, sorterte etter tal på oppskrifter. ` +
        "Ulike skrivemåtar av same namn er grupperte for utforsking, og oppskrifter med fleire innsamlarar tel med under kvart namn; kvar oppskrift viser forma slik ho står i kjelda.",
      items,
      filterLabel: "Filtrer innsamlarar",
      itemNouns: ["innsamlar", "innsamlarar"],
    };
  }

  function genreOverviewSpec() {
    const items = groups.map(([group, label]) => {
      const genreRecords = records.filter((record) => record.id.toLowerCase()[0] === group);
      const typeCount = new Set(genreRecords.map((record) => record.id)).size;
      return {
        label: `${group.toUpperCase()} · ${label}`,
        meta:
          `${countWithNoun(genreRecords.length, "oppskrift", "oppskrifter")} · ` +
          countWithNoun(typeCount, "TSB-type", "TSB-typar"),
        onSelect: () => openBrowseDialog(genreDialogSpec(group)),
      };
    });
    return {
      kind: "genres",
      key: "all",
      title: "Sjangrar",
      description:
        "Sjangrane følgjer bokstaven i TSB-koden (A–F). Vel ein sjanger for å sjå titlane i han.",
      items,
      filterLabel: "Filtrer sjangrar",
      itemNouns: ["sjanger", "sjangrar"],
    };
  }

  function alphabetOverviewSpec() {
    const spec = titleListSpec({
      kind: "alphabet",
      key: "all",
      title: "Alle titlar frå A til Å",
      recordsToList: records,
      baseCriteria: {},
      scopeLabel: "",
    });
    delete spec.allLabel;
    // Untitled records have no title to sort under; they are listed last with their first text line.
    const untitled = untitledDialogSpec().items.map((item) => ({
      ...item,
      heading: "Utan tittel",
      tsb: item.meta.split(" · ")[1] ?? "",
      count: 1,
    }));
    spec.items = [...spec.items, ...untitled];
    spec.description += " Titlar utan tittel i kjelda står nedst med første tekstline.";
    return spec;
  }

  function yearOverviewSpec() {
    const items = [];
    for (const century of dateCenturies) {
      const heading = `${century.start}–${century.end}`;
      if (century.records.size < 25) {
        items.push({
          label: heading,
          heading,
          meta: `${countWithNoun(century.records.size, "oppskrift", "oppskrifter")} · heile hundreåret`,
          criteria: { century: String(century.start) },
        });
        continue;
      }
      for (const item of centuryDialogSpec(century.start).items) items.push({ ...item, heading });
    }
    items.push({
      label: "Uvisst årstal",
      heading: "Utan søkbart årstal",
      meta: countWithNoun(
        records.filter((record) => !recordYears(record).length).length,
        "oppskrift",
        "oppskrifter",
      ),
      criteria: { uncertainDates: true },
    });
    return {
      kind: "years",
      key: "all",
      title: "Tidsperiodar",
      description:
        "Tiår og hundreår med søkbare årstal frå dateringa i kjelda. Tiår med få oppskrifter er slått saman. Årstala er avleidde for browsing; dateringa i kjelda er uendra.",
      items,
      filterLabel: "Filtrer periodar",
      itemNouns: ["periode", "periodar"],
    };
  }

  for (const letter of [..."ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ", "#"]) {
    const letterTitles = titlesByLetter.get(letter);
    if (!letterTitles) continue;
    const resultCount = new Set(
      [...letterTitles.values()].flatMap((titleGroup) => [
        ...titleGroup.records,
      ]),
    ).size;
    const button = makeEntryButton("", () =>
      openBrowseDialog(letterDialogSpec(letter)),
    );
    button.classList.add("browse-tile");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute(
      "aria-label",
      `${letter}: ${countWithNoun(resultCount, "oppskrift", "oppskrifter")}`,
    );
    const letterText = document.createElement("strong");
    letterText.textContent = letter;
    const countText = document.createElement("small");
    countText.textContent = resultCountFormatter.format(resultCount);
    button.append(letterText, countText);
    letterGroups.append(button);
  }
  // Recipes with no title in any source field would otherwise never appear in A–Å.
  const untitledRecords = records.filter((record) => !sourceTitle(record));
  if (untitledRecords.length) {
    const button = makeEntryButton("", () =>
      openBrowseDialog(untitledDialogSpec()),
    );
    button.classList.add("browse-tile", "browse-tile-untitled");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute(
      "aria-label",
      `Utan tittel: ${countWithNoun(untitledRecords.length, "oppskrift", "oppskrifter")}`,
    );
    const label = document.createElement("strong");
    label.textContent = "Utan tittel";
    const countText = document.createElement("small");
    countText.textContent = resultCountFormatter.format(untitledRecords.length);
    button.append(label, countText);
    letterGroups.append(button);
  }
  alphabetLinks.append(letterGroups);

  const yearLinks = makeCard(
    "Årstal",
    "Når vart visa skriven ned? Bla hundreår for hundreår.",
    () => openBrowseDialog(yearOverviewSpec()),
    "Oversikt over alle tidsperiodar",
  );
  const yearGroups = document.createElement("div");
  yearGroups.className = "browse-period-groups";
  function centuryDialogSpec(centuryStart) {
    const century = dateCenturies.find((item) => item.start === centuryStart);
    const decadeBuckets = datePeriods.filter(
      (period) => Math.floor(period.start / 100) * 100 === century.start,
    );
    const items = [];
    let sparseRun = [];
    const flushSparseRun = () => {
      if (!sparseRun.length) return;
      const start = sparseRun[0].start;
      const end = sparseRun.at(-1).end;
      const sparseRecords = new Set(
        sparseRun.flatMap((period) => [...period.records]),
      );
      items.push({
        label: `${start}–${end}`,
        meta: `${countWithNoun(sparseRecords.size, "oppskrift", "oppskrifter")} · spreidde tiår slått saman`,
        dialog: `${start}-${end}`,
        start,
      });
      sparseRun = [];
    };
    for (const period of decadeBuckets) {
      if (period.records.size >= 25) {
        flushSparseRun();
        items.push({
          label: `${period.start}–${period.end}`,
          meta: countWithNoun(period.records.size, "oppskrift", "oppskrifter"),
          dialog: `${period.start}-${period.end}`,
          start: period.start,
        });
        continue;
      }
      const previous = sparseRun.at(-1);
      if (previous && period.start > previous.start + 10) flushSparseRun();
      sparseRun.push(period);
    }
    flushSparseRun();
    items.sort((left, right) => left.start - right.start);
    return {
      kind: "century",
      key: century.start,
      title: `${century.start}–${century.end}`,
      description: `${countWithNoun(century.records.size, "oppskrift", "oppskrifter")} med eitt eller fleire søkbare årstal i perioden. Tiår med få oppskrifter er slått saman.`,
      allLabel: `Vis alle ${countWithNoun(century.records.size, "oppskrift", "oppskrifter")} i perioden`,
      allCriteria: { century: String(century.start) },
      items,
      filterLabel: "Filtrer tiår",
      itemNouns: ["tiår", "tiår"],
    };
  }
  for (const century of dateCenturies) {
    const button = makeEntryButton("", () =>
      century.records.size < 25
        ? openBrowseDialog(
            titleListSpec({
              kind: "centuryTitles",
              key: century.start,
              title: `${century.start}–${century.end}`,
              recordsToList: [...century.records],
              baseCriteria: { century: String(century.start) },
              scopeLabel: "i perioden",
            }),
          )
        : openBrowseDialog(centuryDialogSpec(century.start)),
    );
    button.classList.add("browse-tile", "browse-period-tile");
    const label = document.createElement("strong");
    label.textContent = `${century.start}–${century.end}`;
    const countText = document.createElement("small");
    countText.textContent = countWithNoun(
      century.records.size,
      "oppskrift",
      "oppskrifter",
    );
    button.append(label, countText);
    yearGroups.append(button);
  }
  const uncertainDateCount = records.filter(
    (record) => !recordYears(record).length,
  ).length;
  const uncertainButton = makeEntryButton("", () =>
    openBrowseDialog(uncertainDateDialogSpec()),
  );
  uncertainButton.classList.add("browse-tile", "browse-period-tile");
  const uncertainLabel = document.createElement("strong");
  uncertainLabel.textContent = "Uvisst årstal";
  const uncertainCount = document.createElement("small");
  uncertainCount.textContent = countWithNoun(
    uncertainDateCount,
    "oppskrift",
    "oppskrifter",
  );
  uncertainButton.append(uncertainLabel, uncertainCount);
  yearGroups.append(uncertainButton);
  yearLinks.append(yearGroups);

  const collectorLinks = makeCard(
    "Innsamlarar",
    "Kven skreiv oppskriftene ned? Ulike skrivemåtar av same namn er grupperte.",
    () => openBrowseDialog(collectorDialogSpec()),
    `Alle innsamlarane (${countWithNoun(collectorGroups.size, "namn", "namn")})`,
  );
  collectorLinks.parentElement.classList.add("entry-card-collectors");
  const topCollectors = [...collectorGroups.values()]
    .filter(
      (group) =>
        group.key !== UNKNOWN_COLLECTOR_KEY &&
        group.key.startsWith("collector:name:"),
    )
    .sort((left, right) => right.count - left.count)
    .slice(0, 5);
  for (const group of topCollectors) {
    collectorLinks.append(
      makeEntryButton(
        `${group.label} (${countWithNoun(group.count, "oppskrift", "oppskrifter")})`,
        () => startBrowse({ collector: group.key }),
      ),
    );
  }

  audioCatalog?.showPlayer();

  const browseDialog = document.createElement("dialog");
  browseDialog.className = "browse-dialog";
  document.body.append(browseDialog);
  let reopenDialogSpec = null;

  function dialogSpecFromKey(kind, key) {
    if (kind === "letter") return letterDialogSpec(key);
    if (kind === "century") return centuryDialogSpec(key);
    if (kind === "group") return genreDialogSpec(key);
    if (kind === "period") return periodDialogSpec(key);
    if (kind === "uncertain") return uncertainDateDialogSpec();
    if (kind === "collector") return collectorDialogSpec();
    if (kind === "untitled") return untitledDialogSpec();
    if (kind === "genres") return genreOverviewSpec();
    if (kind === "alphabet") return alphabetOverviewSpec();
    if (kind === "years") return yearOverviewSpec();
    if (kind === "centuryTitles") {
      const century = dateCenturies.find((item) => item.start === key);
      return century
        ? titleListSpec({
            kind,
            key,
            title: `${century.start}–${century.end}`,
            recordsToList: [...century.records],
            baseCriteria: { century: String(century.start) },
            scopeLabel: "i perioden",
          })
        : null;
    }
    return null;
  }

  function openBrowseDialog(spec) {
    browseDialog.replaceChildren();
    const header = document.createElement("div");
    header.className = "browse-dialog-header";
    const heading = document.createElement("h2");
    heading.id = "browseDialogTitle";
    heading.textContent = spec.title;
    browseDialog.setAttribute("aria-labelledby", heading.id);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "secondary comparison-icon-close";
    close.setAttribute("aria-label", "Lukk lista");
    close.textContent = "×";
    close.addEventListener("click", () => browseDialog.close());
    header.append(heading, close);
    const description = document.createElement("p");
    description.className = "muted";
    description.textContent = spec.description;

    const tools = document.createElement("div");
    tools.className = "browse-dialog-tools";
    const filter = document.createElement("input");
    filter.type = "search";
    filter.autocomplete = "off";
    filter.placeholder = spec.filterLabel;
    filter.setAttribute("aria-label", spec.filterLabel);
    const all = document.createElement("button");
    all.type = "button";
    all.className = "primary";
    all.textContent = spec.allLabel ?? "";
    tools.append(filter);
    if (spec.allLabel) tools.append(all);
    const status = document.createElement("p");
    status.className = "browse-dialog-status muted";
    status.setAttribute("aria-live", "polite");
    const list = document.createElement("ul");
    list.className = "browse-dialog-list";

    const choose = (criteria) => {
      reopenDialogSpec = { kind: spec.kind, key: spec.key };
      browseDialog.close();
      startBrowse(criteria);
      reopenDialogSpec = null;
    };
    all.addEventListener("click", () => choose(spec.allCriteria));
    list.classList.toggle("browse-dialog-rows", spec.layout === "titles");
    const renderItems = () => {
      const query = normalizeSearch(filter.value);
      const visible = spec.items.filter(
        (item) =>
          !query ||
          normalizeSearch(
            `${item.label} ${item.meta ?? ""} ${item.tsb ?? ""}`,
          ).includes(query),
      );
      const rows = [];
      let currentHeading = null;
      for (const item of visible) {
        if (item.heading && item.heading !== currentHeading) {
          currentHeading = item.heading;
          const heading = document.createElement("li");
          heading.className = "browse-dialog-heading";
          heading.setAttribute("role", "presentation");
          heading.textContent = item.heading;
          rows.push(heading);
        }
        const listItem = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        const label = document.createElement("span");
        label.className = "browse-dialog-label";
        label.textContent = item.label;
        button.append(label);
        if (spec.layout === "titles") {
          const tsb = document.createElement("span");
          tsb.className = "browse-dialog-tsb";
          tsb.textContent = item.tsb;
          const countText = document.createElement("span");
          countText.className = "browse-dialog-count";
          countText.textContent = resultCountFormatter.format(item.count);
          countText.setAttribute(
            "aria-label",
            countWithNoun(item.count, "oppskrift", "oppskrifter"),
          );
          button.append(tsb, countText);
        } else {
          const meta = document.createElement("small");
          meta.textContent = item.meta;
          button.append(meta);
        }
        button.addEventListener("click", () => {
          if (typeof item.onSelect === "function") {
            item.onSelect();
          } else if (item.dialog) {
            openBrowseDialog(periodDialogSpec(item.dialog));
          } else {
            choose(item.criteria);
          }
        });
        listItem.append(button);
        rows.push(listItem);
      }
      list.replaceChildren(...rows);
      const [singular, plural] = spec.itemNouns ?? ["val", "val"];
      status.textContent = query
        ? `${resultCountFormatter.format(visible.length)} av ${countWithNoun(spec.items.length, singular, plural)} viste`
        : "";
    };
    filter.addEventListener("input", renderItems);
    filter.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (filter.value) {
        filter.value = "";
        renderItems();
      } else {
        browseDialog.close();
      }
    });
    renderItems();
    const columns = document.createElement("div");
    columns.className = "browse-dialog-columns";
    columns.setAttribute("aria-hidden", "true");
    columns.hidden = spec.layout !== "titles";
    for (const text of ["Tittel", "TSB", "Oppskrifter"]) {
      const column = document.createElement("span");
      column.textContent = text;
      columns.append(column);
    }
    browseDialog.append(header, description, tools, status, columns, list);
    browseDialog.showModal();
    list.scrollTop = 0;
    filter.focus();
  }

  window.openBalladType = (tsb) => {
    const match = /^(?:TSB\s*)?([a-f])\s*0*(\d{1,3})([a-z]?)$/i.exec(
      String(tsb ?? ""),
    );
    if (!match) return;
    const type = `${match[1].toUpperCase()}${Number(match[2]).toString().padStart(3, "0")}${match[3].toUpperCase()}`;
    // TSB numbers can carry a letter (D061 and D061B are different types). A link to one of
    // them also lists the others with the same number, clearly labelled, so a register entry
    // with a missing or extra letter still leads to the right text without silently guessing.
    const typeBase = type.slice(0, 4);
    const typeRecords = records
      .filter((record) => record.id.toUpperCase() === type)
      .sort(sortByBin);
    const relatedRecords = records
      .filter((record) => {
        const id = record.id.toUpperCase();
        return id !== type && id.slice(0, 4) === typeBase && /^[A-F]\d{3}[A-Z]?$/.test(id);
      })
      .sort((left, right) => left.id.localeCompare(right.id) || sortByBin(left, right));
    const relatedTypes = [...new Set(relatedRecords.map((record) => record.id.toUpperCase()))];
    const toItem = (record, related) => ({
      label: displayTitle(record).replace(/\n/g, " / "),
      meta: `BIN ${record.bin} · TSB ${record.id.toUpperCase()}${related ? " · anna type med same nummer" : ""}`,
      onSelect: () => {
        browseDialog.close();
        window.openRecord(record);
      },
    });
    const descriptionParts = [
      typeRecords.length
        ? "Vel ei oppskrift for å lese kjeldeteksten."
        : `Arkivet har ingen oppskrifter registrerte som TSB ${type}.`,
    ];
    if (relatedTypes.length) {
      descriptionParts.push(
        `Same nummer med anna bokstav: TSB ${relatedTypes.join(", ")}. Desse står nedst.`,
      );
    }

    openBrowseDialog({
      kind: "balladType",
      key: type,
      title: `Oppskrifter med TSB ${type}`,
      description: descriptionParts.join(" "),
      filterLabel: "Filtrer titlar eller BIN",
      itemNouns: ["oppskrift", "oppskrifter"],
      items: [
        ...typeRecords.map((record) => toItem(record, false)),
        ...relatedRecords.map((record) => toItem(record, true)),
      ],
    });
  };

  entrySection.append(entryTitle, entryIntro, entryGrid);
  hero.after(entrySection);

  function searchFor(query) {
    groupReset();
    browseReturnState = null;
    document.getElementById("query").value = query;
    window.show("home");
    window.render();
    resultList.focus({ preventScroll: true });
  }

  const geography = document.createElement("section");
  geography.id = "geography";
  geography.className = "geography";
  geography.hidden = true;
  geography.setAttribute("aria-labelledby", "geographyTitle");
  geography.innerHTML = `
    <div class="geography-head">
      <button class="secondary back" id="geographyBack" type="button">← Tilbake</button>
      <div>
        <h1 id="geographyTitle">Stader i balladearkivet</h1>
        <p class="geography-coverage" id="geographyCoverage" role="status"></p>
      </div>
    </div>
    <div class="geography-grid">
      <section class="map-panel" aria-label="Kart">
        <div id="geographyMapSlot" class="geography-map-slot"></div>
        <p id="mapStatus" class="map-status" role="status" aria-live="polite"></p>
        <p class="map-attribution">Kartgrunnlag: OpenFreeMap · © OpenStreetMap-bidragsytarar. Område: Kartverket kommuneinfo. Punkt: Kartverket SSR.</p>
      </section>
      <aside class="place-panel" aria-label="Stadregister">
        <div class="place-browser" id="placeBrowser">
          <div class="place-panel-head">
            <h2>Fylke og område</h2>
            <label class="visually-hidden" for="placeSearch">Søk etter stad, fylke, BIN eller tittel</label>
            <input id="placeSearch" type="search" placeholder="Søk etter stad, fylke eller tittel">
            <p id="placeListSummary" class="muted" aria-live="polite"></p>
          </div>
          <ul class="place-records" id="placeRecords"></ul>
        </div>
        <section class="place-selection" id="placeSelection" aria-live="polite" hidden>
          <div class="place-panel-head">
            <button class="secondary" id="placeSelectionBack" type="button">← Alle fylke</button>
            <h2 id="placeVariantsTitle">Oppskrifter ved vald stad</h2>
          </div>
          <ul class="place-variants" id="placeVariants"></ul>
        </section>
        <details class="place-proposal-details">
          <summary>Føreslå ei stadkopling</summary>
          <p class="privacy-note">Forslaga vert berre viste mellombels i denne nettlesaren. Dei vert ikkje sende eller lagra, og er ikkje godkjende stadpåstandar.</p>
          <form class="place-form" id="placeForm">
          <label for="placeRecord">Oppskrift</label>
          <select id="placeRecord" required></select>
          <label for="rawPlace">Stad slik ho står i oppskrifta</label>
          <textarea id="rawPlace" rows="2" readonly></textarea>
          <label for="interpretedPlace">Føreslått stadnamn eller område</label>
          <input id="interpretedPlace" autocomplete="off" required>
          <label for="placePrecision">Presisjon</label>
          <select id="placePrecision" required>
            <option value="point">Punkt (dokumentert)</option>
            <option value="village">Bygd eller stad</option>
            <option value="municipality">Kommune</option>
            <option value="historical-region">Historisk region eller fylke</option>
            <option value="country">Land</option>
            <option value="unknown">Ukjend</option>
          </select>
          <label for="placeEvidence">Kjelde eller referanse for koplinga</label>
          <input id="placeEvidence" autocomplete="off" required>
          <p id="pointHelp" class="muted">For punkt: klikk på kartet for å leggje til ei føreslått nål. Punktet er ikkje stadfesta.</p>
          <button class="primary" type="submit">Legg til mellombels forslag</button>
          </form>
          <p id="proposalStatus" class="map-status" role="status" aria-live="polite"></p>
          <ul id="proposalList" class="proposal-list"></ul>
        </details>
      </aside>
    </div>`;
  document
    .querySelector("main.wrap")
    .insertBefore(geography, document.getElementById("detail"));

  const classicArchive = document.createElement("section");
  classicArchive.id = "classicArchive";
  classicArchive.className = "classic-archive";
  classicArchive.hidden = true;
  classicArchive.setAttribute("aria-labelledby", "classicArchiveTitle");
  classicArchive.innerHTML = `
    <button class="secondary back" id="classicArchiveBack" type="button">← Til utforsking</button>
    <div class="eyebrow">Bevaring · original utforming</div>
    <h1 id="classicArchiveTitle">Det historiske Balladearkivet 1997</h1>
    <p>Den bevarte 1997-visinga vert vist direkte frå kjeldemappa i eit isolert vindauge utan skript eller skjemainnsending. Originalfilene vert ikkje endra.</p>
    <p id="classicArchiveStatus" class="map-status" role="status" aria-live="polite"></p>
    <button class="primary" id="loadClassicArchive" type="button">Vis klassisk arkiv her</button>
    <iframe id="classicArchiveFrame" class="classic-archive-frame" title="Isolert vising av det historiske Balladearkivet" sandbox="allow-same-origin" referrerpolicy="no-referrer" hidden></iframe>`;
  document
    .querySelector("main.wrap")
    .insertBefore(classicArchive, document.getElementById("detail"));

  const mapStatus = geography.querySelector("#mapStatus");
  const placeRecordSelect = geography.querySelector("#placeRecord");
  const placeSearchInput = geography.querySelector("#placeSearch");
  const placeVariants = geography.querySelector("#placeVariants");
  const placeVariantsTitle = geography.querySelector("#placeVariantsTitle");
  const placeBrowser = geography.querySelector("#placeBrowser");
  const placeSelection = geography.querySelector("#placeSelection");
  const geographyMapSlot = geography.querySelector("#geographyMapSlot");
  const geographyCoverage = geography.querySelector("#geographyCoverage");
  const mapCanvas = document.createElement("div");
  mapCanvas.id = "mapCanvas";
  mapCanvas.className = "map-canvas";
  mapCanvas.setAttribute("role", "application");
  mapCanvas.setAttribute(
    "aria-label",
    "Interaktivt kart. Bruk stadlista som alternativ.",
  );
  homeMapSlot.append(mapCanvas);
  const uniqueRecordBins = new Set(records.map((record) => record.bin));
  const mappedRecordBins = new Set(
    records
      .filter(
        (record) =>
          recordArea(record) ||
          (record.geographyMatches ?? []).some(
            (match) => match.registryId && match.geometry,
          ),
      )
      .map((record) => record.bin),
  );
  const recordsWithoutMapMatch = uniqueRecordBins.size - mappedRecordBins.size;
  const uncertainAreaRecordCount = records.filter(recordAreaUncertain).length;
  const mapCoveragePercent = (count) =>
    new Intl.NumberFormat(["nn-NO", "nb-NO"], {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(count / uniqueRecordBins.size);
  const coverageSummary =
    `${resultCountFormatter.format(mappedRecordBins.size)} av ` +
    `${resultCountFormatter.format(uniqueRecordBins.size)} oppskrifter ` +
    `(${mapCoveragePercent(mappedRecordBins.size)}) er plasserte på kartet.`;
  const coverageCaveat =
    "Koplingane er gjort automatisk og er enno ikkje kontrollerte, så bruk kartet varsamt – det manglar framleis mykje. " +
    `${resultCountFormatter.format(uncertainAreaRecordCount)} av koplingane byggjer på usikre kjeldeformer (spørsmålsteikn, «truleg», «eller») og er merkte som usikre.`;
  for (const target of [homeGeographyCoverage, geographyCoverage]) {
    target.replaceChildren(`${coverageSummary} `);
    if (typeof window.createCaveat === "function") {
      target.append(window.createCaveat(coverageCaveat, "Om kartkoplingane"));
    } else {
      target.append(coverageCaveat);
    }
  }
  const recordList = geography.querySelector("#placeRecords");
  const rawPlaceInput = geography.querySelector("#rawPlace");
  const precisionSelect = geography.querySelector("#placePrecision");
  const proposalStatus = geography.querySelector("#proposalStatus");
  const geographyHeading = geography.querySelector("#geographyTitle");
  const defaultGeographyHeading = geographyHeading.textContent;
  const placePanel = geography.querySelector(".place-panel");
  const placeForm = placePanel.querySelector("#placeForm");
  const proposalList = placePanel.querySelector("#proposalList");
  const mapPlaces = new Map();
  const rawPlaceGroups = new Map();
  for (const record of records) {
    if (record.place) {
      if (!rawPlaceGroups.has(record.place)) {
        rawPlaceGroups.set(record.place, {
          rawPlace: record.place,
          match: record.geographyMatches?.[0] || null,
          records: [],
        });
      }
      rawPlaceGroups.get(record.place).records.push(record);
    }
    for (const match of record.geographyMatches || []) {
      if (!match.registryId || !match.geometry) continue;
      const registryId = String(match.registryId);
      if (!mapPlaces.has(registryId)) {
        mapPlaces.set(registryId, {
          registryId,
          match,
          records: [],
          rawPlaces: new Set(),
          unverifiedGroups: [],
        });
      }
      const place = mapPlaces.get(registryId);
      if (!place.records.some((candidate) => candidate.bin === record.bin)) {
        place.records.push(record);
      }
      if (record.place) place.rawPlaces.add(record.place);
    }
  }
  const unresolvedNameGroups = new Map();
  for (const rawPlace of rawPlaceGroups.values()) {
    if (rawPlace.match || areaIndex.placeAreas?.[rawPlace.rawPlace]) continue;
    const label =
      rawPlace.rawPlace.match(/[\p{L}\d]+/u)?.[0] || "Ukjend stadform";
    const key = normalizeSearch(label) || normalizeSearch(rawPlace.rawPlace);
    const group = unresolvedNameGroups.get(key) ?? {
      label,
      key,
      rawPlaces: [],
      records: [],
      attached: false,
    };
    group.rawPlaces.push(rawPlace);
    group.records.push(...rawPlace.records);
    unresolvedNameGroups.set(key, group);
  }
  for (const group of unresolvedNameGroups.values()) {
    const sameNamePlaces = [...mapPlaces.values()].filter(
      (place) => normalizeSearch(place.match.label) === group.key,
    );
    if (sameNamePlaces.length === 1) {
      sameNamePlaces[0].unverifiedGroups.push(group);
      group.attached = true;
    }
  }
  function announceMapStatus(message) {
    mapStatus.textContent = message;
    homeMapStatus.textContent = message;
  }

  function updateMapStatus(record = selectedMapRecord) {
    let message;
    if (!record) {
      message = `Kartet viser automatiske område- og stadtreff for ${resultCountFormatter.format(mappedRecordBins.size)} oppskrifter. Klikk på eit område.`;
    } else if (recordArea(record)) {
      const area = recordArea(record);
      message = `Automatisk område: ${area.label} (${areaLevelNames[area.level]}) · kjelda seier «${record.place}».`;
      if (recordAreaUncertain(record)) {
        message +=
          " Plasseringa byggjer på ei usikker kjeldeform – ver særleg varsam med den geografiske koplinga utan nærare undersøking.";
      }
    } else if (!record.geographyMatches?.[0]) {
      message = `Kjeldestad: ${record.place || "ikkje oppgjeven"}. Ingen automatisk kartkopling er tilgjengeleg.`;
    } else {
      message = `Automatisk stadtreff: ${record.geographyMatches[0].label}.`;
    }
    announceMapStatus(message);
  }

  const areaLevelRank = { county: 1, region: 2, municipality: 3 };
  function areaFeatureCollection() {
    return {
      type: "FeatureCollection",
      features: [...areaByKey.values()]
        .filter((area) => area.records.size && area.geometry)
        .sort(
          (left, right) =>
            areaLevelRank[left.level] - areaLevelRank[right.level],
        )
        .map((area) => ({
          type: "Feature",
          properties: {
            key: area.key,
            level: area.level,
            label: area.label,
            count: area.records.size,
          },
          geometry: area.geometry,
        })),
    };
  }

  function mapFeatureCollection() {
    return {
      type: "FeatureCollection",
      features: [...mapPlaces.values()].map(({ registryId, match }) => ({
        type: "Feature",
        properties: {
          registryId,
          label: match.label,
          precision: match.precision,
          featureType: match.featureType,
          counties: match.counties ?? [],
          municipalities: match.municipalities ?? [],
        },
        geometry: match.geometry,
      })),
    };
  }

  function focusGeometry(geometry, maplibregl = window.maplibregl) {
    if (!map || !maplibregl || !geometry) return;
    const positions = [];
    const collectPositions = (coordinates) => {
      if (
        Array.isArray(coordinates) &&
        coordinates.length >= 2 &&
        typeof coordinates[0] === "number" &&
        typeof coordinates[1] === "number"
      ) {
        positions.push([coordinates[0], coordinates[1]]);
        return;
      }
      if (Array.isArray(coordinates)) {
        for (const coordinate of coordinates) collectPositions(coordinate);
      }
    };
    collectPositions(geometry.coordinates);
    if (!positions.length) return;
    const bounds = positions.reduce(
      (result, position) => result.extend(position),
      new maplibregl.LngLatBounds(positions[0], positions[0]),
    );
    map.fitBounds(bounds, { padding: 40, maxZoom: 9, duration: 500 });
  }

  function highlightArea(key) {
    if (!map?.getLayer("archive-area-selected")) return;
    map.setFilter("archive-area-selected", ["==", ["get", "key"], key ?? ""]);
  }

  function focusMapPlace(record, maplibregl = window.maplibregl) {
    const area = recordArea(record);
    highlightArea(area?.key);
    focusGeometry(
      area?.geometry ?? record?.geographyMatches?.[0]?.geometry,
      maplibregl,
    );
  }

  function areaPlace(area) {
    return {
      area,
      label: area.label,
      records: [...area.records].sort(sortByBin),
    };
  }

  function placeForRecord(record) {
    const area = recordArea(record);
    if (area) return areaPlace(area);
    const registryId = record.geographyMatches?.[0]?.registryId;
    return registryId ? mapPlaces.get(String(registryId)) : null;
  }

  function areaDescription(area) {
    if (area.level === "region") {
      return `Region · omfattar ${area.members.join(", ")}`;
    }
    if (area.level === "municipality") return `Kommune i ${area.county}`;
    return "Fylke";
  }

  function renderPlaceVariants(place) {
    placeVariants.replaceChildren();
    if (!place) {
      placeVariantsTitle.textContent = "Oppskrifter ved vald stad";
      return;
    }
    const label = place.label || place.match?.label || place.rawPlace;
    placeVariantsTitle.textContent = `${countWithNoun(place.records.length, "oppskrift", "oppskrifter")} · ${label}`;
    if (place.area) {
      const description = document.createElement("li");
      description.className = "place-area-description muted";
      const sourceForms = [...place.area.rawPlaces].sort((left, right) =>
        left.localeCompare(right, "nn-NO"),
      );
      description.textContent =
        `${areaDescription(place.area)}. ` +
        `${countWithNoun(sourceForms.length, "kjeldeform", "kjeldeformer")} er samla her: ` +
        sourceForms
          .slice(0, 12)
          .map((form) => `«${form}»`)
          .join(", ") +
        (sourceForms.length > 12 ? " …" : "");
      placeVariants.append(description);
      const uncertainForms = sourceForms.filter(
        (form) => areaIndex.placeAreas?.[form]?.uncertain,
      );
      if (uncertainForms.length) {
        const caution = document.createElement("li");
        caution.className = "place-area-description place-area-caution";
        caution.textContent =
          `${countWithNoun(uncertainForms.length, "kjeldeform", "kjeldeformer")} ` +
          "er plasserte her på usikkert kjeldegrunnlag (spørsmålsteikn, «truleg» eller alternative stader i kjelda): " +
          uncertainForms
            .slice(0, 8)
            .map((form) => `«${form}»`)
            .join(", ") +
          (uncertainForms.length > 8 ? " …" : "") +
          ". Ver særleg varsam med desse koplingane utan nærare undersøking.";
        placeVariants.append(caution);
      }
    }
    for (const record of place.records) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "place-row place-variant-row";
      const titleText = document.createElement("span");
      titleText.className = "place-row-name";
      titleText.textContent = displayTitle(record).replace(/\n/g, " / ");
      const binText = document.createElement("span");
      binText.className = "place-row-count";
      binText.textContent = `BIN ${record.bin}`;
      const rawPlace = document.createElement("small");
      rawPlace.className = "source-place-value";
      rawPlace.textContent =
        `Stad i kjelda: ${record.place}` +
        (recordAreaUncertain(record) ? " · usikker kartkopling" : "");
      button.append(titleText, binText, rawPlace);
      button.addEventListener("click", () => window.openRecord(record));
      item.append(button);
      placeVariants.append(item);
    }
  }

  function showPlaceSelection(place, recordsToShow, label, focusMap = true) {
    const firstRecord = recordsToShow[0];
    if (!firstRecord) {
      clearPlaceSelection();
      return;
    }
    selectedPlaceContext = {
      place,
      records: recordsToShow,
      label,
    };
    placeBrowser.hidden = true;
    placeSelection.hidden = false;
    selectRecord(firstRecord, { focusMap: false });
    selectedMapRecord = null;
    geographyHeading.textContent = label;
    renderPlaceVariants({ ...place, label, records: recordsToShow });
    placeVariants.scrollTop = 0;
    highlightArea(place.area?.key);
    if (focusMap) {
      requestAnimationFrame(() => {
        map?.resize();
        focusGeometry(place.area?.geometry ?? place.match?.geometry);
      });
    }
  }

  function openPlaceInGeography(place) {
    if (currentPane !== "geography") window.show("geography");
    showPlaceSelection(
      place,
      place.records,
      place.label ?? place.match?.label,
      true,
    );
  }

  function clearPlaceSelection() {
    selectedPlaceContext = null;
    placeBrowser.hidden = false;
    placeSelection.hidden = true;
    placeVariants.replaceChildren();
    placeVariantsTitle.textContent = "Oppskrifter ved vald stad";
    highlightArea(null);
  }

  function renderMapPlaceList() {
    const query = normalizeSearch(placeSearchInput.value);
    recordList.replaceChildren();
    const areaLinkedCount = [...areaByKey.values()].reduce(
      (total, area) => total + area.directRecords.length,
      0,
    );
    geography.querySelector("#placeListSummary").textContent =
      `${countWithNoun(areaLinkedCount, "oppskrift", "oppskrifter")} i ${countWithNoun(areaByKey.size, "område", "område")} · ` +
      `${rawPlaceGroups.size} ulike stadformer i kjeldene`;

    const recordMatches = (record) =>
      [record.bin, record.place, displayTitle(record), record.date].some(
        (value) => normalizeSearch(value).includes(query),
      );
    const areaMatches = (area) =>
      !query ||
      [
        area.label,
        area.county,
        ...(area.members ?? []),
        ...area.rawPlaces,
      ].some((value) => normalizeSearch(value).includes(query)) ||
      area.directRecords.some(recordMatches);

    let visibleCount = 0;
    const appendPlaceButton = (
      parent,
      place,
      recordsToShow,
      label,
      detailsText,
      className = "",
      share = null,
    ) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = `place-row ${className}`.trim();
      const name = document.createElement("span");
      name.className = "place-row-name source-place-value";
      name.textContent = label;
      const countText = document.createElement("span");
      countText.className = "place-row-count";
      countText.textContent = resultCountFormatter.format(recordsToShow.length);
      countText.setAttribute(
        "aria-label",
        countWithNoun(recordsToShow.length, "oppskrift", "oppskrifter"),
      );
      const details = document.createElement("small");
      details.textContent = detailsText;
      button.append(name, countText, details);
      if (share !== null) button.style.setProperty("--share", String(share));
      button.addEventListener("click", () => {
        showPlaceSelection(
          place,
          recordsToShow,
          label,
          Boolean(place.area || place.match),
        );
      });
      item.append(button);
      parent.append(item);
      visibleCount += 1;
      return item;
    };
    const appendSubheading = (parent, text) => {
      const heading = document.createElement("li");
      heading.className = "place-subheading";
      heading.textContent = text;
      parent.append(heading);
    };

    const counties = [...areaByKey.values()]
      .filter((area) => area.level === "county" && area.records.size)
      .sort(
        (left, right) =>
          right.records.size - left.records.size ||
          left.label.localeCompare(right.label, "nn-NO"),
      );
    for (const county of counties) {
      const children = [...areaByKey.values()]
        .filter(
          (area) =>
            area.level !== "county" &&
            area.county === county.label &&
            area.records.size,
        )
        .sort(
          (left, right) =>
            right.records.size - left.records.size ||
            left.label.localeCompare(right.label, "nn-NO"),
        );
      const visibleChildren = children.filter(areaMatches);
      if (query && !visibleChildren.length && !areaMatches(county)) continue;
      const countyGroup = document.createElement("li");
      const details = document.createElement("details");
      details.className = "place-county-group";
      details.open = Boolean(query);
      const summary = document.createElement("summary");
      const countyName = document.createElement("span");
      countyName.textContent = county.label;
      const countyCount = document.createElement("span");
      countyCount.className = "place-row-count";
      countyCount.textContent = resultCountFormatter.format(
        county.records.size,
      );
      summary.append(countyName, countyCount);
      summary.setAttribute(
        "aria-label",
        `${county.label}: ${countWithNoun(county.records.size, "oppskrift", "oppskrifter")}`,
      );
      const placesList = document.createElement("ul");
      placesList.className = "place-county-items";
      appendPlaceButton(
        placesList,
        areaPlace(county),
        areaPlace(county).records,
        `Heile ${county.label}`,
        county.directRecords.length
          ? `${countWithNoun(county.directRecords.length, "oppskrift", "oppskrifter")} nemner berre fylket`
          : "Alle oppskrifter i fylket",
        "place-county-all",
      );
      const maxChild = Math.max(
        1,
        ...visibleChildren.map((area) => area.records.size),
      );
      const regions = visibleChildren.filter((area) => area.level === "region");
      const municipalities = visibleChildren.filter(
        (area) => area.level === "municipality",
      );
      if (regions.length) appendSubheading(placesList, "Regionar");
      for (const area of regions) {
        appendPlaceButton(
          placesList,
          areaPlace(area),
          areaPlace(area).records,
          area.label,
          area.members.join(", "),
          "place-region",
          area.records.size / maxChild,
        );
      }
      if (municipalities.length) appendSubheading(placesList, "Kommunar");
      for (const area of municipalities) {
        appendPlaceButton(
          placesList,
          areaPlace(area),
          areaPlace(area).records,
          area.label,
          `${countWithNoun(area.rawPlaces.size, "kjeldeform", "kjeldeformer")} samla`,
          "",
          area.records.size / maxChild,
        );
      }
      details.append(summary, placesList);
      countyGroup.append(details);
      recordList.append(countyGroup);
    }

    const pointOnlyPlaces = [...mapPlaces.values()]
      .map((place) => ({
        ...place,
        records: place.records.filter((record) => !recordArea(record)),
      }))
      .filter((place) => place.records.length)
      .filter(
        (place) =>
          !query ||
          normalizeSearch(place.match.label).includes(query) ||
          [...place.rawPlaces].some((value) =>
            normalizeSearch(value).includes(query),
          ) ||
          place.records.some(recordMatches),
      )
      .sort((left, right) =>
        left.match.label.localeCompare(right.match.label, "nn-NO"),
      );
    if (pointOnlyPlaces.length) {
      const pointItem = document.createElement("li");
      const pointDetails = document.createElement("details");
      pointDetails.className = "place-county-group";
      pointDetails.open = Boolean(query);
      const pointSummary = document.createElement("summary");
      pointSummary.textContent = `Punkttreff utan område · ${countWithNoun(pointOnlyPlaces.length, "stad", "stader")}`;
      pointDetails.classList.add("place-group-secondary");
      const pointList = document.createElement("ul");
      pointList.className = "place-county-items";
      for (const place of pointOnlyPlaces) {
        appendPlaceButton(
          pointList,
          place,
          place.records,
          place.match.label,
          `${[...place.rawPlaces].map((form) => `«${form}»`).join(", ")} · automatisk SSR-punkt`,
        );
      }
      pointDetails.append(pointSummary, pointList);
      pointItem.append(pointDetails);
      recordList.append(pointItem);
    }

    const unmatchedGroups = [...unresolvedNameGroups.values()]
      .filter((group) =>
        group.records.some(
          (record) => !recordArea(record) && !record.geographyMatches?.length,
        ),
      )
      .filter(
        (group) =>
          !query ||
          normalizeSearch(group.label).includes(query) ||
          group.rawPlaces.some((place) =>
            normalizeSearch(place.rawPlace).includes(query),
          ) ||
          group.records.some(recordMatches),
      )
      .sort((left, right) => left.label.localeCompare(right.label, "nn-NO"));
    if (unmatchedGroups.length) {
      const unresolvedListItem = document.createElement("li");
      const unresolvedDetails = document.createElement("details");
      unresolvedDetails.className = "unresolved-place-group";
      unresolvedDetails.open = Boolean(query);
      const unresolvedSummary = document.createElement("summary");
      const unresolvedRecordCount = unmatchedGroups.reduce(
        (total, group) => total + group.records.length,
        0,
      );
      unresolvedSummary.textContent = `Uavklarte kjeldeformer · ${countWithNoun(unresolvedRecordCount, "oppskrift", "oppskrifter")}`;
      unresolvedDetails.classList.add("place-group-secondary");
      const groupingNote = document.createElement("p");
      groupingNote.className = "muted";
      groupingNote.textContent =
        "Desse stadformene er usikre eller for lite presise til å plasserast automatisk. Kjeldeforma er bevart.";
      const unresolvedItems = document.createElement("ul");
      for (const group of unmatchedGroups) {
        for (const rawPlace of group.rawPlaces) {
          appendPlaceButton(
            unresolvedItems,
            rawPlace,
            rawPlace.records,
            rawPlace.rawPlace,
            "Ikkje plassert på kartet · kjeldeform bevart",
          );
        }
      }
      unresolvedDetails.append(
        unresolvedSummary,
        groupingNote,
        unresolvedItems,
      );
      unresolvedListItem.append(unresolvedDetails);
      recordList.append(unresolvedListItem);
    }
    if (!visibleCount) {
      const empty = document.createElement("li");
      empty.textContent = "Ingen kjeldestadar passar søket.";
      recordList.append(empty);
    }
  }

  for (const record of records) {
    const option = new Option(
      `BIN ${record.bin} · ${displayTitle(record).replace(/\n/g, " / ")}`,
      record.bin,
    );
    placeRecordSelect.add(option);
  }

  function selectRecord(record, { focusMap: shouldFocusMap = true } = {}) {
    selectedPlaceRecord = record;
    selectedMapRecord = record;
    geographyHeading.textContent =
      recordArea(record)?.label ||
      record.geographyMatches?.[0]?.label ||
      record.place?.trim() ||
      defaultGeographyHeading;
    placeRecordSelect.value = record.bin;
    rawPlaceInput.value = record.place || "";
    draftPoint = null;
    draftMarker?.remove();
    draftMarker = null;
    geography.querySelector("#interpretedPlace").value = "";
    geography.querySelector("#placeEvidence").value = "";
    proposalStatus.textContent = "";
    updateMapStatus(record);
    renderPlaceVariants(placeForRecord(record));
    if (map && window.maplibregl && shouldFocusMap) {
      if (record.geographyMatches?.[0]) {
        focusMapPlace(record);
      } else {
        map.easeTo({ center: [10.7, 61], zoom: 4.7, duration: 500 });
      }
    }
  }
  placeSearchInput.addEventListener("input", renderMapPlaceList);
  renderMapPlaceList();
  selectRecord(selectedPlaceRecord);
  selectedMapRecord = null;
  updateMapStatus(null);

  function loadMapLibre() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (mapReady) return mapReady;

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href =
      "https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.css";
    document.head.append(stylesheet);

    mapReady = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.js";
      script.referrerPolicy = "no-referrer";
      script.onload = () => resolve(window.maplibregl);
      script.onerror = () => {
        mapReady = null;
        reject(new Error("MapLibre kunne ikkje lastast."));
      };
      document.head.append(script);
    });
    return mapReady;
  }

  async function ensureMap() {
    if (map) return;
    if (mapInitialization) return mapInitialization;
    announceMapStatus("Lastar det opne kartgrensesnittet …");
    mapInitialization = (async () => {
      try {
        const maplibregl = await loadMapLibre();
        const mapInstance = new maplibregl.Map({
          container: mapCanvas,
          style: "https://tiles.openfreemap.org/styles/liberty",
          center: [10.7, 61],
          zoom: 4.7,
          attributionControl: false,
        });
        map = mapInstance;
        new ResizeObserver(() => mapInstance.resize()).observe(mapCanvas);
        mapInstance.addControl(new maplibregl.NavigationControl(), "top-right");
        mapInstance.addControl(
          new maplibregl.AttributionControl({ compact: false }),
        );
        mapInstance.once("load", () => {
          mapInstance.addSource("archive-areas", {
            type: "geojson",
            data: areaFeatureCollection(),
          });
          mapInstance.addSource("archive-geography", {
            type: "geojson",
            data: mapFeatureCollection(),
          });
          const levelFilter = (level) => ["==", ["get", "level"], level];
          mapInstance.addLayer({
            id: "archive-county-fill",
            type: "fill",
            source: "archive-areas",
            filter: levelFilter("county"),
            paint: { "fill-color": "#946d37", "fill-opacity": 0.07 },
          });
          mapInstance.addLayer({
            id: "archive-county-line",
            type: "line",
            source: "archive-areas",
            filter: levelFilter("county"),
            paint: {
              "line-color": "#7a5a2c",
              "line-width": 1.4,
              "line-dasharray": [3, 2],
            },
          });
          mapInstance.addLayer({
            id: "archive-region-fill",
            type: "fill",
            source: "archive-areas",
            filter: levelFilter("region"),
            paint: { "fill-color": "#2f6b57", "fill-opacity": 0.12 },
          });
          mapInstance.addLayer({
            id: "archive-region-line",
            type: "line",
            source: "archive-areas",
            filter: levelFilter("region"),
            paint: { "line-color": "#2f6b57", "line-width": 2.2 },
          });
          mapInstance.addLayer({
            id: "archive-municipality-fill",
            type: "fill",
            source: "archive-areas",
            filter: levelFilter("municipality"),
            paint: {
              "fill-color": "#946d37",
              "fill-opacity": [
                "interpolate",
                ["linear"],
                ["get", "count"],
                1,
                0.16,
                50,
                0.3,
                300,
                0.45,
              ],
            },
          });
          mapInstance.addLayer({
            id: "archive-municipality-line",
            type: "line",
            source: "archive-areas",
            filter: levelFilter("municipality"),
            paint: { "line-color": "#946d37", "line-width": 1 },
          });
          mapInstance.addLayer({
            id: "archive-area-selected",
            type: "line",
            source: "archive-areas",
            filter: ["==", ["get", "key"], ""],
            paint: { "line-color": "#183c32", "line-width": 3.5 },
          });
          mapInstance.addLayer({
            id: "archive-place-point",
            type: "circle",
            source: "archive-geography",
            minzoom: 7,
            filter: [
              "in",
              ["geometry-type"],
              ["literal", ["Point", "MultiPoint"]],
            ],
            paint: {
              "circle-color": "#946d37",
              "circle-radius": 5,
              "circle-stroke-color": "#fff",
              "circle-stroke-width": 1.5,
            },
          });
          for (const layer of [
            "archive-municipality-fill",
            "archive-region-fill",
            "archive-county-fill",
            "archive-place-point",
          ]) {
            mapInstance.on("mouseenter", layer, () => {
              mapInstance.getCanvas().style.cursor = "pointer";
            });
            mapInstance.on("mouseleave", layer, () => {
              mapInstance.getCanvas().style.cursor = "";
            });
          }
          updateMapStatus();
          if (selectedPlaceContext?.place?.area) {
            highlightArea(selectedPlaceContext.place.area.key);
            focusGeometry(selectedPlaceContext.place.area.geometry, maplibregl);
          } else if (selectedMapRecord) {
            focusMapPlace(selectedMapRecord, maplibregl);
          }
        });
        let activePopup = null;
        mapInstance.on("click", (event) => {
          const layers = [
            "archive-place-point",
            "archive-municipality-fill",
            "archive-region-fill",
            "archive-county-fill",
          ].filter((layer) => mapInstance.getLayer(layer));
          const features = layers.length
            ? mapInstance.queryRenderedFeatures(event.point, { layers })
            : [];
          const byLayer = (layer) =>
            features.find((feature) => feature.layer.id === layer);
          const pointFeature = byLayer("archive-place-point");
          const areaFeature =
            byLayer("archive-municipality-fill") ??
            byLayer("archive-region-fill") ??
            byLayer("archive-county-fill");
          let place = null;
          let detailText = "";
          if (pointFeature) {
            const pointPlace = mapPlaces.get(
              String(pointFeature.properties.registryId),
            );
            if (pointPlace) {
              place = { ...pointPlace, label: pointPlace.match.label };
              detailText = "Automatisk SSR-punkt";
            }
          } else if (areaFeature) {
            const area = areaByKey.get(areaFeature.properties.key);
            if (area) {
              place = areaPlace(area);
              detailText = areaDescription(area);
            }
          }
          if (place) {
            const content = document.createElement("div");
            content.className = "map-feature-popup";
            const heading = document.createElement("strong");
            heading.textContent = place.label;
            const description = document.createElement("p");
            const uncertainInPlace =
              place.records.filter(recordAreaUncertain).length;
            description.textContent =
              `${detailText} · ${countWithNoun(place.records.length, "oppskrift", "oppskrifter")}` +
              (uncertainInPlace
                ? ` · ${countWithNoun(uncertainInPlace, "usikker kopling", "usikre koplingar")}`
                : "");
            const listLink = document.createElement("button");
            listLink.type = "button";
            listLink.className = "primary";
            listLink.textContent = "Sjå oppskriftene";
            listLink.addEventListener("click", () => {
              activePopup?.remove();
              openPlaceInGeography(place);
            });
            content.append(heading, description, listLink);
            activePopup?.remove();
            activePopup = new maplibregl.Popup({
              maxWidth: "300px",
              closeButton: true,
              closeOnClick: true,
            })
              .setLngLat(event.lngLat)
              .setDOMContent(content)
              .addTo(mapInstance);
            highlightArea(place.area?.key);
            if (currentPane === "home") {
              mapCanvas.scrollIntoView({
                block: "nearest",
                behavior: "smooth",
              });
            }
            if (currentPane === "geography") {
              showPlaceSelection(place, place.records, place.label, false);
            }
            return;
          }
          if (precisionSelect.value !== "point") {
            announceMapStatus(
              "Kartnåla er berre for punktforslag. Område må dokumenterast utan eit tilfeldig punkt.",
            );
            return;
          }
          if (!placeForm.closest("details")?.open) {
            announceMapStatus(
              "Ingen stadtreff på dette punktet. Opne «Føreslå ei stadkopling» før du legg inn eit mellombels punktforslag.",
            );
            return;
          }
          draftPoint = {
            longitude: event.lngLat.lng,
            latitude: event.lngLat.lat,
          };
          if (!draftMarker) {
            draftMarker = new maplibregl.Marker({ color: "#946d37" }).addTo(
              mapInstance,
            );
          }
          draftMarker.setLngLat([draftPoint.longitude, draftPoint.latitude]);
          announceMapStatus(
            `Mellombels punktforslag ${draftPoint.latitude.toFixed(5)}, ${draftPoint.longitude.toFixed(5)} · ikkje stadfesta.`,
          );
        });
      } catch (error) {
        map?.remove();
        map = null;
        mapInitialization = null;
        announceMapStatus(
          "Kartet kunne ikkje lastast. Stadlista og skjemaet er framleis tilgjengelege; prøv med nettverkstilgang.",
        );
        console.error(error);
      }
    })();
    return mapInitialization;
  }

  precisionSelect.addEventListener("change", () => {
    draftPoint = null;
    draftMarker?.remove();
    draftMarker = null;
    geography.querySelector("#pointHelp").textContent =
      precisionSelect.value === "point"
        ? "For punkt: klikk på kartet for å leggje til ei føreslått nål. Punktet er ikkje stadfesta."
        : "Område får ikkje eit tilfeldig punkt. Område må ha dokumentert og godkjend geometri før dei vert viste på kartet.";
  });

  placeRecordSelect.addEventListener("change", () => {
    const record = records.find((item) => item.bin === placeRecordSelect.value);
    if (record) selectRecord(record);
  });

  geography.querySelector("#placeForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const precision = precisionSelect.value;
    if (precision === "point" && !draftPoint) {
      proposalStatus.textContent =
        "Vel eit dokumentert punkt i kartet før du legg inn forslaget.";
      return;
    }
    const suggestedPlaceInput = geography.querySelector("#interpretedPlace");
    const evidenceInput = geography.querySelector("#placeEvidence");
    if (!suggestedPlaceInput.value.trim() || !evidenceInput.value.trim()) {
      proposalStatus.textContent =
        "Fyll inn stadforslag og dokumentasjonskjelde.";
      return;
    }
    const proposal = {
      bin: selectedPlaceRecord.bin,
      sourcePlace: selectedPlaceRecord.place,
      suggestedPlace: suggestedPlaceInput.value,
      precision,
      evidence: evidenceInput.value,
      point: precision === "point" ? { ...draftPoint } : null,
    };
    placeProposals.push(proposal);
    const item = document.createElement("li");
    const pointText = proposal.point
      ? ` · føreslått punkt ${proposal.point.latitude.toFixed(5)}, ${proposal.point.longitude.toFixed(5)}`
      : "";
    item.textContent = `BIN ${proposal.bin}: ${proposal.sourcePlace} → ${proposal.suggestedPlace} · ${proposal.precision}${pointText} · Kjelde: ${proposal.evidence}`;
    geography.querySelector("#proposalList").append(item);
    proposalStatus.textContent = `Forslag ${placeProposals.length} er berre lagt i minnet til denne sida; det er ikkje sendt eller lagra.`;
    suggestedPlaceInput.value = "";
    evidenceInput.value = "";
    draftPoint = null;
    draftMarker?.remove();
    draftMarker = null;
  });

  function openGeography(record = null) {
    window.show("geography");
    if (record) {
      const place = placeForRecord(record) ?? {
        rawPlace: record.place || "Ukjend stadform",
        label: record.place || "Stad i kjelda",
        records: [record],
      };
      const placeRecords = place.records?.length ? place.records : [record];
      showPlaceSelection(
        place,
        [record, ...placeRecords.filter((candidate) => candidate !== record)],
        place.label || place.match?.label || place.rawPlace,
        true,
      );
    } else {
      selectedMapRecord = null;
      geographyHeading.textContent = defaultGeographyHeading;
      updateMapStatus(null);
      clearPlaceSelection();
    }
  }

  geography.querySelector("#geographyBack").addEventListener("click", () => {
    const previousView = geographyReturnState;
    geographyReturnState = null;
    restoreViewState(previousView);
  });
  mapButton.onclick = () => openGeography();
  placeSelection
    .querySelector("#placeSelectionBack")
    .addEventListener("click", () => {
      clearPlaceSelection();
      selectedMapRecord = null;
      geographyHeading.textContent = defaultGeographyHeading;
      updateMapStatus(null);
    });

  classicArchive
    .querySelector("#classicArchiveBack")
    .addEventListener("click", () => {
      const previousView = classicReturnState;
      classicReturnState = null;
      restoreViewState(previousView);
    });
  classicArchive
    .querySelector("#loadClassicArchive")
    .addEventListener("click", () => {
      const status = classicArchive.querySelector("#classicArchiveStatus");
      const frame = classicArchive.querySelector("#classicArchiveFrame");
      const archiveUrl = new URL(
        "data/source/balladearkivet/arkiv.html",
        document.baseURI,
      );
      frame.src = archiveUrl.href;
      frame.hidden = false;
      status.textContent = "Lastar den isolerte originalvisinga …";
    });
  classicArchive
    .querySelector("#classicArchiveFrame")
    .addEventListener("load", () => {
      classicArchive.querySelector("#classicArchiveStatus").textContent =
        "Originalsida er lasta frå kjeldemappa i eit isolert vindauge.";
    });

  const oldAboutClick = document.getElementById("aboutBtn").onclick;
  document.getElementById("aboutBtn").onclick = () => {
    oldAboutClick?.();
    const about = document.getElementById("about");
    about.replaceChildren();
    const heading = document.createElement("h1");
    heading.textContent = "Om arkivet";
    const status = document.createElement("p");
    status.textContent =
      "Dette er ei moderne rekonstruksjon av Balladearkivet frå 1997. Diverre er denne nettsida førebels teke vekk frå nettet då ingen ville børe ansvar for ho lenger. Kjeldearkivet for denne sida er av design bevart uendra; den moderne tekstvisinga og geografiske registeret har vorte bygd ut stegvis og må kontrollerast mot originalane.";
    const rights = document.createElement("p");
    rights.textContent = `Den moderne visinga har ${new Intl.NumberFormat(["nn-NO", "nb-NO"]).format(records.length)} indekserte oppskrifter og lenkjer til det bevarte originalarkivet. Historiske krediteringar vert attgjevne som historiske opplysningar, ikkje som påstand om noverande ansvar.`;
    const tradition = document.createElement("p");
    tradition.textContent =
      "Arkivet er attgjeve, tradert og bygd ut i folkemusikkens ånd. Attgjeve, fordi kjeldetekstane står slik dei vart skrivne ned, med staving, uvisse og merknader urørte. Tradert, fordi materialet vert ført vidare til nye kvedarar og lesarar, slik visene sjølve har vandra frå munn til munn og frå oppskrift til oppskrift. Bygd ut, fordi nye vegar inn i stoffet – søk, kart, samanlikning og tidfesting – vert lagde til med respekt for det som er overlevert, og alltid skilde frå sjølve kjelda.";
    const credits = document.createElement("p");
    credits.textContent =
      "Historisk fagleg ansvar: Professor Birgit Hertzberg Johnsen, Institutt for kulturstudier, UiO og Velle Espeland, Norsk visearkiv. IT-dokumentasjonsansvar: Christian-Emil Ore. Historisk informasjon oppdatert 9/3-2000.";
    about.append(heading, status, tradition, rights, credits);
  };

  const comparisonDialog = document.createElement("dialog");
  comparisonDialog.className = "comparison-dialog";
  document.body.append(comparisonDialog);

  const recordsByBin = [...records].sort((left, right) =>
    left.bin.localeCompare(right.bin, "nn-NO", { numeric: true }),
  );
  const recordSummary = (candidate) =>
    `BIN ${candidate.bin} · ${displayTitle(candidate).replace(/\n/g, " / ")} (TSB ${candidate.id.toUpperCase()})`;

  function compareTsbCodes(left, right) {
    const leftParts = /^([a-f])(\d+)([a-z]?)$/i.exec(left);
    const rightParts = /^([a-f])(\d+)([a-z]?)$/i.exec(right);
    if (!leftParts || !rightParts) {
      return left.localeCompare(right, "nn-NO", { numeric: true });
    }
    return (
      leftParts[1].localeCompare(rightParts[1], "nn-NO") ||
      Number(leftParts[2]) - Number(rightParts[2]) ||
      leftParts[3].localeCompare(rightParts[3], "nn-NO")
    );
  }

  const recordsByTsb = new Map();
  for (const candidate of recordsByBin) {
    const code = candidate.id.toLowerCase();
    const group = recordsByTsb.get(code) ?? [];
    group.push(candidate);
    recordsByTsb.set(code, group);
  }
  const orderedTsbCodes = [...recordsByTsb.keys()].sort(compareTsbCodes);

  function recordNavigationTargets(record) {
    const code = record.id.toLowerCase();
    const sameTypeRecords = recordsByTsb.get(code) ?? [];
    const recordIndex = sameTypeRecords.findIndex(
      (candidate) => candidate.bin === record.bin,
    );
    const typeIndex = orderedTsbCodes.indexOf(code);
    if (recordIndex < 0 || typeIndex < 0) {
      const binIndex = recordsByBin.findIndex(
        (candidate) => candidate.bin === record.bin,
      );
      return {
        previous: binIndex > 0 ? recordsByBin[binIndex - 1] : null,
        next:
          binIndex >= 0 && binIndex < recordsByBin.length - 1
            ? recordsByBin[binIndex + 1]
            : null,
      };
    }

    const previousTypeRecords =
      typeIndex > 0
        ? recordsByTsb.get(orderedTsbCodes[typeIndex - 1])
        : null;
    const nextTypeRecords =
      typeIndex < orderedTsbCodes.length - 1
        ? recordsByTsb.get(orderedTsbCodes[typeIndex + 1])
        : null;
    return {
      previous:
        sameTypeRecords[recordIndex - 1] ??
        previousTypeRecords?.[previousTypeRecords.length - 1] ??
        null,
      next:
        sameTypeRecords[recordIndex + 1] ?? nextTypeRecords?.[0] ?? null,
    };
  }

  function makeComparisonPicker(index, initialRecord, onChange) {
    let selected = initialRecord;
    const panel = document.createElement("div");
    panel.className = "comparison-selector";
    const heading = document.createElement("span");
    heading.className = "comparison-selector-label";
    heading.textContent = index === 0 ? "Venstre oppskrift" : "Høgre oppskrift";

    const stepper = document.createElement("div");
    stepper.className = "comparison-stepper";
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className = "secondary";
    previous.textContent = "‹";
    const current = document.createElement("output");
    current.className = "comparison-current";
    const next = document.createElement("button");
    next.type = "button";
    next.className = "secondary";
    next.textContent = "›";
    stepper.append(previous, current, next);

    const searchWrap = document.createElement("div");
    searchWrap.className = "comparison-search";
    const search = document.createElement("input");
    search.type = "search";
    search.id = `comparisonSearch${index + 1}`;
    search.autocomplete = "off";
    search.placeholder = "Søk etter tittel, BIN, TSB eller stad";
    search.setAttribute(
      "aria-label",
      `Søk etter oppskrift til ${heading.textContent.toLocaleLowerCase("nn")}`,
    );
    search.setAttribute("role", "combobox");
    search.setAttribute("aria-expanded", "false");
    const hitList = document.createElement("ul");
    hitList.className = "comparison-hits";
    hitList.id = `comparisonHits${index + 1}`;
    hitList.setAttribute("role", "listbox");
    hitList.hidden = true;
    search.setAttribute("aria-controls", hitList.id);
    const status = document.createElement("p");
    status.className = "comparison-search-status muted";
    status.setAttribute("aria-live", "polite");
    searchWrap.append(search, hitList);

    const update = () => {
      const position = recordsByBin.indexOf(selected);
      current.textContent = recordSummary(selected);
      previous.disabled = position <= 0;
      next.disabled = position >= recordsByBin.length - 1;
      previous.setAttribute(
        "aria-label",
        previous.disabled
          ? "Ingen førre BIN"
          : `Førre BIN: ${recordsByBin[position - 1].bin}`,
      );
      next.setAttribute(
        "aria-label",
        next.disabled
          ? "Ingen neste BIN"
          : `Neste BIN: ${recordsByBin[position + 1].bin}`,
      );
      previous.title = previous.getAttribute("aria-label");
      next.title = next.getAttribute("aria-label");
    };
    const choose = (candidate) => {
      selected = candidate;
      search.value = "";
      renderHits();
      update();
      onChange();
    };
    const step = (offset) => {
      const candidate = recordsByBin[recordsByBin.indexOf(selected) + offset];
      if (candidate) choose(candidate);
    };
    previous.addEventListener("click", () => step(-1));
    next.addEventListener("click", () => step(1));

    function renderHits() {
      const query = normalizeSearch(search.value);
      hitList.replaceChildren();
      if (!query) {
        hitList.hidden = true;
        search.setAttribute("aria-expanded", "false");
        status.textContent =
          "Bruk ‹ › for nabo-BIN, eller søk for å hente ei anna oppskrift.";
        return;
      }
      const hits = recordsByBin.filter((candidate) =>
        [
          displayTitle(candidate),
          candidate.bin,
          candidate.id,
          candidate.originalTitle,
          candidate.place,
          ...(candidate.listAssertions ?? []).map(
            (assertion) => assertion.page_title,
          ),
        ].some((value) => normalizeSearch(value).includes(query)),
      );
      status.textContent = hits.length
        ? `${countWithNoun(hits.length, "treff", "treff")}${hits.length > 60 ? " · viser dei 60 første, skriv meir for å snevre inn" : ""}`
        : "Ingen treff. Prøv ein annan tittel eller eit BIN.";
      for (const candidate of hits.slice(0, 60)) {
        const item = document.createElement("li");
        item.setAttribute("role", "option");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = recordSummary(candidate);
        button.addEventListener("click", () => {
          choose(candidate);
          search.focus();
        });
        item.append(button);
        hitList.append(item);
      }
      hitList.hidden = !hits.length;
      search.setAttribute("aria-expanded", String(Boolean(hits.length)));
    }
    search.addEventListener("input", renderHits);
    search.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        hitList.querySelector("button")?.focus();
      } else if (event.key === "Enter") {
        event.preventDefault();
        hitList.querySelector("button")?.click();
      } else if (event.key === "Escape" && search.value) {
        event.preventDefault();
        event.stopPropagation();
        search.value = "";
        renderHits();
      } else if (event.key === "Escape") {
        event.preventDefault();
        comparisonDialog.close();
      }
    });
    hitList.addEventListener("keydown", (event) => {
      const buttons = [...hitList.querySelectorAll("button")];
      const position = buttons.indexOf(document.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        buttons[Math.min(position + 1, buttons.length - 1)]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        (position <= 0 ? search : buttons[position - 1]).focus();
      }
    });
    renderHits();
    update();
    panel.append(heading, stepper, searchWrap, status);
    return {
      panel,
      get record() {
        return selected;
      },
    };
  }

  function showVariantComparison(record) {
    comparisonDialog.replaceChildren();

    const dialogHeader = document.createElement("div");
    dialogHeader.className = "comparison-header";
    const heading = document.createElement("h2");
    heading.textContent = "Samanlikn oppskrifter";
    const closeIcon = document.createElement("button");
    closeIcon.className = "secondary comparison-icon-close";
    closeIcon.type = "button";
    closeIcon.setAttribute("aria-label", "Lukk samanlikning");
    closeIcon.textContent = "×";
    closeIcon.addEventListener("click", () => comparisonDialog.close());
    dialogHeader.append(heading, closeIcon);

    const intro = document.createElement("p");
    intro.className = "muted";
    intro.textContent =
      "Bla til nabo-BIN med ‹ ›, eller søk i heile arkivet. Kjeldetekstane vert viste uendra.";
    const controls = document.createElement("div");
    controls.className = "comparison-controls";
    const panes = document.createElement("div");
    panes.className = "comparison-panes";

    // On narrow screens the two panes become tabs instead of columns.
    const paneTabs = document.createElement("div");
    paneTabs.className = "comparison-pane-tabs";
    paneTabs.setAttribute("role", "tablist");
    paneTabs.setAttribute("aria-label", "Vel kva oppskrift som skal visast");
    let activePaneIndex = 0;
    const paneTabButtons = [0, 1].map((index) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "comparison-pane-tab";
      tab.setAttribute("role", "tab");
      tab.addEventListener("click", () => {
        activePaneIndex = index;
        applyActivePane();
      });
      paneTabs.append(tab);
      return tab;
    });
    function applyActivePane() {
      [...panes.children].forEach((pane, index) =>
        pane.classList.toggle(
          "comparison-pane-active",
          index === activePaneIndex,
        ),
      );
      selectors.forEach((selector, index) =>
        selector.panel.classList.toggle(
          "comparison-pane-active",
          index === activePaneIndex,
        ),
      );
      paneTabButtons.forEach((tab, index) =>
        tab.setAttribute("aria-selected", String(index === activePaneIndex)),
      );
    }

    const sameType = records.find(
      (candidate) => candidate.id === record.id && candidate.bin !== record.bin,
    );
    const neighbour =
      sameType ??
      recordsByBin[recordsByBin.indexOf(record) + 1] ??
      recordsByBin[0];
    let renderPanes = () => {};
    const selectors = [record, neighbour].map((initialRecord, index) =>
      makeComparisonPicker(index, initialRecord, () => renderPanes()),
    );
    for (const selector of selectors) controls.append(selector.panel);

    renderPanes = () => {
      panes.replaceChildren();
      selectors.forEach((selector, index) => {
        const candidate = selector.record;
        paneTabButtons[index].textContent =
          `${displayTitle(candidate).split("\n")[0]} · BIN ${candidate.bin}`;
        const article = document.createElement("article");
        article.className = "comparison-pane";
        const title = document.createElement("h3");
        title.textContent = displayTitle(candidate);
        const identifier = document.createElement("p");
        identifier.className = "muted";
        identifier.textContent = `TSB ${candidate.id.toUpperCase()} · BIN ${candidate.bin}`;
        article.append(title, identifier);
        if (candidate.intro) {
          const introText = document.createElement("p");
          introText.textContent = candidate.intro;
          article.append(introText);
        }
        for (const row of candidate.rows) {
          const verse = document.createElement("div");
          verse.className = "comparison-verse";
          const number = document.createElement("span");
          number.className = "muted";
          number.textContent = row.num;
          const text = document.createElement("pre");
          text.textContent = displayStanzaText(row);
          verse.append(number, text);
          article.append(verse);
        }
        const citation = document.createElement("details");
        const citationSummary = document.createElement("summary");
        citationSummary.textContent = "Kjelde og fullstendige merknader";
        const citationText = document.createElement("p");
        citationText.textContent = `${candidate.signature || "Signatur ikkje oppgjeven"}\n${(candidate.note ?? "").trim() || "Ingen ekstra merknad oppgjeven"}`;
        citation.append(citationSummary, citationText);
        article.append(citation);
        panes.append(article);
      });
      applyActivePane();
    };
    renderPanes();
    comparisonDialog.append(dialogHeader, intro, controls, paneTabs, panes);
    comparisonDialog.showModal();
  }

  function samlaTypeCode(record) {
    const match = /^([a-f])(\d+)([a-z]?)$/i.exec(record.id ?? "");
    if (!match) return null;
    return `TSB ${match[1].toUpperCase()} ${Number(match[2])}${match[3].toUpperCase()}`;
  }

  function samlaTypeSearchUrl(typeCode) {
    const query = encodeURIComponent(`NORM_RefCode:"${typeCode}"`);
    return `https://samla.no/viewer/term/-/${query}/1/-/-/`;
  }

  window.openRecord = (record) => {
    const detail = document.getElementById("detail");
    detail.replaceChildren();

    const backButton = document.createElement("button");
    backButton.type = "button";
    backButton.className = "secondary back";
    backButton.textContent = "← Til søket";
    backButton.addEventListener("click", () => window.show("home"));

    const identifier = document.createElement("div");
    identifier.className = "eyebrow";
    identifier.textContent = `TSB ${record.id.toUpperCase()} / BIN ${record.bin}`;

    const title = document.createElement("h1");
    title.textContent = displayTitle(record);

    const tabs = document.createElement("div");
    tabs.className = "tabs";

    const grid = document.createElement("div");
    grid.className = "detailgrid";
    const reading = document.createElement("article");
    reading.className = "panel reading";
    const readingTitle = document.createElement("h2");
    readingTitle.className = "reading-title";
    readingTitle.textContent = displayTitle(record);
    reading.append(readingTitle);
    if (record.intro) {
      const introduction = document.createElement("p");
      introduction.textContent = record.intro;
      reading.append(introduction);
    }
    for (const row of record.rows ?? []) {
      const verse = document.createElement("div");
      verse.className = "verse";
      const number = document.createElement("span");
      number.className = "num";
      number.textContent = row.num ?? "";
      const lines = document.createElement("div");
      lines.className = "lines";
      lines.textContent = row.text ?? "";
      verse.append(number, lines);
      reading.append(verse);
    }
    const side = document.createElement("aside");
    grid.append(reading, side);
    detail.append(backButton, identifier, title, tabs, grid);
    window.show("detail");
  };

  const originalRecordOpen = window.openRecord;
  if (typeof originalRecordOpen === "function") {
    window.openRecord = (record) => {
      audioCatalog?.pauseAll();
      activeRecord = record;
      if (currentPane !== "detail") detailReturnState = captureViewState();
      originalRecordOpen(record);
      const detail = document.getElementById("detail");
      const backButton = detail.querySelector(".back");
      if (backButton) {
        backButton.textContent = "← Til førre vising";
        backButton.onclick = () => {
          const previousView = detailReturnState;
          detailReturnState = null;
          restoreViewState(previousView);
        };
      }
      const tabs = detail.querySelector(".tabs");
      const reading = detail.querySelector(".reading");
      const side = detail.querySelector(".detailgrid > aside");
      if (!tabs || !reading || !side) return;
      detail.scrollTop = 0;
      reading.scrollTop = 0;
      [...reading.querySelectorAll(".verse")].forEach((verse, index) => {
        const row = record.rows[index];
        const lines = verse.querySelector(".lines");
        if (!row || !lines) return;
        verse.classList.remove("note");
        lines.textContent = displayStanzaText(row);
      });
      const versionStatus = detail.querySelector("p.muted");
      versionStatus?.remove();
      const detailTitle = detail.querySelector("h1");
      if (detailTitle) {
        detailTitle.tabIndex = -1;
        detailTitle.textContent = displayTitle(record);
        const rawTitle = sourceTitle(record);
        if (
          rawTitle &&
          rawTitle.replace(/\s+/g, " ").trim() !==
            displayTitle(record).replace(/\s+/g, " ").trim()
        ) {
          const rawTitleNote = document.createElement("p");
          rawTitleNote.className = "muted title-source-note";
          rawTitleNote.textContent = `Tittel slik han står i kjelda: ${rawTitle}`;
          detailTitle.after(rawTitleNote);
        }
        const sourceListTitle = listedTitle(record);
        let titleSourceText = null;
        if (!hasText(record.title) && sourceListTitle) {
          titleSourceText =
            `Vist tittel frå kjelderegister: ${sourceListTitle}. ` +
            "Oppskrifta har ikkje ei utfylt tittel i H2-feltet.";
        } else if (!hasText(record.title) && hasText(record.originalTitle)) {
          titleSourceText =
            "Arkivet har ingen tittel for denne oppskrifta; den viste tittelen er originaltittelen i oppskrifta.";
        } else if (!rawTitle) {
          titleSourceText = "Arkivet har ingen tittel for denne oppskrifta.";
        }
        if (titleSourceText) {
          const titleSource = document.createElement("p");
          titleSource.className = "muted title-source-note";
          titleSource.textContent = titleSourceText;
          detailTitle.after(titleSource);
        }
      }
      const sourceActions = [...tabs.querySelectorAll("button")].slice(1);
      tabs.replaceChildren();

      const compareButton = document.createElement("button");
      compareButton.className = "secondary";
      compareButton.type = "button";
      compareButton.textContent = "Samanlikn oppskrifter";
      compareButton.addEventListener("click", () =>
        showVariantComparison(record),
      );
      tabs.append(compareButton);

      const navigation = document.createElement("nav");
      navigation.className = "record-navigation";
      navigation.setAttribute("aria-label", "Førre og neste oppskrift");
      const navigationButtons = document.createElement("div");
      navigationButtons.className = "record-navigation-buttons";
      const navigationHint = document.createElement("p");
      navigationHint.className = "record-navigation-hint";
      navigationHint.textContent =
        "Same TSB først, deretter næraste TSB-type i registeret.";
      const targets = recordNavigationTargets(record);
      updateReadingFullscreenNav(targets);
      for (const [direction, target] of [
        ["previous", targets.previous],
        ["next", targets.next],
      ]) {
        const button = document.createElement("button");
        button.className = "secondary";
        button.type = "button";
        button.disabled = !target;
        const previous = direction === "previous";
        button.textContent = target
          ? `${previous ? "← Førre" : "Neste →"} · BIN ${target.bin}`
          : previous
            ? "← Førre"
            : "Neste →";
        const actionLabel = previous ? "Førre" : "Neste";
        const targetLabel = target
          ? `${actionLabel} oppskrift: ${recordSummary(target)}`
          : `Ingen ${actionLabel.toLocaleLowerCase("nn")} oppskrift i registeret`;
        button.setAttribute("aria-label", targetLabel);
        button.title = targetLabel;
        if (target) {
          button.addEventListener("click", () => {
            window.openRecord(target);
            document.querySelector("#detail > h1")?.focus();
          });
        }
        navigationButtons.append(button);
      }
      navigation.append(navigationButtons, navigationHint);
      tabs.before(navigation);

      const printButton = document.createElement("button");
      printButton.className = "secondary print-record";
      printButton.type = "button";
      printButton.textContent = "Skriv ut / lag PDF";
      printButton.addEventListener("click", () => window.print());
      tabs.append(printButton);

      const fullscreenButton = document.createElement("button");
      fullscreenButton.className = "secondary";
      fullscreenButton.type = "button";
      fullscreenButton.dataset.readingFullscreen = "true";
      fullscreenButton.textContent = "Fullskjerm-lesing";
      fullscreenButton.setAttribute("aria-pressed", "false");
      fullscreenButton.addEventListener("click", () =>
        setReadingFullscreen(true),
      );
      tabs.append(fullscreenButton);

      if (record.place) {
        const mapButton = document.createElement("button");
        mapButton.className = "secondary";
        mapButton.type = "button";
        mapButton.textContent = "Stad på kart";
        mapButton.addEventListener("click", () => {
          openGeography(record);
        });
        tabs.append(mapButton);
      }

      const classicButton = document.createElement("button");
      classicButton.className = "secondary";
      classicButton.type = "button";
      classicButton.textContent = "Klassisk originalvising";
      classicButton.setAttribute("aria-pressed", "false");
      let modernReading = null;
      classicButton.addEventListener("click", () => {
        if (modernReading) {
          reading.replaceChildren(...modernReading);
          modernReading = null;
          classicButton.textContent = "Klassisk originalvising";
          classicButton.setAttribute("aria-pressed", "false");
        } else {
          modernReading = [...reading.childNodes];
          showClassicSource(record, reading, () => classicButton.click());
          classicButton.textContent = "Moderne visning";
          classicButton.setAttribute("aria-pressed", "true");
        }
        reading.scrollTop = 0;
      });
      tabs.append(classicButton);

      side.replaceChildren();
      const sourceDetails = document.createElement("details");
      sourceDetails.className = "record-information";
      const sourceSummary = document.createElement("summary");
      sourceSummary.textContent = "Kjeldeinformasjon";
      const definitionList = document.createElement("dl");
      definitionList.className = "meta";
      for (const [label, value] of [
        ["BIN", record.bin],
        ["TSB", record.id],
        ["Datering", record.date],
        ["Innsamlar", record.collector],
        ["Kjeldeperson", record.person],
        ["Stad oppgjeven i arkivet", record.place],
        ["Signatur", record.signature],
        ["Oppgjeven originaltittel", record.originalTitle],
      ]) {
        if (!value) continue;
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = value;
        definitionList.append(term, description);
      }
      const recordAreaMatch = recordArea(record);
      if (recordAreaMatch) {
        const term = document.createElement("dt");
        term.textContent = "Automatisk kartkopling";
        const description = document.createElement("dd");
        description.textContent =
          `${recordAreaMatch.label} (${areaLevelNames[recordAreaMatch.level]})` +
          (recordAreaUncertain(record)
            ? " · plassert på usikkert kjeldegrunnlag – ver særleg varsam med den geografiske koplinga utan nærare undersøking"
            : " · automatisk, ikkje fagleg kontrollert");
        definitionList.append(term, description);
      }
      const copy = document.createElement("button");
      copy.className = "secondary";
      copy.type = "button";
      copy.textContent = "Kopier kjeldereferanse";
      copy.addEventListener("click", async () => {
        const text = `Balladearkivet 1997 · BIN ${record.bin} · TSB ${record.id} · ${record.signature}\n${record.notepath}`;
        try {
          await navigator.clipboard.writeText(text);
          copy.textContent = "Kopiert";
        } catch (error) {
          console.error(error);
          window.prompt("Kopier referansen:", text);
        }
      });
      sourceDetails.append(sourceSummary, definitionList, copy);

      const typeCode = samlaTypeCode(record);
      if (typeCode) {
        const samlaDetails = document.createElement("details");
        samlaDetails.className = "record-information";
        const samlaSummary = document.createElement("summary");
        samlaSummary.textContent = "SAMLA: materiale med same TSB-kode";
        const samlaLink = document.createElement("a");
        samlaLink.href = samlaTypeSearchUrl(typeCode);
        samlaLink.target = "_blank";
        samlaLink.rel = "noopener noreferrer";
        samlaLink.textContent = `Opne SAMLA-søket på ${typeCode}`;
        const samlaCaveatText =
          "Søket viser materiale registrert med same balladetype. Det stadfestar ikkje at eit dokument inneheld denne oppskrifta.";
        const samlaLine = document.createElement("p");
        samlaLine.append(samlaLink, " ");
        if (typeof window.createCaveat === "function") {
          samlaLine.append(window.createCaveat(samlaCaveatText, "Om SAMLA-søket"));
        } else {
          samlaLine.append(samlaCaveatText);
        }
        samlaDetails.append(samlaSummary, samlaLine);
        side.append(sourceDetails, samlaDetails);
      } else {
        side.append(sourceDetails);
      }
      const audioDetails = audioCatalog?.createTypeSection(record.id);
      if (audioDetails) side.append(audioDetails);

      const noteDetails = document.createElement("details");
      noteDetails.className = "record-information";
      const noteSummary = document.createElement("summary");
      noteSummary.textContent = "Fullstendige ekstra opplysningar";
      const noteText = document.createElement("div");
      noteText.className = "noteText";
      noteText.textContent =
        (record.note ?? "").trim() || "Ingen ekstra opplysningar oppgjevne.";
      noteDetails.append(noteSummary, noteText);

      const fileDetails = document.createElement("details");
      const fileSummary = document.createElement("summary");
      fileSummary.textContent = "Originalfiler";
      const fileNames = document.createElement("p");
      fileNames.textContent = `${record.path}\n${record.notepath}`;
      fileDetails.append(fileSummary, fileNames);
      const additionalActions = document.createElement("details");
      additionalActions.className = "additional-actions";
      const actionsSummary = document.createElement("summary");
      actionsSummary.textContent = "Fleire handlingar";
      additionalActions.append(actionsSummary);
      for (const action of sourceActions.slice(0, 3)) {
        additionalActions.append(action);
      }
      additionalActions.append(fileDetails);
      side.append(noteDetails, additionalActions);
    };
  }

  function showClassicSource(record, reading, returnToModern) {
    reading.replaceChildren();
    const toolbar = document.createElement("div");
    toolbar.className = "classic-toolbar";
    const heading = document.createElement("h2");
    heading.textContent = "Klassisk originalvising";
    const modernButton = document.createElement("button");
    modernButton.type = "button";
    modernButton.className = "primary";
    modernButton.textContent = "← Tilbake til moderne visning";
    modernButton.addEventListener("click", returnToModern);
    toolbar.append(heading, modernButton);
    const note = document.createElement("p");
    note.className = "privacy-note";
    note.textContent =
      "Dette er ei isolert vising av original-HTML-en for denne oppskrifta. Ho vert opna direkte frå kjeldemappa; skript og skjemainnsending er sperra.";
    const fileSelect = document.createElement("select");
    fileSelect.setAttribute("aria-label", "Vel originalfil");
    const mainOption = new Option(record.path, "main");
    const noteOption = new Option(record.notepath, "note");
    fileSelect.add(mainOption);
    fileSelect.add(noteOption);
    const frame = document.createElement("iframe");
    frame.className = "classic-frame";
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.title = `Isolert klassisk originalvising for BIN ${record.bin}`;

    const renderFrame = () => {
      const sourcePath =
        fileSelect.value === "note" ? record.notepath : record.path;
      const relativePath = sourcePath
        .split("/")
        .slice(1)
        .map((part) => encodeURIComponent(part))
        .join("/");
      frame.src = new URL(
        relativePath,
        new URL("data/source/balladearkivet/", document.baseURI),
      ).href;
    };
    fileSelect.addEventListener("change", renderFrame);
    renderFrame();
    reading.append(toolbar, note, fileSelect, frame);
  }

  // Public site: no editorial login, and feedback is sent as an e-mail draft
  // from the reader's own mail program; nothing is stored by the site.
  document.getElementById("loginBtn")?.remove();
  const feedbackDialog = document.createElement("dialog");
  feedbackDialog.className = "comparison-dialog feedback-dialog";
  document.body.append(feedbackDialog);
  document.getElementById("feedbackBtn").onclick = () => {
    const record = currentPane === "detail" ? activeRecord : null;
    feedbackDialog.replaceChildren();
    const header = document.createElement("div");
    header.className = "comparison-header";
    const heading = document.createElement("h2");
    heading.textContent = "Meld feil eller manglar";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "secondary comparison-icon-close";
    close.setAttribute("aria-label", "Lukk");
    close.textContent = "×";
    close.addEventListener("click", () => feedbackDialog.close());
    header.append(heading, close);
    const scope = document.createElement("p");
    scope.className = "muted";
    scope.textContent = record
      ? `Gjeld «${displayTitle(record).replace(/\n/g, " / ")}» · BIN ${record.bin} · TSB ${record.id.toUpperCase()}`
      : "Generell melding om Balladearkivet";
    const label = document.createElement("label");
    label.htmlFor = "feedbackText";
    label.textContent = "Kva har du funne?";
    const text = document.createElement("textarea");
    text.id = "feedbackText";
    text.rows = 6;
    text.placeholder =
      "Skildr feilen, kva som manglar, eller kjelda for ei retting.";
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent =
      "Meldinga vert opna som ein e-post til post@lurenstudio.no i e-postprogrammet ditt. Retting skjer berre etter fagleg vurdering.";
    const send = document.createElement("button");
    send.type = "button";
    send.className = "primary";
    send.textContent = "Skriv e-post";
    send.addEventListener("click", () => {
      const subject = record
        ? `Balladearkivet: BIN ${record.bin} (${record.id.toUpperCase()})`
        : "Balladearkivet: melding";
      const body = `${scope.textContent}\n\n${text.value}`;
      window.location.href = `mailto:post@lurenstudio.no?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      feedbackDialog.close();
    });
    const form = document.createElement("div");
    form.className = "feedback-form";
    form.append(label, text, note, send);
    feedbackDialog.append(header, scope, form);
    feedbackDialog.showModal();
    text.focus();
  };

  // Chrome may swallow Escape in focused text fields inside modal dialogs.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const openDialogs = [...document.querySelectorAll("dialog[open]")];
    const topDialog = openDialogs.at(-1);
    if (!topDialog) {
      if (document.body.classList.contains("reading-fullscreen")) {
        event.preventDefault();
        setReadingFullscreen(false);
      }
      return;
    }
    const field = event.target;
    if (
      field instanceof HTMLInputElement &&
      field.type === "search" &&
      field.value
    ) {
      return;
    }
    event.preventDefault();
    topDialog.close();
  });

  window.render();
  document.body.classList.remove("archive-loading");
  document.getElementById("archiveLoading")?.remove();
  ensureMap();
})();
