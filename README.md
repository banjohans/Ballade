# Balladearkivet

**Prosjektspesifikasjon for GitHub Copilot · v0.1 · 29. november 2026**

Status: digital rekonstruksjon under utvikling. Heile det bevarte kjeldearkivet er indeksert for lokal browsing; geografisk kvalitetssikring, redaksjonelt system og produksjonsdatabase står att. Dette dokumentet er autoritativt for krav, men ikkje ei kjelde til balladetekstane. Originalarkivet har alltid prioritet.

## 1. Mål og mandat

Vidarefør det historiske Balladearkivet frå 1997 som eit moderne, ope tilgjengeleg, søkbart og redaksjonelt forvalta digitalarkiv, når publiseringsrettane er avklarte. Moderniser grensesnitt og infrastruktur, ikkje språket eller innhaldet i kjeldene. Gjer søk etter songar, samlar, tekst, omkvede, historiske ordformer og geografi mogleg. Klargjer datamodellen for seinare kopling til dokumenterte melodiar, lydopptak og faksimilar. Brukargrupper: kvedarar, musikarar, forskarar, lærarar, studentar og allmenta.

### Ufråvikelege krav

1. Alle originalfiler, også lister, bilete, prosjektinformasjon og tilsynelatande overflødige filer, skal bevarast byte for byte. Ingen språkleg modernisering, automatisk retting, omskriving, omsetjing, fjerning av gjentakingar eller stilletiande samanslåing.
2. Bevar opphavleg staving, teikn, store/små bokstavar, forkortingar, versnummer (også manglande eller gjentekne), line- og strofeskilje, omkvede, fotnotar, merknader, kjelder, titlar og uvisse. Visuell modernisering er tillaten; tekstlege endringar er ikkje det same som visuell modernisering.
3. All normalisering, geokoding, alias, personkopling, semantisk tolking og anna ny kunnskap skal vere separate, sporbare, avleidde data. Søkefelt får aldri skrive tilbake til kjeldetekst.
4. Ei fagleg retting er ein ny redaksjonell versjon, aldri overskriving av original eller tidlegare versjon. Brukar kan alltid sjå importert tekst og samanlikne versjonar. Kjeldekorreksjonar krev dokumentasjon og særskild godkjenning.
5. Kjeldereferansar og kreditering skal vere synlege, kopierbare og knytte til kvar oppskrift og kvar versjon. Ukjend informasjon skal merkjast ukjend, ikkje fyllast inn av KI.
6. Nettstaden skal tydeleg opplyse om at han er under utvikling, og gjere det enkelt å melde feil eller manglar på kvar side. Ikkje publiser før rettar, kreditering, dataintegritet og drift er gjennomgått.

## 2. Kva det leverte arkivet faktisk inneheld

Grunnlag: `balladearkivet.zip`, SHA-256 `f923103c26be11e61b12f99ba13a078af6d89fee162e48a4068fd02e627dc7e9`. ZIP-CRC vart kontrollert utan feil. 9 107 ZIP-oppføringar, av dei 16 mapper og 9 091 filer; totalt 35 034 354 ukomprimerte byte. 9 081 HTML-filer, 7 JPEG-filer, 2 GIF-filer og ei fil utan filending (`lister/0`). Dette er ikkje ei fagleg stadfesting av at alle norske balladar er med.

| Del | Funn |
|---|---:|
| `tekster_html/` ordinære oppskrifter | 3 714 |
| `tekster_html/` `_fnote.html` | 3 714 |
| Unike BIN-strengar i oppskriftene | 3 714 |
| Unike TSB-kodar i oppskriftene | 239 (inkludert `d061b`) |
| A – Naturmytiske balladar | 1 051 |
| B – Legendeviser | 161 |
| C – Historiske balladar | 68 |
| D – Riddarballadar | 1 087 |
| E – Kjempe- og trollballadar | 790 |
| F – Skjemteballadar | 557 |
| Råverdiar i ikkje-tomme STAD-element (trimma berre for denne statistikken) | 587 |
| `lister/alfa_titler/` | 332 filer |
| `lister/tema_titler/` | 407 filer |
| `lister/tsbalfa_titler/` | 634 filer |
| `lister/tsb_titler/` | 273 filer |

Filkart:

```text
balladearkivet/
  arkiv.html
  om_ballpro/balpro.html
  ballader_om_ball_eng/om_ballader_eng.html + illustrasjonar
  bilder/dp_vign_top.gif
  lister/
    0, alfatitler.html, h_arkiv.html, tsbtitler.html, ...
    alfa_titler/        # alfabetisk oppslagsregister
    tema_titler/        # emnehierarki og emnetreff
    tsbalfa_titler/     # titlar innan kategori
    tsb_titler/         # variantlister (variantar_* og varianter_*)
  tekster_html/{a,b,c,d,e,f}/
    a004_001.html
    a004_001_fnote.html
    ...
```

Alle 3 714 oppskriftene har eit _fnote-par. I denne leveransen er innhaldet før første `</TABLE>` byte-ekvivalent etter UTF-8-dekoding for alle para. Notefila legg til «Ekstra opplysninger» etter tabellen. Difor skal paret representerast som éi oppskrift med to bevarte kjeldefiler, ikkje som to balladar. Verifiser dette ved kvar framtidig import; dersom dei skil seg, bevar begge og flagg avviket.

Alle primærfilene har TSB og BIN i TITLE; BIN er unike i denne leveransen, med numerisk spenn 1–3727, ikkje samanhengande. Identifikator skal lagrast som tekst med leiande nullar. `d061b_002.html` viser kvifor regex ikkje må krevje berre bokstav + tre siffer. TSB i filnamn og TITLE samsvarar i alle 3 714 primærfiler. Alle desse er funne via minst éi lenkje frå ei liste. Variantnummer i ei visningsliste er ikkje permanent ID. Filnamn og TSB er historisk klassifikasjon, ikkje ny identitet.

### Observerte kvalitetsutfordringar

- 9 080 tekst-/HTML-filer kan dekodast strengt som UTF-8; to (`om_ballpro/balpro.html`, `ballader_om_ball_eng/om_ballader_eng.html`) kan ikkje det og kan dekodast med Windows-1252. Sistnemnde er ein kandidat, ikkje endeleg fastslått opphavleg teiknkoding. Registrer dekodingsval og manuell kontroll. Aldri `errors=replace` eller skjult mojibake-reparasjon.
- HTML 3.2 og eldre, ofte uavslutta element og ugyldig nesting. Sjå `d/d061b_002.html` med ufullstendig NAMN-markering. Eit vanleg DOM-tre kan miste tekst dersom det berre les ut valde element.
- Element: DATO, SAMLAR, KJELDE, STAD, NAMN, REFRENG, SIGNATUR, OTITTEL, SUP; også avvikande namn som REFENG, NAMNM, NANM, NAVN. Registrer ukjende element; bevar tekst og råkontekst. Ikkje standardiser kjelda.
- 32 primærfiler har tom H2 etter enkel råtekstkontroll; 11 tomme DATO; 2 manglande/tomme SAMLAR; 18 manglande/tomme KJELDE; 9 tomme STAD. I tillegg finst uttrykkeleg ukjende verdiar: `uten lokalitet` (176) og `uten lokalisering` (119). Tala er strukturkontroll, ikkje ei vurdering av faktisk kunnskapsnivå.
- 11 notefiler manglar ein ikkje-tom eksplisitt SIGNATUR-verdi etter sluttnoteankeret; det kan framleis finnast kjeldeopplysningar i fritekst. Les og vis alt, ikkje berre merkte felt.
- TSB-listekatalogen har 236 distinkte kodar frå filnamna. Seks kodar med tekst men utan slik variantliste: `a023`, `c013`, `d046`, `d414`, `e049`, `e133`; tre listekodar utan tilsvarande primærfilkode: `f020`, `f033`, `f046`. Det er ikkje grunnlag for automatisk å omklassifisere. Importer både relasjonane i listene og kodane i oppskriftene som eigne påstandar; flagg for fagleg gjennomgang.
- Gamle lenkjer til Perl-søk, CSS, historiske absolutte nettstiar og mangelfull HTML finst. Bevar dei rått, kartlegg dei; ikkje køyr gammal kode. Lokale lenkjer må validerast med skilje mellom reelle manglar, gamal URL og parserartefaktar.
- Ingen lydfiler, notefiler eller sjølvstendig relasjonell database i leveransen. Det finst ein illustrert artikkel, som må bevarast. Ein kan ikkje konkludere at dette er nyaste eller komplette samla forskingsmateriale.

