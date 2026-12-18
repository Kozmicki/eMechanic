# eMechanic

Web aplikacija za evidenciju klijenata, artikala i ispisa, izrađena u Node.js-u, Expressu i MongoDB-u.

## Pokretanje

Potrebni su Node.js 20.19 ili noviji i MongoDB replica set (lokalni s jednim članom ili MongoDB Atlas). Replica set potreban je za transakcije koje istodobno spremaju ispis i umanjuju količine.

1. Instalirajte pakete: `npm install`.
2. U datoteci `.env` podesite `MONGODB_URI`, `SESSION_SECRET` (jedinstveni tajni niz od najmanje 32 znaka) i `ADMIN_PASSWORD` (najmanje 12 znakova). Po želji promijenite `ADMIN_USERNAME`, `PORT` i `HOST`. Vrijednosti u `.env` i `.env.example` služe kao primjeri; prije pokretanja obvezno promijenite tajni ključ i lozinku. Zadani `HOST` dopušta pristup samo s ovog računala.
3. Pokrenite MongoDB te aplikaciju naredbom `npm run dev` (nodemon) ili `npm start`.
4. Otvorite `http://localhost:3000` ili port koji ste postavili i prijavite se administratorskim podacima iz `.env`.

Datoteka `.env` nije namijenjena objavi i isključena je iz Gita. Za MongoDB Atlas zamijenite primjer URI-ja stvarnom poveznicom i prema potrebi dopustite pristup svojoj IP adresi.

### Lokalni MongoDB replica set

Ako MongoDB već radi kao samostalni poslužitelj, najprije ga zaustavite i napravite sigurnosnu kopiju postojeće mape s podacima. Pokrenite ga s opcijom `--replSet rs0`, koristeći svoju postojeću mapu za podatke i port. Primjer za sačuvane podatke iz početnog isprobavanja:

```sh
mongod --dbpath .local-mongodb-data --port 29071 --bind_ip 127.0.0.1 --replSet rs0
```

U drugom terminalu, samo pri prvom postavljanju, inicijalizirajte replica set:

```sh
node -e "require('mongoose').mongo.MongoClient.connect('mongodb://127.0.0.1:29071/?directConnection=true').then(async c => { await c.db('admin').command({replSetInitiate: {_id: 'rs0', members: [{_id: 0, host: '127.0.0.1:29071'}]}}); await c.close(); }).catch(e => { console.error(e.message); process.exitCode = 1; })"
```

U `.env` za ovaj primjer postavite `MONGODB_URI=mongodb://127.0.0.1:29071/emechanic_browser_test?replicaSet=rs0`. Za drugi port prilagodite obje naredbe i URI. Pri svakom sljedećem pokretanju koristite `--replSet rs0`, ali ne ponavljajte inicijalizaciju.

Prvi administrator stvara se samo ako u bazi nema korisnika; kasnije izmjene `ADMIN_USERNAME` ili `ADMIN_PASSWORD` u `.env` ne mijenjaju postojeći račun. Administrator u odjeljku **Administracija** može dodavati korisnike i administratore, mijenjati im lozinke i brisati obične korisnike. Administratorske račune nije moguće brisati iz sučelja. Promjena lozinke odjavljuje postojeće sesije tog korisnika.

Svaki obični korisnik pristupa samo vlastitim klijentima, artiklima i ispisima. Administratori vide i uređuju sve evidencije, a pri dodavanju klijenta ili artikla mogu odabrati aktivnog korisnika. Ispis može sadržavati samo klijenta i artikle istog korisnika. Brisanjem korisnika njegovi podaci ostaju dostupni administratorima, označeni kao podaci obrisanog korisnika; ponovno stvaranje računa s istim imenom ne daje pristup tim podacima.

