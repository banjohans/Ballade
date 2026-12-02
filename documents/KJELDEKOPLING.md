# Balladearkivet – avstemming mot KulturNav og SAMLA

## 1. Oppdrag

Implementer eit etterprøvbart system for å kople dei 3 714 balladeoppskriftene i Balladearkivet til autoritetsregister, arkivdokument og digitaliserte originalkjelder.

- Repository: https://github.com/banjohans/Ballade
- KulturNav: https://kulturnav.org/078da621-8517-4331-90a3-87dfa8193511
- SAMLA: https://samla.no/viewer/typekatalog/balladar/

Les eksisterande README.md, importverktøy, datamodell og brukargrensesnitt før implementering. Tilpass løysinga til eksisterande arkitektur. Start med GitHub Pages og statisk genererte koplingsdata; ikkje innfør ein backend utan særskilt behov.

**Hovudprinsipp: Det er betre med ei manglande lenkje enn ei feilaktig kjeldekopling.**

## 2. Resultat frå førebels avstemming

Ei tidlegare maskinell samanlikning av filnamna i GitHub-treet (tree SHA `4546819e710459099e80a41bd07322a5d8bb8893`) mot ei manuelt samanstilt liste på 183 TSB-kodar frå SAMLA gav følgjande resultat. Tala er ein førebels baseline, ikkje ein verifisert eksport frå SAMLA. Hent katalogen på nytt og reproduser tala før publisering.

| Gruppe | Lokale typar | Oppskrifter | Felles typar | Oppskrifter med typetreff |
|---|---:|---:|---:|---:|
| A – Naturmytiske | 42 | 1051 | 30 | 1006 |
| B – Legendeviser | 12 | 161 | 9 | 141 |
| C – Historiske | 13 | 68 | 3 | 34 |
| D – Riddarballadar | 102 | 1087 | 76 | 995 |
| E – Kjempe- og trollballadar | 36 | 790 | 28 | 757 |
| F – Skjemteballadar | 34 | 557 | 27 | 540 |
| Totalt | 239 | 3714 | 173 | 3473 |

Førebels typetreff: 93,5 %. 241 oppskrifter utan typetreff. Dette er **ikkje** stadfesta koplingar til individuelle originalmanuskript.

Ti kodar i den førebelse SAMLA-lista utan lokale oppskrifter: D 154, D 231, D 289, D 347, D 354, E 7, E 102, E 162, F 33, F 46. Verifiser desse på nytt. F 33 og F 46 finst ifølgje README i historiske variantlister utan tilhøyrande primærfiler. Ikkje importer eller omklassifiser materiale automatisk.

KulturNav-datasettet og komplette dokumentmetadata frå SAMLA vart ikkje henta i den førebelse undersøkinga. Ingen individuelle manuskriptkoplingar vart stadfesta.

## 3. Kjeldedata og identitet

Lokale originalfiler ligg under `data/source/balladearkivet/tekster_html/`. Kvar oppskrift har ei primærfil og ei `_fnote.html`-fil. Ikkje tel desse som to oppskrifter. Bruk eksisterande importør og avleidde data der det er mogleg; kontroller mot råfilene.

| Felt | Funksjon |
|---|---|
| BIN | Unik lokal oppskriftsidentitet; lagrast som tekst med leiande nullar |
| TSB | Balladetype, ikkje identitet til oppskrift |
| SIGNATUR | Arkivsignatur og eventuell side-/delreferanse |
| SAMLAR | Samlar |
| KJELDE | Ofte informant eller kjeldeopplysning; tolk i kontekst |
| DATO | Datering, inkludert intervall og uvisse |
| STAD | Stad, med historiske former |
| OTITTEL | Originaltittel |
| Sluttnote | Supplerande kjeldeopplysningar, kopiar, trykte utgåver og merknader |

`NAMN` kan også markere personnamn inne i sjølve balladeteksten og må ikkje ukritisk brukast som informantfelt.