### Arkivets eigen skildring og kreditering

`arkiv.html` har tittelen «Balladearkivet 1997». `om_ballpro/balpro.html` er oppdatert 9/3-2000 av Christian-Emil Ore. Sida opplyser at tekstbasen ikkje er komplett, at korrektur mot originaldokument er mangelfull, at enkelte typologiseringar er tvilsame og at søk på songar og geografi og kopling av tekst/melodi var framtidige mål. Bevar informasjonssida i heilskap. Ho oppgjev:

- Fagleg ansvarleg: Professor Birgit Hertzberg Johnsen, Institutt for kulturstudier, UiO og Velle Espeland, Norsk visearkiv.
- IT-dokumentasjonsansvar: Christian-Emil Ore.
- TSB-referanse: *The Types of the Scandinavian Medieval Ballads*, Ed. by Bengt R. Jonsson, Svale Solheim and Eva Danielson. Oslo 1978.

Dette er attgjeving av historisk kreditering, ikkje ei påstand om noverande ansvar, eigarskap eller lisens. Bevar også alle artikkel-, bilet- og oppskriftsspesifikke krediteringar. Få endeleg godkjenning frå relevant arkiv-/rettshavar før offentleg publisering. Tilgang til ZIP er ikkje dokumentert publiseringsløyve. Ikkje set ein open datalisens eller lisensier originalmaterialet på vegner av eigar. Avklar også logoar, bilete, personopplysningar, eventuell database-/utgåverett og vilkår for nye bidrag. Bruk eigne kode- og datalisensar. Start med privat repo; originaldata utanfor Git, med separat tilgangskontrollert lagring. Ikkje legg ZIP, persondata, passord eller databasedump i offentleg repo.

## 3. Teknisk arkitektur (forslag, ikkje låst av oppdragsgjevar)

Vel ein modulær monolitt framfor mikrotenester. Datamengda er moderat. Start med Django (Python) + PostgreSQL/PostGIS, serverrendrerte Django-templates med HTMX der dynamikk er nyttig, TypeScript for interaktive komponentar, Tailwind CSS eller ein eigen komponentstil, MapLibre GL JS for kart. Django gir autentisering, migrasjonar, administrasjon, CSRF-vern, sessions og testverktøy. Det offentlege designet og det faglege redigeringsgrensesnittet skal vere eigne templates, ikkje berre standard Django admin. Bruk PostgreSQL `pg_trgm`, fulltekstsøk og eventuelt `pgvector` etter evaluering. Bruk Python-importmodul og RapidFuzz for omrangering. Ikkje bruk både Django og Next.js i MVP utan behov. Versjonar av rammeverk, utvidingar og avhengnader skal veljast og låsast når prosjektet vert starta; bruk støtta versjonar, dokumenter valet. Ingen eksterne AI-tenester er nødvendige i MVP.

```mermaid
flowchart TD
  ZIP[Uendra ZIP og originalfiler] --> RAW[Privat uforanderleg kjeldelager og SHA-256-manifest]
  RAW --> IMP[Deterministisk import og validering]
  IMP --> BASE[Importert oppskrift og kjeldeproveniens]
  BASE --> DB[(PostgreSQL)]
  ED[Invitert redaktør] --> DRAFT[Utkast med grunngjeving og kjelde]
  DRAFT --> REVIEW[Fagleg godkjenning]
  REVIEW --> REV[Ny uforanderleg versjon]
  REV --> DB
  DB --> IDX[Avleidde søkjeindeksar]
  DB --> GEO[Stadregister og geografisk indeks]
  IDX --> WEB[Offentleg arkiv]
  GEO --> WEB
  DB --> WEB
  WEB --> REPORT[Feil- og mangelsmelding]
  REPORT --> DRAFT
  RAW -->|Autorisert kjeldevising| WEB
```

Rådata skal ikkje vere generelt skrivbare for applikasjonsbrukaren. Import- og backupkontoar har separate rettar. Råfiler skal lagrast innhaldsadressert, privat og versjonert (lokalt ved utvikling; objektlager med immutable policy ved drift). Original ZIP vert lagra saman med manifest. Trygg vising av original HTML: tekstvising eller sanitert render utan aktivt innhald, aldri usanitert HTML på applikasjonsorigin. Råfil kan eventuelt lastast ned som attachment frå godkjend endepunkt dersom rettane tillèt det.

## 4. Datamodell

Bruk stabile UUID-ar internt; unike kombinasjonar av arkiv-ID og BIN for oppskrifter. Offentlege URL-ar med BIN, ikkje redigerbare titlar som identitet. Kjelde-ID og gamle URL-ar er permanente alias. Dersom nytt kjeldesett har same BIN, bruk ny namespace, ikkje overskriv.

| Tabell / modell | Viktige felt og relasjonar |
|---|---|
| `source_collection` | id, originalt namn, utgåve, proveniens, rettsstatus, historiske krediteringar |
| `source_asset` | collection_id, original_path (case-sensitive), size, sha256, encoding, encoding_status, object_key, content_type; immutable |
| `import_run` | archive_sha256, parser_version, tidspunkt, status, manifest, rapport, konfigurasjon; immutable når avslutta |
| `ballad_type` | id, raw_tsb_code, display_code (avleidd), gruppe, fagleg status; stabil intern ID |
| `type_assertion` | variant/type, kjeldeasset og locator, historisk/ny påstand, uvisse, ev. versjon |
| `variant` | id, collection_id, bin_raw, filename_id, baseline_version_id, current_published_version_id, created_at |
| `variant_version` | id, variant_id, parent_id, revision_no, original/edited, payload (strukturert JSON eller relasjonelle blokker), hash, editor_id, actor_display_snapshot, UTC-tid, reason, evidence, origin/import_run; immutable |
| `version_workflow_event` | version_id, action (submit/approve/reject/publish), actor_id, UTC-tid, reason; append-only |
| `source_locator` | asset_id, byte-/teiknintervall med definert koordinatsystem, original fragment, parser rule, field_path, issue status; sporbar for kvar importert blokk/felt |
| `citation` | version_id, signatur_raw, originaltittel_raw, full kjeldemerknad_raw, locator, external_ref (om dokumentert), rettsstatus; immutable som del av versjon |
| `title_assertion` | title_raw, type/variant, locator, kind (oppskriftstittel/originaltittel/listetittel), status |
| `theme` / `theme_assertion` | hierarki, råetikett, relasjon frå gamle lister, locator; eigne nye kategoriar tydeleg merkte |
| `person` / `person_assertion` | stabil person-ID, namn_raw, rolle (samlar/kjeldeperson/tekstkarakter), variantversion, evidence, status; ikkje slå saman namnelikskap automatisk |
| `place` / `place_assertion` | raw stadtekst, tolka stad-ID, rolle/ukjend, historisk region, noverande administrativ ID, geometry, presisjonsnivå, status, gazetteer/source, reviewer; fleire per variant ved behov |
| `search_document` | version_id, index_version, feltspesifikke avleidde søkjeformer, tsvector/trigrams, evt. embedding, vers/line-ankring |
| `feedback_report` | variant_id, version_id, valfri line/felt, kategori, melding, kontakt (privat, valfri), status, submitted_at, assigned_to |
| `media_asset` / `media_link` (seinare) | format, kjelde, rettar, variant/type/songsituasjon, dokumentert lenkje og confidence |
| `audit_event` | actor_id, action, target, timestamp, metadata, request_id; append-only; inga passord/token/logging av privat rapporttekst |

