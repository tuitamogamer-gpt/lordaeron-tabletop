# Strategija botova prema Overlordu · 21.–22. 11. 2026.

Zahtjev: „Sredi strategije botova: kad je Kazzak boss, neka koriste prilike da pogledaju token. Usput provjeri i da li rade provjere tokena kako treba svaki put. Kad je Nefarian, treba brže levelovati zbog njegove mehanike. Kad je Lich u igri, što bolja oprema. Neka botovi obraćaju pažnju: ako boss sprečava attrition, neka ga izbjegavaju u buildovima.”

## Kako je mjereno

- Za svakog Overlorda odigrano je **osam cijelih AI kampanja prije i osam poslije** (sjemena 11 do 18, šest likova, standardna pravila s 30 poteza), na istim sjemenima.
- Podešavanje je išlo kroz još 97 kampanja, većinom protiv Nefariana; ono što nije pomoglo je izbačeno (vidi „Šta je isprobano i izbačeno”).
- Pravila Overlorda su pročitana s originalnih listova (skenovi u `public/assets/scans/cards/overlord-*.webp`). Pravilnik ih ne sadrži, samo upućuje na listove.
- Osam partija je malo: razlika od desetinke nivoa između dvije partije je šum. Brojevi ispod su prosjeci; gdje je promjena mala, to piše.

## Šta je nađeno

### Kazzakovi tokeni

- **Pravilo je bilo tačno izvedeno.** List kaže: „At any time, a character in the same region as a Lord Kazzak Overlord token may reveal the identity of the token to his faction.” Igra dopušta pogled svakom liku na polju tokena, u bilo čijem potezu, bez akcije, i ono što se vidi zna samo njegova frakcija.
- **Bot pogleda svaki put kad stoji na tokenu.** U 16 mjerenih partija nije bilo nijednog izazova na lažni token.
- **Ali botovi skoro nikad nisu išli do tokena.** Token je vrijedio samo liku nivoa 3 ili više, i malo. Frakcija je u 30 poteza pogledala 2,4 tokena, prvi tek oko 14. poteza, a **7 od 16 frakcija nikad nije saznalo gdje je Kazzak**.
- **Igraču je pogled bio sakriven.** Nudio se samo u prozoru Characters, pod „Available special actions”. Na stolu ništa nije govorilo da lik stoji na tokenu.
- Niko nije zaključivao po eliminaciji: kad su četiri tokena poznata kao lažna, peti je Kazzak, ali je bot i dalje morao otići da ga pogleda.

### Nefarian

- List: svaka Event karta ga pomjera prema Bulwarku; kad stigne, igra se odmah završava i frakcije ga napadaju kao grupa, kakve jesu.
- U polaznim partijama stigao je oko **24. poteza, s frakcijama na nivou oko 3**; u 5 od 8 partija obje su izgubile (neriješeno).

### Kel’Thuzad

- Botovi su kampanju završavali s oko **79 neutrošenog zlata** (šest likova zajedno).
- Kupovina je botu bila skupa: jedna akcija grada kupovala je jedan predmet, a odlazak u grad se rijetko isplatio.

### Attrition

- Sva tri Overlorda ga ograničavaju, svaki drugačije (citati s listova):
  - Kel’Thuzad: „A character’s Attrition value can be no greater than the number of 6+ he can spot.”
  - Nefarian: „Each character’s Attrition value is halved (rounded up).”
  - Kazzak: „For each 1 and each 2 result, the active character … removes 1 hit token from the attrition box.”
- Botovi su Attrition vrednovali isto kao i protiv običnih stvorenja. 41 karta od 406 ga daje.

### Usput nađeno: plava stvorenja

- **Lik koji stane na polje s plavim stvorenjem mora ga odmah izazvati**, ne može otići, a frakcija ne može završiti potez dok to ne uradi. Planovi botova to nisu računali.
- U jednoj polaznoj partiji (Kel’Thuzad, sjeme 13) Alijansa nivoa 1 je **30 poteza ulazila u istu Nagu**, lik po lik, da bi držala polje za rat. Završila je kampanju na nivou 1, s 9 questova na obje frakcije umjesto dvadesetak.

## Šta je sada

### Kazzak: botovi koriste prilike

