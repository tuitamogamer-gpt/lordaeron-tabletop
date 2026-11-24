# Pad stola kod eventa Another Path to Power · 24. 11. 2026.

Prijava (sa slikom): „The table could not be drawn · Unknown card: undefined”. „Reload game ne radi, vraća me na isto uvijek.”

## Šta je nađeno

- Event **Another Path to Power** svakom liku nudi dvoje: zamijeniti talente ili uzeti zlato (dvostruki nivo).
- Lik ispod nivoa 2 **nema nijedan talent**. Uređivač talenata je ipak čitao nivo prvog talenta, pa je crtanje stola palo.
- Partija se čuva poslije svakog poteza, a event čeka igračev odgovor. Zato je ponovno učitavanje vodilo na isti event i isti pad: partija nije oštećena, ali se nije mogla nastaviti.
- Pravila su radila tačno: liku bez talenata nude samo zlato ili ništa. Greška je bila samo u prikazu.
- Greška je starija od posljednjih prolaza; pogađa svakog igračevog lika koji je na nivou 1 kad ova karta izađe.

## Šta je sada

- Lik bez talenata dobija kratak dijalog: „Grumbaz has no talent yet, so there is none to replace.” i dva dugmeta, **Take nothing** i **Take 2 gold**.
- Lik s talentima dobija uređivač kao i prije.
- Sačuvana partija koja je stajala na ovom eventu nastavlja se čim se učita verzija s popravkom.

## Kako je nađeno

- Odigrane su četiri cijele AI kampanje u kojima se **cijeli sto crta** u svakom stanju koje traži odluku i u svakom šestom ostalom: ukupno 2.029 crtanja, s jednim likom ili s cijelom frakcijom kao igračevom.
- Dvije kampanje (Kel’Thuzad i Nefarian) dale su po jedan pad, oba na ovom mjestu. Drugih padova nije bilo ni u jednoj od četiri.

## Provjera

- **1.899 testova** (bilo ih je 1.889). `npm run build` i `npm run check:render` prolaze.
- **10 novih testova** u `tests/events-and-bots.test.tsx`:
  - lik bez talenata: dijalog se crta, nudi zlato i „ništa”, i šalje tačnu naredbu;
  - lik s talentom: uređivač kao prije;
  - svaki izbor iz Event karata (profesije, Zeppelin, trgovci, talenti, prodaja, New Horizons, guranje plavih, danak bossu, Nefarianov pomak) crta se za lika na prvom potezu: bez talenata, s praznom torbom, s 5 i s 0 zlata.
- Novi test za lika bez talenata **pada bez popravke** i prolazi s njom.
- **U pregledniku**: stanje iz kampanje u kojem je sto padao sada otvara dijalog, na 1440×900 i 390×844; „Take 2 gold” vodi dalje na sljedećeg lika.
- **Nije provjereno**:
  - korisnikova sačuvana partija: nemam je, provjera je na istom eventu u drugoj partiji;
  - četiri kampanje su mali uzorak, a igrali su ih botovi: stanja koja nastaju samo iz igračevih ručnih poteza (razmjena, vlastiti raspored opreme) nisu pokrivena.

## Fajlovi

- `src/campaign/EventChoices.tsx`: dijalog za lika bez talenata.
- `src/campaign/visible-choices.css`: izgled tog dijaloga.