Versjonspayload skal halde original rekkjefølgje og alle tekstblokker: tittel (med linebrot), full oppskriftsintroduksjon, rå DATO/SAMLAR/KJELDE/STAD, strofer med rå nummer eller null, liner med inline-segment (tekst, namn, omkvede, sup, u, ukjend markering), noteankre og fotnotar, full «Ekstra opplysninger» med signatur, originaltittel, kjeldemerknader og uklassifiserte blokker. Bevar rå tekstfragment i tillegg til dekoda visingsrepresentasjon. Ikkje klipp vekk tekst fordi felt er tomme. Uvisse i manuskript eller kjelde skal stå urørt. Bruk separate metadatafelt for status og redaksjonell kommentar.

Kvar versjon skal ha komplett snapshot, ikkje berre diff. Reversering opprettar ei ny versjon med referanse til den eldre. Publiseringspeikaren vert flytta i éin transaksjon etter godkjenning; historiske snapshots får ikkje UPDATE/DELETE av applikasjonsrolla. Bruk FK, constraints, database-rolle og trigger for immutabilitet; ikkje stol berre på UI. Audit bør også sendast til separat sikra logg. Dokumenter retting av systemfeil gjennom ny migrasjon, ikkje omskriving av historikk.

## 5. Import og bevaringsstrategi — første utviklingsprioritet

1. Kontroller ZIP-checksum, filnamn, path traversal, symlinks, dublette oppføringar, filstorleik og ZIP-CRC før ekstraksjon. Aldri køyr skript frå arkivet. Arkiver alle råbyte og manifest med SHA-256 per fil. Den medfølgjande `source-manifest.csv` er ei innleiande referanse.

   Read-only kontroll: `python3 tools/inspect_archive.py balladearkivet.zip source-manifest.csv --expected-archive-sha256 f923103c26be11e61b12f99ba13a078af6d89fee162e48a4068fd02e627dc7e9`. Verktøyet ekstraherer ikkje eller skriv til kjeldearkivet.
2. Klassifiser filer frå faktisk sti/innhald. Primærregex: `tekster_html/[a-f]/[a-f][0-9]+[a-z]?_[0-9]+\.html`; verifiser også alle restfiler. Fnote-par identifiserast med filsti og BIN. Hald gamle lenkjer som alias. Ikkje hopp over ukjende filer.
3. Dekod deterministisk, strengt. UTF-8 der gyldig, eksplisitt manuelt godkjend fallback for dei to informasjonssidene. Bevar byte, encoding og offsetmapping; aldri stille reparasjon.
4. Lag ein tolerant tokenizer som beheld rå tekstspenn og rekkjefølgje, og separat DOM-parser til semantisk tolking. Gamal HTML kan ha fritekst inne i ugyldige tabellar som ein HTML5-parser flyttar. Bruk struktur, råoffset og samanlikning; ikkje bruk berre `get_text()` eller regex som einaste sanningskjelde. Bevar ukjende og tvitydige blokker, flagg dei; vis ikkje dei som rettingar. HTML-entities skal dekodast for vising med rå form bevart; <BR> vert linebrot, aldri blankspace. Skil HTML-layout frå faktisk tekst; definer dette i dokumenterte fixtures. Ikkje normaliser Unicode i originalrepresentasjonen.
5. Opprett eitt importert snapshot per BIN, med to kjeldeassetar og alle felt. Samle liste- og temarelasjonar, alternative titlar og avvik utan å velje vitskapleg sanning. Ved same input og parserkonfig skal output-hashar bli identiske. Import på nytt er idempotent og må ikkje slette redigerte versjonar. Ny parsarversjon gir ein ny importkandidat for fagleg godkjenning, ikkje stille erstatning.
6. Lag valideringsrapport: alle assetar bevart, alle par og BIN, tapte/ukjende tekstspenn, avvik, lenkjer, kjeldeverdiar og tomme felt. Bruk taplaus rådekning og feltvis samanlikning mot dei faktiske filene, inkludert alle note-/tilleggstekstar. Lag eige verktøy for samanlikning av rå/vising. Fagperson må kontrollere vanskelege tilfelle. Blokker offentleg publisering av uavklarte tap-/krediteringsfeil; marker ufullstende som stammar frå kjelda, ikkje finn på manglande informasjon.
7. Validering og produksjonsimport må ha separate steg: `inspect_archive`, `import_archive --dry-run`, `import_archive --apply`, `verify_archive`, `rebuild_search`. Staging og rapport før commit. Ingen redaksjonelle data skal kunne overskrivast av ein kommando.

Eksempel på kjeldetilknyting: BIN `0001`, TSB `a004`, fil `tekster_html/a/a004_001.html`, notefil `tekster_html/a/a004_001_fnote.html`; kjeldesignatur `NFS M. B. Landstad 7, s. 1`, originaltittel `Ridder Stig.`. Ekstraopplysningar omfattar meir enn SIGNATUR og OTITTEL og må visast i full lengd. For BIN `0501` står alternative titlar på fleire liner; Landstad-notefila har lengre tillegg og rettingar. BIN `1130` har `Vinje?, Telemark` og historisk tittel `Draumkvæde`; spørsmålsteiknet er kjeldeinformasjon, ikkje støy. BIN `3522` (`d061b_002`) har ufullstendig NAMN-markering og unummerert tekst, nyttig som parserfixture.

### Lokal browse-indeks

`tools/import_archive.py` byggjer ein deterministisk, skrivebeskytta indeks til det moderne grensesnittet. Han kontrollerer først alle kjeldefiler mot `source-manifest.csv`, skriv berre til `data/derived/` og endrar aldri `data/source/`. Køyr frå prosjektrota:

```sh
python3 tools/import_archive.py --dry-run
python3 tools/import_archive.py --apply
```

`--apply` skriv `data/derived/archive-data.js` og `data/derived/import-report.json`; begge ligg i Git-ignorert `data/`. Den fullstendige lokale indeksen inneheld 3 714 oppskrifter, alle 3 714 notefiler, 239 TSB-kodar, 39 839 strofer og listepåstandar frå 1 650 HTML-lister med 24 297 variantlenkjer. Importkontrollen fann ingen ulenkja oppskrifter eller uoppklara variantlenkjer. Rapporten bevarer og viser òg kjeldeavvik, inkludert 32 tomme titlar, 11 manglande/tomme dateringar og parseravvik i den historiske HTML-en. Dei 614 ulike ikkje-tomme rå STAD-formene er ikkje normaliserte; skilnaden frå tabelltalet 587 kjem av at statistikken der vart rekna etter trimming.

Dette er ein lokal browse-indeks, ikkje ein tapsfri, fagleg godkjend tekstutgåve, relasjonell produksjonsdatabase eller full geografisk stadfesting. Kjeldefilene og SHA-256-proveniens ligg separat frå indeksen. Ingen geografiske koordinatar vert gjetta eller laga frå rå STAD-felt.

Strofer har kjeldeuttrekt `text` og avleidde posisjonar for eksplisitte `<BR>`-linebrot. Leseflata brukar dei til å kollapsa vanleg HTML-layoutmellomrom, men halde linebrota; kjeldeuttrekket og originalfilene vert ikkje endra. `REFRENG` og `SUP` vert bevarte som taggpåstandar, men gjer ikkje heile strofa om til ei fotnote.

Nokre kjeldefiler har feilskrivne arkivtaggar (t.d. `Veneros' /NAMN>han`, `i NAMN>Samsøy`, `< NAMN>Kaare´`, `<Julands/NAMN>`, `<Sophus Bugge</SAMLAR>`). Importeren tolkar dei som dei tilsikta taggane i den avleidde teksten, slik at taggfragment ikkje lek inn i songteksten og tekst ikkje forsvinn inn i falske starttaggar. Kvar reparasjon vert logga i `markupRepairs` på oppskrifta (kjeldefil, posisjon og eksakt kjeldetekst) og talt i `markup_repair_counts` i importrapporten; kjeldefilene vert ikkje endra.

