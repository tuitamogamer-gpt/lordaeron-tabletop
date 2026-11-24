# Eventi, botovi i žetoni događaja · 24. 11. 2026.

Prijava: „Kad dogovoriš s ally quest, tipa boss neki… izađe event da se može teleport na neki fly path svoj i bot ode na neki lijevi, iako smo oba potrošili po 2 travel da bismo došli da izvršimo quest. Ne razmišljaju: umjesto da se spreme za Licha i uzmu magije, oni tuku questove. Generalno popravi evente i kako ih botovi uzimaju u obzir. I generalno evente sredi, da se bolje vide bossovi, kreiraj tokene i sl. Kad je guranje plavih event, igrač bira uvijek, a ne bot.”

## Šta je nađeno

### Goblin Zeppelin

- Bot je letio na flight path koji ga približava **bilo kojem** quest stvorenju svoje frakcije, ne onom po koje je krenuo.
- Zato je bot koji je s igračem došao na dogovoreni quest odletio drugdje čim je karta izašla.

### Odluke koje pripadaju frakciji

- Tri Event karte pitaju frakciju, ne lika: **The Beasts of Lordaeron** (guranje plavih stvorenja), **New Horizons** (zamjena questa) i Nefarianov pomak.
- Pravila za to imenuju lika s najviše iskustva. Kad je to bio bot, **odlučio je bot**, iako je igrač sjedio u istoj frakciji.

### Magije

- Izmjereno u 20. potezu kampanje protiv Kel’Thuzada: lovac s 33 zlata znao je 3 od 11 moći, druid s 32 zlata 2 od 12, iako su lekcije koje ih pojačavaju bile u ponudi.
- Uzrok: lekcija je vrijedila koliko i predmet, pa je svaki korak prema questu vrijedio više. Lekcija je čekala dok bot nema šta drugo raditi.

### Ostali eventi

| Event | Šta je bot radio |
| --- | --- |
| New Horizons | mogao je odbaciti quest po koji neko iz frakcije upravo ide |
| Travelling Merchants | kupovao je po vrijednosti predmeta, i kad ga lik ne može nositi |
| The Beasts of Lordaeron | birao je samo po polju na koje grupa dolazi, pa je grupa koja stoji na vlastitom questu mogla ostati |
| Nefarianov pomak | sva ponuđena polja su vrijedila isto, uzimao je prvo |
| Ears of the Scourge, The Winds of Plague, Cleanse the Land | plavo stvorenje je vrijedilo isto, bez obzira na to šta event plaća |
| Mounting Hatreds | PvP nije vrijedio više dok event plaća pobjednike |

### Žetoni na mapi

- Svaki boss iz Event karte stajao je kao **isti sivi žeton**, bez imena.
- Kuga je bila zeleni romb sa znakom, a bounty se na mapi nije vidio.

## Šta je sada

### Goblin Zeppelin

- Bot leti samo tamo gdje mu let štedi **najmanje jednu Travel akciju** na putu do onoga po šta ide (njegov plan, u kojem je i ono što je dogovoreno u Party planu).
- Bot koji već stoji kod svog cilja ostaje i kaže zašto: „Staying: Sofeea already stands where the quest “Nightmare Zealots” is.”
- Kad leti, kaže kuda i koliko dobija: „Flying to …: 1 Travel action nearer to …”.

### Odluke frakcije: bira igrač

- Guranje plavih stvorenja, New Horizons i Nefarianov pomak sada pripadaju **cijeloj frakciji**. Dok u frakciji sjedi igrač, bot ih ne rješava.
- Frakcija u kojoj su samo botovi i dalje odlučuje sama.
- Natpis odluke više ne nosi ime bota nego frakciju: „Horde · group 1 of 2 · the faction decides”.
- Eventi koji pitaju jednog lika (Zeppelin, trgovci, profesije) ostaju kod tog lika.

### Magije

- Lekcija sada vrijedi **upola više** kad je na redu:
  - lik nosi **pun novčanik** (10 zlata ili više);
  - **posljednji potezi** kampanje od 30 poteza (od 24. poteza), jer zlato poslije ne kupuje ništa;
  - lik ide **na Overlorda**: tada prvo nauči šta mu zlato kupuje („Learning these before facing Kel’Thuzad: …”), pa tek onda napada.
