# Onboarding: dobrodošlica i postavljanje kampanje · 21. 11. 2026.

Zahtjev: „Ljepše dizajniraj onboarding stranicu.”

Onboarding su dva ekrana: čarobnjak **New campaign** koji se otvara pri prvoj posjeti, i stranica dobrodošlice koja ostaje kad se on zatvori. Uređena su oba.

## Šta je nađeno

- **Čarobnjak je bio obrazac na tamnoj plohi.** Četiri broja u vrhu, generične ikonice i nijedna slika iz igre, iako je to prvo što novi igrač vidi.
- **Koraci nisu pokazivali šta je već izabrano.** Da bi vidio veličinu stola ili Overlorda, igrač se morao vratiti korak nazad.
- **Veličina stola bila je ikonica „ljudi” i broj.** Nije se vidjelo ko će zaista stajati na tabli.
- **Lik se birao po imenu i tekstu „2 Health / 4 Energy”.** Koji je lik igračev pisalo je samo u padajućoj listi ispod.
- **Dva završetka kampanje stajala su jedan pored drugog**, pa je tekst u svakom tekao u sedam kratkih redova.
- **Na zadnjem koraku donji red je bio odsječen** (rečenica o tome ko igra i kako kampanja završava), i na 1440×900.
- **Stranica dobrodošlice imala je naslov, jednu rečenicu i jedno dugme.** Iznad nje je pisalo „Horde 1 / 30” i stajalo sivo dugme „Management”, iako partija ne postoji.

## Šta je sada

### Čarobnjak

- **Lijeva traka** s ratnom dvoranom u pozadini: ime zemlje, četiri koraka na jednoj liniji i grbovi obje frakcije.
- **Uz svaki korak piše šta je njime riješeno**: „6 characters · AI companions”, „3 Horde · 3 Alliance” s brojačima izabranih likova, ime Overlorda. Korak do kojeg igrač još nije došao kaže šta će pitati.
- Dijalog je nešto veći (do 1220×760 umjesto 1140×680), pa svaki korak stane bez skrolanja.

**1 · Table**

- Veličina stola je nacrtana kao **družina koja će stajati na tabli**: tri crvena i tri plava brojača, ili dva i dva.
- AI saborci i Deadly PvP su **prekidači**, ne kvadratići.
- Dva završetka stoje jedan ispod drugog, s oznakom „Standard rules” ili „Variant · page 37” uz naslov.

**2 · Characters**

- Svaka frakcija ima svoju boju i brojač „3 / 3”.
- Kartica lika: brojač, ime, klasa i **zdravlje i energija ikonom i brojem**. Čitač ekrana i dalje čuje riječi „health” i „energy”.
- **Igračev lik nosi oznaku „You”** i zlatan okvir; uz padajuću listu stoji njegov brojač.
- Svih osam likova frakcije vidi se odjednom, i na 1280×720.

**3 · Overlord**

- Veće slike; neizabrani su blago prigušeni.
- **Threat, attack i health su tri pločice** s velikim brojem, za izabranu veličinu stola.
- Pravilo borbe stoji pod naslovom „Kel’Thuzad in combat”.

**4 · Ready to play**

- **Cijeli sto na jednom redu**: lik koji igrač vodi, obje družine s brojačima, Overlord.
- Uz kartice stoje izabrana pravila: „Ends: final battle after turn 30”, „PvP: standard”. Vide se na sve tri kartice.
- Osam stavki pripreme stane bez skrolanja; ništa nije odsječeno.

### Stranica dobrodošlice

- Grbovi obje frakcije, naslov i **tri koraka koja čekaju igrača**: postavi sto, okupi družinu, izaberi Overlorda (imena Overlorda dolaze iz podataka igre).
- Tri dugmeta: **Set up a campaign**, **Read the rules**, **Open a saved game**.
- Red sa svih 16 brojača likova i „16 characters · 9 classes · 3 Overlords · 30 turns” (brojevi se računaju iz sadržaja igre).
- Dok partija ne postoji, zaglavlje više ne pokazuje potez ni dugme „Management”.

### Telefon i tablet

- Ispod 900 px traka postaje red od četiri koraka preko slike dvorane.
- Na telefonu su likovi u jednoj koloni, sažetak zadnjeg koraka u četiri reda, a pravila ispod kartica.

## Šta nije dirano

- Pravila postavljanja, redoslijed koraka i sve što čarobnjak šalje igri.
- Tekstovi osam stavki pripreme i vodič „Your first move”.
- Kartice „Starting quests” i „Shuffle” dobile su samo novi okvir.
- Padajuća lista „Your character” ostaje način izbora; oznaka „You” je samo pokazuje.
- Čarobnjak se i dalje sam otvara pri prvoj posjeti.

## Provjera

- **1.725 testova** (bilo ih je 1.714): 11 novih u `tests/onboarding.test.tsx`. Pet postojećih fajlova čiji testovi prolaze kroz čarobnjak (65 testova) prolazi bez ijedne izmjene. Novi pokrivaju:
  - traku: šta piše uz svaki korak, kako prati izbor i brojači družine uz korak Characters;
  - korake: družina na kartici veličine stola, oznaka „You” i njen nestanak kad igrač vodi sve likove, zdravlje i energija riječima, brojevi Overlorda za izabrani sto, sažetak i pravila na zadnjem koraku;
  - dobrodošlicu: tri koraka, imena Overlorda, 16 brojača, tri dugmeta i put od zatvorenog čarobnjaka natrag u njega, u pravila i u sačuvane partije.
- `npm run build` i `npm run check:render` prolaze.
- **Izmjereno u pregledniku na šest veličina** (1280×720, 1366×768, 1440×900, 1536×864, 1920×1080, 2560×1440), svih šest ekrana čarobnjaka:
  - sadržaj svakog koraka stane bez skrolanja;
  - ništa nije šire od dijaloga i stranica se ne skrola;
  - najmanji tekst je 10,5 px ili veći, osim oznaka questova (H05, A02) na kartici „Starting quests”, koje su i ranije bile 8 px.
- **Pogledano na slikama**:
  - sva četiri koraka i obje dodatne kartice na 1440×900;
  - koraci Characters i Ready na 1280×720;
  - druga polovina svakog izbora (četiri lika, bez AI-ja, varijanta završetka, Deadly PvP, Lord Kazzak) na 1440×900;
  - sva četiri koraka na telefonu (390×844) i korak Characters na tabletu (820×1180);
  - dobrodošlica na 1440×900, 1280×720 i telefonu.
- **Nije provjereno**:
  - dobrodošlica na telefonu se skrola okomito (174 px), što je očekivano, ali njen donji dio nisam pogledao na slici;
  - prelaz mišem i fokus tastaturom na novim karticama nisam gledao u pregledniku;
  - čarobnjak otvoren preko partije koja već traje („existing”), s napomenom o zamjeni autosavea.

## Fajlovi

- `src/campaign/onboarding.css`: cijeli novi izgled, kao sloj preko ranijih stilova; `clean-layout.css` ostaje zadnji.
- `src/campaign/CampaignSetup.tsx`: traka, družina kao brojači, oznake na likovima, pločice Overlorda, sažetak zadnjeg koraka.
- `src/campaign/Welcome.tsx`: nova stranica dobrodošlice.
- `src/Campaign.tsx`: poziva `Welcome` i sklanja potez iz zaglavlja dok partije nema.
- `src/campaign/scan-assets.ts`: `counterOf`, brojač lika ili njegov portret.
