# Rat, bounty i zajednički dogovor · 24. 11. 2026.

Prijava: „1 member stoji na war, drugi dođe na flight path i war preko 1 akcije, a preko druge se vrati odakle je došao, a ovaj što stoji na war stalno pass… priest + warrior je combo. Dakle sredi war i generalno saradnju botova sa botovima, i igrač sa botom. Npr. kad ima war, igrač da može reći botu: radimo sad to i to. Ako protivnik ima bounty, otvori se opcija za to i sl.”

## Šta je nađeno

### Rat: držač dođe i ode

- **Reproducirano tačno kako je prijavljeno.** Ratnik stoji na jednom ratnom polju; sveštenik s 1 zdravljem dođe letom na drugo jednom akcijom, a drugom se vrati u grad. Sljedeći potez isto, i tako dok rat traje. Ratnik za to vrijeme propušta poteze („Holding this region…”).
- **Uzrok**: pravilo „ranjen lik (ispod 35 % zdravlja) povlači se u grad” vrijedilo je i za lika koji drži ratnu stražu. Hod do straže je vrijedio više od povlačenja, a povlačenje više od ostanka, pa se lik vrtio između grada i straže i nikad se nije odmorio.
- Uz to je razlog poteza bio pogrešan: dok se povlačio, pisalo je „Going to hold … for the War”.

### Rat: jedan držač stoji sam

- Svaki od dva držača je rat vagao **samo prema vlastitim alternativama**. Ako je jedan imao bolji posao (quest), drugi je i dalje stajao na svom polju i propuštao, potez za potezom, čekajući partnera koji ne dolazi.

### Bounty

- **Botovi nisu znali za bounty.** PvP protiv označenog protivnika vrijedio im je isto kao svaki drugi PvP: skoro ništa. Karta daje 3 XP svakom liku frakcije koja prva pobijedi označenog protivnika.

### Igrač i bot

- Igrač je u Party planu mogao imenovati quest ili bossa, ali **ne i ono što stol sam ponudi**: ratno polje, bounty, Kazzakov token.
- Kad igrač i bot hoće rat zajedno, nije bilo načina da se to kaže: bot je računao na igračevog lika samo ako ovaj već stoji na ratnom polju.

## Šta je sada

### Rat

- **Lik na straži je ne napušta**, ni radi oporavka ni radi kupovine. Ranjen se odmara tamo gdje stoji („Recovering 2 health while holding a region for The Andorhal War”).
- Isto vrijedi za lika koji stoji uz borbu po koju je došao.
- **Rat drže dvojica ili niko.** Držač uzima svoje polje samo ako ga uzima i drugi: zato što mu rat vrijedi više od onoga što bi inače radio, zato što je to igračev lik koji već stoji tamo, ili zato što mu je polje dogovoreno. Tako niko ne stoji sam.
- Povlačenje u grad ostaje za ranjenog lika koji ništa ne drži, i sada kaže šta radi: „Falling back to town to recover: Zowka is at 1 of 3 health.”

### Bounty

- **Označeni protivnik je cilj kao i quest**: bot zna gdje je, koliko vrijedi (3 XP za svakog lika frakcije, ko god se borio) i kolike su šanse, pa ide na njega kad se isplati.
- Cilj prati protivnika: dogovor „idemo na njega” vrijedi iz poteza u potez iako se on kreće.

### Party plan: „On the table now”

Kad stol nešto ponudi, na vrhu prozora **Party plan** stoji traka s jednim dugmetom:

- **Rat**: naziv, koja dva polja treba držati i šta se dobija, pa prijedlog ko šta drži: „Together: Burbon holds Ambermill and Artumnis holds Shining Strand.” Dugme **Hold it together** to dogovori za oba saveznika.
  - S jednim saveznikom: „Sofeea holds Balnir Farmstead · you take Corrahn’s Dagger.” Drugo polje je tvoje.
  - Biraju se saveznici s najmanje hoda.
  - Ako na polju stoje plava stvorenja koja saveznik sam ne može pobijediti, traka to kaže: „Blue creatures stand in Ambermill: Burbon alone would likely lose to them, and will not walk in.”
- **Bounty**: „Bounty on Brandon Lightstone. Defeat Brandon in PvP and every one of your characters gains 3 XP. Brandon is in Tarren Mill.” Dugme **Go after him** šalje saveznike na njega.
  - Traka upozorava i na bounty na tvojoj strani: „The bounty on your side is on Sofeea…”
- Poslije dogovora dugme piše **Agreed**, a red svakog saveznika kaže šta radi.
- Saveznik kojem je rečeno „Come with me” prvo se prebaci na „Go your own way”, jer onaj koji te prati nema svoj cilj.

### Party plan: ciljevi svakog saveznika

Pod „Objective and tactics” sada se, uz questove i bossove, nude i:

| Oznaka | Šta je |
| --- | --- |
| **War** | svako od dva polja rata: „Hold Balnir Farmstead” |
| **Bounty** | označeni protivnik |
| **Kazzak** | dva najbliža nepogledana Kazzakova tokena |

- Dogovoreno ratno polje saveznik drži dok rat traje; kad rat završi, opet bira sam.
- Ako jednom savezniku dogovoriš polje, drugi slobodan saveznik sam uzima drugo. Ako slobodnog nema, red kaže da se drugo polje očekuje od tebe („with Grumbaz in Corrahn’s Dagger”).
- Uz potez saveznik kaže „As agreed: going to hold Corrahn’s Dagger for The Domination War…”.

## Šta nije dirano

- **Pravila igre.**
- **Kombinacije klasa** (npr. sveštenik uz ratnika): „priest + warrior je combo” sam shvatio kao opis družine u prijavljenoj partiji, ne kao zahtjev da botovi posebno uparuju te klase. Botovi i dalje biraju s kim idu po izgledima borbe.
- Traka ne nudi ostale događaje (Hatreds, Cleanse, kuga). Kazzakovi tokeni su samo u ciljevima saveznika, ne i u traci.
- Odbrana vlastitog označenog lika: bot ga ne sklanja od protivnika; traka samo upozorava igrača.

## Provjera

- **1.851 test** (bilo ih je 1.829). `npm run build` i `npm run check:render` prolaze.
- **22 nova testa** u `tests/party-table.test.tsx`:
  - rat: ranjeni držač se odmara na straži i rat bude dobijen; povlačenje u grad za lika koji ništa ne drži; oba držača ili nijedan, na četiri nivoa i četiri rasporeda (16 stanja);
  - dogovoreno ratno polje: jedan saveznik, oba, jedan uz igrača, i zaborav kad rat završi;
  - bounty: cilj samo za protivničkog označenog lika, prati ga kad se pomjeri, plaća cijelu frakciju, PvP na istom polju, dogovoren cilj;
  - ponude vijeća: oba ratna polja s udaljenošću, upozorenje za plava stvorenja, bounty, dva najbliža tokena, i ništa kad stol ništa ne nudi;
  - traka: rat jednim klikom za oba saveznika, stanje „Agreed”, jedan saveznik uz igrača, saveznik koji prati, bounty.
- **Prijavljeni slučaj** (ratnik na Hearthglenu, sveštenik s 1 zdravljem u Southshoreu, rat za Andorhal) odigran je prije i poslije:
  - prije: sveštenik tri poteza zaredom dođe i ode, rat ostaje;
  - poslije: sveštenik dođe, odmori se na polju, i rat je dobijen na kraju protivnikovog poteza.
- **Kontrolno mjerenje**: po četiri cijele AI kampanje protiv Kel’Thuzada i Nefariana, ista sjemena prije i poslije.

| | Prije | Poslije |
| --- | --- | --- |
| Ratova izvučeno / dobijeno | 6 / 6 | 6 / 5 |
| PvP izazova (svih osam partija) | 3 | 16 |
| Prosječan nivo u 24. potezu | 3,33 | 3,38 |
| Propuštenih akcija po partiji | 6,0 | 4,9 |
| Završenih questova po partiji | 20,8 | 19,8 |

- U kampanjama gdje igraju samo botovi ratovi su se i prije dobijali: prijavljena greška traži ranjenog držača. Šesti rat poslije izmjene nije dobijen jer je izvučen u 25. potezu; držači su stali na polja u 29., a partija je završila u 30.
- PvP izazova je pet puta više: botovi sada idu na označenog protivnika. Izgubljenih borbi nije više nego prije.
- **U pregledniku**: traka s ratom u sačuvanoj partiji (8. potez, The Silverpine War), dogovor jednim klikom i šta saveznici zatim odigraju, na 1440×900 i 390×844, bez vodoravnog skrolanja.
- **Nije provjereno**:
  - traka za bounty i oznake Bounty i Kazzak u pregledniku (samo testovima);
  - partija u kojoj igrač sam drži jedno ratno polje, a bot drugo, nije odigrana do kraja rata;
  - s kakvim ishodom botovi idu na bounty: PvP izazove sam samo brojao, nisam gledao ko ih dobija ni koliko ih je zbog bountyja, a koliko zbog drugih događaja;
  - osam kontrolnih partija je malo: razlike u nivou i questovima su unutar šuma.

## Fajlovi

- `src/ai/planner.ts`: lik na straži ostaje i odmara se; razlog povlačenja; PvP s bountyjem.
- `src/ai/strategy.ts`: rat drže dvojica ili niko; dogovoreno ratno polje; bounty kao cilj.
- `src/ai/orders.ts`: ratno polje i bounty kao dogovoreni ciljevi.
- `src/ai/council.ts`: ponuda ratnih polja, bountyja i tokena, s udaljenošću i upozorenjem.
- `src/campaign/PartyPlan.tsx`, `src/campaign/party-plan.css`: traka „On the table now” i oznake na ciljevima.