- **Token vrijedi na svakom nivou**: malo na početku, više kako frakcija jača i kako ostaje manje nepogledanih tokena, a sve kad je cijela frakcija na nivou 5.
- **Lik bez boljeg posla ide do tokena.** Svaki lik uzima najbliži token koji niko bliži nije uzeo, pa tri lika idu na tri različita tokena.
- **Skretanje s puta**: ako put do questa preko tokena košta najviše jednu akciju putovanja više, lik prvo pogleda token, pa nastavlja. Uz potez kaže: „…on the way to the quest “Nightmare Zealots”: looking at one of his tokens costs nothing once a character stands on it.”
- **Zaustavljanje na tokenu**: među potezima koji vode ka cilju, bot bira onaj koji završava na polju s tokenom.
- **Eliminacija**: kad su svi ostali tokeni na tabli poznati frakciji kao lažni, zadnji je Kazzak. Bot tada planira samu borbu, bez odlaska da ga pogleda.

### Kazzak: igrač vidi šta može

- Čim igračev lik stane na token, desna ploča stola kaže **„One of Kazzak’s tokens lies in Deep Elem Mine”** i nudi dugme **Look at the token**.
- Poslije pogleda ploča kaže šta je nađeno: „A false position in Deep Elem Mine. Lord Kazzak is not here. 4 of his tokens are still unknown to your faction.”, ili da je Kazzak tu.
- Mapa i ploča znaju i eliminaciju: „Every other clue is known to your faction as a decoy: the real Kazzak must be here.”
- Stara opcija pod Characters ostaje.

### Nefarian: brže do nivoa

- **XP questa vrijedi 1,5 puta više** dok je Nefarian na putu, naspram svega drugog što lik može raditi.
- **Odmor vrijedi manje** dok je daleko (0,8); kad je na dva polja od Bulwarka, vrijedi više nego ikad, kao i do sada.
- Uz to pomažu dvije opšte ispravke ispod: plava stvorenja i likovi bez posla.

### Kel’Thuzad: što bolja oprema

- **Predmet vrijedi 1,3 puta više** nego inače, u svakoj odluci: kupovina, nagrada, aukcija, oprema.
- **Manja rezerva zlata**: 6 umjesto 20. Zlato se troši dok ga ima.
- **Odlazak u grad se isplati za manje poboljšanje**, i vrijedi više kad se isplati.
- **Aukcija**: bot licitira do pune vrijednosti predmeta i ne čuva zlato sa strane.
- **Dva predmeta u jednoj posjeti gradu.** Akcija grada je po pravilima jedna, koliko god se kupi; botu se nudio samo jedan predmet po akciji. Sada se nude i parovi koje kesa i ranac mogu primiti. Ovo vrijedi protiv svakog Overlorda.
- Lik koji drži ratnu stražu ili stoji uz borbu po koju je došao ne odlazi u kupovinu.

### Attrition u buildovima

Koliko botu vrijedi bod Attritiona na karti, naspram uobičajenog:

| Overlord | Attrition value | Hit tokeni stavljeni pravo u attrition box |
| --- | --- | --- |
| Kel’Thuzad | 0,5 | 1 |
| Nefarian | 0,55 | 1 |
| Lord Kazzak | 0,45 | 0,6 (on ih skida) |

- Važi za talente, učenje moći, kupovinu, nagrade, aukcije i izbor opreme.
- Karta bez Attritiona vrijedi isto kao prije. Karta koja Attrition oduzima (Shield Wall) nije zato skuplja.
- Uz uobičajene, botu se u fazi opreme nude i najbolje kombinacije računate prema Overlordu kampanje.

### Plava stvorenja (svi Overlordi)

- **Plan računa i borbu s plavim stvorenjem** koje stoji na cilju: quest, ratna straža ili Kazzakov token iza njega vrijede koliko i šansa da se dobiju obje borbe.
- **Računa i prepreke na putu.** Ako najkraći put prelazi polje s plavim stvorenjem koje likovi što kreću zajedno ne bi pobijedili, taj cilj se ne planira.
- **U izgubljenu borbu se ne ulazi.** Potez koji završava uz plavo stvorenje vaga se s onima koji će tamo biti: saveznici već na polju i botovi čiji plan vodi istim putem. Ispod 60 % šanse bot ne ulazi i kaže: „Not walking into the blue creatures in Balnir Farmstead: whoever stops there must fight them at once, and Grumbaz alone would likely lose.”
- **Likovi koji idu istim putem ulaze zajedno.** Na igračeve likove bot ne računa: niko ih ne može natjerati da dođu.
- Ratnu stražu s plavim stvorenjem drži samo lik koji ga može sam pobijediti.