Hald skilde identitetar for balladetype, oppskrift, arkivdokument og side/dokumentdel. Ei oppskrift kan ha fleire kjelder; eit dokument kan innehalde fleire oppskrifter. Skil original, avskrift, trykt utgåve og relatert materiale.

## 4. Innhenting av eksterne data

### KulturNav

Undersøk den oppgjevne katalogen og offisiell dokumentasjon for API og eksport (JSON, CSV, RDF/XML). Fastslå katalogens faktiske innhald, datamodell, lisens, versjon og identifikatorar. Hent alle relevante autoritetspostar med TSB-kode, permanent URI/UUID, namn, alternative namn og eventuelle dokumenterte ekvivalensrelasjonar. Følg paginering. Ikkje konstruer UUID-ar eller føreset at katalog-ID er ID til ei individuell balladetype.

### SAMLA

Undersøk offisiell dokumentasjon, typekatalog, metadataeksport, dokument-ID, permanente lenkjer og eventuelle sideidentifikatorar eller IIIF-manifest. Hent om mogleg strukturerte metadata med TSB, arkivinstitusjon, signatur, samlar, informant, stad, dato, dokumentreferanse og sidereferanse.

Prioriter offisiell eksport eller API. Respekter bruksvilkår, lisens, robots-reglar og rate limits. Bruk lokal cache, avgrensa samtidige førespurnader, timeout og backoff ved 429/503. Ikkje køyr omfattande nettskraping dersom dette ikkje er tillate eller forsvarleg. Ved manglande tilgang: lag ein importør for lokalt leverte CSV/JSON/XML-filer, dokumenter kva som manglar og fullfør dei delane som kan verifiserast. Ikkje omgå tilgangskontroll.

Lagre proveniens for datasett: kjelde-URL, hentetidspunkt, lisens, SHA-256, eventuell versjon og tal på postar. Ikkje publiser råmetadata utan avklarte vilkår.

## 5. Normalisering og avstemming

### A. Balladetype

Normaliser TSB deterministisk: `a038` → `TSB A 38`, `d061b` → `TSB D 61B`. Bevar råverdien. Handter suffiks, leiande nullar og mellomrom utan å slå saman ulike typar. Dokumenter avvik og eventuelle autoritative alias. Eksakt unik TSB-match kan godkjennast maskinelt på typenivå. Konfliktar og duplikat skal flaggast.

Opprett KulturNav-lenkje til den konkrete autoritetsposten og SAMLA-lenkje til den faktiske typevisinga eller eit verifisert TSB-søk. Eit døme på søkjemønster som må testast:

`https://samla.no/viewer/term/-/NORM_RefCode%3A%22TSB%20A%2038%22/1/-/-/`

Ikkje merk ei slik søkjelenkje som originalkjelde.

### B. Dokument og side

Normaliser arkivsignatur i separate, avleidde felt. Skil institusjon, samling, serie, dokumentnummer, side/folio, dokumentdel og merknad. Bevar råsignaturen. Ikkje fjern signifikante bokstavar, romartal eller foliosuffiks. Bruk dokumenterte alias for institusjonar og samlarar, ikkje laus tekstlikskap som identitet.

Generer kandidatar primært etter arkivinstitusjon og signatur. Bruk TSB, informant, samlar, dato, stad, originaltittel og eventuell transkripsjon som uavhengige kontrollsignal. Manglande felt er ikkje motstrid. TSB-konfliktar skal ikkje løysast automatisk. Kandidatar med andre TSB-kodar kan vere relevante ved historisk omklassifisering, men krev fagleg kontroll.

| Status | Krav | Publisering |
|---|---|---|
| `type_match` | Eksakt, eintydig TSB | Lenkje til balladetype |
| `document_match` | Eintydig arkividentitet med dokumentert samsvar; ingen uavklarte konfliktar | Lenkje til dokument, ikkje stadfesta manuskriptside |
| `page_match` | Dokumentidentitet og verifisert side/del som faktisk svarar til oppskrifta | Direkte kjeldelenkje med presisjonsmerking |
| `candidate` | Delvis samsvar eller tekstleg likskap | Berre redaksjonell kø |
| `ambiguous` | Fleire plausible kandidatar eller konflikt | Ingen automatisk publisering |
| `unmatched` | Ingen tilstrekkeleg dokumentasjon | Ingen kjeldelenkje |

