# eMechanic

Web aplikacija za evidenciju klijenata, artikala i ispisa, izrađena u Node.js-u, Expressu i MongoDB-u.

## Korištenje

- U odjeljcima **Klijenti** i **Artikli** dodajte, uredite ili obrišite podatke.
- Klijentu možete dodati više vozila s obveznim nazivom, registracijom, VIN brojem, snagom u kW, obujmom motora u cm³ i godinom proizvodnje. VIN mora biti jedinstven među vozilima istog korisnika, neovisno o velikim i malim slovima i razmacima na početku ili kraju. Postojećim vozilima bez tih podataka potrebno ih je dopuniti pri uređivanju klijenta.
- Za svako vozilo možete neobvezno označiti servise i radove. Za svaku odabranu vrstu zasebno su obvezni kilometri (cijeli broj, najmanje 0) i datum. Uklanjanjem odabira brišu se njegovi podaci nakon spremanja. Ranije spremljeni zajednički datum ostaje sačuvan te se pri uređivanju predlaže za prethodno označene radove; kilometre treba dopuniti. Po vozilu se čuva jedan unos za svaku vrstu rada, bez povijesti.
- Klikom na ime klijenta ili naziv artikla otvara se pregled svih njegovih podataka.
- Artikal može imati više serijskih brojeva odvojenih zarezom. Svaki broj mora biti jedinstven među artiklima istog korisnika i unutar istog artikla, kao i naziv artikla, neovisno o velikim i malim slovima; proizvođač i model smiju se ponavljati. I kod klijenata i kod artikala možete upisati neobveznu napomenu.
- Cijena artikla nije obvezna. Ako na ispisu nedostaje cijena neke stavke, ukupni iznos ne prikazuje se kao izračunat. Unesena cijena 0 razlikuje se od neunesene cijene.
- Pod **Novi ispis** odaberite klijenta, datum i jednu ili više stavki; ispis možete pregledati, ispisati ili spremiti kao PDF putem preglednika.
- **Pretraga** odvojeno prikazuje pronađene klijente, artikle i ispise prema njihovim podacima, uključujući vozila, registracije, VIN i OE brojeve, napomene, datum, količine i cijene. Ispisi se pronalaze i prema trenutačnim podacima povezanog klijenta ili artikla. **Ispisi po datumu** uključuju oba odabrana datuma.
- Ispis čuva kopiju podataka klijenta, artikala i cijena u trenutku izrade. Klikom na klijenta ili artikal u ispisu prikazuju se spremljeni podaci; ako povezani zapis još postoji, dostupni su i njegovi trenutačni podaci. Iznimka su OE brojevi: u pregledu i ispisu prikazuju se trenutačni brojevi povezanog artikla, a ako artikal više ne postoji, brojevi spremljeni na ispisu, ako su dostupni.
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
