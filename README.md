# beamng-maps

Genera mappe per BeamNG.drive da dati reali, in scala 1:1.

- **Portici - Napoli Est** (`portici_napoli`), 8192 x 8192 m: da Portici ed Ercolano a Piazza Garibaldi. E' la mappa principale, si genera a fasi.
- **Portici** (`portici`), 4096 x 4096 m: la prima versione, piu' leggera. Le due mappe possono stare insieme in `mods`.

- **Renault Espace III** (`espace3`): un veicolo, non una mappa. Vedi [sotto](#renault-espace-iii-veicolo).

Serve Node.js 22 o successivo; l'unica dipendenza e' `jpeg-js`. BeamNG non serve sul PC che genera la mappa.

## Renault Espace III (veicolo)

`dist/espace3.zip` va nella cartella `mods`, senza estrarlo; in gioco si trova fra i veicoli come *Renault Espace III*, con 10 allestimenti e 13 colori:

- **Grand Espace** (lunga, 4,79 m, passo 2,87 m, sette posti): 1.9 dTi, 2.0 16V, 2.2 dT, 2.2 dCi, 3.0 V6 automatica. E' la carrozzeria dei render di partenza.
- **Espace** (corta, 4,52 m, passo 2,70 m, cinque posti piu' la terza fila a richiesta): 1.9 dTi, 2.0 16V, 2.2 dCi, 3.0 V6 automatica. Porte e muso sono gli stessi; i 27 cm mancano tutti dietro la porta posteriore (`corta.mjs`).
- **Espace F1**: carrozzeria corta alleggerita, V10 da 800 CV fra i sedili posteriori, trazione posteriore, sequenziale a 6 marce, controllo di trazione (`espace3_trazione.lua`), ispirata al prototipo del 1995. Molle, freni e ruote da corsa si montano anche sulle altre.

| Comando | Cosa fa |
|---|---|
| `node src/espace/pacchetto.mjs` | ricostruisce modelli, ombre, struttura, materiali, anteprime e zip (circa 30 s) |
| `node src/espace/prove.mjs [avvio, assetto, strada, parti o urti]` | tutte le prove qui sotto su tutti gli allestimenti, in parallelo, con riassunto |
| `node src/espace/sporge.mjs` | cerca pezzi interni che escono dalla carrozzeria o invadono i passaruota |
| `node src/espace/controlla.mjs [out.png] [allestimento]` | rilegge i file consegnati col caricatore originale del gioco e verifica nomi, gruppi, materiali, luci |
| `node src/espace/fisica.mjs allestimento assesta,porte,sterzo,urto` | simulazione nodi-travi: stabilita', assetto, porte, sterzata, urto a 50 km/h |
| `node src/espace/urti.mjs [allestimento] [fronte,sbieco,palo,lato,palolato,dietro,tetto] [out.png]` | deforma i modelli veri come fa il gioco e conta le punte; segnala i nodi troppo vicini ai pannelli. La griglia dei nodi della scocca sta in `ossatura.mjs` |
| `node src/espace/accendi.mjs` | avvia il codice Lua del veicolo (motore, cambio, serrature, strumenti) |
| `node src/espace/strada.mjs allestimento` | accelerazione, velocita' massima e frenata |
| `node src/espace/guarda.mjs out.png 18,14 2` | anteprima con le stesse camere dei render, affiancata all'originale; opzioni `corta`, `f1`, `interni`, `ombra`, `motore=diesel`, `senza=cofano` |

Dove stanno i pezzi: `plancia.mjs`, `sedili.mjs`, `interni.mjs` (abitacolo), `motori.mjs`, `vano.mjs`, `fondo.mjs` (meccanica e sottoscocca), `aperture.mjs` (battute e fodere), `corsa.mjs` (F1), `struttura.mjs` e `varianti.mjs` (fisica), `ombra.mjs` (ombre di contatto nel secondo canale UV).

La forma si ricava dai render in tre passi, da rifare solo se si cambiano i punti segnati: `camere.mjs` (posizione delle camere), `curve.mjs` (linee della carrozzeria in 3D), `superficie.mjs` e `linee.mjs` (superficie liscia e tagli). Il codice del gioco in `gioco/lua` viene tradotto al volo in JavaScript da `lua2js.mjs`.

## Provare la mappa sull'altro PC

1. Copia `dist/portici_napoli.zip` sull'altro PC, **senza estrarlo**.
2. Nel launcher di BeamNG apri *Manage User Folder* > *Open in Explorer* e metti lo zip nella cartella `mods`.
3. Avvia il gioco, poi *Freeroam* > *Portici - Napoli Est*. Il primo caricamento dura qualche minuto: il gioco converte i modelli. Le texture dei palazzi arrivano gia' compresse. Dal secondo avvio e' piu' rapido.

Per aggiornare, sostituisci lo zip. Se si vedono ancora cose vecchie, dal launcher svuota la cache.

### Cosa controllare al primo test

| Cosa | Se non va |
|---|---|
| La mappa compare in elenco e si carica | manda il file `beamng.log` della cartella utente |
| Il terreno ha le texture (non nero o arancione) | screenshot + log |
| Il mare si vede ed e' a livello della costa | screenshot: i campi di `WaterPlane` sono i meno documentati |
| Le strisce bianche stanno **sopra** l'asfalto | screenshot: e' da invertire `renderPriority` |
| L'auto parte dritta sulla strada | di' da quale partenza |
| I ponti dell'A3 reggono l'auto | screenshot del punto |
| FPS in centro (Piazza San Ciro, Piazza Garibaldi) | di' il valore e le impostazioni grafiche |
| Finestre, balconi e botteghe si vedono e sono girati verso la strada | screenshot: usano il sistema *forest*, nuovo nella mappa grande |
| Da lontano finestre e balconi spariscono con garbo, senza scatti | di' a che distanza: soglie in `src/moduli.mjs` |
| Tempo del primo e del secondo caricamento | di' i minuti |
| Corso San Giovanni fino a Via Ponte dei Granili si percorre senza interruzioni | screenshot del punto |
| Le facciate e i tetti hanno le loro texture (non arancioni o con la scritta di texture mancante) | screenshot + log: le texture DDS le scrive `src/dds.mjs` |
| Il Vesuvio e la citta' lontana si vedono (15 km) e il gioco resta fluido | se scatta, si riduce la distanza: `visibile` e `nebbia` in `config/portici_napoli.json` |

Il log si trova nella cartella utente, accanto a `mods`.

### Limiti da non superare

Due versioni della mappa grande si sono chiuse: la "dettagli" alla fine del caricamento (errore di "overrun del buffer"), la "alleggerita" dopo circa 5 minuti in gioco, mentre le texture dei palazzi erano ancora in preparazione. La "alleggerita", riavviata una seconda volta, ha pero' funzionato: il punto critico sembra quindi la preparazione delle texture al primo avvio. BeamNG non documenta limiti precisi, quindi `src/check.mjs` da' errore se si superano i numeri di una versione che in gioco e' partita (per i triangoli in tutto: 10 milioni, quelli della "alleggerita"). La versione attuale, "piena", ha 8,7 milioni di triangoli (2,8 con collisione), 859.000 pezzi ripetuti, 2.868 blocchi, vista a 15 km e le texture a colori gia' pronte: e' ancora da provare in gioco. Per tornare a quella ridotta, in `config/portici_napoli.json`: `leggera: true` (ornamenti semplificati fuori dalle vie principali), `visibile: 2500`, `nebbia: 0.0006`, `sfondo: false` (niente Vesuvio e citta' lontana), poi rigenerare palazzi, orizzonte e unisci.

| Cosa | Partiva | "dettagli": chiusa al caricamento | "alleggerita": chiusa dopo 5 minuti, poi partita al secondo avvio |
|---|---|---|---|
| Triangoli in tutto (senza i pezzi ripetuti) | 6,4 milioni | 12,3 milioni | 10 milioni |
| Triangoli con collisione | 4,7 milioni | 9,8 milioni | 3,8 milioni |
| Pezzi ripetuti (*forest*) | 858.000 | 1.186.000 | 859.000 |
| Blocchi separati (`TSStatic`) | 2.396 | 8.451 | 2.866 |
| Texture da comprimere al primo avvio | 1.324 | 1.448 | 1.448 |
| Distanza visibile | 7 km | 15 km | 15 km |

Le texture a colori ora si consegnano gia' compresse (`.color.dds`, BC7 sRGB), come chiede la [documentazione di BeamNG](https://documentation.beamng.com/modding/materials/texture_cooker/): i materiali continuano a nominare il `.color.png` e il gioco trova da solo il DDS. In `dist/portici_napoli/` restano i PNG, che servono alle anteprime; nello zip ci sono solo i DDS.

Per questo e' solido solo cio' che un'auto puo' toccare (`Blocchi.dividi` in `src/comune.mjs`): fino a 5,5 m dal suolo o dal viadotto piu' vicino. Piani alti e tetti (`alto`), cornici, bugnati e altri ornamenti (`orn`) si vedono soltanto.

## Rigenerare la mappa grande

```
npm install                                           # solo la prima volta (lettore JPEG)
node src/lidar.mjs config/portici_napoli.json         # LiDAR a 1 m (data/lidar, circa 670 MB), una volta sola
node src/mapillary.mjs config/portici_napoli.json     # elenco delle foto stradali, serve il token (vedi sotto)
node src/rete.mjs config/portici_napoli.json          # fase 1: terreno, strade, marciapiedi, muri, alberi
node src/colori.mjs config/portici_napoli.json        # fase 2: tinte dei palazzi dalle foto (facoltativa)
node src/attivita.mjs config/portici_napoli.json      # negozi, fermate, linee elettriche da OpenStreetMap
node src/insegne.mjs config/portici_napoli.json       # insegne dei negozi (usa PowerShell per scrivere il testo)
node src/rilievo.mjs config/portici_napoli.json       # unisce le facciate lette dalle foto
node --max-old-space-size=4500 src/palazzi.mjs config/portici_napoli.json   # fase 3: palazzi e pezzi di facciata
node src/orizzonte.mjs config/portici_napoli.json scarica   # una volta sola: Vesuvio, colline e citta attorno
node src/orizzonte.mjs config/portici_napoli.json     # paesaggio oltre il bordo della mappa
node src/unisci.mjs config/portici_napoli.json        # fase 4: assembla il livello e crea lo zip
node src/check.mjs portici_napoli
node src/check_obstacles.mjs portici_napoli
node src/check_vie.mjs portici_napoli                 # strade interrotte, scalini, tratti sospesi
node src/check_zip.mjs                                # zip integro, texture DDS valide, niente token o dati personali
```

`node src/tutto.mjs config/portici_napoli.json` lancia le fasi di fila (rete, colori, palazzi, orizzonte, unisci); `node src/tutto.mjs config/portici_napoli.json palazzi,unisci` solo quelle indicate. In tutto circa 10 minuti.

Ogni fase salva i risultati in `data/portici_napoli/parti/`: si puo' rifare solo quella che cambia (e le successive). Su un PC con 8 GB di RAM va lanciata una fase alla volta.

`config/portici_napoli.json` eredita da `config/portici.json` piazze, correzioni del fondo e partenze, e riusa le schede di `config/portici_facciate.mjs`: `center.shift` sposta l'origine senza cambiare proiezione.

### Come sono fatte le facciate

- `src/moduli.mjs`: un centinaio di pezzi in geometria vera (finestre con persiane, balconi, tapparelle, botteghe, portoni, cisterne, alberi). Ogni modello esiste una volta e il gioco lo ripete con il sistema *forest*, quello dei boschi: per questo centinaia di migliaia di pezzi pesano poco.
- Ogni pezzo ha due livelli: geometria piena fino a circa 45 m, poi lastre con l'immagine del pezzo stesso, oltre i 300 m circa resta il disegno sul muro. Le soglie sono `VICINO` e `LONTANO` (in pixel): alzarle alleggerisce, abbassarle allunga la visuale.
- `src/palazzi.mjs` prepara i volumi (gli isolati sono divisi in case dove il LiDAR mostra un salto di altezza, `src/tagli.mjs`) e `src/fronti.mjs` decide quale pezzo va dove: dalla scheda letta dalle foto se c'e', altrimenti in base a piani, larghezza del muro, tipo di strada e stile del palazzo.
- Monumenti, stazione, grattacieli, ville e capannoni sono in `src/luoghi.mjs`, le chiese in `src/chiese.mjs`, l'arredo in `src/arredo.mjs`.

### Facciate lette dalle foto (mappa grande)

1. `node src/pose.mjs config/portici_napoli.json`: corregge la posizione delle foto Mapillary appoggiando le nuvole di punti ai muri di OpenStreetMap (`src/pose_foto.mjs` prova con le foto senza nuvola).
2. `node src/facciate.mjs config/portici_napoli.json scegli`, poi `scarica`, poi `raddrizza 3`: per ogni muro sceglie le foto, le scarica con calma e raddrizza la facciata in scala.
3. `node src/tavole.mjs ...` le raccoglie in tavole numerate; le righe lette vanno in `config/portici_napoli_rilievo/<lettera>_nnn.txt` (formato spiegato in testa a `src/rilievo.mjs`). I file `ordine_<lettera>.json` legano i numeri ai muri: non vanno rigenerati.
4. `node src/rilievo.mjs config/portici_napoli.json tinte` misura le tinte; senza `tinte` unisce tutto in `config/portici_napoli_rilievo.json`.

## Portici viva (4 x 4 km, strade affollate)

Livello `portici_viva`: la finestra di Portici ritagliata dalla mappa grande (stesse coordinate, stessi palazzi), con strade di larghezza misurata, auto e scooter in sosta, traffico e semafori funzionanti.

```
node src/suolo_foto.mjs config/portici_napoli.json 0,-4096,4096,0 scegli     # poi scarica, poi segmenta 4 (carreggiata, marciapiedi e auto nelle foto Mapillary)
node src/misura_vie.mjs config/portici_napoli.json                           # cordoli e file di auto in metri
node src/aeree25.mjs config/portici_napoli.json 0,-4096,4096,0               # satellite WorldView-3 2025 a 15 cm: solo per misurare, non entra nella mappa
node src/profili_vie.mjs config/portici_napoli.json 0,-4096,4096,0           # ostacoli ai lati, auto viste da satellite e LiDAR
node src/sezioni.mjs config/portici_napoli.json                              # data/portici_napoli/sezioni.json: cordoli, corsia di sosta, occupazione ogni 6 m
node src/auto.mjs                                                            # auto in sosta leggere, da gioco/simple_traffic.zip
node src/linee_bus.mjs config/portici_viva.json                              # linee e fermate ANM da OpenStreetMap
node src/veicoli/disegni.mjs                                                 # scritte, targhe, tabelle dei bus
node src/veicoli/fai_sosta.mjs config/portici_viva.json                      # auto in sosta leggere (dopo "vita": usa i suoi materiali)
node src/veicoli/fai_veicoli.mjs                                             # scooter e autobus -> data/veicoli/vehicles
node src/tutto.mjs config/portici_viva.json rete,palazzi,vita,orizzonte,unisci
node src/veicoli/controlla.mjs portici_viva                                  # veicoli letti dal codice del gioco: pezzi, maglie, materiali
node src/veicoli/prove_sosta.mjs; node src/veicoli/prove_moto.mjs; node src/veicoli/prove_bus.mjs   # prove fisiche
node src/limiti_lua.mjs mod/lua/ge/extensions/cittaViva.lua                  # limiti di LuaJIT
node src/prova_mod.mjs config/portici_viva.json 40 12 "Corso Giuseppe Garibaldi"   # prova il plugin in un gioco simulato
```

- **Larghezze.** Prima venivano da una tabella per tipo di via; ora da LiDAR (auto e ingombri), palazzi e muri, e foto stradali dove ci sono. In media 8,9 m invece di 5,7. Attorno a Piazza San Ciro, ai ponti e ai sottopassi resta la strada di prima.
- **Traffico.** La strada disegnata ha `drivability: -1`; il percorso delle auto e' una seconda strada invisibile (`nav_*`, materiale `road_invisible`) larga quanto le corsie libere, con limite di velocita'.
- **Auto in sosta.** `src/vita.mjs` le mette nelle corsie di sosta e nei parcheggi OSM: pezzi *forest* non solidi. Il plugin scambia quelle vicine con veicoli veri, stesso modello e colore, presi da una riserva: fino a 8 del gioco (`simple_traffic/*_parked`) e una trentina leggeri (`vehicles/auto_sosta`, `src/veicoli/sosta.mjs`: la stessa maglia della copia su 55 nodi invece di 216). Ogni 30 auto consecutive hanno la stessa composizione della riserva (`TIPI` in `src/auto.mjs`): se si cambia l'una va cambiata l'altra. Ogni auto si allinea al cordolo com'e' disegnato da `src/street.mjs` (retta tra le due ruote sul cordolo), non all'asse della via; niente posto dove il cordolo piega o il suolo pende di lato piu' di 5 gradi.
- **Rotazioni.** In BeamNG `quat * vec3` ruota al contrario della matematica usuale (`LuaQuat.__mul` in `common/mathlib.lua`) e in `a * b` si applica prima `a`. La prima versione non ne teneva conto: le auto vere finivano con l'angolo specchiato. `src/prova_mod.mjs` ora confronta le sue rotazioni con quelle di `gioco/lua` e controlla che ogni auto vera stia esattamente come la sua copia.
- **Plugin.** `mod/lua/ge/extensions/cittaViva.lua`, caricato da `mod/scripts/<livello>/modScript.lua`; `@LIVELLO@` viene sostituito da `src/unisci.mjs`. Avvia il traffico (con pochi camion della serie MD), muove gli scooter lontani, fa cadere quelli urtati, accende le luci dei semafori. Numeri regolabili dalla finestrella in gioco, salvati in `settings/cittaViva.json`. I numeri iniziali dipendono da nuclei e memoria libera. Con poca memoria aspetta e riprova, ma le auto leggere si creano comunque: la versione c sotto 1,5 GB liberi rinunciava del tutto, e le auto in sosta si attraversavano.
- **Scooter.** Otto modelli in `src/veicoli/scooter_marche.mjs` (Honda SH, Piaggio Liberty, Vespa e Beverly, Kymco Agility e People, Yamaha Xenter e TMAX), modellati guardando foto e misure. Entro una sessantina di metri lo scooter mosso dal plugin diventa un veicolo vero (`vehicles/scooter_napoli`, telaio in `src/veicoli/motorino.mjs`): il plugin gli dice dove andare e quanto forte, `mod/lua/vehicle/controller/scooterVivo.lua` calcola sterzo, piega, aderenza delle gomme, gas e freno. Un urto forte lo fa cadere e stacca chi guida. Quelli in sosta davanti alle ruote del giocatore diventano veri sul cavalletto.
- **Autobus.** Linee 5, 156, 158, 176 e 254 nei due sensi, con percorso e fermate di OpenStreetMap (`src/veicoli/percorsi.mjs`). Il veicolo (`src/veicoli/bus.mjs`) usa meccanica, sospensioni e sterzo del furgone cassonato del traffico, allungati e appesantiti a circa 6 tonnellate; carrozzeria nostra da 9,3 m con la livrea ANM bianca e rossa. Guida l'IA del gioco con `ai.driveUsingPath`; il plugin lo ferma alle fermate e, lontano dal giocatore, lo rimette piu' avanti sulla sua linea.
- **Cartella dei veicoli.** I pezzi del bus stanno in `vehicles/simple_traffic` perche' il gioco cerca le parti comuni solo nella cartella del modello.
- **Copie nascoste.** Per nascondere una copia si toglie il pezzo dalla foresta (`removeItem`) e per rimetterla se ne crea uno uguale (`createNewItem`), senza mai conservare il pezzo restituito dal gioco: dopo ogni modifica alla foresta la chiave cambia e il riferimento non vale piu'. Le prime due versioni seguivano `core/dynamicProps.lua` (`updateItem` verso un unico punto a -900 m): nella foresta simulata le copie restavano tutte li' e dopo circa 100 secondi di guida superavano i 200 pezzi per cella; in gioco la mappa si chiudeva dopo pochi minuti. `src/prova_mod.mjs` ora imita queste regole (`FORESTA=chiave` o `FORESTA=posizione`) e da' errore se non sono rispettate.
- **Diario.** Ogni 5 secondi il plugin scrive una riga in `settings/cittaViva_diario.txt` (posizione, fps, auto vere, scambi, memoria): se il gioco si chiude da solo manca la riga "chiusa regolarmente" e l'ultima dice com'era la situazione.
- **Semafori.** `signals.json` con il formato ufficiale; posizioni da OSM e Mapillary, tempi stimati. Le tre luci sono oggetti separati, nascosti o mostrati dal plugin.
- **Limiti di pubblicazione.** I modelli delle auto in sosta sono geometria del gioco semplificata e richiamano le sue texture: lo zip e' per uso personale.
- `src/lua.mjs` e' un interprete Lua minimo scritto per le prove: controlla sintassi e logica, non sostituisce la prova in BeamNG.

La cartella `gioco/` contiene file di BeamNG copiati dal PC di gioco (script Lua e veicoli semplificati), usati solo per consultazione e per ricavare le auto: non va distribuita.

## Rigenerare la mappa piccola

```
npm install                               # solo la prima volta (lettore JPEG)
node src/build.mjs config/portici.json    # genera dist/portici.zip
node src/check.mjs portici                # controlla i file generati
node src/check_obstacles.mjs portici      # muri, balconi, tende o oggetti che entrano in carreggiata
node src/render.mjs portici vista.png @san_ciro   # vista da guidatore (anteprima, non il motore del gioco)
```

### Facciate vere e arredo (Mapillary)

Serve un Client Token gratuito in `data/mapillary_token.txt` (anche come riga `TOKEN=...`). Il file resta sul PC e non entra nello zip.

```
node src/objects.mjs config/portici.json   # lampioni, cartelli, cestini... nella posizione corretta
node src/facades.mjs config/portici.json   # proietta le foto sui muri, circa 4 minuti
node src/build.mjs config/portici.json     # rigenera il livello con foto e arredo
```

### Pavimentazioni fotografate

```
node src/ground.mjs config/portici.json   # circa 30 secondi, poi rifare il build
```

Foto e ritagli usati per ogni superficie sono in `config/portici_suolo.json`. Il fondo si corregge in `config/portici.json`:

- `fondo` con `vie` (id OSM) impone `surface` e/o `larghezza`, anche dove OSM dice altro; con `x`, `y`, `r` riempie solo i tratti senza indicazione.
- `piazze`: contorno `poly` in metri sulla mappa, un solo fondo da cordolo a cordolo, marciapiede sul bordo, superficie spianata; `isole` sono le aiuole (cerchio o poligono convesso, con `muretto`, `pini` e `fontana` facoltativi). Della fontana di Piazza San Ciro la vasca è misurata sulla foto aerea del 2012, mentre stelo, coppa e zampillo sono ricostruiti senza foto e confermati a vista da chi conosce la piazza.

### Facciate in 3D

Le foto servono solo come riferimento. Per aggiungere una strada:

```
node src/survey.mjs config/portici.json data/portici/rilievo 24   # tavole con le facciate raddrizzate e il righello in metri
```

poi si descrive ogni muro in `config/portici_facciate.mjs` (piani, assi delle finestre, balconi, portoni, colori) e si rifa' il build.
I pezzi stanno in `src/kit.mjs`, i monumenti in `src/landmarks.mjs`. Con `"facciate": "foto"` in `config/portici.json` tornano le foto stese sui muri.

`facades.mjs` usa le foto in `data/portici/mapillary/` e le ricostruzioni 3D in `data/portici/sfm/`: oggi solo il tratto Corso Garibaldi - San Ciro - Reggia.
Va rilanciato se cambia `osm.json`, perche' i muri sono identificati dalla posizione nell'elenco degli edifici.

I dati scaricati restano in `data/`: cancella `data/portici/osm.json` per avere OpenStreetMap aggiornato.
Le ortofoto si scaricano da sole. I muretti richiedono il database IGM della provincia, estratto in `data/portici/dbsn/`
(https://www.dsantini.it/dbsn/zip/NA_dbsn_2025-07-28.zip, 134 MB); senza, restano solo quelli di OpenStreetMap.
Per un'altra zona copia `config/portici.json` e cambia `level`, `center` e `spawns`.

## Cosa e' reale e cosa e' stimato

### Mappa grande (Portici - Napoli Est)

- **Misurati dal LiDAR (2009-2012, passo 1 m):** terreno, quota di ponti e sopraelevate, altezza di quasi tutti i palazzi, corpi scala e attici sui tetti, posizione, altezza e ampiezza degli alberi.
- **Reali da altre fonti:** strade, sensi unici e ingombri dei palazzi (OpenStreetMap), tetti (foto aerea 2012), muretti (IGM), lampioni, semafori e cartelli dove ci sono foto stradali.
- **Dalle foto stradali:** 849 facciate (circa 22 km di fronti) lette una per una: piani, balconi, finestre, portoni, botteghe, colori. Le misure sono lette a occhio; dove la foto ha solo la posizione approssimativa (lotto C) porte e finestre possono essere spostate di qualche metro. La tinta di circa un palazzo su venti; gli altri prendono tinte viste nello stesso quartiere.
- **Da OpenStreetMap:** circa 1.100 negozi con il loro nome o tipo, fermate, distributori, edicole, linea filoviaria e binari del tram.
- **Ricostruiti uno per uno (pianta e altezza vere, aspetto da foto e descrizioni):** Stazione Centrale e pensilina di Piazza Garibaldi, Porta Nolana, campanile del Carmine, torri del Castello, grattacieli del Centro Direzionale, officine di Pietrarsa, ville vesuviane, 91 chiese (facciate di repertorio, salvo San Ciro e Via Universita).
- **Oltre il bordo:** Vesuvio, colline e circa 11.000 palazzi semplificati, solo da guardare; le strade finiscono con una transenna.
- **Plausibili, non reali:** disposizione di finestre, balconi, negozi e portoni di tutte le altre facciate. Molte vie non hanno foto stradali libere (per esempio gran parte di Corso San Giovanni, Barra, Ponticelli). Numero di piani e altezza sono pero' quelli misurati.
- **Assenti:** cio' che e' stato costruito dopo il 2012 ha altezza stimata; gallerie ferroviarie e metropolitana.

### Mappa piccola (Portici)

- **Reali:** tracciati e nomi delle strade, sensi unici, tipo di pavimentazione dove indicato, ingombri degli edifici, tetti e terreno (foto aerea 2012), posizione di muretti e cancelli, ferrovie, costa, altimetria (maglia 10 m).
- **Misurati in modo approssimativo:** altezza di circa 800 edifici, dalla lunghezza dell'ombra (errore tipico di un piano, verificato su soli 7 edifici).
- **Stimati:** altezza degli altri edifici (circa 3.000 dai vicini misurati, il resto dalla superficie), altezza dei muretti, larghezza di molte strade, dislivello di ponti e sottopassi, posizione degli alberi nei parchi.
- **Rilevate dalle foto stradali e ricostruite in 3D (Corso Garibaldi - San Ciro - Reggia):** 54 facciate con piani, campate, balconi, portoni, negozi e colori; su misura San Ciro, la chiesa di Via Universita', la Reggia con le terrazze. Le misure sono lette a occhio dalle tavole: errore tipico qualche decina di centimetri. Parti coperte (auto, ponteggi) completate per analogia.
- **Plausibili, non reali:** le altre facciate 3D entro 60 m da quelle rilevate (circa 700 muri), generate con lo stesso kit.
- **Dalle foto stradali (tutta la mappa, dove ci sono foto):** posizione di lampioni, pali, cartelli, semafori, cestini, panchine, tombini, strisce. Il modello 3D e' generico.
- **Stimati:** larghezza dei marciapiedi, alberi aggiunti dal verde della foto aerea.
- **Dalle foto stradali:** pavimentazioni. Basoli e asfalto sono foto del suolo di Portici raddrizzate e rese continue; i cubetti ad archi sono ridisegnati pietra per pietra sul modello di Piazza San Ciro, con grana e toni delle foto. Il tipo di fondo di ogni via viene da OpenStreetMap: dove manca si assume asfalto.
- **Inventati:** le facciate dipinte fuori dal tratto 3D, contenuto delle vetrine e testo delle insegne, aspetto di muretti e cancelli.
- **Assenti:** tratti ferroviari in galleria, semafori, cartelli, arredo urbano.

## Licenze dei dati

- Strade, edifici, cancelli: (c) OpenStreetMap contributors, ODbL.
- Muretti: DBSN, Istituto Geografico Militare, ODbL.
- Pavimentazioni (texture `suolo_*`): ricavate da foto Mapillary, CC BY-SA 4.0.
- Facciate 3D e posizione dell'arredo: opera derivata da foto Mapillary, CC BY-SA 4.0. Se pubblichi la mappa, quelle parti restano sotto la stessa licenza e vanno citati gli autori (sono in `LICENZE.txt`).
- Foto aeree: ortofoto 2012, Geoportale Nazionale (Ministero dell'Ambiente). Il servizio dichiara "nessuna condizione applicata"; prima di pubblicare la mappa conviene comunque chiedere conferma.
- LiDAR (terreno, altezze, alberi): Citta' Metropolitana di Napoli, SIT, CC BY-SA 4.0, https://sit.cittametropolitana.na.it/downloads.php. Se pubblichi la mappa, va citata la fonte e cio' che ne deriva resta sotto la stessa licenza.
- Altimetria: TINITALY/1.1, INGV, CC BY 4.0, https://doi.org/10.13127/tinitaly/1.1

Se pubblichi la mappa, mantieni il file `LICENZE.txt` che si trova dentro lo zip.
