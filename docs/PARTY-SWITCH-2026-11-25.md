# Akcija po akcija: ko je od mojih likova na redu · 25. 11. 2026.

Prijava: „Kad ne igra u mom timu bot, kad ja biram odluke za sve moje karaktere, da se mogu razdvojiti akcije. Ja se krećem jedno polje i hoću i drugog da dovedem na isto polje da možemo zajedno challenge, ali meni ne da: čeka da završim obje akcije. Mora ići jedna po jedna akcija, pa da onda mogu mijenjati svoje likove: ko ide gdje i šta radi.”

## Šta je nađeno

- **Pravila to dozvoljavaju.** Likovi frakcije na potezu igraju bilo kojim redom, akciju po akciju. Engine ništa nije blokirao.
- **Sto je sljedećeg lika nudio tek kad lik u ruci potroši obje akcije** („Grumbaz has finished both actions… Play Sofeea”).
- Dok lik ima još jednu akciju, do drugog se dolazilo samo klikom na njegov žeton na mapi (tri žetona na istom polju stoje jedan uz drugi) ili kroz panele Characters i Party controls. Ništa na stolu nije govorilo da se to može.
- Ponovljeno u pregledniku: prvi lik pređe jedno polje, a sto i dalje nudi samo njegovu drugu akciju.

## Šta je sada

- Uz akcije stoji traka **mojih likova frakcije koja je na potezu**: portret, polje na kojem lik stoji i dvije oznake preostalih akcija. Lik u ruci je istaknut.
- **Klik na lika** uzima ga u ruku: traka akcija je njegova. Traka stoji cijeli potez, od prve akcije.
- Tipka **N** ide na sljedećeg lika koji još ima akciju; lika bez akcija preskače.
- Lik bez akcija ostaje u traci, prigušen, i može se pogledati.
- Na računaru traka stoji tamo gdje je pisalo polje lika; ispod nje piše ime i polje lika u ruci. Ispod 1000 px širine ima svoj red iznad akcija, s imenima i poljima.
- Vidi se kad igrač vodi dva ili više likova frakcije na potezu. S jednim likom sve je kao prije.
- Igraču koji vodi obje frakcije traka pokazuje likove one koja je na potezu.

### Prijavljeni slučaj, korak po korak

1. Grumbaz: **Travel**, jedno polje (jedna akcija). U traci: Grumbaz, Nightmare Vale, jedna akcija.
2. Klik na **Sofeeu** u traci (ili tipka N).
3. Sofeea: **Travel** na isto polje.
4. **Challenge**: u prozoru izazova Grumbaz se nudi kao saborac („can join · 1 action left”).

## Šta nije dirano

- **Pravila.**
- Poruka „has finished both actions” s dugmetom „Play …” ostaje; klik na žeton lika na mapi i dalje bira lika.
- Saveznici botovi nisu u traci: oni igraju sami, prema dogovoru iz Party plana.
- U mapi preko cijelog ekrana („Interact with map”) trake nema: lik se bira prije otvaranja mape, ili klikom na njegov žeton.
- Na telefonu se uz dugmad Trade i Run AI vidi samo prva akcija, a ostale se listaju vodoravno. Tako je bilo i prije.

## Provjera

- **1.916 testova** (bilo ih je 1.909). `npm run build` i `npm run check:render` prolaze.
- **7 novih testova** u `tests/party-switch.test.tsx`:
  - pravila: jedan lik pređe polje, drugi dođe prvom akcijom, pa zajedno izazivaju drugom;
  - traka stoji od prve akcije, sa stanjem svakog lika;
  - drugi lik se uzima u ruku dok prvi još ima akciju, i njegove akcije su dostupne;
  - prozor izazova nudi prvog lika kao saborca;
  - tipka N i preskakanje lika bez akcija;
  - bez trake za igrača s jednim likom;
  - likovi frakcije na potezu za igrača koji vodi obje.
- Jedan stariji test (`tests/faction-control.test.tsx`) je usklađen: stanje lika u ruci sada čita iz trake.
- **U pregledniku**: prijavljeni slučaj je odigran na 1440×900 i 390×844 (četiri koraka gore, do ponude saborca). Traka stane bez skrolanja na 1280×720, 1440×900 i 1024×768, i bez vodoravnog skrolanja na 390×844 i 820×1180.
- **Nije provjereno**:
  - sama zajednička borba nije odigrana u pregledniku; test pravila ide do početka borbe s oba lika;
  - igrač koji vodi obje frakcije provjeren je samo testom;
  - igra u sobi s više igrača nije gledana.

## Fajlovi

- `src/campaign/Tabletop.tsx`: traka s igračevim likovima frakcije na potezu.
- `src/Campaign.tsx`: tipka N.
- `src/campaign/party-switch.css` (novo), `src/main.tsx`: izgled trake.
