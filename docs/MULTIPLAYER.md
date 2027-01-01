# Multiplayer na Hostingeru

[Otvori multiplayer](https://lordaeron.srv2181042.hstgr.cloud/?online=1) · [Pokreni lokalnu igru na Vercelu](https://lordaeron-tabletop.vercel.app/) · [Provjeri server](https://lordaeron.srv2181042.hstgr.cloud/api/health)

## Pokretanje i pozivanje igrača

1. Otvori **Play online**. Ako si na Vercelu, igra otvara Hostinger u istom tabu. Lokalna partija ostaje u pregledniku na adresi na kojoj je započeta.
2. Izaberi način igre, likove, Overlorda i kraj kampanje. Upiši ime i odaberi **Create the room**.
3. Pošalji prijateljima poziv preko **Copy link** ili im izdiktiraj šest znakova koda. Gosti mogu otvoriti poziv ili unijeti kod ili cijeli link pod **Room code or invite link**. Igra iz zalijepljenog teksta čita samo kod.
4. Klikom na lik zauzimaš mjesto, a ponovnim klikom ga oslobađaš. Isti igrač može uzeti više likova jedne frakcije. Prije početka domaćin može ukloniti odsutnog igrača da oslobodi njegovo mjesto.
5. Kada su igrači koji su zauzeli mjesta prisutni, domaćin bira **Begin the campaign**.

| Način | Uslov za početak |
| --- | --- |
| Players vs players | Četiri ili šest likova. Barem jedan igrač sa svake strane. Preostale likove vodi AI. |
| 2 players vs 2 bots | Zauzeta su oba mjesta izabrane frakcije. AI vodi protivničku. |
| 3 players vs 3 bots | Zauzeta su sva tri mjesta izabrane frakcije. AI vodi protivničku. |

## Povratak u sobu

**Stare sobe na portu 3005.** Ako si svoje mjesto zauzeo preko [ranije HTTP adrese](http://srv2181042.hstgr.cloud:3005/), otvori isti poziv u istom profilu preglednika. Ako je stari link koristio IP adresu, zadrži tu adresu. HTTP veza nije šifrirana. Za nove partije koristi HTTPS.

Server za obje adrese čuva iste sobe. Preglednik čuva ključ igrača zasebno za svaku kombinaciju protokola, imena servera i porta. Ako promijeniš adresu, uređaj ili profil, sam kod sobe dovoljan je da uđeš kao novi član. Za povratak na svoje mjesto treba ti i ključ iz prvobitnog preglednika. Pozivni link nikada ne sadrži taj ključ.

- Otvori isti link ili odaberi **Play online → Rejoin**. Preglednik pamti do 20 soba. Otvaranje istog mjesta u novom tabu prekida prethodnu vezu tog igrača.
- Ako se veza prekine, preglednik pokušava obnoviti mjesto i preuzima potvrđene poteze. **Retry now** odmah ponavlja pokušaj. Kad preglednik blokira čuvanje podataka, ostavi tab otvoren jer ključ tada postoji samo u memoriji.
- Dok nema igrača, njegovi likovi čekaju. Domaćin u panelu **Online** može odabrati **Let the AI play**. Igrač pri povratku automatski preuzima svoje likove.
- **Leave this table** vraća lokalnu partiju i uklanja poziv iz adrese. Mjesto ostaje dostupno pod **Rejoin**.
- U toku partije domaćin može otvoriti **Online → Export offline copy**. Preuzeti JSON sadrži postavu i potvrđene poteze. Učitaj ga preko uvoza lokalne partije. Kopija nema ključeve, imena igrača, raspored vlasništva ni pristup sobi.

## Tok partije

Server provjerava redni broj naredbe, čije je pravo odlučivanja i da li pravila dopuštaju potez. Zajednički izazov, razmjena i druge radnje koje traže saglasnost čekaju izričit pristanak ostalih uključenih igrača. Prekid veze prije odgovora otkazuje prijedlog. Potez možeš ponovo ponuditi kad se igrač vrati. Online nema poništavanja već prihvaćenog poteza.

Botove vodi preglednik domaćina. Ako on ode, preuzima prvi prisutni igrač s likom. Posmatrači ne preuzimaju botove. Najave poteza, zahtjevi za bržu igru i dogovori iz **Party plan** prenose se ostalima. Server pamti plan i nakon restarta. Tempo animacija, izgled stola i zvuk svako bira za sebe.

Igra je namijenjena grupama prijatelja. Poziv omogućava pristup sobi, pa ga dijeli samo s ljudima s kojima želiš igrati. Preglednici ponavljaju cijeli zapis, uključujući podatke iz kojih bi tehnički vješt igrač mogao zaključiti skrivene karte ili buduća bacanja. Soba ima do osam članova i do 20.000 naredbi.

## Server i podaci

Jedan Node proces servira igru iz `dist/` i WebSocket na `/api/ws`. Svaka soba ima odvojeni red za upis. Server upisuje novi JSON u privremenu datoteku, dovršava upis i zamjenjuje prethodnu prije nego što igračima potvrdi promjenu. Neuspješan upis ostavlja staru verziju u igri. Ključ igrača na serveru se čuva samo kao sažetak.

Sobe su u `DATA_DIR/rooms`. Neaktivne sobe nakon 30 minuta izlaze iz memorije i ponovo se otvaraju iz datoteka. Server uklanja datoteke soba bez promjena duže od 30 dana. Za kopiju cijele instalacije sačuvaj direktorij soba izvan javnog direktorija igre. Samo jedan proces treba upisivati u isti direktorij.

`GET /api/health` vraća `ok`, `multiplayer`, broj učitanih soba `rooms`, broj soba s aktivnom vezom `activeRooms` i ime glavne skripte `build`. Prije restarta provjeri ima li aktivnih partija. Ažuriranje prekida vezu dok se nova verzija gradi. Preglednik obnavlja vezu, po potrebi učitava novu verziju i traži potvrđene poteze od servera.

| Varijabla | Zadano | Namjena |
| --- | --- | --- |
| `PORT` | `8080` | Port izgrađene igre |
| `HOST` | `0.0.0.0` | Adresa za slušanje |
| `STATIC_DIR` | `dist` | Izgrađena igra |
| `DATA_DIR` | `.local-data` | Direktorij za podatke |
| `TRUST_PROXY_HOST` | `traefik` u Hostinger Docker Manager postavi | Samo taj Docker susjed može proslijediti IP igrača. Ako nije dostupan, koristi se adresa direktne veze. |
| `TRUST_PROXY` | Isključeno | `1` samo za instalaciju dostupnu isključivo preko vlastitog proxyja. `0` isključuje automatsko prepoznavanje. |
| `ALLOWED_ORIGINS` | Prazno | Dodatne dozvoljene adrese odvojene zarezom |
| `GAME_SERVER_PORT` | `5174` | Port za razvojni server i Vite proxy |

Ograničenja su 24 istovremene veze i 30 novih soba na sat po IP adresi, do 400 poruka po vezi u deset sekundi i do 32 KiB po poruci.

Za razvoj na Node.js 24 pokreni `npm ci`, pa u odvojenim terminalima `npm run dev:server` i `npm run dev`. Otvori adresu koju ispiše Vite. Za provjeru izgrađene igre koristi `npm run build` pa `npm start`.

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

### Postojeća instalacija

Na zajedničkom VPS-u Traefik prosljeđuje HTTPS i WebSocket promet za `lordaeron.srv2181042.hstgr.cloud` do igre na portu 8080 preko Docker mreže `lordaeron-tabletop_default`. Pristup preko porta 3005 ostaje radi ranijih soba. Obje adrese moraju prikazati isti `build`. Vercel otvara HTTPS adresu u pregledniku. Za ovu postavu nema potrebe za dodatnim serverom ili izmjenom drugih projekata pri ažuriranju igre.

Za sljedeće izdanje prvo provjeri paket, zatim pošalji provjerenu granu `main` i sačekaj da se Vercel objavi. Restartuj samo projekat igre u Docker Manageru. Sačuvaj volumen `home` s direktorijem `/home/node/data/rooms`. Provjeri commit u **Settings** na Vercelu i Hostingeru, kao i povratak u probnu sobu.

## Provjera izdanja

- `npm run check:release` gradi igru, testira multiplayer, provjerava prikaz i pokreće sve testove.
- `npm run check:online` poslije izgradnje otvara privremeni lokalni server i dva WebSocket klijenta. Provjerava redoslijed poteza, razmjenu, prekid prije pristanka, privremenu zamjenu AI-jem, restart i povratak.
- `npm run check:online -- https://lordaeron.srv2181042.hstgr.cloud` otvara jednu novu probnu sobu na objavljenom serveru, bez restarta. Postojeće sobe i igrači ostaju netaknuti.
- `tests/online-table.test.tsx` pokriva React, povezivanje, pozive, povratak i izvoz lokalne kopije. `tests/online-recovery.test.tsx` pokriva prekide i lokalno čuvanje mjesta. `tests/online-rooms.test.ts` i `tests/server-files.test.ts` provjeravaju server, uključujući greške upisa i dvije simulacije od po 900 naredbi.