## 6. Avansert søk

### Prinsipp

Alle søk er lesande. Søk på den gjeldande publiserte versjonen som standard, med eige val «Søk i importert arkiv» og eit eksakt modus. Aldri lat fuzzy-søket endre det brukaren skriv eller teksten som vert vist. Vis «Treff på originaltittel», «Treff på omkvede», «Liknande staving», «Treff på stadnamn» osv., med markering av faktisk tekstfragment og lenkje til eksakt strofe/linje. Ikkje vis kunstig prosentvis sikkerheit som om det er vitskapleg sannsyn. Søk på TSB/BIN skal gi direkte eksakt treff, og skilje variantar frå balladetypar.

### Lag og rangering

- Eksakt: Unicode- og case-sensitivt val for forskarar; søk bokstavleg med diakritikk, alternativt case-insensitivt val. Eksakt ID, tittel, frase og ordgrense. Ikkje stemme ord i dette moduset.
- Avleidd tekst: Unicode NFC, casefold, handtering av apostrof og skiljeteikn, kontrollert tokenisering, alternativ token med og utan diakritikk (norsk æ/ø/å skal ikkje alltid kollapsast), line-/strofe-/fraseindeks. Bevar posisjonar mot original. PostgreSQL FTS med `simple`-konfigurasjon og separat eventuell norsk stemming. Bruk ikkje moderne stemming som einaste indeks.
- Fuzzy: pg_trgm GIN/GiST-kandidatuthenting for titlar, namn, frasar og ord; RapidFuzz/Damerau-Levenshtein til omrangering, med vekta kostnad for innsetjing, sletting, erstatting og ombyting. Kortare ord krev strengare avstand; vurder lengdenormalisering og sjeldne ord. Langt fragment: søk over linevindauge og tokenrekkjefølgje, ikkje avstand til heile balladeteksten.
- Historisk/dialekt: kuratert og versjonert variantordliste, målformsformer og vekta ortografiske alternativ (t.d. aa/å, qv/kv, draum/drøm). Ikkje global ukritisk substitusjon. Logg fagleg kjelde til kvar regel; la redaktør godkjenne. Lær kandidatar frå dokumenterte titlar og omkvede, men ikkje tilfør automatisk som sikre variantar. Norsk fonetikk med dokumenterte, kontekstuelle reglar; Soundex for engelsk er ikkje nok. Ekstern ordbok/dialektdata krev avklarte lisensar.
- Semantikk (fase 2): fleirspråkleg embedding-modell evaluert på norsk/historiske tekstar. Indekser strofer, omkvede og redaksjonelle samandrag separat; eventuell samandragstekst må ha kjelde og status. Bruk pgvector og kombiner med leksikalsk søk. Ikkje bruk KI til å finne på handling eller kjelder. Vis faktiske treff og marker at tematisk søk er tolking. Ikkje send arkivmateriale til ekstern modell utan løyve.
- Kombiner kandidatar med RRF eller kalibrert vekta rangering. Start med eksakt BIN/TSB og tittel øvst, deretter tittelalias, originaltittel, frase/omkvede, tekst, metadata, fuzzy og semantikk; endre vekter etter testing. Vis gruppert per type med tal på matchande oppskrifter; alternativ liste med alle variantar. Filtrer etter type, stad, samlar, kjeldeperson, tidsrom, tema og kjeldestatus. Filtre skal verke saman med søket. Autocomplete med debounce, tastaturnavigasjon, min. ordlengd, escaping og paginering.

### Test og måling

Lag `tests/search/gold.jsonl` med manuelt vurderte søk, forventa BIN/TSB, godtekne alternative treff, type query og kjelde. Del i tuning og held-out sett. Minst 200–300 vurderte søk før produksjon av avansert modus; ikkje generer alle feil på same måte. Test historiske former, dialekt, fleire grove skrivefeil, sitat med manglande ord, korte vanlege ord, feil namn, dato, eksakt og ukjende spørsmål. Bruk Recall@10, MRR, nDCG@10, ingen-treff-presisjon, responstid og misvisande treff. Mål føreslegne (ikkje oppnådde): Recall@10 ≥ 0,90 på avtalt testsett, median/p95 målsetjing 150/500 ms for vanlege søk på avtalt maskinvare; kalibrer mot reell drift. Ikkje lov treff på alle søk.

Startcases frå faktisk arkiv: `Vilman å Magnil` → a050; `Draumkvæde` → b031/BIN 1130 blant relevante; `Raskan Bendik` → d432/BIN 2132; `0501` → eksakt BIN; `d061b` → rett historisk kode; `Vinje?` → rå metadata og usikker stad. `Han som spela på harpa for å redde jenta` er fase 2-hypotese som krev handlingsrelevansvurdering, ikkje dokumentert oppnådd resultat. Test diakritikk og teikn utan å endre kjelde.

## 7. Geografi og historiske stadnamn

Kartet er eit utforskingsverktøy for dokumenterte oppskrifter, ikkje eit kart over kvar balladane vart skapte. STAD kan vere knytt til ein songar, eit område eller ei oppskrift; der rolla ikkje er dokumentert, merk «Stad oppgjeven i arkivet». Ikkje gjett innsamlingsstad eller fødestad.

- Importer alle rå STAD-verdiar uendra. Lag eit stadregister som kan knyte ulike råformer til ei stabil geografisk eining med dokumentasjon. Kartverket sitt stadnamnregister/SSR er ein aktuell kandidat; vurder historiske kart, kommuneregister og arkivkjelder, verifiser tilgang/lisens før bruk. Ikkje geokod alle namn med første treff.
- Den lokale SSR-avstemminga har 86 eksakte SSR-namnetreff for rå STAD-former; 938 oppskrifter har automatiske kartkandidatar, medan 528 av 614 ulike rå former står utan kartkopling. Kandidatane er ikkje fagleg gjennomgådde eller godkjende stadpåstandar. Uavklart `Hallingdalen` vert ikkje plassert automatisk fordi kjeldekonteksten ikkje skil mellom moglege namnelike stader. Geometri er henta i EPSG:4326; SSR-representasjonspunkt er ikkje innsamlingskoordinatar.
- Avstemminga krev eksakt SSR-skrivemåte. Når kjelda oppgir kontekst, må næraste kontekstledd samsvare med SSR sin kommune eller fylke; gardar, bruer og andre presise objekt krev kommunekontekst. Administrative objekt vert berre viste som områdegeometri. Usikre, motstridande eller uavklarte former vert ikkje plasserte.
- Ei eiga, avleidd områdeindeks (`python3 tools/build_area_index.py`, test: `python3 -m unittest tests.test_build_area_index`) knyter kvar rå STAD-form til det mest presise området kjelda sjølv nemner: noverande kommune, dokumentert tidlegare herad/sokn eller stavevariant (t.d. Mo, Lårdal, Skafså → Tokke; berre med samsvarande fylke i kjelda), tradisjonell region (Hallingdal, Setesdal, Valdres, Hardanger, Vest-Telemark som union av noverande kommunar) eller fylke (gamle fylkesnamn som Aust-Agder → Agder). Omriss kjem frå Kartverket kommuneinfo (EPSG:4326, forenkla). Usikre former (`?`, `truleg`, `eller`, `/`) vert plasserte varsamt og tydeleg merkte som usikre: alternativa vert berre plasserte når dei peikar på same område, elles vert dei innsnevra til felles fylke; eit alternativ som ikkje kan løysast, motstridande fylke og former som nemner fleire kommunar vert framleis ståande utan plassering. Alle usikre koplingar viser eit varsel i kart, stadliste og på oppskriftssida om at plasseringa byggjer på mindre sikkert kjeldegrunnlag og må brukast særleg varsamt. Indeksen og `area-index-report.json` ligg i Git-ignorert `data/derived/`; kjeldeforma vert aldri endra.
- Presisjon: punkt, bygd, kommune, historisk region/fylke, land, ukjend; geometry som punkt eller polygon der dokumentert. Usikre treff krev fagleg vurdering. `Mo, Telemark` krev kontekst; `Vinje?, Telemark` skal vise uvisse; `Telemark` skal vise område, ikkje tilfeldig punkt; `uten lokalitet` skal vere eiga filtergruppe utan kartplassering.
- Ikkje vis moderne fylke/kommunar som historisk kjeldeverdi. Hald historisk namn og moderne administrativ tilknyting separat, gjerne med gyldigheitsintervall. Alle koplingar har register-ID/URL, metode, dato, confidence/status og reviewer. Bruk PostGIS og spatial indexes. API for bounding box, klynger, filters og områdequery. Tel unike BIN, ikkje antal stadpåstandar ved overlapp.
- MapLibre med lisensiert basiskart og synleg kartkreditering. Kart med klynger, zoom, val av historiske/noverande regionar når data støttar det, filter for type, tidsrom, songar og samlar. Klikk punkt/område → variantliste. Tilgjengeleg tabell/listesøk med same resultat for skjermlesar og utan kart.

