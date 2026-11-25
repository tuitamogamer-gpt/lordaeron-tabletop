# Prozori koji se sklanjaju i podjela pogodaka protiv Nefariana · 25. 11. 2026.

Prijava: „Generalno za igrača je bitno da se svaki dodatni UI prozor eventa može minimize da se vidi mapa. I za kockice isto, čudno ih labeluje kad je attrition u pitanju, ja to samo poklikćem. Tipa vs Nefarian kad iz dmg ide u attrition pa tamo ispiše neke kockice.”

## Šta je nađeno

### Prozori odluka

- Prozor odluke (izbor iz Event karte, podjela nagrade, novi talent, aukcija) prekriva cijeli sto i **nije se mogao skloniti** dok se ne odgovori.
- Ostali prozori su to već imali: borba ima „Back to map”, odluke na mapi „Look at the table”, a Party plan, poziv saveznika i kartice se zatvaraju.

### Pogoci protiv Nefariana

- Nefarian propušta onoliko ranged i melee pogodaka koliko crvenih i plavih kockica pokazuje 8. Ostali pogoci postaju attrition, a koji, bira igrač.
- Igra je nudila **po jedno dugme za svaki izbor kockica**. Sva su pisala „Bank successful hits”, a razlikovala su se po redu „To attrition: #2, #5, #9”: to su brojevi koje kockice imaju unutar programa.
- U primjeru iz prijave (četiri pogotka, jedna osmica) bila su četiri dugmeta, a dva para su radila isto: svejedno je koja od dvije plave sedmice ide u attrition.
- Nigdje nije pisalo zašto pogoci uopšte idu u attrition.
- Uz mnogo pogodaka dio izbora se nije ni nudio: lista je stajala na 64 kombinacije.

## Šta je sada

### Prozori odluka

- Svaki prozor odluke ima dugme **Look at the table** (tipka **Esc**).
- Prozor se spušta u dugme **Back to the decision** s nazivom odluke („Traveling Merchants”, „Party rewards”, „New talent”…). Sto se vidi i može se pregledati: mapa, likovi, questovi, trgovac.
- Klik na to dugme vraća prozor tamo gdje je stao.
- Sljedeća odluka otvara svoj prozor, i kad je prethodna bila spuštena.
- Ako je preko prozora otvorena kartica, Esc prvo zatvara nju.
- Na telefonu dugme ima svoj red iznad naslova.

### Pogoci protiv Nefariana

- Nudi se **jedno dugme za svaku stvarno različitu podjelu**, nazvano po onome što radi:
  - „1 ranged hit strikes” · „2 ranged + 1 melee hits become attrition”
  - „1 melee hit strikes” · „3 ranged hits become attrition”
- Uz naziv stoji po jedan znak kockice u boji za svaki pogodak koji udara.
- Iznad dugmadi piše pravilo s brojevima te runde: „Nefarian lets through one ranged or melee hit for each red or blue die showing 8: 1 of these 4. The other 3 become attrition, which strikes with the melee hits. Choose which hit strikes.”
- Kad postoji samo jedna podjela (nema nijedne osmice, ili su svi pogoci iste vrste), nema šta birati: korak ide sam, kao ostali knjigovodstveni koraci, uz isto objašnjenje.
- Od svake vrste u attrition idu najniže kockice. Ishod je isti koju god od jednakih kockica igra uzme.
- Opis kockice (kad se pokazivač zadrži na njoj) više ne nosi interni broj.

## Šta nije dirano

- **Pravila.** Dostupni su isti ishodi kao prije: svaki raniji izbor kockica završava kao jedna od ponuđenih podjela (provjereno testom na pet bacanja).
- **Najave događaja** (karta koja se na nekoliko sekundi pokaže nasred stola) nisu prozor odluke: prolaze same, klik ih preskače, a Esc preskače sve.
- Prikaz Kel’Thuzadovog i Kazzakovog pravila o attritionu nije mijenjan.

## Provjera

- **1.909 testova** (bilo ih je 1.899). `npm run build` i `npm run check:render` prolaze.
- **10 novih testova** u `tests/table-windows.test.tsx`:
  - podjela pogodaka: primjer iz prijave daje dvije podjele umjesto četiri dugmeta; nijedan ishod nije izostavljen; najniže kockice i kockica čiji pogodak moć šalje u drugu kutiju; jedna podjela ide sama; bez podjele kad osmice pokrivaju pogotke i protiv drugih protivnika; natpisi, objašnjenje i klik u prozoru borbe;
  - prozor odluke: dugme i Esc, Esc uz otvorenu karticu, bez dugmeta kad se prozor nema gdje skloniti; u cijeloj kampanji spuštanje, usidreno dugme, povratak i novi prozor za sljedeću odluku.
- **U pregledniku**:
  - primjer iz prijave prije i poslije (četiri dugmeta s brojevima, pa dva s opisom), na 1440×900 i 390×844; klik na podjelu nastavlja borbu na korak Defense;
  - spuštanje i povratak u šest vrsta prozora na 1440×900 (trgovci, talent, nagrada, aukcija, New Horizons, profesije) i u četiri na 390×844 (trgovci, talent, nagrada, Another Path to Power), bez vodoravnog skrolanja; Esc spušta prozor.
- **Nije provjereno**:
  - borba protiv Nefariana nije odigrana do kraja s novim izborom, samo jedan korak;
  - slučaj s jednom podjelom koji ide sam viđen je samo u testu;
  - aukcija, New Horizons i profesije nisu gledani na telefonu.

## Fajlovi

- `src/rules/legal.ts`: jedna naredba za svaku podjelu pogodaka (`hitDivisions`).
- `src/campaign/hit-choices.ts` (novo): riječi za podjelu i objašnjenje pravila.
- `src/campaign/Combat.tsx`, `src/campaign/D8.tsx`: natpisi dugmadi, objašnjenje, opis kockice.
- `src/campaign/WorldDecision.tsx`, `src/Campaign.tsx`: dugme „Look at the table”, Esc i usidreno dugme za povratak.
- `src/campaign/visible-choices.css`: izgled dugmadi.