### Lik bez posla (svi Overlordi)

- Kad lik nema borbu vrijednu puta, **uči ili kupuje ono što ga jača**, umjesto da propušta potez. Lekcija ili predmet koji ništa ne mijenjaju i dalje se ne uzimaju.

## Mjerenje: prije i poslije

Osam kampanja po Overlordu, prosjeci.

### Kazzak

| | Prije | Poslije |
| --- | --- | --- |
| Pogledanih tokena po frakciji | 2,4 | 4,1 |
| Prvi pogled (potez) | 14,1 | 1,9 |
| Frakcija koje su saznale gdje je | 9 od 16 | **16 od 16** |
| Kad su saznale (potez, medijan) | 17 | **7** |
| Izazova na lažni token | 0 | 0 |
| Prosječan nivo u 24. potezu | 3,21 | 3,08 |

- Hodanje do tokena košta: nivo u 24. potezu je za 0,13 niži, a na kraju isti (3,69 i 3,67). To je unutar šuma, ali smjer je očekivan.
- **Nijedna frakcija nije napala Kazzaka u 30 poteza, ni prije ni poslije**: na kraju su na nivou oko 3,7. Znanje gdje je sada stiže na vrijeme, ali ga botovi u standardnoj kampanji ne stižu iskoristiti. Koristi igraču koji igra s njima i u varijanti bez završne borbe.

### Nefarian

| | Prije | Poslije |
| --- | --- | --- |
| Prosječan nivo u 24. potezu | 3,10 | **3,40** |
| Prosječan nivo u 16. potezu | 2,52 | 2,63 |
| Završenih questova po partiji | 18,1 | 19,4 |
| Izgubljenih borbi po partiji | 4,4 | 2,8 |
| Ishodi (Horda / Alijansa / neriješeno) | 1 / 2 / 5 | 1 / 2 / 5 |

- Frakcije su pri njegovom dolasku za oko 0,3 nivoa jače. Po sjemenu: bolje u sedam od osam partija, lošije u jednoj.
- **Ishod se nije promijenio**: i dalje pet neriješenih od osam. Nivo oko 3,5 nije dovoljan za Nefariana; za pobjedu bi trebalo biti blizu nivoa 5 do 24. poteza, što je oko dvaput brže nego što botovi leveluju.

### Kel’Thuzad

| | Prije | Poslije |
| --- | --- | --- |
| Cijena opremljenih predmeta (šest likova) | 135 | **155** |
| Neutrošeno zlato na kraju | 79 | 68 |
| Opremljen Attrition (bodova, šest likova) | 10,2 | 6,0 |
| Prosječan nivo u 24. potezu | 3,21 | 3,29 |

- Oprema je za 15 % vrednija, ali **68 zlata i dalje ostaje neutrošeno**: kupuje se samo u svom gradu, a gradova je malo.
- Sjeme 13, u kojem je Alijansa ostala na nivou 1: sada obje frakcije završavaju na 3,7, s 18 questova.

### Attrition kod ostalih

- Opremljen Attrition je pao i protiv Kazzaka (6,4 → 4,9) i protiv Nefariana (5,6 → 4,6).

## Šta je isprobano i izbačeno

Sve protiv Nefariana, po osam kampanja (dva niza su prekinuta ranije, kad je smjer bio jasan):

- **Pojačan XP i za ratove**: dva lika su stajala na ratnim stražama potez za potezom (14 propuštenih akcija po partiji umjesto 5). Izbačeno; rat vrijedi kao i prije.
- **Borbe s lošijim izgledima** (manja težina rizika): bez dobitka.
- **Teži questovi** (sljedeći quest iznad nivoa frakcije, jer plaća razliku u XP-u): manje završenih questova (16,5 umjesto 18,1).
- **Sustizanje zaostalog lika** (njegov XP vrijedi više): družina je čekala da se okupi.
- Prva verzija zabrane ulaska u plava stvorenja je **zaključala frakciju u gradu** okruženom plavim stvorenjima (41 propuštena akcija). Ispravljeno prije završnog mjerenja: likovi koji idu istim putem ulaze zajedno.

