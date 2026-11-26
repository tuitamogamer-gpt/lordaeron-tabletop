# Nivoi talenata prema štampanim kartama (26. 11. 2026)

**Prijava:** Paladin na nivou 2 uzeo je talenat nivoa 3.

**Uzrok:** pravilo je bilo ispravno (talenat mora biti nivoa najviše koliko i nivo koji je lik upravo dostigao), ali je dvadeset talenata u podacima imalo drugačiji nivo nego na štampanoj karti. *Mace Specialization* je na karti III, a u podacima je stajao 2, pa ga je igra nudila na nivou 2.

## Provjera

Svih 216 karata klasa (108 moći i 108 talenata) upoređeno je sa skenovima štampanih karata u `public/assets/scans/cards`: rimski broj u uglu talenta, a kod moći nivo, cijena i energija. Sve moći su tačne. Talenti Warriora, Huntera i Druida su tačni. Ispravljeno je:

| Klasa | Talenat | Bilo | Na karti |
|---|---|---|---|
| Paladin | Holy Shield | 3 | II |
| Paladin | Mace Specialization | 2 | III |
| Mage | Ice Block | 3 | II |
| Mage | Arcane Meditation | 2 | III |
| Mage | Combustion | 4 | V |
| Mage | Incinerate | 5 | IV |
| Rogue | Improved Backstab | 2 | III |
| Rogue | Ruthlessness | 4 | II |
| Rogue | Opportunity | 3 | II |
| Rogue | Improved Dual Wield | 3 | IV |
| Rogue | Relentless Strikes | 2 | III |
| Rogue | Preparation | 4 | V |
| Rogue | Premeditation | 5 | IV |
| Priest | Improved Smite | 4 | III |
| Priest | Meditation | 3 | IV |
| Warlock | Fel Stamina | 3 | II |
| Warlock | Conflagrate | 5 | IV |
| Warlock | Sacrifice | 4 | III |
| Shaman | Elemental Fury | 5 | IV |
| Shaman | Improved Windfury | 4 | V |

Svaka klasa sada ima po tri talenta nivoa II, III, IV i V, kao u kutiji.

## Pravilo

Na nivou 2 biraju se samo talenti nivoa 2; na nivou 3 nivoa 2 i 3; na nivou 4 nivoa 2 do 4; na nivou 5 nivoa 2 do 5. Isto važi za igrače i botove, na jednom uređaju i online (server provjerava istim engineom).

## Započete partije

Sačuvana partija je lista naredbi koja se ponovo odigrava, pa izbor napravljen po starom nivou mora ostati prihvatljiv. Zato je ovo **revizija pravila 6**:

- nova partija počinje s revizijom 6 i ne prihvata talenat iznad nivoa;
- partija započeta ranije (revizija ≤ 5, lokalni autosave i online sobe) i dalje se učitava: izbori koje već sadrži odigravaju se po nivou iz svog vremena (`ContentPack.earlierLevels`, `common.ts > formerLevel`), a `session.ts` prihvata prethodni otisak paketa (`8f982b13`);
- i u takvoj partiji se od sada **nude** samo talenti po štampanom nivou (`rules/legal.ts`). Talenat koji je lik već uzeo po starom nivou ostaje mu.

Zamjena talenta u događaju *Another Path to Power* ide po istim nivoima (novi talenat istog ili nižeg nivoa).

## Slike karata

U igri se ovi talenti prikazuju kao skenovi štampanih karata, pa je na slici nivo uvijek bio tačan. Ispečene zamjenske slike (`public/assets/card-faces/v9`) nosile su stari nivo u zaglavlju: na dvadeset slika ponovo je složena samo gornja traka s novim natpisom „TALENT · LEVEL n”, a ostatak slike je ostao kako je ispečen. Indeksi `raster-card-faces.json` i `raster-card-metadata.json` su usklađeni.

## Testovi

`tests/talent-levels.test.ts`: tabela štampanih nivoa za svih 108 talenata, ponuda na nivoima 2 do 5, i partija započeta prije ispravke (izbor se ponovo odigrava, više se ne nudi, stari otisak se učitava).