## 8. Redaksjon og tilgang

Ingen open sjølvregistrering for redaktørar. Offentleg lesing utan konto; invitert redaktør får unikt brukarnamn, verifisert kontakt og eksplisitte roller frå administrator. Bruk Django-auth med passordhash, sessions, CSRF, sikker cookie og rate-limit; MFA for privilegerte kontoar før produksjon. Kontoar kan deaktiverast utan at historikk forsvinn. Ikkje offentleggjer e-post; avtal offentleg visingsnamn og personvern for historikk.

| Rolle | Tilgang |
|---|---|
| Lesar | Publiserte versjonar, kjelder, historikk og feilmelding |
| Redaktør | Opprette utkast, samanlikne, leggje ved dokumentasjon, sende til vurdering |
| Fagansvarleg | Vurdere/godkjenne/avvise, publisere, sjå kjeldeavvik; særskilt kontroll av kjelde- og klassifikasjonsrettingar |
| Administrator | Invitere, gi/trekkje tilgang, driftsinnstillingar; ingen rett til å endre original eller skjule versjonshistorikk |

Standard: to-personarsprinsipp for tekst og kjelder (redaktør ≠ godkjennar). Oppdragsgjevar kan ta stilling til mindre metadataendringar; ikkje slå av kontroll i kode som standard. Alle skrivetilgangar på server/API, ikkje berre skjulte knappar. Utkast har parent_version og forventar gjeldande publisert versjon (optimistic concurrency). Konflikt → stopp og vis diff, ikkje last-write-wins. Dokumentasjon og grunngjeving obligatorisk. Godkjenning flyttar peikar og køyrer transaksjonell indeksoppdatering eller outbox/retry; søk skal ikkje vise utkast. Alle handlingar audit-loggast.

På variant: «Importert arkivversjon» og «Gjeldande redaksjonell versjon». Sist endra av [offentleg redaktørnamn] · [dato/klokkeslett Europe/Oslo] · [versjonsnummer] dersom publisert endring finst. Vis også godkjennar og grunngjeving i historikk. Dersom ikkje endra: «Importert frå Balladearkivet 1997 – inga redaksjonell endring». Skil importdato frå dato for historisk oppskrift. Vis line-for-line diff (tillegg/fjerning også tekstleg, ikkje berre farge), uendra kjeldefil, permanente versjonslenkjer og «kopier referanse». Historiske versjonar kan ikkje slettast av vanleg administrasjon. Dersom lovpålagt avgrensing av personopplysningar oppstår, bruk særskild juridisk styrt tilgangsavgrensing, dokumenter handling; ikkje endre kjeldedata i løynd.

## 9. Feil- og mangelsmeldingar

«Meld feil eller mangel» i global navigasjon og på kvar variant, versjon, kjelde og kartoppføring. Skjema får automatisk BIN, version_id, side og valfritt line/felt/markert fragment. Kategori: tekst/teikn, kjeldereferanse, datering, stad, person, klassifikasjon, manglande materiale, teknisk, anna. Frivillig e-post for oppfølging; ingen konto nødvendig. Meldinga skal ikkje publiserast automatisk. Rate-limit, honeypot/tilgjengeleg botvern, validering, CSRF, sanitering, personverntekst og definert oppbevaringstid. Kvittering med saks-ID, ikkje lov behandlingstid. Redaksjonskø med status ny, under vurdering, treng dokumentasjon, løyst, avvist; kopling til publisert retting der relevant. Kontaktdata privat og minimert. Rapporter endrar aldri data direkte.

Forslag til synleg tekst:

> Balladearkivet er under utvikling. Arkivet byggjer på det historiske Balladearkivet frå 1997. Kjeldematerialet vert teke vare på i den forma det er overlevert digitalt. Det kan finnast feil, manglar og uavklarte opplysningar i materialet. Nye redaksjonelle endringar er dokumenterte i versjonshistorikken. Meld gjerne frå om feil eller manglar.

På Om-sida: omfang og avgrensing, historisk prosjekt og kreditering, ny ansvarleg institusjon når avklart, metode, rettar, personvern, kontakt, endringslogg og kjende manglar. Ikkje vis uavklart institusjon som noverande eigar.

## 10. Design og brukaroppleving

Uttrykk: moderne nordisk kulturinstitusjon, roleg og presist, ikkje imitert mellomalder, ikkje gammal tabellside. Bruk varme kvite bakgrunnar, mørk skoggrøn, grafitt og dempa varme aksentfargar. Forslag til design tokens: `paper #F7F5EF`, `surface #FFFFFF`, `ink #202B27`, `accent #24584D`, `muted #54625B`, `border #D9DED6`. Verifiser WCAG-kontrast (ikkje anta). Store, lesbare titlar med humanistisk serif, brødtekst og navigasjon i system-sans; kjeldetekst i lesbar serif med god lineavstand og korrekt norske/eldre teikn. Bruk systemfonter eller lisensierte, sjølvhosta fonter. Ingen dekor som tek merksemda frå kjelda.

- Global navigasjon: Heim, Utforsk, Kart, Personar, Om arkivet, Meld feil, Logg inn. Mobil: kompakt meny og framleis tydeleg søk. Nynorsk grensesnitt, klargjer i18n utan å omsetje kjeldene.
- Heim: stor, sentral intelligent søkeboks med eksempel; kort utviklingsmerknad; inngangar til kategoriar, kart, titlar og personar. Reelle tal frå database (ikkje statisk pynt eller tal som blandar typar/variantar).
- Utforsk: query og URL-synkroniserte filter, resultatgrupper, sortering, treffgrunn, søkjemodus. På mobil samanfaldne filter. Unngå uendeleg scrolling utan navigerbar paginering.
- Typevising: TSB, dokumenterte titlar, emne, variantar med rå metadata, geografisk oversikt. Ikkje føreslå ein syntetisk «standardtekst». Ikkje slå saman einingsidentitet og fagleg typepåstand.
- Variantvising: stor tittel med BIN/TSB; versjonsstatus og kjelde; leseflate 55–75 teikn brei, versnummer i eiga marg, linebrot og fotnotar bevart, refreng visuelt markert utan tekstleg endring. Metadata/kjeldepanel til høgre på brei skjerm, under tittel på mobil; full ekstraopplysning også tilgjengeleg utan JavaScript. Knappar for original, gjeldande versjon, historikk, kopier kjeldereferanse, meld feil. Utskriftsstil med alle relevante kjelder.
- Kart: oversikt og synkronisert resultatliste, filtre, synleg presisjonsforklaring, ukjende lokaliseringar tilgjengelege utan kart. Personregister: dokumenterte namn og rolle, ikkje konstruerte biografiar.
- Redigeringsflate: original og utkast side om side, felt/line-diff, grunngjeving, dokumentasjon, førehandsvising, godkjenningsstatus. Redaktør får ikkje rå HTML-editor som kan injisere skript.
- Tilgjengelegheit: WCAG 2.2 AA som mål; semantisk HTML, korrekt `lang=nn` for grensesnitt (kjelder har eiga språkmerking der kjent), tastatur, fokus, skip-link, kontrast, 200 % zoom, skjermlesar, reduced motion, ingen informasjon berre i farge. Test manuelt i Safari/Chrome/Firefox og mobil. Yting: SSR, komprimering, lazy load kart, indekserte databaseoppslag, ingen stor JavaScript-bundle for lesesida.