Skil `match_level` frå `review_status` (automatisk, ventar på kontroll, manuelt godkjend, avvist). Ei gyldig URL eller høg likskapsskår er ikkje bevis på kjeldeidentitet. Ikkje bruk KI-genererte arkivsignaturar eller lenkjer. Eventuell fuzzy matching skal berre rangere kandidatar. Automatiske dokument-/sidekoplingar må først validerast på eit manuelt kontrollert utval.

## 6. Konkrete testtilfelle

Desse fem oppskriftene vart lesne direkte frå GitHub, og er eigna som startpunkt for ein pilot på TSB A 38 (Horpa). Signaturane er rå kjeldereferansar, ikkje stadfesta eksterne treff.

| BIN | Samlar | SIGNATUR |
|---|---|---|
| 0171 | M.B.Landstad | NFS M.B. Landstad 13, 10-13.(Renskrift) |
| 0172 | Sophus Bugge | NFS DFS III, 112. (NFS, kopi). |
| 0173 | Jørgen Moe | NFS Jørgen Moe 10, 6b-6e. |
| 0174 | Ludv.M.Lindeman | UBO ms.oktav 1740, s. 17-21, |
| 0175 | Ludv.M.Lindeman | UBO No. Musikksamling, eske 203, "Mel. opt. og samlede 1864", nr. 33 |

Test særleg kopiar, renskrifter, foliosider og kjelder utanfor SAMLA. Ikkje tving UBO- eller andre eksterne kjelder inn i SAMLA. Gjer datamodellen utvidbar for Digitalarkivet, Nasjonalbiblioteket og andre arkiv.

## 7. Dataarkitektur og implementering

Tilpass filnamn til eksisterande prosjektkonvensjonar. Føreslått struktur:

```text
data/derived/
  kulturnav-types.json
  source-links.json
  verified-links.json
  source-reconciliation-report.json
  review-queue.csv
tools/
  import_kulturnav.py
  import_samla.py
  reconcile_sources.py
  validate_links.py
tests/
  test_source_reconciliation.py
```

Ekstern råcache kan liggje utanfor Git. Bruk Python og eksisterande verktøykjede, med låste avhengnader ved behov. Generer deterministiske, stabilt sorterte resultat. Import og avstemming skal vere idempotente. Bruk atomisk filskriving og skil maskinelle forslag frå manuelt godkjende/avviste koplingar. Ein ny import må aldri overskrive redaksjonelle avgjerder; flagg utdaterte eller motstridande avgjerder.

Eksempel på skjema (illustrativt, utan oppdikta ekstern ID):

```json
{
  "local_bin": "0171",
  "tsb_raw": "a038",
  "tsb_normalized": "TSB A 38",
  "signature_raw": "NFS M.B. Landstad 13, 10-13.(Renskrift)",
  "links": [],
  "match_level": "unmatched",
  "review_status": "pending"
}
```

Kvar lenkje skal ha kjeldesystem, ekstern ID, URL, relasjonstype, presisjonsnivå, grunnlag/evidens, regelversjon, importreferanse, kontrollstatus og eventuell redaktør, dato og grunngjeving. Tillat fleire lenkjer per BIN. Koplingar på typenivå kan liggje separat og arvast i visinga.

## 8. Brukargrensesnitt

Legg til ei diskret kjeldeseksjon i eksisterande oppskriftsvising. Skil tydeleg mellom:

- «Balladetype i KulturNav»
- «Andre oppskrifter av same balladetype i SAMLA»
- «Tilhøyrande arkivdokument»
- «Stadfesta originalkjelde / manuskriptside» (berre der relasjonen faktisk er dokumentert)

