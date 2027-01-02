# Grunkr

Personlig økonomi-app (local-first PWA) med enkel, direkte redigerbar budsjettoversikt, full lånekalkulator, sparemål, CSV-import av banktransaksjoner og nettoformue-oversikt.

Implementerer idéen **Økonomi** (Grunkr) fra [`bjeil/notes`](https://github.com/bjeil/notes/blob/main/docs/ideas/okonomi.md).

## Funksjoner

- **Shared accounts (Felleskontoer)**:
  - Grupper gjentakende utgifter på flere felleskontoer (f.eks. **FELLES BOLIG** og **FELLES BK**) fordelt på flere personer (f.eks. BE, KL og AME).
  - Støtter fire fordelingsregler: **Likedeling** (på utvalgte eller alle personer), **Eierandel** (normaliserte vekter, f.eks. 4 / 2 / 3), **Prosent (%)** (f.eks. 30/30/40 eller 25/25/50) og **Faste beløp** (inkl. negative avregninger som skattefordel `-436 / +436`).
  - Rediger navn, totalbeløp eller faste personbeløp direkte i tabellen, med gruppeseksjoner, delsummer per konto og samlet **Sum felles**-oversikt.
- **Redigerbart personlig budsjett for flere personer (Budsjett)**:
  - Opprett personlige budsjetter per person (samt samlet oversikt) og koble inn relevant andel fra **Shared accounts** med ett klikk (med utvidbar liste over utgiftspostene bak andelen).
  - Månedlige inntekter og personlige utgifter med kategorier (bolig, mat, transport, abonnementer, strøm & forsikring osv.).
  - Støtte for både **faste (gjentakende)** og **engangs** poster, med mulighet til å hoppe over eller overstyre en fast post kun for valgt måned.
  - **Direkte redigering rett i tabellen** – klikk på navn, kategori, type eller beløp og endre uten modaler. Hurtiginnlegging nederst i hver tabell.
  - Sletting med **Angre**-varsel (toast).
  - Månedsoversikt med inntekter, utgifter (felles + egne), gjenstår, sparerate %, stolpeoversikt per kategori (SVG) og 6-måneders trenddiagram (SVG).
  - **CSV-import av banktransaksjoner** med automatisk tegnsett-deteksjon (UTF-8 / Windows-1252), skilletegn (`;`, `,`, tab), kolonnevalg, nøkkelord-basert autokategorisering og duplikatvarsling.
- **Lånekalkulator (Lån)**:
  - Støtte for både **annuitetslån** og **serielån** med terminhyppighet (månedlig, kvartalsvis, halvårlig, årlig), termingebyr og startmåned.
  - Beregner terminbeløp (første/siste/snitt for serielån), total rente, total kostnad, effektiv årsrente (IRR) og rask sammenligning mellom annuitet og serie.
  - **«Hva hvis»-scenarioer**: ekstra innbetaling per termin, engangsavdrag ved valgt termin og renteendring (± prosentpoeng) – med direkte visning av spart rente og spart tid.
  - Grafisk SVG-visning av årlige avdrag, renter/gebyr og restgjeld (inkl. sammenligningskurve).
  - **Sammenleggbar nedbetalingsplan** (`<details>`) per år eller per termin med CSV-eksport.
  - Lagre flere lån og legg terminbeløp direkte inn i budsjettet med ett trykk.
- **Sparemål (Sparing)**:
  - Følg fremdrift, gjenstående beløp, månedlig sparing og estimert ferdigmåned per mål, med hurtiginnskudd (`+500`, `+1 000`, `+5 000`).
- **Nettoformue (Formue)**:
  - Inline-redigerbar oversikt over eiendeler og gjeld, gjeldsgrad %, knapp for å hente lagrede lån, månedspunkter (snapshots) og historisk SVG-linjegraf.
- **Innstillinger & sikkerhetskopi**:
  - 3-valgs fargetema (**System / Lys / Mørk**) med `color-scheme` og FOUC-beskyttelse.
  - Administrer budsjettkategorier (navn, type, farge).
  - CSV-eksport av budsjett, samt full JSON sikkerhetskopi og import.
  - Valgfri sky-synkronisering mot Supabase-skjemaet `grunkr` (pull-før-push LWW).

## Teknisk stack

- **React 18** + **TypeScript** + **Vite 6**
- **Ren CSS** med CSS-variabler og `light-dark()` (ingen tung CSS-rammeverk-avhengighet)
- **Håndlagde SVG-diagrammer** (`src/components/SvgCharts.tsx`)
- **Dexie 4 (IndexedDB)** for offline-first lokal lagring
- **`vite-plugin-pwa`** (manifest, service worker og offline-caching av fonter)
- **`@supabase/supabase-js` v2** (valgfritt, koblet mot Postgres-skjemaet `grunkr`)
- **Vitest 2** + jsdom + React Testing Library + `fake-indexeddb`

## Lokal utvikling og tester

```bash
npm install
npm run dev      # starter lokal dev-server på http://localhost:5173/grunkr/
npm test         # kjører enhets- og komponenttester (Vitest)
npm run build    # type-sjekk (tsc -b) + produksjonsbygg
npm run icons    # regenererer PNG-ikoner fra public/icons/icon.svg
```

## Lokal modus vs. sky-modus (Supabase)

Appen kjører **local-first uten innlogging** som standard: alle data lagres lokalt i nettleseren (IndexedDB).

Når `VITE_SUPABASE_URL` og `VITE_SUPABASE_ANON_KEY` settes ved byggetid (se `.env.example`), aktiveres valgfri pålogging og automatisk synkronisering under **Innstillinger** mot skjemaet `grunkr`. Du kan logge inn med enten full e-post (f.eks. eksisterende bruker i `sandbox`) eller et kort brukernavn (internt mappet til `<brukernavn>@grunkr.app`).

### Oppsett av Supabase-skjemaet `grunkr`

Skjemaet er opprettet i det delte Supabase-prosjektet **`sandbox`** (`afhwprvvkmsdqhlhppkj`) med migrasjonen `grunkr_schema` (tilsvarende [`supabase/schema.sql`](supabase/schema.sql)):

- 6 tabeller i skjemaet `grunkr`: `categories`, `budget_items`, `loans`, `savings_goals`, `net_worth_items`, `net_worth_snapshots`
- Row Level Security (RLS) aktivert med eier-policyer (`to authenticated`, `user_id = (select auth.uid())`)
- Minste privilegium: `usage` trukket tilbake fra `anon` og `public`
- Server-side last-write-wins trigger (`grunkr.enforce_lww_updated_at()`, `SECURITY INVOKER`, låst `search_path = ''`)

**Manuelle steg for å aktivere sky-modus i produksjon:**

1. I Supabase Dashboard (**sandbox** → **Project Settings → API → Exposed schemas**): legg til `grunkr`.
2. (Valgfritt) I **Authentication → Users → Add user**: opprett en `<brukernavn>@grunkr.app`-bruker med **Auto Confirm User** (eller bruk en eksisterende e-postbruker i `sandbox`).
3. I GitHub-repoet (**Settings → Secrets and variables → Actions → Variables**): legg til `VITE_SUPABASE_URL` og `VITE_SUPABASE_ANON_KEY` (publishable key).
4. Kjør workflowen **Deploy til GitHub Pages** på nytt.

## Deployment (GitHub Pages)

Repoet inneholder `.github/workflows/deploy-pages.yml` som bygger og deployer til GitHub Pages (`https://bjeil.github.io/grunkr/`) ved push til `main`. Aktiver GitHub Pages med kilde **GitHub Actions** under **Settings → Pages** i repoet.
