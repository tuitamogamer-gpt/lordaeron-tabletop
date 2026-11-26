# Multiplayer: online stolovi

**Status (26. 11. 2026): radi.** Igrač na početku bira hoće li igrati sam na jednom uređaju ili multiplayer. Domaćin otvara sobu, dijeli link, a gosti se priključuju sa svojih uređaja. Server je jedan Node proces za VPS (Hostinger); statična kopija igre na Vercelu i dalje igra samo na jednom uređaju.

## Kako se igra

1. **Novi pohod → Multiplayer.** (Na početnoj strani je i dugme „Play online with friends”.)
2. Domaćin bira način:
   - **Players vs players**: igrači sjede na obje strane, sto od 4 ili 6 likova. Mjesto koje niko ne zauzme igra AI.
   - **2 players vs 2 bots**: dva igrača dijele jednu frakciju (4 lika), AI igra drugu.
   - **3 players vs 3 bots**: tri igrača dijele jednu frakciju (6 likova), AI igra drugu.
   
   Uz to bira likove, Overlorda i kraj pohoda, upiše ime i klikne **Create the room**.
3. U sobi je **invite link** (`https://adresa/?room=ABC234`) i dugme za kopiranje. Gost otvori link, upiše ime i uđe u sobu.
4. Svako klikne mjesto koje želi (klik na svoje mjesto ga oslobađa). Jedan igrač može držati više likova iste frakcije, pa i dvoje mogu igrati „tri protiv tri”.
5. Domaćin klikne **Begin the campaign**. U co-op načinima sva mjesta igrača moraju biti zauzeta; u PvP-u bar jedno na svakoj strani.

Tokom igre:

- U zaglavlju stoji `ONLINE · KOD`; klik otvara sobu: ko je tu, link, napuštanje stola.
- Kad igrač nema šta da odluči, traka kaže koga sto čeka („Waiting for Boris”, „Waiting for the AI”).
- Potez koji uključuje lik drugog igrača čeka njegov odgovor: zajednički izazov, razmjena, portal, prizivanje, i predmet iz nagrade dodijeljen tuđem liku. Onaj ko je pitao može povući zahtjev.
- Kraj faze akcija važi za cijelu frakciju. Ako saveznik još ima akcija, prvi klik samo upozori, drugi završava fazu.
- Igrač koji zatvori tab vraća se na svoje mjesto istim linkom na istom uređaju. Dok ga nema, njegovi likovi čekaju; domaćin može u sobi kliknuti **Let the AI play** i AI igra umjesto njega dok se ne vrati.
- Undo ne postoji online: zapis poteza je zajednički.
- Lokalni pohod na uređaju ostaje netaknut. Napuštanjem stola igra se vraća na njega.

## Arhitektura

Pohod je njegov setup i lista naredbi (`rules/session.ts`), a engine je determinističan. Online sto dijeli upravo to:

- **Server** (`server/hub.ts`) drži jednu listu naredbi po sobi. Naredbu prima samo ako je na redu (indeks = dužina liste), ako je legalna (`apply` na serverovom stanju) i ako dolazi od igrača koji o njoj odlučuje (`multiplayer/ownership.ts > decisionOwners`). Prihvaćenu naredbu šalje svima istim redom. Seed bira server pri početku igre.
- **Preglednik** (`Campaign.tsx`, `multiplayer/useOnline.ts`) ne primjenjuje svoju odluku odmah: provjeri je lokalno, pošalje, i primijeni tek kad je server vrati na njenom mjestu u redu. Svi preglednici tako odigraju istu listu i prikazuju sto sa svojih mjesta (`rules/view.ts`).
- **Botove** igra jedan preglednik, „driver”: domaćin dok je tu, inače prvi prisutni član. On koristi isti planer, tempo i najave kao lokalna igra, a server prima naredbe za botove samo od njega. Online botovi uvijek igraju sami.
- **Pristanak**: naredba koja povlači lik drugog prisutnog igrača (`multiplayer/online.ts > drafted`) postaje zahtjev. Dok se čeka odgovor, sto ne prima druge naredbe. Bot koji pozove igračev lik u izazov ide istim putem.
- **Povratak**: član dobija nasumičan ključ koji preglednik čuva; server čuva samo njegov hash. Po povratku server šalje cijeli zapis; nakon kratkog prekida preglednik samo odigra propuštene poteze.