Vis originalsignatur uendra, også når lenkje manglar. Vis eventuell avskriftsrelasjon og kontrollstatus. Gjer det mogleg å melde feil og foreslå ei kjeldelenkje via eksisterande tilbakemeldingsløysing. Forslag skal ikkje publiserast utan kontroll. Bruk trygge eksterne HTTP(S)-lenkjer og eksisterande design, mobiltilpassing og språk. Ikkje krev nettverkssøk i SAMLA for kvar sidevising; bruk statisk genererte koplingar.

## 9. Testar og kvalitetskrav

- Verifiser at alle originalfiler framleis samsvarar med `source-manifest.csv`; ingen endring i original HTML eller kjeldetekst.
- Kontroller 3714 unike BIN mot gjeldande import, 239 lokale TSB-kodar som historisk baseline, `_fnote`-par og leiande nullar.
- Test TSB-suffiks, samlingsalias, signaturskiljeteikn, romartal, sideintervall, folio og fleire dokument med liknande signatur.
- Test at fleire kandidatar, manglande metadata, ukjende institusjonar og konfliktar ikkje blir falske positive.
- Test at godkjende og avviste koplingar overlever ny import.
- Test URL-skjema, faktiske mål og skilje mellom type-, dokument- og sidelenkje. Handter mellombelse nettverksfeil utan å slette gyldige koplingar.
- Kontroller eit stratifisert manuelt utval av automatisk kopla dokument og sider før publisering; rapporter presisjon, utvalsstorleik og observerte feil. Dersom feil blir funne, skjerp reglane og test på nytt. Ikkje påstå 100 % presisjon utan grunnlag.
- Lag rapport over dekningsgrad per gruppe, institusjon og koplingsnivå, konfliktar, uavklarte postar, manglande metadata, datakjelder og importfeil. Skil talet på oppskrifter med lenkje frå talet på lenkjer.

## 10. Arbeidsrekkjefølgje og leveranse

1. Inspiser repo og eksisterande importer. Hent og valider eksterne data dersom tilgang og vilkår tillèt det.
2. Reproduser TSB-avstemminga; dokumenter avvik frå førebels baseline. Implementer verifiserte typekoplingar til SAMLA og KulturNav kvar for seg.
3. Køyr pilot på Horpa (103 lokale oppskrifter), med dei fem signaturdøma ovanfor. Test dokument-/sideidentitet og feiltilfelle.
4. Køyr full avstemming på alle oppskrifter dersom tilstrekkelege metadata er tilgjengelege. Generer kontrollkø, rapport og separate publiserbare koplingsdata.
5. Integrer kjeldeseksjon i eksisterande UI og køyr testar. Dokumenter lokale kommandoar for ny import og avstemming i README.
6. Lever endringar på eigen grein med oversikt over filer, testresultat, faktiske dekningstal, uavklarte tilgangs-/lisensspørsmål og eventuelle manuelle oppgåver. Ikkje slå saman eller publiser uverifiserte kjeldekoplingar.

Dersom komplett ekstern metadata ikkje er tilgjengeleg, lever fungerande importgrensesnitt, verifiserte typekoplingar og rapport om blokkeringa. Ikkje fyll hol med oppdikta data. Målet er eit varig, reproduserbart kjelderegister som også kan vere nyttig for arkivinstitusjonane sjølve.

## 11. Første SAMLA-kopling (2026-12-02)

Oppskriftsvisinga har no eit SAMLA-søk på oppskrifta si TSB-kode. Søkemønsteret `NORM_RefCode:"TSB A 38"` er testa mot SAMLA og returnerte 17 treff. Lenka er ei kopling på typenivå og eit søk etter relatert materiale, ikkje ei stadfesting av at eit bestemt dokument inneheld oppskrifta. Direkte søk på ei rå arkivsignatur gav ikkje presise nok treff til å publisere som kjeldelenkje. Individuelle dokument- og sidekoplingar krev framleis kontroll mot metadata og kjeldegrunnlag.