Det moderne nettlesargrensesnittet ligg i `index.html` med `assets/js/app.js`, gjenbrukbar navigasjon og søkeskal i `assets/js/archive-shell.js` og stilar i `assets/css/`. Det brukar heile den lokalt genererte indeksen på 3 714 oppskrifter. Landingssida set sjanger (med tal oppskrifter) og eit stort kart først, med alfabetisk tittelregister og tidfesting under. Overskrifta på kvart kort er ei lenkje til heile oversikta: sjangeroversikt, kart og stadliste, alle titlar frå A til Å (med oppskrifter utan tittel nedst), alle tiår og hundreår, og alle innsamlarar. Bokstavar, sjangrar og hundreårsperiodar opnar eit stort, filtrerbart listevindauge med titlar eller tiår; spreidde tiår vert slått saman, og vindauget opnar seg att når ein går tilbake frå resultatlista. Toppfeltet har søk, avanserte filter, ein knapp for å nullstille alle søk og hamburger-menyen øvst til høgre, med historisk arkiv nedst. Browse-, detalj- og kartvisingar har tilbakekontroll som tek vare på førre søk eller liste. Kartet kan også brukast frå landingssida; kart og full geografioversikt deler same kartinstans. Søk og avanserte filter ligg i toppfeltet. Avansert søk finn liknande skrivemåtar som standard; eksakte treff kjem framleis først, og «Berre same skrivemåte» kan veljast. I avansert søk kan ein krysse av for fleire sjangrar, fylke, hundreårsperiodar og innsamlarar samstundes; innanfor ein kategori gir vala treff på kvart av dei, og kategoriane avgrensar kvarandre. Innsamlarfilteret brukar same namnegrupper som innsamlarlista, og kan filtrerast på skrivemåtane i kjelda. Knappen ved «Sjanger / TSB» forklarer kva TSB er. Titlar som i kjelda er heilt omslutta av hakeparentesar (t.d. «[Stolt Elselille]») vert sorterte, grupperte og viste utan klammer; klammer inne i ein tittel vert viste som vanlege parentesar. Råtittelen vert vist på oppskriftssida som «Tittel slik han står i kjelda». Tomme H2-titlar kan visast med tittel frå kjelderegisteret, tydeleg merkte som ei separat kjeldetilvising; kjeldetittelen vert ikkje endra. Alle resultatlister opnar ferdig utfalda med ei filterlinje for fritekst, år (hundreår og tiår), fylke og innsamlar. Dei tre siste brukar same avkryssingsliste som avansert søk, slik at ein kan velje fleire verdiar; kvart val viser kor mange treff det gir saman med dei andre avgrensingane, og fylke og innsamlar er dei same vala som i avansert søk; avgrensingane vert tekne vare på når ein går inn i ei oppskrift og tilbake. Resultat vert grupperte etter TSB for browsing, utan å hevde at TSB er variantidentitet, og oppskriftstittelen kjem før TSB. Vald oppskrift har eiga leseflate, samanlikning der kvar side kan blaast til nabo-BIN eller hentast med søk i heile arkivet (synleg treffliste), og utskriftslayout med kjeldeinformasjon og fullstendige merknader. Tidsperiodar er avleidde for browsing; rå dateringar vert haldne uendra. Importøren tolkar årstal i DATO-feltet også med kvalifisering (`dateInterpretation`: t.d. «jan. 1922», «ca. 1850», «1856 eller 1857», «første del av 1900-talet» → 1900–1949, «før 1850» → tiåret før), merkt som avleidd og ikkje fagleg gjennomgått; 930 oppskrifter står att utan søkbart årstal (916 «udatert», 11 tomme, 3 utan tolkbart årstal). Sjanger, bokstav, tiår og «uvisst årstal» opnar same loddrette tittelregister med TSB og tal oppskrifter per rad. Eit eige innsamlarkort grupperer ulike skrivemåtar av same samlarnamn (t.d. «Sophus Bugge», «S. Bugge», «S.Bugge») til éi utforskingsgruppe, og deler former med fleire innsamlarar («Olea Crøger og Hans Seeberg», «M.B.Landstad/Olea Crøger», «(Olea Crøger) L. M. L.») slik at oppskrifta er å finne under kvart namngjeve namn. Dokumenterte alias (t.d. «Ivar Mortensson (Egnund)», «L. M. L.» → Lindeman, «Johanna Bugge» → Johanna Bugge Berge) ligg i ein synleg alias-tabell i koden; grupperinga er ei avleidd navigasjonsvising med skrivemåtane synlege i lista, og kvar oppskrift viser SAMLAR-forma uendra slik ho står i kjelda. Usikre og samansette former («ukjend hand», «X og Y») vert ikkje slått saman med namngjevne personar. Leseflata har fullskjermvising av sjølve balladeteksten (med Escape/lukkeknapp). På smale skjermar vert samanlikninga vist som to faner i staden for sidestilte kolonnar, og oppskrifts- og kartsidene rullar som éi samanhengande flate slik at botninnhaldet alltid kan nåast; på desktop har gjenbrukbare innhaldsflater intern rulling slik at heile oppskrifta eller arkivsida er tilgjengeleg utan å flytte fokus til eit anna resultat.

Førre/neste-knappane på oppskriftssida går gjennom oppskriftene med same TSB-kode sorterte etter BIN, og går deretter til siste/første BIN i næraste TSB-type. TSB-typane vert ordna etter bokstav, nummer og eventuelt suffiks; TSB er framleis ikkje variantidentitet. Den integrerte lydspelaren kan opnast frå hamburgermenyen og frå eit eige kort på landingssida.

Det avleidde, ignorerte geografiregisteret knyter 3 214 av 3 714 oppskrifter (86,5 %) automatisk til eit område eller SSR-punkt; 500 (13,5 %) manglar stadfesting. Ingen kopling er manuelt kontrollert. Kartet nyttar MapLibre og OpenFreeMap/OpenStreetMap og viser fylke, regionar og kommunar som omriss (SSR-punkt først ved nærzoom). Klikk på eit område gir ein popup med tal oppskrifter; «Sjå oppskriftene» opnar geografisida med lista. Stadlista grupperer etter fylke → region/kommune og samlar ulike skrivemåtar av same stad; regionar og fylke inkluderer oppskrifter frå underliggjande kommunar. Ei felles åtvaring seier at automatiske koplingar ikkje dokumenterer kvar balladen vart skapt, og at kartet har manglar. Stadforslagskjemaet er mellombels, berre lokalt i nettlesaren, og ikkje ei redaksjonell lagringsteneste. Kartdekning vert rekna på unike BIN, ikkje på tal stadpåstandar.

Opne `index.html` direkte i ein moderne nettlesar, eller bruk den publiserte GitHub Pages-sida. Den klassiske 1997-visinga vert lasta frå den bevarte kjeldemappa inn i ein sandboxa iframe; skript og skjemainnsending er sperra, og det krev ikkje ein Python-tenar. Kartfliser og MapLibre vert lasta frå eksterne tenester; tenestevilkår og stabilitet må avklarast før produksjon. Den kontrollerte original-ZIP-en er `balladearkivet.zip`; ei byteverifisert arbeidskopi ligg i Git-ignorert `data/source/`. Ingen kjeldedatafiler eller ZIP skal commitast. Den moderne indeksen er ikkje ei godkjend tekstutgåve, produksjonsdatabase eller full geografiimport; SSR-koplingane er delvise og må gjennom menneskeleg kontroll.

## 11. URL-ar og API

