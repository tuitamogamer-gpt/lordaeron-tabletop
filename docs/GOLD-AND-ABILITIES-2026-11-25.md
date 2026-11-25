# Zlato, sposobnosti i aukcije · 25. 11. 2026.

Zahtjev: „Sada peglaj generalno gold i abilities, neka botovi troše gold i na aukcije, nema potrebe da čuvaju.”

Prolaz je prvo izmjerio kuda zlato ide, pa mijenjao. Mjerenje je i dva puta zaustavilo izmjenu koja je trošila zlato, a koštala questove.

## Šta je nađeno

Dvanaest cijelih AI kampanja od 30 poteza (po četiri protiv svakog Overlorda), sa svakim zlatnikom zapisanim:

- Šest likova zaradi oko 273 zlata po partiji i potroši 215. Na kraju im ostane **88 zlata**, oko 15 po liku.
- **Aukcije**: botovi su nudili 0 ili 1 zlato s 8,5 u ruci. Ukupno 0,2 zlata po partiji; igrač je svaku aukciju mogao uzeti za zlatnik ili dva.
- **Lekcije**: lik počne potez sa zlatom za lekciju koja ga popravlja u 60 % poteza. U 70 % tih poteza ne nauči ništa.
- Uzrok: bot je čuvao rezervu. Cijena se brojala punom težinom ako kupovina isprazni kesu, a nikako ako ostavi 20 zlata (6 protiv Kel’Thuzada).
- **Grad**: jednom akcijom u gradu bot je ili učio ili kupovao, nikad oboje. Igrač smije oboje.
- **Plijen**: predmete koje niko ne nosi bot je prodavao samo iz pune torbe, zasebnom akcijom.

Usput je nađeno i ono što je odlučilo o rezultatu više od zlata:

- **Lik koji čeka družinu koja ne dolazi.** Svaki lik planira svoju najbolju borbu sa saveznicima s kojima bi je dobio, a ništa nije tjeralo te saveznike da dođu.
- U jednoj kampanji čarobnica nivoa 2 otišla je na quest koji je računala s ratnikom. Ratnik je računao drugi, sa šamanom. Sama nije smjela u polje s plavim stvorenjima, pa je **12 poteza zaredom propustila obje akcije**.
- U 12 osnovnih kampanja tri lika od 72 završila su s 10 XP ili manje (jedan s 3).

## Šta je sada

### Zlato se troši

- **Nema rezerve.** Zlato vrijedi ono što kupi. Cijena odlučuje samo između dvije jednako dobre kupovine.
- **Aukcija.** Bot nudi onoliko koliko mu predmet vrijedi, a ako ima manje, nudi sve što ima:
  - Trusty Mount vrijedi najviše (polje više na Travel akciji svaki potez), zatim Hood of Shadow i Boots of Endurance, pa Ring of Agility;
  - predmet vrijedi više što je više poteza ostalo: Trusty Mount 15 zlata u 4. potezu, 3 zlata u 28.;
  - partija bez posljednjeg poteza („Defeat the Overlord”) računa se kao osam preostalih poteza.
- **Lekcija na slobodnu akciju.** Lik uči onom akcijom koju mu ni put ni borba ne traže, pa na cilj stiže isti potez:
  - put i borba od tri akcije uz dvije akcije po potezu ostavljaju jednu slobodnu;
  - lik koji stoji kod borbe s obje akcije prvo uči, pa se bori naučenim;
  - lekcija koja bi uzela akciju potrebnu putu vrijedi manje, jer odgađa borbu družine za potez;
  - s punom kesom (8 zlata, bilo je 10) lekcija dolazi na red i bez slobodne akcije.
- Bot uz odluku kaže zašto uči baš sada: „…and the road does not need this action.”
- **Jedna posjeta gradu radi sve.** Istom Town akcijom bot uči, kupi predmet koji mu zlato još plaća i proda ono što niko iz frakcije neće nositi.
  - Ne prodaje napitke, svitke i hranu, ni predmet koji bi on ili saveznik mogao nositi na višem nivou.
- **Ništa beskorisno.** Lekcija ili predmet koji ne popravlja najbolju opremu lika se ne kupuje, ni sam ni u paketu s korisnim.
  - Otkad cijena ne teži, beskorisna lekcija je išla uz paket korisnih: lovac je kupovao Hunter’s Mark i nikad ga nije opremio. U pet kampanja mjerenih usred prolaza oko 13 zlata po partiji otišlo je na moći koje lik nikad nije opremio.