## Šta nije dirano

- **Pravila igre**, osim što se botu nudi kupovina dva predmeta u jednoj akciji grada, što su pravila već dopuštala igraču.
- Borba protiv samog Overlorda (kako bot baca, rerolla i troši energiju).
- Prijedlog opreme za igrača u prozoru opreme („Suggest”) i dalje računa bez Overlorda.
- Brzina levelovanja protiv Kazzaka i Kel’Thuzada nije ciljana.

## Provjera

- **1.829 testova** (bilo ih je 1.796). `npm run build` i `npm run check:render` prolaze.
- **33 nova testa** u `tests/overlord-strategy.test.tsx`:
  - Kazzak: pet tokena, pogled u bilo čijem potezu bez akcije i samo za svoju frakciju, eliminacija, odlazak do tokena na nivou 1, tri lika na tri tokena, skretanje s puta i povratak na cilj, vrijednost po nivou, plan borbe bez pogleda zadnjeg tokena;
  - poruka na stolu: bez poruke dok niko ne stoji na tokenu, ponuda, šta je nađeno, i da pogled ne troši akciju;
  - plava stvorenja: na cilju, na putu, ulazak zajedno, ratna straža;
  - Attrition: vrijednosti po Overlordu, karte bez Attritiona, tokeni samo protiv Kazzaka, talent u odluci bota, ponuda opreme;
  - Kel’Thuzad: vrijednost predmeta, rezerva zlata, dva predmeta u jednoj posjeti;
  - Nefarian: žurba samo dok je na putu, XP questa, rat bez pojačanja, odmor;
  - lik bez posla uči umjesto da propusti potez.
- Tri postojeća testa su prilagođena: vrijednost zlata se mjeri protiv Kazzaka (protiv Kel’Thuzada je rezerva manja), a dva testa dogovora sa saborcima više ne zavise od tačne cijene lekcije.
- **48 cijelih AI kampanja** za završno poređenje (24 prije, 24 poslije) i 97 za podešavanje. Mjereni kod je isti kao predani (upoređeno datoteku po datoteku).
- **U pregledniku**: ponuda za pogled na token i poruka poslije pogleda, na 1440×900 i 390×844, s likom u Deep Elem Mineu.
- **Nije provjereno**:
  - varijanta bez završne borbe („Defeat the Overlord”) nije mjerena; u njoj bi se vidjelo da li ranije znanje o Kazzaku i bolja oprema donose pobjede;
  - partija s igračem i botovima saborcima nije odigrana s ovim izmjenama;
  - poruka „Lord Kazzak is in …” i poruka o eliminaciji nisu gledane u pregledniku, samo kroz testove pomoćne funkcije;
  - osam sjemena po Overlordu je malo: razlike u ishodima (ko pobjeđuje) ne mogu se iz ovoga zaključiti;
  - nisam provjerio da li manje Attritiona u buildu zaista pomaže u borbi s Overlordom, jer do te borbe u mjerenim partijama ne dolazi;
  - kupovina dva predmeta odjednom nudi se bez odbacivanja iz ranca; posjeta koja nešto i odbacuje i dalje kupuje jedan predmet.

## Fajlovi

- `src/ai/strategy.ts`: vrijednost tokena, raspodjela tokena, skretanje s puta, žurba protiv Nefariana, plava stvorenja na cilju i na putu.
- `src/ai/planner.ts`: zaustavljanje na tokenu, zabrana ulaska u izgubljenu borbu, kupovina i rezerva protiv Kel’Thuzada, dva predmeta u posjeti, lik bez posla.
- `src/ai/loadout.ts`: vrednovanje karata prema Overlordu (`BuildBias`).
- `src/ai/public-state.ts`, `src/rules/view.ts`: eliminacija (`kazzakByElimination`).
- `src/rules/legal.ts`: ponuda dvije kupovine u jednoj akciji grada i opreme računate prema Overlordu.
- `src/campaign/Tabletop.tsx`, `src/campaign/Map.tsx`, `src/campaign/command-table.css`: poruka o tokenu i dugme za pogled.
