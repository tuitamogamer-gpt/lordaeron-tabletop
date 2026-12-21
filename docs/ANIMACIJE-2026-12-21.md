# Animacije tokom partije

Igra prvo prihvati komandu. Tek tada prikazuje njen ishod. Brzina reprodukcije prati postavku **Pace of the table**. Završetak video snimka ne šalje komandu, ne pokreće bota i ne određuje koliko igrač čeka.

## Šta se vidi

| Događaj | Prikaz |
| --- | --- |
| Postavljanje zadataka | Na brzinama **Normal** i **Brisk** tabla je odmah postavljena. **Relaxed** i **Step by step** prikazuju postavljanje zadataka po frakcijama. |
| Preuzimanje poteza ili dobijeni rat | Vijori se zastava odgovarajuće frakcije. |
| Putovanje | Figura prolazi kroz regije iz potvrđene rute. Let prati luk. Teleport prikazuje nestanak i povratak na svakom koraku. |
| Odmor, trening i grad | Vatra, knjiga ili radnja prate opis stvarnih promjena. Igrač može odmah izabrati novu akciju. |
| Borba | Prikaz prati učesnike, izbor mete, blokirane udarce, preostale rane i poražene protivnike. Kapija se otvara pri prvom ulasku u novu borbu sa šefom. |
| Završen zadatak, nagrada i nivo | Pečat označava završetak zadatka. Škrinja prati plijen, a osvijetljeni mač porast nivoa određenog junaka. |

## Od cilja do borbe

Na desktopu klik na zadatak prikazuje nagradu i označava cilj. Oznaka **In range** znači da među dozvoljenim potezima odabranog junaka postoji put do tog cilja. **Here** znači da je junak već tamo. **Travel** ili tipka **1** otvara pregled rute. Tek **Travel here** troši akciju. **Escape** odustaje od rute. Na uskim ekranima putovanje otvara kartu preko cijelog ekrana.

**Fast AI** se može uključiti u lokalnim partijama s automatskim potezima na brzinama **Normal** i **Brisk**. Skraćuje najave običnih AI poteza i vrijeme između bacanja u borbama koje u cijelosti vodi računar. Igra i dalje čeka odluku igrača. **Party plan** ručno otvara dogovor sa saveznicima. Postojeća postavka automatskog otvaranja ostaje sačuvana.

Raspored polazi od [pravila Fantasy Flight Gamesa](https://images-cdn.fantasyflightgames.com/ffg_content/WoWBG/wowrules.pdf#page=8) i [demonstracije akcija i borbe](https://www.youtube.com/watch?v=SOI8C7pM90I&t=1733s). Zadatke frakcije, preostale akcije i prikaz putovanja igrač može pratiti istovremeno.

## Provjera

U postavkama izaberi **Step by step** za ručni pregled događaja. Razmaknica vodi na sljedeći događaj, a Escape preskače preostale. Na karti događaja **Hold** pauzira i video. **Off** isključuje najave. Uz sistemsku postavku za smanjeno kretanje ilustracije i rezultati ostaju vidljivi.

Za provjeru nakon promjene pokreni `npm test -- tests/campaign-scenes.test.tsx tests/stage-scenes.test.ts tests/map-journey.test.tsx tests/combat-motion.test.tsx`. Vježba borbe je na `/?preview=combat` i koristi zasebne kockice.

## Datoteke

U `public/assets/chronicle/` nalazi se 12 WebP ilustracija iz modela Nano Banana 3 i devet četverosekundnih MP4 snimaka iz modela Muse Video 2.0. Svaki snimak koristi istoimenu ilustraciju kao referencu. Snimci su bez zvuka jer igra već pušta efekte i govor prema događajima. Higgsfield se koristio samo za izradu materijala. Igra ne traži pristup servisu ni ključ.

U podmapi `regions/` je sedam novih panorama iz modela Nano Banana 3, napravljenih u projektu **Lordaeron Tabletop** na OpenArtu. Funkcija `landscapeFor` nalazi zonu prema identifikatoru regije. Portret junaka prati njegov položaj, a izazov i borba koriste lokaciju sukoba. Uvod u borbu sa šefom zadržava posebnu scenu. Sve slike učitavaju se lokalno.