- `/`, `/sok?q=...&mode=smart`, `/balladar/`, `/balladar/tsb/a050`, `/oppskrift/0501`, `/oppskrift/0501/versjon/1`, `/oppskrift/0501/original`, `/oppskrift/0501/historikk`, `/kart`, `/personar`, `/om`, `/meld-feil`, `/redaksjon/`.
- Legacy resolver: `tekster_html/a/a050_001.html` og `_fnote.html#sluttnote` → riktig BIN og notepanel; bevar fragment gjennom dokumentert mapping. Gamle tittel-/emnelister kan få tilsvarande oppslag eller bevaringsvising. Ikkje redirect feil typekode utan dokumentasjon.
- Read API `/api/v1/search`, `/api/v1/variants/{bin}`, `/api/v1/types/{tsb}`, `/api/v1/places`, `/api/v1/versions/...` med schema, paging, filters og rettar. Offentleg API/eksport berre når rettar avklarte; data med original, proveniens og version ID, ikkje berre tekstar. Skrive-API bak auth, CSRF og rolle-/objektsjekk; inga offentleg tilgang til rapportkontakt, utkast eller private råfiler.
- Canonical URL, metadata og sitemap berre for offentlege godkjende sider. Staging har tilgangsvern og noindex. Alle URL-ar og deploy-konfig må vere uavhengige av endeleg domenenamn.

## 12. Repository og deploy

```text
README.md
.github/copilot-instructions.md
.github/workflows/ci.yml
.env.example                 # berre namn på variablar, ingen løyndomar
.gitignore
compose.yaml
Dockerfile
pyproject.toml + lockfile
manage.py
config/                      # settings (dev/test/prod), urls, WSGI/ASGI
apps/
  archive/                   # type, variant, kjelde, vising
  ingestion/                 # import/verify/manifest, parser og fixtures
  search/                    # indeks, ranking, evaluering
  geography/                 # stadpåstandar og PostGIS
  editorial/                 # versjonar, roller, godkjenning, audit
  feedback/                  # rapportar
  accounts/                  # invitasjon, MFA, roller
  media/                     # seinare, ikkje tomme falske treff
  core/                      # felles komponentar
  ...
templates/
static/
tests/{fixtures,search,security,e2e}/
docs/{architecture,source-audit,editorial-policy,deployment,rights}.md
data/                        # ignored; importer lokal kopi her eller via mount
```

Docker Compose lokal: web, PostgreSQL/PostGIS, evt. separat objektlagerteneste; named volumes og healthchecks. Bind utviklingsserver til localhost som standard. Redis/worker først når faktisk behov. Produksjon: containerplattform eller VPS med managed PostgreSQL/PostGIS, privat objektlager, HTTPS reverse proxy, secrets frå miljø/secret manager, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, secure cookies, `DEBUG=False`, HSTS etter kontroll, e-post for invitasjon/tilbakemelding. Variablar: DATABASE_URL, SECRET_KEY, PUBLIC_BASE_URL, SOURCE_BUCKET, SOURCE_ARCHIVE_PATH, ALLOWED_HOSTS, SMTP_* og kartkonfig. Django migrations som kontrollert release-steg, health endpoint, structured logs utan sensitive data. Statisk frontend via app/CDN; databasen må vere persistent og aldri lokal ephemeral containerdisk. Docker gir portabilitet; GitHub Pages er ikkje eigna som full app med redaksjonell database. Ikkje push data til Pages.

CI: lint, typecheck, dependency scan, unit/integration (ekte Postgres/PostGIS), import fixtures, migration checks, security/permissions, Playwright e2e, tilgjengelegheit og backup-restore smoke. Testdata med minimale godkjende eller syntetiske fixtures, ikkje privat arkiv i offentleg CI. Produksjonsdata importerast separat med kontrollert kommando. Staging før produksjon; databasebackups med point-in-time recovery etter behov, separate rådata-backups, manifestverify og øvd restore. Dokumenter føreslegne mål RPO 24t/RTO 4t og avklar med driftsansvarleg. Domene kan endrast ved miljøvariabel og DNS, ikkje kodeendring. Ingen offentleg deploy før rettsgate.

## 13. Utviklingsrekkjefølgje og godkjenningskriterium

| Fase | Leveranse | Gate |
|---|---|---|
| 0 | Rettar, ansvar, privat repo, bevaringsmanifest og datamodell | Skriftleg avklart tilgang og plan for kreditering |
| 1 | Importør + rapport + originalvising + deterministisk test | 9 091 filer bevart, 3 714 par/BIN; ingen uoppdaga tap; avvik handsama |
| 2 | Moderne lesesider, navigasjon, type/tittel/tema/person, eksakt og fuzzy søk | Faktiske kjelder synlege; søkevalidering og mobil/tilgjengelegheit |
| 3 | Kuratert stadregister og kart | Uvisse korrekt, ingen gjetta punkt, same tal i liste og kart |
| 4 | Invitasjon, roller, versjonar, godkjenning, feilrapport | Uautorisert skriving stoppa, historikk uendra, samtidige redigeringar testa |
| 5 | Betatesting, publiseringsavklaring og drift | Restore testa, rettar/kreditering godkjende, redaksjonell ansvarleg utpeikt |
| 6 | Semantikk, melodiar/lyd/faksimilar, MEI/MusicXML og melodisøk | Berre dokumentert og godkjend materiale, sporbar relasjon |

Fase 1–4 kan utviklast privat parallelt etter at grunnmodellen er stabil, men offentleg publisering krev alle relevante gates. MVP omfattar ikkje automatisk OCR, automatisk redaksjon, melodidata som ikkje finst, eller fullstendig kartlegging av all norsk balladetradisjon.

### Valfri lydvising

Den statiske nettvisinga har ei avgrensa, lesande lydkopling. Ho hentar opptaksobjekt frå det offentlege API-et `https://folkedans-redaksjon.vercel.app/api/audio` når nettlesaren er ledig etter at sida er lasta, slik at avspelinga kan starte straks. Kvar opptakspost held lydfil, utøvar, stad, TSB-kode, kjeldetilvising og gjennomgangsstatus samla som eit eige objekt. Lydfila vert spela frå kjelda si eiga vertsteneste; ho vert ikkje kopiert inn i dette repoet.

Lydspelaren er open når sida vert lasta, med biblioteket lukka. Trykkjer ein berre på spel, startar han med eit tilfeldig opptak og spelar heile registeret i tilfeldig rekkjefølgje. Når spelaren er lukka, er han ei lenkje midt på footer-linja som opnar han att. Lenkja viser tittelen på sist spela opptak. Biblioteket kan også opnast frå hamburgermenyen. Spelaren har ein eigen mørkgrøn og gull palett som skil han frå den lyse sida, men byggjer på dei same arkivfargane. Han er modellert etter den flytande spelaren i Banjovestland: eit kompakt kort som flyt over botnen av vindauget utan å skubbe sideinnhaldet, med transportknappar, spoling og eit bibliotekpanel. Biblioteket inneheld heile opptaksregisteret med søk og kategoriar for utøvar, stad, sjanger, balladetype og arkiv. Kategoriverdiane vert viste slik lydregisteret oppgjev dei. Ein kan spele alle, spele eitt utval eller blande opptaka, og spelaren held fram med neste opptak når eitt er ferdig. Dersom ei lydfil ikkje kan spelast av i nettlesaren, vert det vist ei melding, og spelaren hoppar vidare. Etter fem feil på rad stoppar han. Spelaren er kopla til Media Session API-et. Låseskjerm, varsling, hovudtelefonar og mediatastar kan dermed styre spel/pause, førre/neste opptak og spoling medan sida ligg i bakgrunnen. Med spel frå låseskjermen startar tilfeldig avspeling dersom ingenting er valt. Det er berre registrert førre/neste og ikkje ±10 sekund, slik at iOS og Android viser sporknappar. Handlarane vert registrerte på nytt kvar gong eit opptak startar, sidan WebKit byggjer opp att kommandolista når mediesesjonen skiftar. Visinga viser tittel, utøvar, stad, TSB og eit enkelt omslag laga i nettlesaren. Kor mykje som vert vist, avheng av nettlesar og operativsystem.