- Lekcija ne uzima **posljednju akciju** liku kojem je borba pri ruci (stoji kod cilja, družina je tu i može se boriti). Družina se bori taj potez, a lekcija dolazi na početku sljedećeg.
- S obje akcije u ruci lekcija koja je na redu ide prva, a borba druga.
- Saveznik kojem je rečeno **Careful** uči prije borbe, koju god akciju to uzelo.
- Prva verzija je lekciju stavljala ispred svega od prvog poteza. Odigrano je 16 kampanja: frakcije su u 12. potezu bile četvrt nivoa iza i gubile su više borbi, pa je pravilo suženo na gornja tri slučaja.

### Ostali eventi

- **New Horizons**: quest po koji neko iz frakcije ide, ili koji je družina dogovorila, ne odbacuje se („Keeping “…”: the faction is going for it.”).
- **Travelling Merchants**: bot kupuje samo ono što lik može nositi na svom nivou i s čim je bolje opremljen.
- **The Beasts of Lordaeron** (frakcija bez igrača): guranje vrijedi onoliko koliko je novo polje bolje od starog. Grupa se gura s vlastitog questa i s puta svojih likova, prema protivniku i na njegove questove. Guranje koje ništa ne donosi se preskače.
- **Nefarianov pomak**: među jednako bliskim poljima bira ono koje je bliže vlastitim likovima nego protivničkim.
- **Ears of the Scourge, The Winds of Plague, Cleanse the Land**: plavo stvorenje vrijedi više dok event plaća za njega (Winds samo u Plaguelands).
- **Mounting Hatreds**: PvP vrijedi onoliko više koliko event plaća pobjednicima.

### Žetoni na mapi

- **Svaki boss ima svoj žeton**: lik stvorenja koje njegova karta imenuje, u prstenu s krunom, s imenom ispod i prstenom koji pulsira (ne pulsira kad je u sistemu uključeno smanjeno kretanje).

| Karta | Ime na žetonu | Lik |
| --- | --- | --- |
| Scourge Cauldrons | Soulwrath | doomguard |
| The Abomination of Darrowshire | Dungin | ogre |
| Light of Ages | Borelgore | drake |
| Zaeldarr the Outcast | Zaeldarr | ghoul |
| The Old Snake | Spilskin | naga |
| A Spectral Revenge | Spectral Hosts | wraith |
| Daecris of the Many | Daecris | spider |

- Pomoć uz žeton kaže i s čim se bori: „Soulwrath: threat 5+ · 8 attack · 9 health”.
- **Kuga** je okrugli žeton s lobanjom na svakom od tri polja.
- **Bounty** se vidi na brojaču označenog lika: crvena meta na ramenu, „· Bounty” u nazivu i objašnjenje u pomoći.

## Šta nije dirano

- **Pravila igre.**
- **Kada botovi kreću na Overlorda.** U mjerenim kampanjama od 30 poteza nijedna frakcija botova nije napala Overlorda, ni prije ni poslije ove izmjene: završe oko nivoa 3,7. Izmjena se odnosi na to šta bot radi kad Overlord jeste cilj (npr. kad ga igrač dogovori u Party planu) i kad nosi zlato.
- Professions, Retrain, Sell, Tribute, aukcija i čišćenje kuge: bot ih vaga kao i prije.
- Likovi na žetonima bossova su postojeće ilustracije stvorenja iz igre; nove slike nisu pravljene.

## Provjera

- **1.889 testova** (bilo ih je 1.851). `npm run build` i `npm run check:render` prolaze.
- **38 novih testova** u `tests/events-and-bots.test.tsx`:
  - Zeppelin: ostaje kod svog cilja i kod dogovorenog cilja; sa svakog polja mape leti samo ako štedi Travel akciju;
  - odluke frakcije: vlasnik je cijela frakcija za Beasts, New Horizons i Nefariana, bot ih ne rješava uz igrača, frakcija botova i dalje odlučuje sama; natpis na mapi i u dijalogu;
  - eventi: New Horizons (vlastiti i dogovoreni quest), trgovci (svaki predmet iz igre), Beasts (grupa na vlastitom questu, tri položaja), Nefarianov pomak;
  - vrijednosti: plavo stvorenje pod tri eventa i bez njih, Winds izvan Plaguelands, Hatreds;
  - lekcije: pun novčanik, prvi potez, posljednji potezi, posljednja akcija kod borbe, Careful, saveznik koji još nije stigao, prije Overlorda;
  - žetoni: sedam bossova s likom, krunom, imenom i statistikom, tri žetona kuge, oznaka bountyja na dva lika.