### Planovi frakcije se usklađuju

- Planovi botova jedne frakcije slažu se zajedno, najvredniji prvi.
- Plan koji računa na saveznike ostaje ako neko od njih već stoji tamo, već ide tamo ili je još slobodan. Slobodni saveznik tada ide za likom čiji je plan.
- Lik kojem družina ode drugdje uzima najbolju borbu koju može sam. Ako takve nema, ide za najbližim saveznikom i bori se uz njega.
- Bot to i kaže: „Going after Grumbaz to Brightwater Lake: the quest … is fought at Grumbaz’s side.”
- Frakcija u kojoj je igračev lik ne usklađuje se ovako: tamo se dogovara s igračem (Party plan).
- Niko se ne zove izdaleka na plava stvorenja. To pravilo iz prošlog prolaza ostaje.

## Mjerenje: prije i poslije

Istih 12 kampanja (isti seedovi), prije i poslije:

| | Prije | Poslije |
| --- | --- | --- |
| Zlato na kraju (šest likova) | 88 | 54 |
| Potrošeno od zarađenog | 79 % | 91 % |
| Zlato po liku u potezima 10 / 16 / 22 / 28 | 5,8 / 6,9 / 11,3 / 15,8 | 4,3 / 6,1 / 7,0 / 10,7 |
| Zlato ponuđeno na aukcijama, po partiji | 0,2 | 8,3 |
| Pobjednička ponuda na aukciji | 0,1 | 6,2 |
| Lekcija po partiji | 19,8 | 23,0 |
| Naučenih moći po liku na kraju | 5,5 | 6,0 |
| Kupljenih predmeta po partiji | 1,8 | 2,7 |
| Zlato od prodaje predmeta, po partiji | 1,0 | 7,6 (2,5 predmeta) |
| Potezi koji počnu sa zlatom za lekciju, a završe bez nje: rani / srednji / kasni | 68 / 75 / 69 % | 55 / 58 / 37 % |
| Propuštenih akcija po partiji | 7,3 | 5,6 |
| Likova s 10 XP ili manje (od 72) | 3 | 1 |
| Završenih questova po partiji | 21,2 | 20,5 |
| Prosječan nivo na kraju | 3,83 | 3,82 |
| Prosječan XP na kraju | 20,8 | 20,2 |

- Razlika u questovima je −0,7 ± 0,6, u XP-u −0,5 ± 0,8: unutar šuma dvanaest kampanja. Mali gubitak se ne može isključiti.
- Oko polovine lekcija (11 od 23 po partiji) sada se uči na slobodnu akciju.
- Zlato koje ostane stiže uglavnom u posljednjim potezima, kad više nema akcije da se potroši.

### Dvije izmjene koje je mjerenje zaustavilo

Po 12 kampanja za svaku varijantu:

| Varijanta | Zlato na kraju | Questova | Nivo |
| --- | --- | --- | --- |
| Osnova | 88 | 21,2 | 3,83 |
| Lekcija s punom kesom uvijek prvom akcijom poteza | 46 | 19,8 | 3,76 |
| Svaka lekcija odmah, prvom akcijom | 56 | 19,4 | 3,69 |
| Slobodna akcija računata i po saveznicima („stižu potez kasnije, ima vremena”) | 55 | 19,8 | 3,69 |
| Isto, uz cijenu tempa i posjetu gradu | 49 | 19,5 | 3,68 |
| **Konačno** | 54 | 20,5 | 3,82 |

- Prve dvije troše zlato, ali uzimaju akcije koje vode do questova.
- Treća i četvrta su ostavljale likove iza frakcije: 8 i 9 likova od 72 s 10 XP ili manje. Saveznici na koje je lik „čekao” često su već otišli drugdje.
- Zato slobodna akcija sada broji samo vlastiti put lika, a planovi frakcije se usklađuju.

## Šta nije dirano