Administrator može gumbom **Promijeni vlasnika** prenijeti klijenta, artikal ili ispis na postojećeg korisnika. Prije potvrde prikazuju se svi povezani klijenti, artikli i ispisi koji se prenose zajedno, uključujući posredno povezane zapise. Količine se ne mijenjaju. Ako novi vlasnik već ima isti VIN, naziv ili serijski broj artikla, prijenos se odbija bez promjena; najprije treba riješiti sukob. Prijenos zahtijeva MongoDB replica set.

## Korištenje

- U odjeljcima **Klijenti** i **Artikli** dodajte, uredite ili obrišite podatke.
- Klijentu možete dodati više vozila s obveznim nazivom, registracijom, VIN brojem, snagom u kW, obujmom motora u cm³ i godinom proizvodnje. VIN mora biti jedinstven među vozilima istog korisnika, neovisno o velikim i malim slovima i razmacima na početku ili kraju. Postojećim vozilima bez tih podataka potrebno ih je dopuniti pri uređivanju klijenta.
- Za svako vozilo možete neobvezno označiti servise i radove. Za svaku odabranu vrstu zasebno su obvezni kilometri (cijeli broj, najmanje 0) i datum. Uklanjanjem odabira brišu se njegovi podaci nakon spremanja. Ranije spremljeni zajednički datum ostaje sačuvan te se pri uređivanju predlaže za prethodno označene radove; kilometre treba dopuniti. Po vozilu se čuva jedan unos za svaku vrstu rada, bez povijesti.
- Klikom na ime klijenta ili naziv artikla otvara se pregled svih njegovih podataka.
- Artikal može imati više serijskih brojeva odvojenih zarezom. Svaki broj mora biti jedinstven među artiklima istog korisnika i unutar istog artikla, kao i naziv artikla, neovisno o velikim i malim slovima; proizvođač i model smiju se ponavljati. I kod klijenata i kod artikala možete upisati neobveznu napomenu.
- Cijena artikla nije obvezna. Ako na ispisu nedostaje cijena neke stavke, ukupni iznos ne prikazuje se kao izračunat. Unesena cijena 0 razlikuje se od neunesene cijene.
- Pod **Novi ispis** odaberite klijenta, datum i jednu ili više stavki; ispis možete pregledati, ispisati ili spremiti kao PDF putem preglednika.
- **Pretraga** odvojeno prikazuje pronađene klijente, artikle i ispise prema njihovim podacima, uključujući vozila, registracije, VIN i OE brojeve, napomene, datum, količine i cijene. Ispisi se pronalaze i prema trenutačnim podacima povezanog klijenta ili artikla. **Ispisi po datumu** uključuju oba odabrana datuma.
- Ispis čuva kopiju podataka klijenta, artikala i cijena u trenutku izrade, pa naknadne izmjene i brisanja ne mijenjaju prethodne ispise. U rezultatima pretrage i pretrage po datumu klikom na klijenta prikazuju se podaci spremljeni na ispisu; ako klijent još postoji, dostupni su i njegovi trenutačni podaci. Detalji ispisa prikazuju serijske i OE brojeve te napomenu artikla, ako su tada bili spremljeni. Ako su trenutačni OE brojevi povezane postojeće stavke drukčiji ili nisu bili spremljeni na ispisu, oni se prikazuju zasebno kao trenutačni podaci.
- Ukupna količina pojedinog artikla na ispisu ne može premašiti trenutno navedenu količinu, uključujući više stavki istog artikla. Spremanje ispisa automatski smanjuje dostupnu količinu; artikli s količinom 0 ostaju u popisu, ali ne mogu se odabrati. Kod artikla možete dodati i neobveznu napomenu.
- Količine se smanjuju za nove ispise. Ispisi izrađeni prije uvođenja ove funkcije nisu naknadno uračunati; po potrebi ručno uskladite postojeće stanje.
- Administrator može uređivati i brisati ispise iz rezultata pretrage. Pri uređivanju se zaliha usklađuje s razlikom u količinama, a pri brisanju se količine vraćaju na zalihu. Ako je artikal u međuvremenu obrisan, aplikacija upozorava da se njegova količina ne može vratiti.
- Stariji ispisi koji nisu automatski smanjivali zalihe pri brisanju ne vraćaju količine. Pri njihovu uređivanju potrebno je ponovno odabrati klijenta i artikle; spremanjem se odabrane količine skidaju s trenutačne zalihe.
- Cijene su prikazane u eurima. Ispis nije fiskalni račun.