- Tri starija testa su usklađena: žeton bossa (novi izgled), napad na Overlorda (bez zlata, jer se sa zlatom prvo uči) i kupovina dva predmeta (poredi posjete gradu koje kupuju).
- **Kontrolno mjerenje**: po osam cijelih AI kampanja od 30 poteza protiv Kel’Thuzada i Nefariana, ista sjemena prije i poslije.

| | Kel’Thuzad prije | poslije | Nefarian prije | poslije |
| --- | --- | --- | --- | --- |
| Naučenih moći po liku, 12. potez | 2,8 | 3,2 | 2,9 | 3,2 |
| Naučenih moći po liku, 20. potez | 3,5 | 4,1 | 3,8 | 4,5 |
| Naučenih moći po liku, kraj | 5,0 | 5,6 | 4,8 | 5,3 |
| Zlata po liku, 20. potez | 8,9 | 8,8 | 11,8 | 8,6 |
| Zlata po liku, kraj | 8,9 | 8,6 | 16,3 | 13,2 |
| Prosječan nivo, 12. potez | 2,27 | 2,17 | 2,29 | 2,17 |
| Prosječan nivo, 20. potez | 2,94 | 3,00 | 3,02 | 2,96 |
| Prosječan nivo, kraj | 3,73 | 3,88 | 3,73 | 3,60 |
| Završenih questova po partiji | 18,8 | 19,9 | 19,1 | 18,8 |
| Dobijenih / izgubljenih borbi po partiji | 21,9 / 1,8 | 23,4 / 2,5 | 22,1 / 2,9 | 22,4 / 3,2 |
| Napada na Overlorda | 0 | 0 | 0 | 0 |

- Botovi ranije uče: u 20. potezu znaju oko 0,6 moći više po liku. Nivo u 20. potezu i broj questova su kao prije.
- Dvije stvari su nešto lošije: nivo u 12. potezu je desetinu niži, a izgubljenih borbi je oko pola po partiji više. Uzrok nisam tražio.
- Zlata na kraju i dalje ostaje (9 do 13 po liku): liku na nivou 3 ili 4 ostale moći njegovog špila nisu dostupne ili mu ne popravljaju opremu.
- Prva verzija (lekcija ispred svega) na istim sjemenima: nivo u 12. potezu 2,04 i 2,06, izgubljenih borbi 2,4 i 3,6 po partiji.

- **U pregledniku** (1440×900 i 390×844, bez vodoravnog skrolanja):
  - žetoni dva bossa, tri žetona kuge i oznake bountyja u sačuvanim partijama, na ravnoj ploči i na pregledu stola;
  - guranje plavih stvorenja s botom kao vođom frakcije: odluka stiže igraču, s natpisom frakcije;
  - New Horizons s botom kao vođom: dijalog stiže igraču.
- **Nije provjereno**:
  - Zeppelin, trgovci i Nefarianov pomak koje rješava bot nisu gledani u pregledniku, samo testovima;
  - žetoni pet bossova koji nisu izašli u sačuvanim partijama (Dungin, Borelgore, Zaeldarr, Spilskin, Daecris) viđeni su samo u testovima; koriste isti crtež kao dva viđena;
  - žetoni na nagnutoj 3D ploči nisu posebno pregledani;
  - partija s igračem u kojoj saveznik uči pred Overlorda nije odigrana do te borbe;
  - mjerenje je 16 kampanja po verziji: razlike manje od desetine nivoa su unutar šuma.

## Fajlovi

- `src/ai/planner.ts`: Zeppelin prema planu, New Horizons, trgovci, guranje plavih, Nefarianov pomak; kada je lekcija na redu.
- `src/ai/strategy.ts`: šta eventi plaćaju za plava stvorenja i za PvP.
- `src/multiplayer/ownership.ts`: odluke frakcije pripadaju cijeloj frakciji.
- `src/campaign/event-tokens.ts` (novo), `src/campaign/Map.tsx`, `src/campaign/MapTokens.tsx`, `src/campaign/token-layout.ts`, `src/campaign/visible-choices.css`: žetoni bossova, kuge i bountyja.
- `src/campaign/map-decision.ts`, `src/campaign/MapDecision.tsx`, `src/campaign/WorldDecision.tsx`: natpis „the faction decides”.
