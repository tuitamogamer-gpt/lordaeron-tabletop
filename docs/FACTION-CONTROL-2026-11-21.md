# Igrač vodi cijelu frakciju · 21. 11. 2026.

Zahtjev: „Dodaj opciju na početku igre da igrač upravlja svim karakterima jedne frakcije.”

## Šta je nađeno

- **Čarobnjak „New campaign” je imao jedan prekidač**, „Play with AI companions”:
  - uključen: igrač vodi jednog lika, AI ostalih pet (ili tri);
  - isključen: igrač vodi sve likove obje frakcije, bez AI-ja.
- **Između toga nije bilo ničega.** Igra u kojoj jedan igrač vodi svoju stranu protiv AI-ja mogla se složiti samo ručno: početi s jednim likom, pa u **Characters** preuzimati saborce jednog po jednog.
- Sto je već znao raditi s više igračevih likova, ali kad jedan potroši akcije, slao je igrača u **Party controls** da nađe sljedećeg.

## Šta je sada

### Na početku: ko vodi likove

Prvi korak čarobnjaka umjesto prekidača ima izbor **Who controls the heroes** od tri stavke:

| Izbor | Igrač | AI |
| --- | --- | --- |
| **One hero** (zadano) | jedan lik | saborci i protivnička frakcija |
| **One faction** (novo) | svi likovi Horde ili Alijanse | protivnička frakcija |
| **Every hero** | svi likovi obje frakcije | niko |

- **Svaka stavka crta družinu**: brojači likova koje bi igrač vodio su u boji, a AI-jevi su zatamnjeni.
- Ispod stoji rečenica šta izbor znači, npr. „You control all 3 heroes of the Alliance. AI plays the Horde.”
- Uz **One faction** se bira frakcija, **Horde** ili **Alliance**. Zadana je Horda, koja igra prva.
- Radi i za sto od četiri lika: frakcija su tada dva lika.

### Kroz ostale korake

- **Likovi**: svi izabrani likovi igračeve frakcije nose oznaku „You”. Umjesto „Your character” bira se „Your faction”, pa se strana može promijeniti i tu.
- **Pregled**: „You play · The Alliance · All 3 heroes · AI plays the Horde”, s grbom frakcije; brojači igračeve frakcije su uokvireni.
- Kad igrač vodi Alijansu, uvod kaže da prvi potez pripada Hordi i da ga igra AI.
- Lijeva traka uz prvi korak piše „6 characters · you lead the Alliance”.

### Za stolom

- **AI igra samo protivničku frakciju.** Igrač nema AI saboraca, pa se prozor **Party plan** ne otvara.
- Sto se otvara na prvom liku igračeve frakcije.
- **Sljedeći lik je jedan klik daleko.** Kad lik potroši obje akcije, ploča kaže ko još ima akcije („Sofeea and Zowka still have actions.”) i nudi dugme **Play Sofeea**. To vrijedi kad god igrač vodi više likova, i u igri „Every hero”.
- Likovi se i dalje mogu igrati bilo kojim redom, preko **Characters** ili klikom na mapi.

### Sitnije

- Napomena iz pravilnika na prvom koraku je skraćena, da korak s novim izborom stane na ekran laptopa bez skrolanja.
- Stranica dobrodošlice sada kaže: „Play one hero, a whole faction or all of them; the AI plays the rest.”

## Šta nije dirano

- **Pravila.** Mijenja se samo ko vodi koje likove.
- Preuzimanje lika od AI-ja i vraćanje AI-ju tokom partije (Characters, Party controls) radi kao i prije.
- Sačuvane partije: ko vodi koga i dalje se čuva na isti način, pa stare partije rade bez izmjene.
- Igra s jednim likom i AI saborcima, uključujući dogovor sa saborcima, ostaje ista.

## Provjera

- **1.796 testova** (bilo ih je 1.782). `npm run build` i `npm run check:render` prolaze.
- **14 novih testova** u `tests/faction-control.test.tsx`:
  - tri stavke izbora, zadana „One hero”, i da starog prekidača više nema;
  - koji su brojači zatamnjeni na svakoj stavci, za obje frakcije i oba stola;
  - izbor frakcije, rečenica ispod i tekst u lijevoj traci;
  - korak s likovima: oznaka „You” na cijeloj frakciji, „Your faction”, i lik koji se zamijeni;
  - pregled i uvod za Hordu i za Alijansu;
  - šta čarobnjak predaje igri u sva četiri slučaja (Horda, Alijansa, jedan lik, svi likovi) i na stolu od četiri lika;
  - za stolom: AI dobija samo protivničku frakciju, planer se pita samo za njene likove, „Party plan” se ne otvara;
  - dugme za sljedećeg lika, zadnji lik, prelaz na opremu, i da igra s AI saborcima ostaje ista.
- Pet postojećih testova čarobnjaka je prilagođeno: tri su koristila stari prekidač, dva stari oblik onoga što čarobnjak predaje igri.
- **U pregledniku**:
  - čarobnjak s izborom „One faction” na 1440×900, 1280×720, tabletu (820×1180 i 1180×820) i telefonu (390×844 i 360×740): bez vodoravnog skrolanja; brojači ostaju unutar kartica na svih šest veličina (mjereno);
  - na 1280×720 i 1440×900 prvi korak staje bez skrolanja;
  - kampanja kao **Alijansa**: AI je odigrao cijeli prvi potez Horde (put, borba, nagrada, oprema), zatim je potez prešao na igrača, bez prozora „Party plan”;
  - kampanja kao **Horda**: sva tri lika odigrana redom dugmetom „Play …”, pa „Manage equipment”.
- **Nađeno i ispravljeno tokom provjere**:
  - šest brojača je na telefonu i tabletu izlazilo iz kartice; sada se smanjuju da stanu;
  - dugmad „Horde” i „Alliance” su se na telefonu lomila u dva reda;
  - novi izbor je na 1280×720 gurao napomenu iz pravilnika ispod ruba.
- **Nije provjereno**:
  - cijela kampanja s jednom frakcijom nije odigrana; provjereni su prvi potezi obje strane;
  - opremanje sva tri lika na kraju poteza i borba s više igračevih likova nisu posebno isprobani u ovom prolazu (postojali su i prije, za likove preuzete od AI-ja);
  - sto od četiri lika s jednom frakcijom provjeren je samo testom, ne u pregledniku;
  - na telefonu su brojači u karticama mali (16 do 17 px): razlika između igračevih i AI-jevih se vidi, lica se jedva razaznaju.

## Fajlovi

- `src/campaign/CampaignSetup.tsx`: izbor „Who controls the heroes”, frakcija, i šta čarobnjak predaje igri (lista AI likova umjesto da/ne).
- `src/campaign/onboarding.css`, `src/campaign/setup-flow.css`: izgled izbora; uklonjen stil starog prekidača.
- `src/Campaign.tsx`: nova kampanja prima listu AI likova.
- `src/campaign/Tabletop.tsx`: dugme za sljedećeg igračevog lika.
- `src/campaign/Welcome.tsx`: rečenica na stranici dobrodošlice.
