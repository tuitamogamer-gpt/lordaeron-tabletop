# Preciznije dogovaranje sa saborcima: cilj, rizik i energija · 21. 11. 2026.

Zahtjev: „Sad inkorporiraj preciznije dogovaranje strategije i taktika sa saborcima.”

## Šta je nađeno

- **Dogovor je imao jedno pitanje: ko ide s kim.** Za svakog saborca birala se jedna od tri stavke: „Go your own way”, „Come with me”, „Lead, I follow”. Vijeće je uz svaku pisalo šta bi saborac uradio, ali to je bio njegov izbor; igrač ga nije mogao promijeniti.
- **Cilj se nije mogao imenovati.** Ako je bot htio u rat u Ambermillu, a igrač je htio da prvo završi quest na Fenris Isleu, nije bilo načina da mu to kaže.
- **Nije se moglo reći „ovaj potez se ne bori”.** Bot bi krenuo u borbu čim bi je ocijenio vrijednom, i kad je igrač htio da se prvo odmori, trenira i kupi opremu.
- **Sklonost riziku bila je jedna za sve botove** (težina AI-ja u postavkama). Nije se moglo reći da jedan saborac igra oprezno, a drugi hrabro.
- **Trošenje energije u borbi nije se moglo usmjeriti.** Bot je sam vagao da li moć vrijedi svoje energije.

## Šta je sada

U prozoru **Party plan** svaki saborac ima, ispod tri stavke „ko ide s kim”, odjeljak **Objective and tactics**. Zatvoren je dok je sve na saborčevom izboru, a naslov uvijek kaže šta vrijedi, npr. „Quest “Fishy Business” in Fenris Isle · Bold · Energy: save”.

### Strategija: cilj

Za saborca koji ide svojim putem ili vodi, vijeće nudi:

- **njegov izbor** (zadano): ono što bi sam uradio;
- **do tri questa ili bossa** koje ocjenjuje najbolje, svaki s tim s kim bi išao, koliko je daleko i koliki je rizik;
- **Rest and resupply**: ovaj potez nema borbe; saborac se odmara, trenira i kupuje u najbližem svom gradu.

Šta saborac onda radi:

- **Imenovani cilj je ono na šta ide**, i kad bi sam izabrao drugo. Uz svaki potez kaže „As agreed: …”.
- **Ako cilj računa na drugog saborca, i taj dolazi.** U njegovom redu piše „with Burbon, as agreed for Burbon”. Tako je borba onakva kakvu je vijeće najavilo.
- **Ko stigne prvi, čeka.** Borba dogovorena udvoje ne počinje dok drugi ne stigne i dok nema akciju za nju („Waiting for Burbon: this fight was agreed together.”).
- **Saborac s vlastitim dogovorom ne računa se drugdje.** Ako jedan ima svoj imenovani cilj ili se odmara, drugi planira bez njega, i vijeće mu nudi borbe „alone”.
- **Cilj vrijedi dok stoji na tabli.** Kad quest bude završen ili nestane, saborac opet bira sam.
- **„Rest and resupply” vrijedi samo za potez u kojem je dogovoren.** Sljedeći potez saborac se vraća svom izboru.
- Promjena „ko ide s kim” briše imenovani cilj tog saborca, jer je bio ponuđen pod starim dogovorom. Rizik i energija ostaju.
- Saborac kojem je rečeno „Come with me” nema svoj cilj: ide gdje i igračev lik. Rizik i energija mu se i dalje biraju.

### Taktika: rizik

| Izbor | Šta mijenja |
| --- | --- |
| **Careful** | Odmara se ranije i odbija borbu u koju nije siguran. |
| **Steady** (zadano) | Vaga borbu kao i do sada. |
| **Bold** | Ulazi u borbu s lošijim izgledima i manje se odmara. |

Bira se za svakog saborca posebno i množi se s težinom AI-ja iz postavki. Jedan saborac može biti oprezan, a drugi hrabar.

### Taktika: energija

| Izbor | Šta mijenja |
| --- | --- |
| **Save** | Plaća moć samo kad jasno preokreće rundu. |
| **As needed** (zadano) | Plaća moći po vlastitoj procjeni. |
| **Spend freely** | Koristi svaku moć koja išta pomaže. |

### Čuvanje

- Rizik i energija se pamte za saborca dok ih igrač ne promijeni, kao i „ko ide s kim”.
- Sve se čuva u pregledniku uz ostatak dogovora. Stari sačuvani dogovori rade bez izmjene.
- Nova kampanja briše ciljeve, rizik i energiju.

## Šta nije dirano

