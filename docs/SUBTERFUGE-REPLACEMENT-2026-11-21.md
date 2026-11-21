# Zamjenski quest poslije protivnikove pobjede · 21. 11. 2026.

Prijava: „Meni kao igraču se nudi da biram quest protivniku, nakon što su ga završili.”

## Zaključak

**Pravila su radila tačno; prozor je govorio pogrešno.** Igrač nije birao quest protivniku nego svojoj frakciji. Protivnik je završio **igračev** quest, što dopušta samo karta Subterfuge, a zamjenu tada vuče frakcija čiji je quest bio. Prozor to nije rekao ni jednom riječju, pa je izgledalo kao greška.

## Šta kaže karta

Na skeniranoj karti Subterfuge (dvije su u špilu eventa) piše:

> After one faction has completed an enemy Quest, the faction owning the Quest must then replace it with a new Quest card from a Quest deck of their choice. Then discard this card.

Igra radi upravo to: nagradu (s 1 XP manje) uzima družina koja se borila, a novi quest bira frakcija vlasnik.

## Šta je igrač vidio

Kad bi Horda završila quest Alijanse, igraču Alijanse se otvorio prozor:

- naslov „Party rewards” i „Choose a reward, recipient or the next quest’s difficulty.”;
- „XP & gold · **Applied to your party**” iznad dva lika Horde;
- „Choose the next quest deck” sa špilovima.

Nigdje nije pisalo da je quest bio njegov, da je posrijedi Subterfuge, ni za koga se vuče novi quest. Rečenica „Applied to your party” bila je i netačna: nagradu je dobila protivnička družina.

## Provjera pravila

- **Odigrane su četiri cijele partije AI-jem** (sjemena 41 do 44, po šest likova) i zabilježen je svaki izbor zamjenskog questa, njih 80:
  - 76 puta birala je družina koja je quest završila;
  - 4 puta birala je druga frakcija. Sva četiri puta jedna frakcija je završila quest druge, i birao je vlasnik questa;
  - nijednom izbor nije dobila frakcija za koju se quest ne vuče.
- Tekst karte je pročitan sa skena (`public/assets/scans/cards/event-12.webp`).
- Ranija provjera eventa je isto pravilo već ispravila prema karti ([CARD-EVENT-TURN-AUDIT.md](CARD-EVENT-TURN-AUDIT.md)).

## Šta je sada

### Prozor odluke

- Naslov: **„The Horde completed an Alliance quest”**, iznad njega „SUBTERFUGE”.
- Uvod: „Unexpected Visitors was an Alliance quest. Under Subterfuge the Horde completed it and takes its reward, with 1 XP less. The Alliance owns the quest, so it replaces it with a new quest from a deck of its own choice.”
- Traka questa: „ALLIANCE QUEST · COMPLETED BY THE HORDE”.
- Koraci: „Applied to the Horde’s party” i „The Alliance chooses a deck”.
- Iznad špilova: **„Choose the Alliance’s next quest deck”** i „This quest is for the Alliance, not for the Horde.”
- Isto vidi i igrač frakcije koja je quest završila, samo bez špilova.

### Ostalo

- **„Applied to your party” piše samo kad je družina igračeva.** Kad igrač gleda nagradu tuđe družine (botovi kasne s odlukom), piše ime frakcije.
- **Najava na stolu**: „Subterfuge · Horde completes an Alliance quest”, s nagradom koja je zaista data (1 XP manje) i redom „The Alliance draws the replacement from a deck of its choice.” Ranije je pisalo „Alliance quest complete”, kao da ga je završila Alijansa.
- **Hronika** dobija zapis: „The Horde completes the Alliance quest … under Subterfuge, for 1 XP less. The Alliance replaces it with a new quest from a deck of its choice.”
- Obavijest u traci questova kaže ko je quest završio i ko bira zamjenu.

## Šta nije dirano

- Pravila: ko uzima nagradu, ko bira zamjenu i iz kojeg špila. Revizija pravila ostaje 5.
- Običan slučaj, kad družina završi vlastiti quest: prozor izgleda i piše kao prije.
- Sačuvane partije rade bez izmjene. Novi zapis u hronici pojavi se pri ponovnom učitavanju i u starim partijama u kojima se Subterfuge desio.

## Provjera

- **1.733 testa** (bilo ih je 1.725): 8 novih u `tests/taken-quest.test.tsx`. Idu kroz stvarna pravila (Horda dobije borbu poslije koje quest Alijanse ostane bez stvorenja) i pokrivaju:
  - nagradu družini koja se borila i zamjenu vlasnicima, uz to da novi quest dobije frakcija vlasnik;
  - zapis u hronici i najavu na stolu;
  - prozor iz ugla vlasnika (naslov, uvod, koraci, špilovi vlastite frakcije, slanje izbora) i iz ugla onih koji su quest završili (bez špilova);
  - obrnut smjer, kad Alijansa završi quest Horde;
  - običan slučaj, koji ostaje isti, i tuđu družinu imenovanu frakcijom.
- `npm run build` i `npm run check:render` prolaze.
- U pregledniku, iz partije sa sjemenom 41 (23. potez, Horda završava „Unexpected Visitors”): prozor kao igrač Alijanse i kao igrač Horde na 1440×900, i kao igrač Alijanse na telefonu.
- **Nije provjereno**:
  - najavu na stolu i obavijest u traci questova nisam gledao u pregledniku, samo testom (najava) i čitanjem koda (obavijest);
  - ne znam da li je u prijavljenoj partiji zaista bio Subterfuge. To je jedini put kojim po pravilima igrač dobija izbor poslije protivnikove pobjede, i simulacija nije našla drugi. Ako se ponovi bez Subterfugea, treba mi sačuvana partija (Settings → Export game).

## Fajlovi

- `src/campaign/taken-quest.ts`: prepoznaje quest koji je završila druga frakcija.
- `src/campaign/WorldDecision.tsx`, `src/campaign/RewardResolution.tsx`: tekst prozora.
- `src/campaign/stage.ts`: najava na stolu.
- `src/campaign/QuestReveal.tsx`: obavijest u traci questova.
- `src/rules/game.ts`: zapis u hronici.
