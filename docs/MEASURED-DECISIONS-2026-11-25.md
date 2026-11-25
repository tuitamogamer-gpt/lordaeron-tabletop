# Izmjerene odluke botova · 25. 11. 2026.

Zahtjev: „Nastavi poboljšanja, mjerenje strategije i odluka; mora da bude sve što bliže realnoj igri.”

Ovaj prolaz prvo mjeri, pa mijenja samo ono što mjerenje pokaže. Tri mjerenja su nova:

- **Revizija kampanja**: 12 cijelih AI kampanja od 30 poteza (po četiri protiv svakog Overlorda), sa svakom borbom, propuštenom akcijom i odmorom zapisanim uz razlog.
- **Kalibracija prognoze**: borbe uzete iz kampanja, svaka odigrana **deset puta** s različitim kockicama, uz ono što je bot za nju prognozirao. I borbe koje botovi inače odbijaju.
- **Posljednji pokušaj**: cijela frakcija dovedena pred Overlorda u potezima 25–30, svaka pozicija odigrana 20 puta.

## Šta je izmjereno

### Prognoza borbe je bila preoprezna u sredini

834 borbe, 8.340 odigravanja:

| Bot je prognozirao | Stvarno dobijeno (prije) | Stvarno dobijeno (poslije) |
| --- | --- | --- |
| 30–50 % (prosjek 41 %) | 54 % | 48 % uz prognozu 39 % |
| 50–70 % (62 %) | 69 % | 63 % uz 61 % |
| 70–85 % (78 %) | 88 % | 82 % uz 78 % |
| 85–95 % (91 %) | 94 % | 93 % uz 92 % |
| 95–100 % (98 %) | 99 % | 99 % uz 98 % |

- Uzrok: družina u stvarnoj borbi primi oko **četiri petine** prognoziranih rana. Liječi se i blokira tokom runde, a dobro bacanje završi borbu rundu ranije.
- U pojasu 30–95 % prognoza je bila niža od stvarnosti za 7,7 poena; poslije korekcije za 3,7 (960 novih borbi, 9.600 odigravanja).
- Odluka „boriti se ili ne” bila je tačna u oko 91 % uzorkovanih quest borbi i prije izmjene.

### Bossovi iz eventa: dva pravila nisu bila u prognozi

159 borbi, 1.590 odigravanja. Prognoza je bila previsoka za 3,7 poena, najviše protiv Spilskina:

- **Spilskin** briše attrition prije udarca; prognoza ga je brojala kao pogotke. Družine kojima je dala 51 % dobijale su 39 %.
- **Borelgore** svaku rundu skida dva ranged pogotka; prognoza to nije računala.

### Plava stvorenja: borbe bez izgleda

- U 12 kampanja botovi su 10 puta ušli u borbu s plavim stvorenjima kojoj su sami davali manje od 50 %. Dobili su 2.
- Dva uzroka:
  - novi quest postavi stvorenje na polje gdje lik već stoji (neizbježno, isto je i igraču);
  - lik uđe u polje računajući na saveznika koji taj potez više nema akciju, a do sljedećeg poteza saveznikov plan se promijeni.

### Crveni questovi se vuku prerano

- Frakcija je vukla crveni quest (nivo 4–5) čim joj prosjek dođe na 3,67: dva lika nivoa 4 i jedan nivoa 3.
- U četiri kampanje izvučeno je 15 crvenih questova, završena su 3. Žuti izvučeni u istim potezima završeni su u dva od tri slučaja.
- Nezavršen quest do kraja drži jedno od pet mjesta frakcije.

### Overlord u partiji od 30 poteza

- Botovi ga nisu napali nijednom u 12 kampanja. Pred završnu bitku svi se likovi obnavljaju, pa posljednji pokušaj ne bi koštao gotovo ništa.
- Zato je izmjereno šta bi taj pokušaj donio: frakcije prosječnog nivoa 3–4, odmorne i neodmorne, svaka pozicija 20 puta.

| Overlord | Pozicija | Borbi | Dobijeno |
| --- | --- | --- | --- |
| Kel’Thuzad | 24 | 480 | 0 |
| Lord Kazzak | 24 | 480 | 4 % |
| Nefarian | 72 | 1.440 | 0,5 % |

- Botovi dakle ispravno ne napadaju. Ono što ih dijeli od napada je nivo: završe oko 3,8, s oko 20 XP po liku od 28 potrebnih za nivo 5.

### Nefarian: jedna družina je bila potpuno pogrešno procijenjena

- U 67 od 72 pozicije prognoza je bila tačna (oko 0 %). U preostalih pet, sve s istom družinom (paladin, lovac i druid nivoa 4), davala je **63–92 %**, a ta družina je dobila 3 od 100 borbi.
- U jednoj mjerenoj kampanji ta je družina i napala Nefariana s prognozom 94 % i izgubila sva tri lika.
- Uzrok: prognoza je računala istu odbranu u svakoj rundi. Izmjereno je da družina od Nefarianovih 18 blokira 9,2 u prvoj rundi, 6,3 u drugoj i 4,8 u trećoj, jer energiju isprazni na početku.

### Propuštene akcije

- Oko 7,6 po partiji (od oko 165 akcija). Od toga:
  - 4,8 čeka saveznika za borbu koju lik sam ne može dobiti; većina je jedna akcija poslije dolaska na polje;
  - 2,3 u posljednja dva poteza, kad više nema šta stići;
  - 0,5 drži ratno polje.
- Pravi gubitak (obje akcije poteza potrošene na čekanje) je oko 3 akcije po partiji. Nije mijenjano.

## Šta je promijenjeno

