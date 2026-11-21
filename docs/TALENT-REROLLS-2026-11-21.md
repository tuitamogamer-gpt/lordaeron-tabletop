# Reroll talentom kao i običan reroll · 21. 11. 2026.

Zahtjev: „Sredi one talente sa free reroll, na primjer mage na lvl 2: sada je kompleksno, taj dodatni reroll treba da se radi isto selektovanjem.”

## Koji su to talenti

Tri talenta ponovo bacaju kockice po igračevom izboru, odvojeno od rerollova koraka:

| Talent | Klasa | Kada | Šta baca |
| --- | --- | --- | --- |
| Arcane Focus | Mage, nivo 2 | u koraku Reroll | plavih kockica koliko mage ima nivoa |
| Nature’s Grasp | Druid, nivo 3 | poslije bacanja, prije rerollova | do 7 zelenih |
| Opportunity | Rogue, nivo 3 | poslije bacanja, dok je u Stealthu | do 7 crvenih |

## Šta je nađeno

- **Talent se igrao iz svog reda, na dva načina, oba zaobilazna.** Red je nudio listu svih kombinacija („Dice: blue 2 (#0)”, „Dice: blue 5 (#3)”, „Dice: blue 2 (#0), blue 5 (#3)”) ili kvačicu „Use selected tray dice”, pa tek onda dugme Use.
- S tri plave kockice na nivou 2 to je šest kombinacija. Sa sedam zelenih ih je 127; lista spaja iste kockice, ali preko šest stavki prelazi u padajući meni.
- Običan reroll se u istom koraku radi jednostavno: klik na kockice, pa „Reroll selected”. Talent radi istu stvar, a tražio je drugačiji postupak.
- Opis u redu je bio nejasan: „Independently reroll up to your level in dice (blue dice)”.

## Šta je sada

- **Uz „Reroll selected” stoji dugme talenta**: „Arcane Focus · reroll selected (2)”, s redom ispod „does not spend a reroll”. Kockice se biraju klikom u poslužavniku, isto kao za običan reroll.
- Dugme talenta je aktivno samo kad izabrane kockice odgovaraju talentu (boja i broj). Za crvenu kockicu dugme Arcane Focusa ostaje sivo, a „Reroll selected” radi.
- **Red talenta više nema listu ni kvačicu.** Piše „Select up to 2 blue dice in the tray, then press Use.”, a dugme Use koristi isti izbor iz poslužavnika.
- Opis sada glasi: „Roll up to 2 blue dice of your choice again. This is apart from your rerolls: a die may be rolled again by both.”
- Pomoćni red ispod dugmadi kaže šta talent može: „Arcane Focus rolls up to 2 blue dice again, apart from your rerolls.”
- Kad su izabrane dvije kockice, a korak ima jedan reroll, igra više ne traži da se jedna odznači ako ih talent može uzeti obje.
- Nature’s Grasp i Opportunity rade isto, u koraku prije rerollova.

## Šta nije dirano

- **Pravila.** Talent i dalje baca izabrane kockice jednom po napadu, ne troši reroll i ne označava kockicu kao već bačenu.
- Moći koje mijenjaju ili uklanjaju izabrane kockice (Winter’s Chill, Shield Wall i slične) zadržale su svoj izbor u redu. Zahtjev je bio za rerollove.
- AI igra ove talente kao i prije.

## Provjera

- **1.747 testova** (bilo ih je 1.733): 14 novih u `tests/tray-reroll.test.tsx`. Pokrivaju:
  - koji su talenti ovakvi (tačno tri u igri) i da svaki nema drugog izbora osim kockica;
  - koliko kockica Arcane Focus uzima po nivou i po tome koliko ih ima na stolu;
  - pravilo: talent ne troši reroll, kockica bačena talentom može se još rerollati, i obrnuto;
  - red talenta: bez liste i kvačice, igra s izabranim kockicama, odbija pogrešne;
  - sobu za borbu: dugme uz „Reroll selected”, slanje izbora, sivo za tuđe kockice, dvije kockice uz jedan reroll, i da ga lik bez talenta nema.
- Postojeći testovi izbora kockica za druge moći prolaze bez izmjene.
- `npm run build` i `npm run check:render` prolaze.
- **U pregledniku**, u partiji u kojoj mage na nivou 2 ima Arcane Focus (sjeme 51, 13. potez, kockice plava 2, plava 5, zelena 6):
  - klik na zelenu: dugme talenta ostaje sivo, „Reroll selected (1)” je aktivno;
  - klik na plavu 2: oba dugmeta aktivna; „Arcane Focus · reroll selected (1)” je baci ponovo (ispala je 7);
  - poslije toga dugme talenta nestaje, a običan reroll ostaje s jednim rerollom;
  - isti ekran na telefonu (390×844), bez vodoravnog skrolanja.
- **Nije provjereno u pregledniku**: Nature’s Grasp i Opportunity (samo testom, Opportunity samo kroz popis talenata), i izbor dvije plave kockice odjednom (samo testom).

## Fajlovi

- `src/campaign/tray-reroll.ts`: prepoznaje ove talente i nalazi naredbu za izabrane kockice.
- `src/campaign/Combat.tsx`: dugme talenta uz „Reroll selected” i pomoćni tekst.
- `src/campaign/CombatAbilities.tsx`: red talenta bez liste i kvačice.
- `src/campaign/design-polish.css`: izgled dugmeta.