Poruke su u `src/multiplayer/online.ts` (`clientMessage`, `ServerMessage`). Veza je WebSocket na `/api/ws`; `GET /api/health` vraća `{ok, multiplayer, rooms}` i po njemu igra zna ima li server iza adrese.

### Isti pregled za sve igrače

Svi igrači gledaju isti sto kao domaćin i mogu isto što i on (26. 11. 2026). Stanje je kod svih isto jer svi odigravaju istu listu naredbi; izjednačeno je i ono što je ranije imao samo preglednik koji igra botove:

- **Bot razmišlja**: prije poteza bota driver javi stolu (`think`), pa svaki sto pokaže najavu „X is thinking…” i lik na mapi, kao i domaćinov.
- **Razlog poteza bota** ide uz naredbu svima: stoji u panelu „Party controls”, a ispod poteza ga čuje frakcija u kojoj uz bota sjedi igrač, po istom pravilu na svakom stolu.
- **Dogovor s botovima (Party plan)** je zajednički: igrač koji uz sebe ima bota otvara vijeće na svom potezu kao i domaćin; ono što dogovori server prosljeđuje svima istim redom (`plan`), pa ga koristi i preglednik koji igra botove. Igrač govori samo za botove svoje frakcije.
- **„Allies first”, „Bot move” i „pass”** u borbi: zahtjev gosta ide driveru (`signal`), koji postupi kao da je kliknuo domaćin.

Razlike koje ostaju su po pravilima igre ili po ulozi: svako vidi svoje zapečaćene ponude na aukciji i ono što je njegova frakcija saznala o Kazzaku; vlastiti potez se ne najavljuje onome ko ga je povukao; tempo najava i zvuk svako bira za sebe; samo domaćin uređuje sobu (početak, uklanjanje iz lobija, „Let the AI play”).

### Ažuriranje servera dok su stranice otvorene

Svaka izgradnja igre daje dijelovima koda nova imena. Stranica otvorena prije ažuriranja traži stara, kojih na serveru više nema (prozor borbe se učitava naknadno), i igra po starim pravilima protiv novog servera. Gostu je to 26. 11. 2026. pokazalo „The table could not be drawn · Cannot read properties of undefined (reading 'default')”. Zato:

- server pri spajanju kaže koju izgradnju servira (`welcome.build`, ime glavne skripte); stranica druge izgradnje se sama ponovo učita i vrati na svoje mjesto u sobi;
- dok se ponovo učitava, preko stola stoji obavijest „The game was updated…” s dugmetom, a dio koji nedostaje više ne ruši sto;
- prozor borbe se preuzima ubrzo nakon otvaranja stranice, ne tek pri prvoj borbi;
- server se pri zaustavljanju gasi odmah (zatvara i veze koje preglednici drže otvorene), pa restart traje kraće.

Restart projekta ipak prekida igru na dvadesetak sekundi: bolje ga je raditi kad niko ne igra.

### Šta ovo jeste, a šta nije

Preglednik drži cijelo stanje u memoriji, kao i sačuvana igra. Interfejs prikazuje samo ono što igrač smije vidjeti, a server odbija svaki nelegalan ili tuđi potez, ali tehnički vješt igrač može iz memorije pročitati poredak špilova i buduća bacanja. Ovo je sto za ljude koji se međusobno pozivaju linkom, ne takmičarska platforma. Nema naloga, matchmakinga ni chata.

Ostala ograničenja: botovi igraju dok je otvoren tab drivera (ako domaćin ode, preuzima sljedeći prisutni igrač); ko izgubi ključ (drugi uređaj, obrisani podaci preglednika) ulazi kao novi član bez mjesta, a domaćin njegove likove može prepustiti AI-ju; soba ima najviše 8 članova i 20.000 naredbi.

## Server