- **Pravila igre.** Mijenja se samo šta botovi biraju među dozvoljenim potezima.
- Tri stavke „ko ide s kim” i šta znače.
- Protivnički botovi: dogovor se odnosi samo na igračeve saborce.
- Tragovi do Kazzaka i stvorenja koja samo stoje na putu ne mogu se imenovati kao cilj; nude se questovi i bossovi.
- Težina AI-ja u postavkama i dalje vrijedi za sve botove; rizik saborca se na nju nadovezuje.

## Provjera

- **1.782 testa** (bilo ih je 1.751). `npm run build` i `npm run check:render` prolaze.
- **31 novi test** u `tests/party-tactics.test.tsx`:
  - šta se čuva i prenosi botu (cilj, rizik, energija), i šta se odbacuje iz pokvarenog zapisa;
  - imenovani cilj: bot ide na njega umjesto na svoj, i bira ponovo kad cilj nestane;
  - drugi saborac: dolazi kad se na njega računa, ne računa se kad ima svoj dogovor, čeka se dok ne stigne i dok nema akciju, i bore se zajedno kad oba mogu;
  - „Rest and resupply”: nema izazova ni kad bot stoji na questu, ide u grad, odmara se ranije;
  - rizik: hrabar bot uzima borbu koju oprezan odbija, oprezan više cijeni odmor, a drugi saborac vaga isto kao prije;
  - energija: uz „Save” bot baca kockice umjesto da plati Fireball protiv Crusadera, a plaća ga kad jasno pomaže;
  - vijeće: redoslijed ponude, najviše tri borbe, i da red kaže ono što bot zatim radi;
  - prozor: ponuda, naslov odjeljka, izbor cilja, rizika i energije, saborac koji ide s igračem;
  - za stolom: izbor se čuva i stiže do planera, promjena „ko ide s kim” briše cilj, a stari „Rest and resupply” se ne prenosi.
- Postojeći testovi dogovora (`tests/party-plan.test.tsx`, 17) prolaze; pet očekivanja je dopunjeno novim poljima.
- **U pregledniku**, u partiji u 8. potezu s dva saborca (Burbon i Artumnis):
  - telefon (390×844) i računar (1440×900): odjeljak zatvoren i otvoren, bez vodoravnog skrolanja (prozor 322 = 322 px i 426 = 426 px);
  - Burbonu imenovan quest „Fishy Business”: oba reda vijeća kažu isti quest, oba saborca krenu na Fenris Isle, a Artumnis, koja stigne prva, čeka;
  - Burbonu „Rest and resupply” i „Careful”: Burbon se odmara, a Artumnis ide na quest sama.
- **Simulacijom** (bez preglednika) ista partija je odigrana dalje: sljedeći potez saborci se bore zajedno, s niskim rizikom, kako je vijeće najavilo.
- **Nađeno i ispravljeno tokom provjere**:
  - saborac imenovan za quest „s Artumnis” išao je tamo, a Artumnis je i dalje planirala rat s njim u drugom polju;
  - kad je stigla prva, Artumnis je ušla u dogovorenu borbu sama, s umjerenim rizikom umjesto najavljenog niskog;
  - otvoren odjeljak je na prvom pokušaju širio prozor preko ruba.
- **Nije provjereno**:
  - cijela kampanja pod dogovorima nije odigrana, pa ne znam kako imenovanje ciljeva utiče na ishod partije;
  - „Lead, I follow” s imenovanim ciljem provjeren je samo testom (plan bota), ne u pregledniku;
  - „Spend freely” se od „As needed” u testovima razlikuje samo ocjenom moći, ne i drugačijim potezom; u isprobanim borbama oba plate istu moć;
  - saborčevo obrazloženje („As agreed: …”) vidio sam u ispisu planera i u testovima, ne i na ekranu tokom njegovog poteza;
  - ako nijedna družina ne može stići do imenovanog cilja na vrijeme, bot bira sam, ali ga drugi saborac i dalje ne računa za ostale borbe. Slučaj je rijedak (cilj dalji od šest putovanja ili pred sam kraj kampanje) i nije pokriven testom.

## Fajlovi

- `src/ai/orders.ts`: šta dogovor nosi (cilj, rizik, energija) i šta znači „bez borbe ovaj potez”.
- `src/ai/strategy.ts`: imenovani cilj, pozvani saborac i saborci vezani svojim dogovorom.
- `src/ai/planner.ts`: potezi po dogovoru (put, čekanje, odmor, grad, izazov) i rizik po botu.
- `src/ai/tactics.ts`: vrijednost energije u borbi po botu.
- `src/ai/council.ts`: ponuda ciljeva i redovi koji kažu šta bot radi.
- `src/campaign/party-plan.ts`: čuvanje i tekstovi rizika i energije.
- `src/campaign/PartyPlan.tsx`, `src/campaign/party-plan.css`: odjeljak „Objective and tactics”.
- `src/Campaign.tsx`: izbor u prozoru i prenos planeru.