Ein kan dra opptak frå biblioteket til den valde spelelista eller bruke +. Rekkjefølgja kan endrast ved å dra i handtaket eller med piltastane på handtaket. Ein kan opprette, namngje og slette fleire lister, og lagre den valde lista som JSON eller importere lister frå ei slik fil. Tomme lister kan òg eksporterast. Import byggjer på opptaks-ID-ar frå lydregisteret; ukjende ID-ar vert bevarte og merkte, men ikkje spelte. Ved ugyldig fil eller for lite plass vert ingen av listene importerte. Den gamle enkeltlista vert teken med vidare. Listene og spelarinnstillingane vert lagra i `localStorage` i nettlesaren, ikkje på ein tenar; JSON-filene er ein måte å ta sikkerheitskopi og dele lister på. Avspelingskøen er skild frå listeveljaren og kan visast i spelelistepanelet, også for «Spel vidare». Under tannhjulet («Innstillingar og øving») kan ein setje A- og B-punkt for å loope eit parti, med tidels sekund og markering på spolelinja. Loopen vert nullstilt ved sporskifte. Avspelingsfarten kan setjast frå 0,5× til 1,5×, og tonehøgda vert halden der nettlesaren støttar det. Spelaren er medvite enkel. Spelelinja viser TSB-nummeret i gull, tittel og utøvar · stad. Faner og handlingar i spelaren er symbol med tilgjengelege namn, og knapperadene har faste rader eller rutenett, slik at dei ikkje stablar seg tilfeldig på mobil. Stadfestingar forsvinn av seg sjølv, medan feilmeldingar vert ståande. «Om opptaket» viser TSB og sjanger, utøvar og stad, arkivet med kjeldelenkje og gjennomgangsstatus, eit kort TSB-atterhald, ei lenkje til oppskrifter med same TSB og knappar for å spele vidare etter utøvar, stad, TSB eller sjanger. Originalopptaket og den fullstendige kjeldekrediteringa ligg i lydseksjonen på oppskriftssida, ikkje i spelaren. Alle lenkjer på nettsida som opnar ny fane, er merkte med ↗ og «opnar i ny fane» for skjermlesarar.

Lydopptaka og oppskriftene vert kopla saman på TSB-typenivå. Det dokumenterer ikkje at eit opptak høyrer til ei bestemt oppskrift eller BIN, og grensesnittet seier dette uttrykkeleg. Kjeldelenkjer og eventuell status frå lydregisteret vert viste saman med spelaren. Dersom tenesta er slått av eller utilgjengeleg, vert feilen vist utan at tekstarkivet vert påverka. Dette er ikkje den fullstendige `media_asset`/`media_link`-modellen i fase 6; rettar, varig proveniens og vidare redaksjonell forvalting må framleis avklarast før ei meir integrert løysing.

Lydfunksjonen er inspirert av arbeidet i [tlauen/folkedans sitt Balladearkiv](https://github.com/tlauen/folkedans/tree/main/ballade), utvikla av [Torbjørn Bergwitz Lauen](https://github.com/tlauen). Integreringa her brukar API-et og kjeldelenkjene deira; ho kopierer ikkje lydfiler eller metadata inn i kjeldearkivet.

### Obligatoriske automatiserte testtilfelle

- Manifest mot original: alle filer hash-like; ingen manglande/ekstra filer i kjeldelager. Alle 3 714 unike BIN, leiande nullar, d061b, to kjeldeassetar kvar; 239 historiske TSB-kodar i baseline. Alle liste- og temafiler bevarte og avvik rapporterte.
- Par-sjekk før `</TABLE>`, fotnotar, blank H2, manglande kjelde, alternative titlar, unicode (`ö`, `æ`, `ø`, `å`, aksentar), CRLF, mangelfull HTML, ukjende tags, entities, uvisse og multiline-vers. Snapshot og råoffset skal reprodusere godkjend tekst; ingen stille bortfall.
- Idempotent import; ny import over redigert variant endrar ikkje gjeldande publisert versjon. Forsøk på UPDATE/DELETE av baseline/versjon frå app-rolle avvist.
- Offentleg lesar kan ikkje poste endring, redaktør kan ikkje publisere utan godkjenning, reviewer kan ikkje godkjenne eige utkast, deaktivering stoppar skriving, historiske versjonar framleis lesbare. Konfliktar avvist, rollback lagar ny versjon. Utan rett tilgang kan ein ikkje sjå private rapportkontaktar eller utkast.
- Eksakt søk på `0001`, `a004`, historiske former og diakritikk; fuzzy-ranking og fragment; ingen indeks kan endre kjeldedata. Historiske versjonar ikkje synlege i standardsøk om ikkje vald; ny godkjend versjon vert indeksert.
- Kart ukjend/uvisse/område/punkt og fleire påstandar utan dobbeltteljing; accessible alternativ. Feilmelding knytt til rett BIN og versjon. Ingen automatisk retting.
- XSS frå rå HTML/rapport/metadata, CSRF, IDOR, SQL injection, zip traversal, permissions, rate-limit, backup restore, responsive layout, keyboard navigation.

## 14. Copilot: første oppgåve

Les dette dokumentet og `.github/copilot-instructions.md` før kode. Ein read-only `inspect_archive`-kontroll, importør og fixture-testar er implementerte. Den innleverte ZIP-en matchar oppgjeven arkivchecksum og alle 9 091 manifestførte filer, storleikar og SHA-256. Ei separat, byteverifisert arbeidskopi ligg i ignorert `data/source/`. Den deterministiske lokale indeksen omfattar alle 3 714 oppskriftene og held kjeldeproveniens og rå stadformer skilde frå visnings- og søkjefelt; siste `--apply` verifiserte manifestet og rapporterte kjende parser- og datakvalitetsavvik. Moderne browsing har inngangar etter sjanger, geografi, alfabet, tidfesting og innsamlar, forståeleg søkjemodus, fokusert lesing, TSB-gruppering, samanlikning med nabo-BIN og søk, utskrift og ei bevart klassisk vising. Stadkoplingane er automatiske område- og namnetreff, ikkje fagleg geokoding, og indeksen er ikkje ei tapsfri tekstutgåve eller produksjonsdatabase. Før offentleg bruk krevst fagleg kontroll av importavvik, rettsavklaring, godkjend geografisk kjelde og redaksjonell/produksjonsinfrastruktur. Ikkje last opp arkivet til GitHub eller ekstern teneste før eksplisitt løyve.

Uavklarte avgjerder: publiseringsrettar og historisk/ny kreditering; ansvarleg institusjon og redaksjon; omfang utover 1997-leveransen; godkjend geografisk datakjelde; hosting/budsjett; identitets- og MFA-løysing; redaksjonell godkjenningspolicy og eventuelle personvernkrav; endeleg design/namn/domene. Forslag i denne fila er arkitekturval, ikkje avtalar eller verifisert produksjonsfunksjonalitet.

## Publisering (GitHub Pages)

Eigaren stadfesta 30. november 2026 at balladetekstane og originalarkivet kan publiserast offentleg. Nettsida er statisk og vert publisert med `.github/workflows/pages.yml` ved push til `main`. Arbeidsflyten set saman `index.html`, `assets/`, `data/derived/archive-data.js`, `data/derived/area-index.js` og det utpakka originalarkivet i `data/source/` (for den klassiske 1997-visinga). Kjelde-ZIP-en og Kartverket-cachar vert haldne utanfor Git.

Første publisering:

1. `gh auth login`
2. `gh repo create ballade --public --source . --push`
3. På GitHub: *Settings → Pages → Build and deployment → Source: GitHub Actions*.

Sida vert då tilgjengeleg på `https://banjohans.github.io/ballade/`. Etter ny import (`tools/import_archive.py --apply`, `tools/reconcile_geography.py --apply`, `tools/build_area_index.py`) må versjonsparameteren `?v=` i `index.html` aukast, slik at lesarar får nye filer. «Meld feil» opnar ein e-post til post@lurenstudio.no; sida lagrar ingen meldingar.

