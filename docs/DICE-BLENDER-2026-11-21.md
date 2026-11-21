# Kockice iz Blendera i okretanje samo bačenih · 21. 11. 2026.

Zahtjev: „Kocke koje se ne reroll, ne treba da se okrenu ponovo, iako ispadne isti broj. I daj bogati dizajniraj D8 u Blenderu jer nikako da ih potrefiš izgledom.”

## Šta je nađeno

### Okretanje

- **Pri svakom bacanju okretale su se sve kockice na stolu.** Animacija je pitala samo „traje li bacanje”, ne i „koja je kockica bačena”. Kad se rerolla jedna kockica, i sve ostale bi se zavrtjele i pale na isti broj, kao da su i one ponovo bačene.
- Igra nije ni znala koje su kockice bačene. Imala je samo oznaku „rerollano” na kockici, a reroll talentom (Arcane Focus) tu oznaku ne stavlja.

### Izgled

- **Kockica je bila crtež od osam ravnih trouglova** okrenutih u pregledniku. Bila je pravi oktaedar, ali bez zaobljenih rubova, bez sjaja i bez vlastite sjene, pa nije ličila na kockicu.
- **Kockice su gubile više od pola boje kad god se ne mogu birati.** Kockica je dugme, a opšte pravilo za onemogućenu dugmad skida zasićenost. To je vrijedilo tokom svakog bacanja, u potezu bota i poslije rerollova, dakle većinu vremena.

## Šta je sada

### Okreću se samo bačene kockice

- Svaka naredba u borbi bilježi **koje je kockice bacila**:
  - bacanje napada: sve;
  - običan reroll: samo izabrane;
  - reroll talentom (Arcane Focus, Nature’s Grasp, Opportunity): samo one koje je talent uzeo;
  - kockica dodata poslije bacanja ili promijenjena moći: samo ona.
- **Kockica koja nije bačena leži kako je ležala.** Bačena se okrene i kad padne na isti broj, jer je zaista bačena.
- Kad se partija učita usred bacanja, igra ne zna šta je bačeno; tada se okreću kockice označene kao rerollane, kao i ranije.

### Kockica modelirana u Blenderu

- **Model**: pravilan oktaedar sa zaobljenim rubovima, od sjajne plastike u tri boje igre, s bijelim brojevima u fontu naslova igre (Cinzel Bold). Naspramne strane daju zbir 9, a šestica je podvučena.
- **Kockica leži na jednoj strani, kao na stolu**, gledana iz igračeve stolice. Strana s rezultatom je gore i svjetlija je; broj na njoj je bijel, a brojevi ostalih strana su prigušeni.
- **Ima vlastitu sjenu**, kratku i meku, dolje desno, kao ostatak interfejsa.
- **Nebačena kockica stoji na vrhu**, s prigušenim brojevima, pa se razlikuje od bačene.
- **U letu se zaista okreće**: dvanaest renderovanih kadrova jednog okreta, pa slijeće na svoj rezultat. Kockice bačene zajedno ne okreću se jednako: svaka počinje od drugog kadra, a svaka druga se okreće u suprotnom smjeru.
- Promašaj je i dalje prigušen, pogodak u punoj boji i sa sjajem iza sebe.
- **Kockice zadržavaju boju i kad se ne mogu birati.**

### Kako je napravljeno

- `scripts/render-dice.py` pravi model i renderuje ga u Blenderu: po boji osam rezultata, nebačenu kockicu i dvanaest kadrova okreta, ukupno 63 slike od 320 px.
- `scripts/prepare-dice.py` (`npm run dice:prepare`) ih isiječe na isti kvadrat i složi u jedan list po boji, i zapiše gdje u kadru kockica leži (`src/data/dice-sheet.json`).
- U igru idu tri lista: `public/assets/dice/red.webp`, `blue.webp`, `green.webp`, po 1920×320 px i ukupno 366 KB.
- Render svih 63 slike traje oko osam minuta na četiri procesorska jezgra (Blender 5.3, Cycles).
- **Blender nije zavisnost igre.** Treba samo za ponovni render; instalira se kao Python modul u zasebno okruženje, kako piše na vrhu skripte. Sirovi renderi ostaju u `.local-data/dice/raw`, izvan Gita.

## Šta nije dirano

- Pravila bacanja i rerolla.
- Mala ikona kockice u tekstu pravila („red dice”) ostala je crtež: u veličini slova renderovana kockica je samo mrlja.
- Natpisi ispod kockica („HIT”, „MISS”, ime karte) i oznake izbora.

## Provjera

- **1.751 test** (bilo ih je 1.747). `npm run build` i `npm run check:render` prolaze.
- **Testovi kockica**:
  - `tests/dice-throw.test.tsx` (11): koje kockice naredba baca (bacanje, reroll, reroll koji padne na isti broj, talent, uklonjena kockica, sljedeći napadač) i da se na stolu okreću samo one;
  - `tests/dice-sheets.test.ts` (8): gledaju same listove: da je svaki kadar tu, da kockica leži gdje zapis kaže, da je svaki rezultat druga slika prave boje s brojem, i da slika nestaje prije ruba kadra;
  - `tests/d8.test.tsx` je prepisan za novu kockicu (10 testova umjesto 25 o geometriji crteža): kadar po rezultatu, nebačena kockica, okretanje samo kad je bačena.
- **U pregledniku**:
  - reroll jedne kockice talentom: okreće se samo ona (plava 2 je postala 7), a plava 5 i zelena 6 miruju; provjereno i čitanjem stanja svake kockice i na slikama;
  - prvo bacanje napada u nizu kadrova: nebačene kockice, u letu, slijetanje, rezultat;
  - soba za borbu na 1440×900, 1280×720 i telefonu.
- **Nije provjereno**:
  - animaciju nisam gledao u pokretu, samo u pojedinačnim kadrovima; ritam okretanja i slijetanja treba ocijeniti okom;
  - natpisi „Removed” ispod dvije susjedne uklonjene kockice i dalje se dodiruju (bilo je tako i prije);
  - kockice na ekranu visoke gustine (telefon) gledao sam samo u jednoj veličini;
  - prikaz sa smanjenim kretanjem (bez animacije) pokriva samo stil.

## Fajlovi

- `scripts/render-dice.py`, `scripts/prepare-dice.py`: model, render i slaganje listova.
- `public/assets/dice/*.webp`, `src/data/dice-sheet.json`: listovi i njihov opis.
- `src/campaign/D8.tsx`, `src/campaign/dice.css`: kockica kao slika i njeno bacanje.
- `src/campaign/combat-flow.ts` (`thrownDice`), `src/Campaign.tsx`, `src/campaign/Combat.tsx`: koje su kockice bačene.
- `src/campaign/dice-geometry.ts`: skraćen na ono što treba ikoni u tekstu pravila.
- `src/campaign/combat.css`, `src/campaign/ui-polish.css`: uklonjeni stilovi crtane kockice.