- **Upotreba moći u borbi.** Samo je izmjerena (pet kampanja): 3,9 odigranih moći po dobijenoj borbi; izgubljene borbe završavaju s oko 1 energije, nijedna s 2 ili više neiskorištene.
- **Odlazak u grad po predmet.** Prag je isti za svakog Overlorda, ali se u grad i dalje ide rijetko: oko 30 % likova u mjerenim potezima ima u Merchant’s row predmet koji bi ih popravio i koji mogu platiti.
- **Nagrade.** Oko polovine predmeta iz nagrada niko nikad ne opremi; dio toga se sada proda, ostalo ispadne iz torbe.
- Predmet s aukcije se gubi kad lik padne. Vrijednost na aukciji to ne računa.
- Botovi uz igračevog lika: usklađivanje planova ih ne dira. Lekcija na slobodnu akciju, posjeta gradu i aukcije vrijede i za njih.

## Provjera

- **1.957 testova** (bilo ih je 1.926). `npm run build` i `npm run check:render` prolaze.
- **23 nova testa** u `tests/gold-and-auctions.test.ts`:
  - vrijednost četiri predmeta s aukcije, po potezu i varijanti kampanje;
  - ponuda bota: puna vrijednost, cijela kesa kad je manja, nula bez zlata; razlog uz ponudu; ko plaća i kome predmet ostaje;
  - lekcija: čeka kad put i borba traže obje akcije, uči se slobodnom akcijom, kod borbe s obje akcije dolazi prva, puna kesa, bez rezerve;
  - posjeta gradu: uči i kupuje jednom akcijom, pravila je prihvataju; ostaje ista kad zlata nema za više;
  - beskorisna lekcija i beskoristan predmet se ne kupuju;
  - prodaja: prodaje se ono što niko neće nositi; ne prodaje se napitak, ni ono što bi nosio saveznik ili lik sam na višem nivou.
- **8 novih testova** u `tests/settled-plans.test.ts`:
  - lik kojem družina ide drugdje ide za saveznikom i kaže za kim;
  - lik koji borbu može dobiti sam uzima nju;
  - frakcija s igračevim likom se ne usklađuje;
  - prvih šest poteza kampanje u kojoj je čarobnica stajala: nijedan lik ne računa na saveznika koji ide drugdje.
- Tri stara testa opisivala su rezervu zlata (20, odnosno 6 protiv Kel’Thuzada) i punu kesu od 10. Prepravljena su na novo pravilo. U tri skupa testova o kretanju botovi sada nemaju zlata, jer bi inače prvo učili.
- **Mjerenje**: 72 cijele AI kampanje (osnova i pet varijanti po 12), uz pet kampanja o upotrebi moći.
- **Pad koji je mjerenje uhvatilo**: prva verzija provjere „beskoristan predmet” rušila je planer kad bot s punom torbom razmatra kupovinu uz odbacivanje iste karte. Sedam od 12 kampanja je stalo. Popravljeno; konačnih 12 kampanja prošlo je bez pada.
- **Crtanje stola**: dvije cijele AI kampanje (Kel’Thuzad s jednim igračevim likom, Nefarian s cijelom igračevom frakcijom) u kojima se cijeli sto crta u svakom stanju koje traži odluku: 1.009 crtanja, 0 grešaka.
- **U pregledniku** (1440×900): sačuvana partija s otvorenom aukcijom za Hood of Shadow. Igrač ponudi 3, botovi nude od 2 do 6 zlata, i aukcija se zatvori.
- **Nije provjereno**:
  - razlika manja od oko jednog questa ili desetine nivoa: dvanaest kampanja je ne vidi;
  - omjer pobjeda u završnoj bici: Alijansa je dobila 7 od 12 (prije 5). Uzorak je premali da se zna je li to slučaj;
  - partija „Defeat the Overlord” (bez posljednjeg poteza) mjerena je samo testovima, ne cijelim kampanjama;
  - bot koji igra uz igrača u cijeloj partiji: pokrivaju ga testovi, ne mjerene kampanje.

## Fajlovi

- `src/ai/planner.ts`: bez rezerve, vrijednost i ponuda na aukciji, slobodna akcija, posjeta gradu (učenje, kupovina, prodaja), bačeno zlato, razlozi.
- `src/ai/strategy.ts`: usklađivanje planova frakcije (`plan`, `own`, `settle`), polje `after`.
- `tests/gold-and-auctions.test.ts`, `tests/settled-plans.test.ts`: novi testovi.
- `tests/ai-endgame.test.ts`, `tests/overlord-strategy.test.tsx`, `tests/events-and-bots.test.tsx`, `tests/ai-orders.test.ts`, `tests/party-table.test.tsx`, `tests/party-tactics.test.tsx`: usklađeni s novim pravilom.
