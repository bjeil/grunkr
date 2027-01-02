# Grunkr

Personlig økonomi-app (local-first PWA) med **Felles kontoer**, flerperson-budsjett, **versjonskontroll** (utkast, sammenligning/diff, publisering og arkiv), samt frittstående kalkulatorer for **Lån** og **Sparing**.

Synkroniserer automatisk mot Supabase-skjemaet **`grunkr`** i **`sandbox`**-prosjektet (`afhwprvvkmsdqhlhppkj`) med innlogging.

Implementerer og videreutvikler idéen **Økonomi** (Grunkr) fra [`bjeil/notes`](https://github.com/bjeil/notes/blob/main/docs/ideas/okonomi.md).

## Funksjoner

- **Innlogging & Supabase-synkronisering**:
  - Starter med innloggingsskjerm (støtter full e-post som `bjorn_og_kristin@grunkr.app` eller kort brukernavn som `bjorn_og_kristin`).
  - Støtter også **«Fortsett lokalt uten innlogging»** for ren offline/lokal bruk i nettleseren (IndexedDB).
  - Synkroniserer versjonerte budsjett- og felleskonto-snapshots mot `grunkr.plan_versions` i Supabase med pull-før-push og server-side last-write-wins (LWW).
  - Ved innlogging på en ny enhet trekkes eksisterende skyversjoner ned *før* eventuell første startversjon opprettes.
- **Versjonskontroll (utkast → diff → produksjon)**:
  - Opprett et eller flere **utkast** basert på gjeldende produksjonsversjon eller en arkivert versjon.
  - Rediger både **Felles kontoer** og personlige **Budsjett** i utkastet uten å påvirke produksjon.
  - **Sammenlign med produksjon (diff)**: se nøyaktig månedlig påvirkning per person, endrede/nye/fjernede personer, felleskontoer, fellesutgifter (med per-person Δ) og personlige budsjettposter.
  - **Publiser til produksjon**: fremmer utkastet til ny produksjonsversjon og arkiverer forrige produksjon atomisk i historikken (skrivebeskyttet).
- **Felles kontoer**:
  - Grupper gjentakende utgifter på flere felleskontoer (f.eks. **FELLES BOLIG** og **FELLES BK**) fordelt på flere personer (f.eks. BE, KL og AME).
  - Fire fordelingsregler: **Likedeling** (alle eller utvalgte), **Eierandel** (normaliserte vekter, f.eks. 4 / 2 / 3), **Prosent (%)** og **Faste beløp** (inkl. negative avregninger som skattefordel `-436 / +436`).
  - Gruppeseksjoner, delsummer per konto og samlet **Sum felles**-oversikt.
- **Redigerbart personlig budsjett for flere personer (Budsjett)**:
  - Personlige budsjetter per person (samt samlet oversikt) med avkrysningsbokser for hvilke felleskontoer som skal inngå i den enkeltes budsjett.
  - Faste (gjentakende) og engangs poster, direkte redigering i tabellen, overstyring/hopping over enkeltmåneder, **Angre**-toast, CSV-import og SVG-diagrammer.
- **Lån (frittstående kalkulator)**:
  - Annuitets- og serielån med hurtigvalg (*Boliglån*, *Billån*, *Studielån*), terminhyppighet, gebyr, effektiv årsrente (IRR), «Hva hvis»-scenarioer, SVG-graf og sammenleggbar nedbetalingsplan med CSV-eksport.
  - Lagres lokalt i nettleseren (`localStorage`) – helt frakoblet budsjettet og databasen.
- **Sparing (frittstående kalkulator)**:
  - Rentes-rente-kalkulator for sparing og investering med hurtigvalg (*Sparekonto*, *Indeksfond*, *Langsiktig*), startbeløp, månedlig sparing, forventet avkastning, inflasjonsjustert realverdi, 4%-regel uttak, «Hva hvis»-sammenligning, SVG-vekstgraf og årlig tabell.
  - Lagres lokalt i nettleseren (`localStorage`).
- **Innstillinger & sikkerhetskopi**:
  - 3-valgs fargetema (**System / Lys / Mørk**).
  - Administrer budsjettkategorier, eksporter CSV, og eksporter/importer full JSON-sikkerhetskopi (støtter v3 med full versjonshistorikk samt eldre v1/v2-sikkerhetskopier).
  - Synkroniseringsstatus, manuell **Synk nå**, **Logg ut** og migrering av lokale versjoner til skykonto.

## Teknisk stack

- **React 18** + **TypeScript** + **Vite 6**
- **Ren CSS** med CSS-variabler og `light-dark()`
- **Håndlagde SVG-diagrammer** (`src/components/SvgCharts.tsx`)
- **Dexie 4 (IndexedDB, v3)** for offline-first lokal lagring og automatisk migrering fra v1/v2
- **`vite-plugin-pwa`** (manifest, service worker og offline-caching)
- **`@supabase/supabase-js` v2** (koblet mot Postgres-skjemaet `grunkr`)
- **Vitest 2** + jsdom + React Testing Library + `fake-indexeddb`

## Lokal utvikling og tester

```bash
npm install
npm run dev      # starter lokal dev-server på http://localhost:5173/grunkr/
npm test         # kjører enhets- og komponenttester (Vitest)
npm run build    # type-sjekk (tsc -b) + produksjonsbygg
npm run icons    # regenererer PNG-ikoner fra public/icons/icon.svg
```

## Supabase-oppsett (`grunkr` i `sandbox`)

Appen er som standard konfigurert mot `sandbox`-prosjektet (`afhwprvvkmsdqhlhppkj`) og skjemaet `grunkr` (kan overstyres med `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, eller slås av lokalt med `VITE_LOCAL_ONLY=true`).

Migrasjoner i [`supabase/schema.sql`](supabase/schema.sql):

- `grunkr.plan_versions` (ny i v3): lagrer versjonerte snapshots (`production`, `draft`, `archived`) som JSONB med RLS (`to authenticated`, `user_id = (select auth.uid())`) og LWW-trigger.
- Eldre tabeller (`categories`, `budget_items`, `people`, `shared_accounts`, `shared_expenses`, `loans`, `savings_goals`, `net_worth_items`, `net_worth_snapshots`) beholdes urørt for bakoverkompatibilitet.

## Deployment (GitHub Pages)

Repoet inneholder `.github/workflows/deploy-pages.yml` som bygger og deployer til GitHub Pages (`https://bjeil.github.io/grunkr/`) ved push til `main`.