Ako u postojećoj bazi postoje artikli istog korisnika s jednakim nazivom ili serijskim brojem, aplikacija se neće pokrenuti dok ih ručno ne uskladite. Podaci se ne brišu automatski.

Prije nadogradnje napravite sigurnosnu kopiju baze i zaustavite sve starije instance aplikacije. Postojeći podaci bez vlasnika dodjeljuju se najstarijem administratorskom računu. Pri pokretanju se pripremaju indeksi po vlasniku i uklanjaju stari globalni indeksi; pristup bazi mora dopuštati izmjene te izradu i uklanjanje indeksa. Nemojte istodobno pokretati staru verziju niti se vraćati na nju nakon što različiti korisnici unesu iste jedinstvene podatke. Ako kod istog korisnika postoje ponovljeni VIN brojevi, potrebno ih je ručno ispraviti prije pokretanja. Postojeća vozila bez VIN-a ostaju sačuvana, ali im pri uređivanju klijenta treba dodati VIN. Stariji ispisi ne sadrže podatke koji se tada nisu pohranjivali: oni se mogu pronaći prema VIN-u ili OE broju dok su povezani klijent ili artikal dostupni. Novi ispisi čuvaju te podatke u trenutku izrade.

### OE brojevi i zamjenski dijelovi

Kod artikla možete neobvezno unijeti do 100 OE brojeva odvojenih zarezom. Isti OE broj može se navesti kod više artikala. U popisu artikala ili općoj pretrazi upišite OE broj da biste pronašli odgovarajuće unesene artikle.

Aplikacija ne dohvaća podatke iz TecDoca ni drugog vanjskog kataloga. Podudaranje OE brojeva služi kao pomoć pri pronalasku mogućih zamjena; kompatibilnost s konkretnim vozilom potrebno je zasebno provjeriti.

Pristup evidenciji zahtijeva prijavu. Projekt je namijenjen lokalnom korištenju ili zaštićenoj privatnoj mreži; nemojte ga izlagati internetu bez HTTPS-a i dodatne sigurnosne konfiguracije. Za HTTPS preko pouzdanog obrnutog proxyja postavite `COOKIE_SECURE=true` i `TRUST_PROXY=true` te spriječite izravan pristup Node.js poslužitelju.

## Render

U postavkama web servisa na Renderu, pod **Environment**, postavite `HOST=0.0.0.0`. Lokalni `HOST=127.0.0.1` ne dopušta Renderovu proxyju pristup aplikaciji. `PORT` prepustite Renderu ili koristite port postavljen u njegovim varijablama; aplikacija čita `PORT` iz okruženja. Za Renderov HTTPS proxy postavite `COOKIE_SECURE=true` i `TRUST_PROXY=true`. Spremite promjene i ponovno pokrenite servis.

## Testiranje

`npm test` pokreće provjere. Za integracijske testove s MongoDB-om postavite `TEST_MONGODB_URI`, primjerice:

```sh
TEST_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' npm test
```

Testovi stvaraju zasebnu privremenu bazu s nazivom `emechanic_test_...` i brišu je po završetku.

### Podaci uneseni tijekom početnog isprobavanja

Podaci uneseni u početnoj testnoj aplikaciji sačuvani su u lokalnoj mapi `.local-mongodb-data/`, koja se ne objavljuje u Gitu. Za nastavak korištenja slijedite gornje upute za lokalni replica set. Podesite tajni ključ i administratorsku lozinku te pokrenite aplikaciju. Početni administrator izradit će se pri prvom pokretanju na toj bazi.
