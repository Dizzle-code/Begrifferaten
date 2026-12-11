/**
 * Marken, Produktnamen und neuere Begriffe, die als Antwort gelten
 * („Fanta" ist ein Getränk, „Influencerin" ein Beruf).
 *
 * Format wie im Lexikon, aber ohne neue Aufgaben: der Kopf nennt nur die id der
 * bestehenden Aufgabe, die Einträge werden dort ergänzt (bereits vorhandene gewinnen).
 *   # getraenk
 *   Fanta=1; Club-Mate/Mate=3
 * Stufe 1 = sagt jeder … 5 = kennt kaum jemand.
 */
export default String.raw`
# getraenk
Coca-Cola/Coke/Coca Cola=1; Fanta=1; Sprite=1; Pepsi=1; Red Bull=1; Mezzo Mix=2; Spezi=2; Schweppes=2; 7 Up/Seven Up=2;
Mountain Dew=3; Dr Pepper=3; Fritz-Kola/Fritz Kola=3; Afri-Cola/Afri Cola=3; Club-Mate=3; Bionade=2; Lift=3; Sinalco=3;
Capri-Sun/Capri-Sonne/Caprisonne=2; Punica=3; Hohes C=2; Granini=3; Valensina=3; Rauch=3; Pago=3; Innocent=3; True Fruits=3;
Volvic=2; Gerolsteiner=2; Evian=2; Vittel=3; San Pellegrino=3; Apollinaris=3; Adelholzener=3; Bad Brambacher=4; Selters=3; Staatl. Fachingen/Fachingen=4;
Monster=2; Rockstar=3; Effect=4; Booster=4; Relentless=4; Burn=4; Celsius=4;
Lipton Ice Tea/Lipton=2; Fuze Tea/Fuzetea=2; Arizona=3; Pfanner=3; Nestea=3; Teekanne=3; Meßmer/Messmer=3; Twinings=4;
Nescafé/Nescafe=2; Tchibo=2; Jacobs=2; Dallmayr=3; Lavazza=3; Nespresso=2; Senseo=3; Starbucks=3; Kaba=3; Nesquik=2; Ovomaltine=4; Caro=4; Müllermilch=2; Yogi Tea=4;
Beck's/Becks=2; Krombacher=2; Warsteiner=2; Bitburger=2; Veltins=2; Paulaner=2; Erdinger=2; Radeberger=2; Jever=3; Flensburger/Flens=3;
Augustiner=3; Franziskaner=3; Hasseröder=3; Oettinger=2; Heineken=2; Corona=2; Guinness=2; Budweiser=3; Carlsberg=3; Desperados=3; Astra=3;
König Pilsener/König Pilsner=3; Rothaus=3; Tannenzäpfle=4; Andechser=4; Schneider Weisse=4; Kilkenny=4; Pilsner Urquell=3; Stella Artois=3; Sapporo=4; Tsingtao=4; Kirin=4; Asahi=4;
Jägermeister=2; Bacardi=2; Absolut=3; Smirnoff=3; Jack Daniel's/Jack Daniels=2; Johnnie Walker=3; Jim Beam=3; Havana Club=3; Captain Morgan=3;
Baileys=2; Malibu=3; Aperol=2; Campari=2; Martini=2; Ramazzotti=3; Averna=4; Kahlúa/Kahlua=4; Cointreau=4; Grand Marnier=4; Amaretto=3;
Hennessy=3; Moët/Moet=3; Rotkäppchen=2; Freixenet=3; Mumm=3; Henkell=3; Söhnlein=4; Veuve Clicquot=4; Dom Pérignon/Dom Perignon=4;
Kleiner Feigling=2; Berliner Luft=3; Pfeffi=3; Ouzo 12=4; Sambuca Molinari=5; Licor 43=3; Mariacron=4; Asbach Uralt/Asbach=4; Chantré=4; Doornkaat=5; Klosterfrau Melissengeist=5;
Hugo=2; Lillet=3; Bellini=4; Sangria=2; Feuerzangenbowle=3; Radler=1; Alsterwasser=3; Diesel=4; Krefelder=4; Goaß=5; Russ=4; Bier-Cola=4;
Inca Kola=5; Irn-Bru/Irn Bru=5; Almdudler=4; Kinley=4; Thomas Henry=4; Fever-Tree/Fever Tree=4; Wostok=5; Mio Mio=4; Ahoj-Brause=4; Tri Top=4; Sirup Monin/Monin=5; Yakult=4; Actimel=3; Kefir=3; Ayran=2

# suesses
Haribo=1; Goldbären/Gummibärchen=1; Milka=1; Ritter Sport=1; Kinder Schokolade=1; Kinder Bueno=1; Kinder Riegel=2; Kinder Country=3; Kinder Pingui=3; Kinder Überraschung/Überraschungsei/Ü-Ei=1; Kinder Maxi King=3; Kinder Joy=3; Kinder Happy Hippo=3; Kinder Délice=4;
Snickers=1; Mars=1; Twix=1; Bounty=1; Milky Way=2; KitKat/Kit Kat=1; Lion=2; Duplo=2; Hanuta=2; Toffifee=2; Raffaello=2; Ferrero Rocher=2; Mon Chéri/Mon Cheri=2; Merci=2; Rocher=3;
M&M's/M&Ms/Mms=1; Smarties=1; Skittles=2; Maltesers=2; Celebrations=3; Twix White=4; Balisto=3; Knoppers=2; Yogurette=2; Kinder Choco Fresh=4; Nippon=3; Leibniz=2; Pick Up=2; Prinzen Rolle=2; Hanuta Minis=4;
Toblerone=2; Lindt=2; Lindor=2; Sarotti=4; Ritter Rum=4; Ferrero Küsschen=3; Giotto=3; Schogetten=3; Rittersport Marzipan=4; Storck=4; Riesen=3; Werther's Original/Werthers=2; Mamba=2; Maoam=2; Chupa Chups=2;
Nimm2=2; Katjes=2; Trolli=2; Lakritzschnecken=2; Tic Tac=2; Mentos=2; Fisherman's Friend=2; Ricola=2; Em-eukal=4; Wick Blau=4; Hitschler=3; Frigeo=4; Brausebonbons=3; Center Shock=3; Airheads=4; Push Pop=4; Ring Pop=4;
Nutella=1; Oreo=2; Prinzenrolle=2; Butterkeks=2; Hit=3; Choco Crossies/Crossies=3; Rafaello=3; Twix Xtra=5; Milkinis=3; Milka Tender=4; Daim=3; Toffee=3; Dickmann's/Dickmanns=2; Schokokuss=2;
Nogger=2; Magnum=1; Cornetto=2; Twister=3; Calippo=2; Ed von Schleck=4; Brauner Bär=3; Capri=3; Flutschfinger=3; Dolomiti=4; Langnese=3; Schöller=3; Mövenpick=3; Ben & Jerry's/Ben and Jerrys=2; Häagen-Dazs/Haagen Dazs=3;
Duplo Chocnut=5; Ritter Sport Nugat=4; Lebkuchen Schmidt=5; Niederegger=3; Mozartkugel=2; Manner=3; Manner Schnitten=3; Mannerschnitten=3; Bahlsen=3; Choco Leibniz=3; Lambertz=4; Kalter Hund=3; Herrenschokolade=4; Mon Chéri Kirsche=5;
Haribo Color-Rado/Colorado=3; Haribo Tropifrutti/Tropifrutti=3; Haribo Phantasia/Phantasia=3; Haribo Happy Cola/Colafläschchen=2; Saure Zungen=3; Lakritz=2; Salmiak=3; Salinos=4; Pfeffer-Lakritz=5; Weingummi=2; Fruchtgummi=2;
Kinder Bueno White=4; After Eight=3; Pralinés/Pralinen=2; Celebrations Mini=5; Bounty Dark=5; Hershey's/Hersheys=4; Reese's/Reeses=3; Butterfinger=4; Baby Ruth=5; Tootsie Roll=5; Jelly Belly=4; Pez=3; Smarties Pop-Up=5

# fahrzeug
VW/Volkswagen=1; Golf/VW Golf=1; Polo/VW Polo=2; Passat=2; Käfer/VW Käfer=2; Bulli/VW Bus/VW Bulli=2; Tiguan=3; Touareg=3; Up!/VW Up=3; Scirocco=3; Corrado=4; Phaeton=4; ID.3=4; Sharan=3; Touran=3; Caddy=3; Arteon=4; Lupo=3; Fox=4; Beetle=3;
BMW=1; Mercedes/Mercedes-Benz/Benz=1; Audi=1; Porsche=1; Opel=1; Ford=1; Toyota=1; Fiat=1; Ferrari=1; Lamborghini=1; Tesla=1; Renault=2; Peugeot=2; Citroën/Citroen=2; Skoda=2; Seat=2; Volvo=2; Kia=2; Hyundai=2; Mazda=2; Nissan=2; Honda=2; Suzuki=2; Dacia=2; Mini=2; Smart=2; Jeep=2; Land Rover=2; Range Rover=2; Jaguar=2; Bentley=2; Rolls-Royce/Rolls Royce=2; Maserati=2; Bugatti=2; Alfa Romeo=2;
Trabant/Trabi=2; Wartburg=3; Barkas=4; Simson=3; Schwalbe=3; Isetta/BMW Isetta=3; Messerschmitt Kabinenroller=5; Goggomobil=4; Zündapp=4; Kreidler=4; DKW=4; NSU=4; Borgward=4; Lloyd=5; Horch=5; Maybach=3; Wiesmann=5; Gumpert=5; Artega=5; Melkus=5;
Corsa=2; Astra=2; Manta=3; Kadett=3; Vectra=3; Insignia=3; Zafira=3; Mokka=4; Calibra=4; Omega=4; Fiesta=2; Focus=2; Mustang=2; Mondeo=3; Capri/Ford Capri=4; Taunus=4; Transit=3; Model T/Tin Lizzie=4; Ka=4;
A3=3; A4=3; A6=3; Quattro=3; TT=3; R8=3; Q5=4; 911/Neunelfer=2; Cayenne=3; Boxster=3; Panamera=4; Taycan=4; Carrera=3; Spyder=4; 3er=3; 5er=3; M3=3; X5=3; i3=4; Z4=4; E-Klasse=3; S-Klasse=3; A-Klasse=3; G-Klasse=3; SL=4; Sprinter=3; Unimog=3; Actros=4; Vito=4; Smart Fortwo=4;
Model S=3; Model 3=3; Model X=4; Model Y=4; Cybertruck=3; Prius=3; Corolla=3; Yaris=3; Land Cruiser=4; Civic=3; Panda=3; 500/Fiat 500/Cinquecento=2; Punto=3; Twingo=3; Clio=3; Zoe=4; 2CV/Ente=2; DS=4; C3=4; Octavia=3; Fabia=3; Ibiza=3; Leon=3; Qashqai=4; Micra=4; Swift=4; Jimny=4; Defender=3; Wrangler=4; Vespa=2; Harley-Davidson/Harley=2; Ducati=3; Yamaha=3; Kawasaki=3; KTM=3; Aprilia=4; MV Agusta=5;
Hummer=3; Cadillac=3; Chevrolet/Chevy=3; Dodge=3; Corvette=3; Camaro=3; Viper=4; Pontiac=4; Lincoln=4; Buick=5; DeLorean=4; Aston Martin=3; McLaren=3; Lotus=3; Koenigsegg=4; Pagani=5; Rimac=5; Lancia=4; Saab=4; Lada=3; Moskwitsch=5; Tatra=5; Volga=5;
ICE=2; Intercity=3; TGV=3; Shinkansen=3; Eurostar=4; Thalys=4; Transrapid=3; Zeppelin=3; Concorde=3; Airbus=2; Boeing=2; Jumbo/Jumbojet=3; A380=3; Cessna=3; Learjet=4; Eurofighter=4; Tornado=3; Starfighter=4; Spitfire=4; Stuka=4; Hindenburg=4; Titanic=3; Queen Mary=4; Gorch Fock=4; Aida=3; Segway=3; Bobbycar=3; Kettcar=3

# kueche
Thermomix=2; Tupperdose/Tupper/Tupperware=2; Nespressomaschine/Nespresso=3; Senseo=3; Kitchenaid=3; Airfryer=2; WMF=3; Fissler=3; Zwilling=4; Le Creuset=4; Bosch=3; Siemens=3; Miele=3; AEG=4; Vorwerk=4; Dyson=4; Melitta=3; Brita=3; Moulinex=4; Krups=4; Tefal=4; Philips=4; Severin=4; Russell Hobbs=4; DeLonghi=4; SodaStream/Soda Stream=2; Monsieur Cuisine=4; Römertopf=3; Wok=2; Weck-Glas/Weckglas/Einmachglas=3; Bialetti=4; Ikea=4; Pyrex=4; Zewa=3; Tesa=4; Frischhaltefolie=2; Alufolie=2; Backpapier=2; Spüli/Pril=3; Fairy=4; Ceranfeld=3; Induktionsfeld=3; Moka=4

# kaese
Babybel/Mini Babybel=2; Leerdammer=2; Philadelphia=2; Bresso=3; Milkana=3; Géramont/Geramont=3; Le Rustique=4; Rougette=3; Grünländer=3; Bergader=4; Cambozola=3; Kerrygold=3; Président/President=4; Chavroux=4; Saint Albray=4; Caprice des Dieux=4; Fol Epi=4; Maasdamer=3; Tête de Moine=4; Galbani=4; Belpaese/Bel Paese=4; La Vache qui rit/Vache qui rit=3; Kiri=4; Hochland=4; Adler=5; Patros=4; Gazi=4; Exquisa=4; Buko=4; Brunch=4; Arla=4; Rotkäppchen-Käse=5

# gewuerz
Maggi=2; Knorr=3; Fondor=4; Aromat=4; Tabasco=2; Sriracha=2; Ketchup=2; Heinz=4; Kühne=4; Ostmann=4; Fuchs=4; Wiberg=5; Bautz'ner/Bautzner=4; Händlmaier=5; Löwensenf=4; Develey=4; Thomy=4; Kotányi=5; Ajvar=3; Harissa=3; Sambal Oelek=3; Worcestershiresauce/Worcester=3; Maggi-Würze=2; Garam Masala=3; Ras el-Hanout/Ras el Hanout=4; Za'atar/Zaatar=4; Sumach/Sumac=4; Furikake=5; Gomasio=5; Dukkah=5

# spiel
Monopoly=1; UNO=1; Mensch ärgere dich nicht=1; Siedler von Catan/Catan=1; Cluedo=2; Scrabble=2; Activity=2; Tabu=2; Twister=2; Jenga=2; Risiko=2; Phase 10=2; Skip-Bo=2; Ligretto=3; Wizard=3; Halli Galli=2; Kniffel/Yahtzee=1; Rummikub=2; Carcassonne=2; Dobble=3; Codenames=3; Dixit=3; Azul=3; Qwirkle=3; 6 nimmt!/6 nimmt=3; Stadt Land Fluss=2; Mau-Mau=1; Memory=1; Das verrückte Labyrinth/Labyrinth=2; Spiel des Lebens=2; Trivial Pursuit=2; Malefiz=3; Mühle=1; Dame=1; Schach=1; Backgammon=2; Kakerlakenpoker=4; Exploding Kittens=3; Werwolf/Die Werwölfe von Düsterwald=2; Uno Flip=4; Ticket to Ride/Zug um Zug=3; Pandemie/Pandemic=3; Terraforming Mars=4; Wingspan/Flügelschlag=4; Love Letter=4; Hanabi=4; The Mind=3; Wer bin ich=2; Black Stories=3; Cards Against Humanity=3; Looping Louie=3; Hungry Hippos=4; Schiffe versenken=2; Vier gewinnt=1; Domino=2; Mikado=2; Quartett=2; Schwarzer Peter=2; Doppelkopf=2; Skat=1; Poker=1; Rommé=2; Canasta=3; Bridge=3; Schafkopf=3; Watten=4; Jassen/Jass=4; Tichu=4

# instrument
Stratocaster=4; Les Paul=4; Telecaster=4; Steinway=4; Stradivari=4; Fender=3; Gibson=3; Yamaha=4; Theremin=4; Moog=4; Keytar=4; Hang/Handpan=4; Kalimba=3; Cajón/Cajon=3; Melodica=3; Ukulele=2

# kleidung
Jeans=1; Chucks=2; Crocs=2; Birkenstocks/Birkenstock=2; Uggs/Ugg Boots=3; Docs/Doc Martens/Dr. Martens=3; Converse=3; Vans=3; Hoodie=1; Sneaker=1; Jogginghose=1; Leggings=2; Flip-Flops/Flipflops=2; Shorts=1; Cargohose=2; Chino=3; Polo-Shirt/Poloshirt=2; Bomberjacke=3; Parka=2; Fleecejacke=2; Softshelljacke=3; Daunenjacke=2; Lederhose=2; Dirndl=2; Kilt=3; Sari=3; Kimono=3; Poncho=3; Burka=3; Tutu=3; Onesie=3; Jumpsuit=3; Overall=2; Body=3; Bralette=4; Bustier=4; Korsage=4; Strapse=4; Boxershorts=2; Tanga=3; Socken=1; Kniestrümpfe=3; Stulpen=3; Beanie=2; Basecap/Cap=1; Fischerhut/Bucket Hat=3; Panamahut=4; Fedora=4; Melone=3; Zylinder=3; Barett=4; Schiebermütze=3; Sturmhaube=3; Balaclava=4

# beruf
Influencer/Influencerin=2; Youtuber/Youtuberin=2; Streamer/Streamerin=2; Content Creator/Contentcreator=3; Blogger/Bloggerin=3; Podcaster=3;
Softwareentwickler/Softwareentwicklerin/Software Engineer/Softwareingenieur=2; Programmierer/Programmiererin=1; Webentwickler=3; Frontend-Entwickler/Frontendentwickler=3; Backend-Entwickler/Backendentwickler=3; App-Entwickler/Appentwickler=3; Spieleentwickler/Game Designer=3;
Data Scientist=3; Datenanalyst/Data Analyst=3; KI-Entwickler/KI Entwickler=4; Prompt Engineer=4; DevOps-Engineer/DevOps Engineer=4; Systemadministrator/Admin=3; Netzwerktechniker=4; IT-Berater/IT Berater=3; IT-Support=3; Fachinformatiker/Fachinformatikerin=2; Cybersecurity-Experte/Pentester/Hacker=4;
UX-Designer/UX Designer=3; UI-Designer=4; Grafikdesigner/Grafikdesignerin=2; Mediengestalter/Mediengestalterin=2; Webdesigner=3; Produktdesigner=4; Industriedesigner=4; Modedesigner/Modedesignerin=2;
Social-Media-Manager/Social Media Manager=3; Online-Marketing-Manager=4; Marketingmanager=3; Produktmanager/Product Manager/Product Owner=3; Projektmanager/Projektleiter=2; Scrum Master=4; Unternehmensberater/Consultant=3; Start-up-Gründer/Gründer/Gründerin=3; Investor=4; Investmentbanker=3; Trader/Daytrader=4; Steuerberater=2;
Personal Trainer/Fitnesstrainer=2; Yogalehrer/Yogalehrerin=3; Ernährungsberater=3; Coach=3; Life Coach=4; Tätowierer/Tätowiererin=2; Barista=3; Sommelier=3; Foodblogger=4; Fotograf/Fotografin=1; Drohnenpilot=4; E-Sportler/Esportler/Profigamer=4; Synchronsprecher=3; Tontechniker=3; DJ/Discjockey=2; Moderator/Moderatorin=2; Komiker/Comedian=2; Zauberer/Magier=2;
Paketbote/Paketzusteller=2; Lieferfahrer/Rider/Fahrradkurier=3; Uber-Fahrer/Fahrdienstfahrer=4; Pflegefachkraft/Pflegefachfrau/Pflegefachmann=2; Altenpfleger/Altenpflegerin=2; Erzieher/Erzieherin=1; Sozialarbeiter=2; Notfallsanitäter=2; Rettungssanitäter=2; Hebamme=2; Physiotherapeut/Physiotherapeutin=2; Ergotherapeut=3; Logopäde/Logopädin=3; Zahnmedizinische Fachangestellte/ZFA=3; MFA/Medizinische Fachangestellte=3; PTA=4; Mechatroniker=2; Kfz-Mechatroniker/KFZ Mechatroniker=2; Elektroniker=2; Anlagenmechaniker=3; Industriemechaniker=3; Fachkraft für Lagerlogistik/Lagerist=3; Berufskraftfahrer/LKW-Fahrer/Trucker=2; Windkrafttechniker=4; Solarteur=4; Klimaforscher=4; Astronaut/Astronautin=2

# sportart
Padel/Padel-Tennis=3; Pickleball=4; E-Sport/Esport=3; Parkour=3; Calisthenics=3; CrossFit/Crossfit=3; Spikeball/Roundnet=4; Bouldern=2; Stand-up-Paddling/Stand Up Paddling/SUP=3; Kitesurfen=3; Wakeboarden=3; Slackline/Slacklinen=4; Discgolf/Disc Golf=4; Footgolf=5; Teqball=5; Jugger=5; Bubble Soccer=4; Lasertag=3; Paintball=3; Airsoft=4; Cornhole=4; Flunkyball=4; Beer Pong/Bierpong=4; Ultimate Frisbee/Frisbee=3; Speedminton=4; Tischfußball/Kicker=2; Bowling=1; Kegeln=2; Minigolf=2; Darts=1; Billard=1; Snooker=3; Poledance=3; Zumba=3; Pilates=2; Yoga=1; Spinning=3; Aquafitness=4; Trampolinspringen=3; Skateboarden/Skaten=2; Inlineskaten/Inliner=2; BMX=3; Mountainbiken=2; Downhill=3; Freeclimbing=3; Canyoning=4; Rafting=3; Bungeespringen=3; Fallschirmspringen=2; Paragliding/Gleitschirmfliegen=3; Base-Jumping=4; Wingsuit=5; Sumo=3; MMA=3; Kickboxen=2; Krav Maga=4; Capoeira=4; Muay Thai/Thaiboxen=3; Brazilian Jiu-Jitsu/BJJ=4
`