`server/main.ts` je jedan proces: servira izgrađenu igru iz `dist/` i sobe preko WebSocketa. Sobe su JSON fajlovi u `DATA_DIR/rooms` (setup, naredbe, članovi); stanje se pri otvaranju dobija ponovnim odigravanjem naredbi. Soba koju niko nije dirao 30 dana se briše.

| Varijabla | Zadano | Značenje |
|---|---|---|
| `PORT` | `8080` | port servera |
| `HOST` | `0.0.0.0` | adresa na kojoj sluša |
| `STATIC_DIR` | `dist` | izgrađena igra |
| `DATA_DIR` | `.local-data` | gdje se čuvaju sobe |
| `TRUST_PROXY` | – | `1` iza reverse proxyja (prava IP adresa iz `X-Forwarded-For`) |
| `ALLOWED_ORIGINS` | – | dodatne adrese stranice (zarezom), ako se igra servira s druge adrese |

Zaštite: provjera `Origin` pri spajanju, najviše 24 veze po IP adresi, 400 poruka u 10 s po vezi, poruka do 32 KB, stroga validacija svake poruke (zod).

Lokalno:

```bash
npm run build
```

```bash
npm start
```

Za razvoj: `npm run dev:server` (server na 5174) uz `npm run dev` (Vite prosljeđuje `/api`).

## Hostinger VPS

Treba VPS s root pristupom (i Game Panel VPS je to). Game Panel sam koristi port 8080, pa igra izlazi na 80 ili portu po izboru.

**Jednom komandom** (SSH kao root):

```bash
curl -fsSL https://raw.githubusercontent.com/tuitamogamer-gpt/lordaeron-tabletop/main/deploy/hostinger/install.sh | bash
```

Skripta instalira Docker ako ga nema, preuzme repozitorij u `/opt/lordaeron-tabletop`, izgradi sliku i pokrene je. Ponovno pokretanje iste komande ažurira igru; sobe ostaju (Docker volumen `rooms`).

S HTTPS-om (preporučeno: adresa VPS-a `srvNNNNNN.hstgr.cloud` ili vlastita domena koja pokazuje na server):

```bash
curl -fsSL https://raw.githubusercontent.com/tuitamogamer-gpt/lordaeron-tabletop/main/deploy/hostinger/install.sh | DOMAIN=srv123456.hstgr.cloud bash
```

Tada Caddy ispred igre sam pribavlja i obnavlja certifikat (portovi 80 i 443). Bez `DOMAIN`, `PUBLIC_PORT=3005` bira drugi port.

**Docker Manager u hPanelu ili Hostinger API** (bez SSH-a): VPS → Docker Manager → Compose → sadržaj `deploy/hostinger/docker-compose.yml`. Gotova slika `node:24-bookworm` pri prvom pokretanju preuzme igru iz javnog repozitorija, izgradi je (nekoliko minuta) i pokrene; sobe i izgrađena igra ostaju u volumenu. Restart projekta ažurira igru na najnoviji commit grane `GAME_REF`. Prvi broj u `ports` je port na kojem igra izlazi (zadano 3005, jer 80/443 često drži drugi projekat). Izgradnja slike direktno iz repozitorija (`build:` s git adresom) pod Docker Managerom nije proradila: akcija prijavi uspjeh, a kontejner ne nastane.

U hPanelu firewall mora propuštati izabrani port (80/443 ili `PUBLIC_PORT`).

## Testovi

- `tests/online-rooms.test.ts`: sobe, mjesta, vlasništvo naredbi, driver, pristanak, povratak i restart servera, prave WebSocket veze, te dva pohoda od po 900 nasumičnih naredbi kroz server.
- `tests/online-table.test.tsx`: sama igra (React) spojena na server u istom procesu: izbor načina, otvaranje sobe, gost preko linka, potezi u oba smjera, napuštanje stola, te gostov pregled botova (najava razmišljanja i razlog poteza).

Ručno provjereno u dva preglednika: lobi, početak, potezi oba igrača, potez botova kod domaćina, ponuda razmjene (odbijena pa prihvaćena), osvježavanje stranice gosta.