- **Prognoza rana**: u borbi sa stvorenjima bot računa četiri petine rana koje daje prosječno bacanje. Borbe s Overlordom i bossovima imaju svoju mjeru.
- **Spilskin i Borelgore**: njihova pravila su u prognozi.
- **Ulazak među plava stvorenja**: bot ne računa na saveznika koji taj potez nema akciju.
- **Priskakanje u pomoć**: saveznik koji jednim Travelom stiže do lika prisiljenog na borbu s plavim stvorenjima, i ostaje mu akcija za borbu, ide k njemu ako je to vrijednije od onoga što bi inače radio. Kaže zašto: „Going to Grumbaz’s side in Garren’s Haunt: Grumbaz has to fight the blue creatures there this turn, and alone would likely lose.”
- **Crveni questovi**: vuku se od prosječnog nivoa 4.
- **Duge borbe s Overlordom i bossovima**: od druge runde prognoza računa pola odbrane. Za izmjerenu družinu protiv Nefariana prognoza pada s 82 % na 20 %; u ponovljenom mjerenju dobila je 2 od 12 borbi.

## Šta se dobilo

Istih 12 kampanja prije i poslije svih izmjena:

| | Prije | Poslije |
| --- | --- | --- |
| Borbi po partiji | 24,9 | 27,2 |
| Završenih questova po partiji | 19,8 | 21,2 |
| Propuštenih akcija po partiji | 10,2 | 6,8 |
| Borbe s plavim stvorenjima kojima je bot davao manje od 50 % | 10 (dobijene 2) | 2 (dobijena 0) |
| Izgubljene borbe s plavim stvorenjima | 10 | 3 |
| Izgubljene quest borbe | 7 od 244 | 17 od 271 |
| Bossovi iz eventa: dobijene borbe | 7 od 10 | 9 od 9 |
| Izgubljenih borbi po partiji, ukupno | 1,67 | 1,75 |
| XP po liku na kraju | 20,4 | 20,7 |
| Prosječan nivo na kraju | 3,79 | 3,82 |

- Botovi rade više: 7 % više questova i trećinu manje propuštenih akcija.
- Borbe bez izgleda s plavim stvorenjima su skoro nestale.
- **Izgubljenih quest borbi je više** (17 prema 7): botovi sada uzimaju borbe kojima daju 50–70 %, koje su ranije odbijali. Dobijaju ih oko četiri od pet.
- XP i nivo na kraju su praktično isti: razlika od 0,3 XP po liku je unutar šuma.
- Crveni questovi: u četiri kampanje izvučeno ih je 13 umjesto 17, a završena su 2 umjesto 3. Žutih je završeno 21 umjesto 19. Učinak je mali.

## Šta nije dirano

- **Pravila igre.**
- **Kada botovi napadaju Overlorda**: mjerenje kaže da na nivou 3–4 nemaju šansu. Mijenjana je samo prognoza dugih borbi.
- **Čekanje saveznika** i tempo napredovanja u cjelini.
- Daecris i Spectral Hosts daju Stun svake runde; to prognoza i dalje ne računa. Prognoza za bossove ostaje previsoka za oko 3 poena.

## Provjera

- **1.926 testova** (bilo ih je 1.916). `npm run build` i `npm run check:render` prolaze.
- **10 novih testova** u `tests/measured-decisions.test.ts`:
  - prognoza uz stvarno odigrane borbe: pet borbi neizvjesnog ishoda, svaka dvanaest puta;
  - rane iz prognoze su one iz kojih se računa šansa;
  - Spilskin i Borelgore prema istom bossu bez pravila;
  - odbrana u dugoj borbi s bossom: cijela u prvoj rundi, pola poslije;
  - priskakanje u pomoć (ide, kaže zašto, bori se zajedno), ne ide kad ne bi stigao s akcijom, bez vrijednosti kad niko nije zarobljen;
  - bez ulaska među plava stvorenja uz saveznika bez akcije;
  - špil sljedećeg questa po prosječnom nivou frakcije.
- Varijanta „Defeat the Overlord” poslije izmjene dugih borbi: tri kampanje (po jedna protiv svakog Overlorda) i dalje završavaju. Protiv Kel’Thuzada i Kazzaka frakcije nivoa 5 su ga pobijedile u trećem krugu, iz trećeg i šestog pokušaja; Nefarian je stigao do Bulwarka.
- **Nije provjereno**:
  - priskakanje u pomoć nije promijenilo nijednu odluku u 12 mjerenih kampanja: situacija je rijetka, pa je potvrđeno samo testom;
  - korekcija dugih borbi počiva na jednoj družini protiv Nefariana (pet pozicija, 100 borbi); za druge družine i druge Overlorde nije posebno mjerena;
  - tabela „Šta se dobilo” izmjerena je prije korekcije dugih borbi. Ta korekcija dira samo borbe s bossovima i Overlordom: 10 od 326 borbi u tih 12 kampanja;
  - prognoza za Overlorda na nivou 5 i dalje je nepouzdana: u tri kampanje bez kraja pokušaji s prognozom 85 % i 53 % su izgubljeni, a jedan sa 7 % dobijen;
  - mjerenja su na botovima koji igraju sami; partija s igračem nije mjerena;
  - sve je mjereno na kampanjama od 30 poteza; varijanta „Defeat the Overlord” nije;
  - 12 kampanja je malo za razlike u XP: sve ispod jednog XP po liku je unutar šuma.

## Fajlovi

- `src/ai/strategy.ts`: udio rana (`WOUNDS_TAKEN`), odbrana u dugim borbama (`LATE_GUARD`), pravila Spilskina i Borelgorea, vrijednost priskakanja u pomoć.
- `src/ai/planner.ts`: saveznik bez akcije se ne računa; korak prema liku u nevolji ide prvi; špil questa po nivou (`QUEST_DECK_LEVEL`).
