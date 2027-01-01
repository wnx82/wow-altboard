# Journal des modifications

Deux versions, chacune en SemVer : le **site** (`web/package.json`) et l'**agent**
(`agent/Directory.Build.props`, étiquette `agent-vX.Y.Z` pour une release). Le pied de page du
tableau de bord affiche les deux. Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/).

## Site 0.57.0 — 2027-01-01

Le set BiS se choisit pièce par pièce, chaque enchantement a son prix, et chaque set son niveau d'objet.
Migration `0035_bis_choices` (ajouts seuls).

### Ajouté

- **Choisir son BiS** : dans « BiS et pré-BiS », chaque emplacement montre toutes les possibilités de la
  liste et un bouton « Choisir ». Le choix vaut pour ce personnage, cette spécialisation et cette liste ;
  l'avancement, « Où aller » et les totaux le suivent. « Votre choix » revient au conseil, « Oublier mes
  choix » remet toute la liste. Une arme à une main rend la main gauche ; un anneau ou un bijou ne se
  choisit qu'à une place.
- **Tri des possibilités** : classement, niveau d'objet, déjà à vous, provenance (dans l'adresse, `?tri=`).
  Il vaut aussi pour les choix du guide Wowhead.
- **Prix des enchantements** d'après leurs composants, avec le détail de chacun : prix de NaowhForever pour la
  faction du personnage, marchand s'il est moins cher, sinon Auctionator ; un composant fabriqué compte au
  plus bas de son prix et de celui de ses propres composants. Un composant sans prix connu donne « au
  moins … », jamais zéro. L'enchantement retenu se choisit aussi, et le set affiche le total.
- Vue **Équipement porté** : chaque pièce portée, son enchantement ou « Sans enchantement », les
  enchantements possibles avec leur prix, et ce que coûte d'enchanter ce qui ne l'est pas.
- **Niveau d'objet** de chaque pièce et de chaque set, à côté de celui de l'équipement porté. La moyenne suit
  la règle du jeu : seize places, une place vide compte zéro, une arme à deux mains compte double.

### Modifié

- Les armes encadrent le détail sur un grand écran, au lieu de passer sous une longue liste.
- Les listes de wowtbc.gg gardées sans niveau d'objet se relisent seules, une fois, à l'ouverture de l'onglet.
- `tools/make-bis-sources.mjs` relève les composants de chaque enchantement (Wowhead, wago.tools).

## Site 0.56.0 — 2026-12-31

Le BiS a son onglet et se lit sur une fiche d'équipement ; le repos tient en un seul chiffre, avec ses
points d'XP. Aucune migration.

### Ajouté

- Deux onglets sous l'en-tête d'un personnage : **Fiche** et **BiS niveau 60**
  (`/characters/<numéro>/bis`). Passer au personnage voisin garde l'onglet en cours.
- Le set BiS se lit sur la **fiche d'équipement du jeu** : armure à gauche et à droite, armes en bas. Chaque
  emplacement donne l'objet, d'où il vient, et son état : porté, à équiper, à recevoir d'un autre
  personnage, à obtenir (icône ternie).
- Au centre, un **anneau d'avancement** et le détail de l'emplacement choisi : boss ou source, objet porté,
  solution d'attente, enchantements, autres choix. À l'arrivée, la première pièce à équiper est
  ouverte. Sur un petit écran, le détail s'ouvre sous l'emplacement touché.
- Le repos donne aussi ses **points d'XP** (« 38 % · ≈ 6 800 XP »).

### Modifié

- Les quatre vues (BiS et pré-BiS, Guide Wowhead, BiS de mes objets, Résistance au feu) partagent cette
  fiche ; les tableaux disparaissent. La section BiS quitte la fiche du personnage.
- « D'où vient l'équipement » devient **Où aller** : pièces portées par donjon ou raid, icône et état
  de chaque objet.
- **Repos en un seul chiffre** : le site suppose toujours une auberge ou une capitale, au lieu d'une
  fourchette. Hors capitale, l'infobulle le rappelle. Tri, comparaison, « Qui jouer maintenant », temps
  jusqu'au 60 et notification « Repos plein » suivent la même règle ; dans l'export Excel, les colonnes « au
  moins » et « au plus » deviennent « Repos estimé (%) » et « Repos estimé (XP) ».

## Site 0.55.0 — 2026-12-31

Le BiS s'affiche à l'ouverture de la fiche, sans clic. Aucune migration.

### Modifié

- La section **BiS niveau 60** montre tout de suite les listes BiS et pré-BiS. Tant que la
  spécialisation n'a pas été choisie, le site la suppose d'après les statistiques et l'arme du
  personnage (soigneur, tank, lanceur de sorts, combattant), dit sur quoi il se fonde, ou annonce un
  choix par défaut. **Retenir cette spécialisation** l'enregistre ; une supposition ne l'est jamais.
- Listes ou guide jamais lus pour une spécialisation : ils se lisent dès que leur vue s'affiche, une
  seule fois pour tous les personnages. En cas d'échec, l'erreur s'affiche avec un bouton
  **Réessayer**. De même pour la première lecture des caractéristiques de vos objets.

## Site 0.54.0 — 2026-12-30

Enchantements possibles pour chaque objet du BiS. Aucune migration.

### Ajouté

- **Enchantements possibles** sous chaque objet, dans les vues BiS et pré-BiS, Guide Wowhead, BiS de mes
  objets et Résistance au feu : le conseillé par wowtbc.gg, puis les autres. D'abord ceux qui servent à
  la spécialisation, du meilleur au moins bon ; puis les effets particuliers, les résistances et les
  rangs inférieurs, moins chers.
- Chaque enchantement donne son nom officiel, son effet en français, sa source et ses composants.
- Une arme à deux mains, une arme à une main, un bouclier et un objet tenu en main gauche ont chacun
  leur liste. Une taille, un anneau, un bijou ou une baguette est annoncé sans enchantement.
- Colonne **Porté** : l'enchantement actuel de chaque objet, ou « sans enchantement ».
- `tools/make-bis-sources.mjs` écrit aussi `enchants-data.ts` : les 216 enchantements permanents de WoW
  Forever.

### Modifié

- Sur téléphone, les tableaux de la section BiS deviennent des cartes à pleine largeur, une par
  emplacement : plus besoin de les faire glisser.

## Site 0.53.0 — 2026-12-30

BiS et pré-BiS de chaque personnage, avec la photo des boss et une couleur par donjon ou raid. Aucune
migration.

### Ajouté

- Section **BiS niveau 60** d'une fiche, vue **BiS et pré-BiS** (celle qui s'ouvre d'abord) : les
  listes de wowtbc.gg pour la spécialisation du personnage. Trois listes au choix : **Pré-BiS
  accessible** (sans épique), **Pré-BiS** et **BiS T1** ; un palier de raid à venir s'ajoutera seul.
- Pour chaque emplacement : l'objet conseillé, l'enchantement et son effet, où est l'objet (porté, dans
  ses sacs, chez un autre personnage, à obtenir), les autres choix avec leur écart de valeur, et
  **où l'obtenir** : photo et nom du boss, donjon ou raid, métier, quête, réputation ou marchand.
- **D'où vient l'équipement**, au-dessus du tableau : une carte par donjon ou raid, avec ses boss et
  les pièces qu'ils donnent. Une couleur réunit les pièces du même endroit, dans les cartes et dans le
  tableau : fixe pour les raids, attribuée à partir de deux pièces pour un donjon.
- Quatre spécialisations sans guide chez Wowhead : druide Farouche (félin et ours), chasseur Survie en
  mêlée, paladin Sacré offensif. Elles ont leurs listes et les vues « BiS de mes objets » et
  « Résistance au feu ».
- `tools/make-bis-sources.mjs` : relève le nom français et le portrait des boss, et le nom français des
  enchantements. À relancer quand un raid s'ajoute.

### Modifié

- « Voir le BiS et le pré-BiS » et « Actualiser » lisent aussi wowtbc.gg. Un site en échec n'empêche
  plus de montrer l'autre.
- Un objet réservé à l'autre faction (quête, réputation) n'est pas proposé dans ces listes.

### Corrigé

- Butin du repaire d'Onyxia : Wowhead a déplacé sa table sous un sous-titre, et le guide n'était plus lu.

## Site 0.52.0 — 2026-12-23

Qui jouer maintenant, temps jusqu'au niveau 60, repos partout, accueil et menus à sa main. Migration
`0034_play_now` (ajouts seuls).

### Ajouté

- **Qui jouer maintenant**, en tête de l'accueil : les personnages à connecter en premier et pourquoi.
  Cooldown disponible (un cooldown suivi compte double), repos élevé ou plein, courrier qui expire,
  tâche du jour ou de la semaine, sacs pleins. Chaque raison mène à la page concernée.
- **Jusqu'au niveau 60** : temps de jeu restant, sur la fiche et la page Niveaux. Estimé au rythme
  médian des niveaux mesurés par Allemano Ledger sur tous les personnages, à partir du niveau 10,
  appliqué à l'expérience que demande chaque niveau. L'infobulle dit ce que le repos épargne au mieux.
- **Notification « Repos plein »** quand un personnage atteint 150 % de repos, une fois par repos. À
  cocher soi-même dans Paramètres → Notifications ; coupée personnage par personnage dans la section
  Repos plein ([NOTIFICATIONS](docs/NOTIFICATIONS.md)).
- **Accueil personnalisable** : bouton « Personnaliser », ordre et visibilité des dix blocs. Le choix
  suit le compte sur tous ses appareils.
- **Pages épinglées** : l'étoile à côté de chaque page du menu, cinq au plus. Lien direct dans
  l'en-tête, autant que la place le permet ; une étoile y ouvre la liste complète s'il en manque.
- **Repos** sur la page Niveaux, la page Comparer et dans l'export Excel (trois colonnes ajoutées en
  fin de feuille Personnages : aucune colonne existante ne bouge).

### Modifié

- Menus : les pages sont réunies par usage à l'intérieur de chaque groupe.
- Cooldown jamais relevé chez un personnage que Craft Tracker suit : « Probablement disponible » au
  lieu de « État inconnu », sauf si une autre recharge du même métier est relevée (les transmutations
  partagent la leur). Jamais annoncé par une notification
  ([CRAFTTRACKER-DATA-MODEL](docs/CRAFTTRACKER-DATA-MODEL.md)).
- Un bloc masqué de l'accueil ne coûte pas sa lecture en base quand elle ne sert qu'à lui.

### Corrigé

- Entre 768 et 1023 px de large, le menu « Gestion » passait sous le bouton de recherche : le menu
  unique du téléphone sert maintenant jusqu'à 1023 px.

## Site 0.51.0 — 2026-12-23

Connexion sans saisie derrière Cloudflare Access, et repos de chaque personnage en pourcentage. Pas
de migration.

### Ajouté

- **Connexion automatique** : le site reconnaît l'identité que Cloudflare Access a déjà vérifiée et
  ouvre la session du compte de même adresse, sans e-mail ni mot de passe. Le formulaire reste en
  secours : adresse sans compte ici, Access indisponible, ou après une déconnexion (un bouton permet
  alors de revenir). Les suppressions définitives redemandent toujours le mot de passe. Réglage :
  `WOW_ACCESS_TEAM_DOMAIN` et `WOW_ACCESS_AUD` ([DEPLOYMENT](docs/DEPLOYMENT.md#connexion-par-cloudflare-access)).
- **Repos** de chaque personnage, en part du niveau (150 % au plus) : cartes et tableau de l'accueil
  (et tri « Repos »), page Personnages, fiche. Il est estimé à l'instant présent, puisqu'il monte hors
  jeu : un chiffre dans une capitale, une fourchette ailleurs (« 30 à 60 % »), l'addon ne disant pas si
  le personnage dort dans une auberge. L'infobulle donne le dernier relevé.

### Modifié

- Fiche d'un personnage : la tuile « XP reposée » (nombre brut) devient « Repos ».
- Une adresse de retour après connexion qui contient un caractère de contrôle est refusée.

### Technique

- Dépendance `jose` : vérification des jetons signés et de leurs clés publiques.

## Site 0.50.1 — 2026-12-11

Correction de la synchronisation Craft Tracker. Pas de migration.

### Corrigé

- Craft Tracker 2.1.1 ramène à « maintenant » la fin d'un cooldown déjà prêt quand le personnage
  sort d'un combat pendant le temps de recharge global. Le site prenait cette fin pour une nouvelle
  utilisation : craft fantôme dans l'historique et notification « disponible » envoyée une deuxième
  fois (étoffe lunaire, 2026-12-10). Une fin déjà passée à l'écriture du fichier, plus tardive que
  la fin connue mais de moins que la durée apprise, est maintenant écartée.

## Site 0.50.0 — 2026-12-10

Les vues de la section BiS accessibles dès la première demande, et les recherches d'objets qui
disent quel personnage les garde. Pas de migration.

### Ajouté

- **Inventaires** : une recherche affiche, au-dessus de la grille, la liste **Où se trouvent ces
  objets** : chaque objet trouvé (30 au plus) avec ses détenteurs, les plus gros d'abord :
  personnage et endroit (sacs, banque, courrier, enchères) ou banque de guilde et onglet, avec la
  quantité. Les filtres s'appliquent ; un nom de personnage mène à sa fiche.
- **Recherche globale** (Ctrl K) : sous chaque objet possédé, ses trois plus gros détenteurs
  (personnage ou `<banque de guilde>`) et le nombre des autres.

### Modifié

- Section BiS d'un personnage dont la spécialisation n'est pas encore choisie : trois boutons,
  **Voir le BiS niveau 60**, **BiS de mes objets** et **Résistance au feu**. Chacun retient la
  spécialisation, lit le guide puis ouvre sa vue. Avant, seules les fiches déjà demandées montraient
  les deux dernières vues.
- Le sélecteur de vue porte l'étiquette visible « Afficher ».

## Site 0.49.0 — 2026-12-10

Section BiS de la fiche d'un personnage : le meilleur équipement parmi vos objets, d'après leurs
caractéristiques, et le plus de résistance au feu pour Onyxia. Bonus d'ensemble compris. Pas de
migration.

### Ajouté

- Vues **BiS de mes objets** et **Résistance au feu** à côté du guide Wowhead (sélecteur « Vue »,
  `?vue=raid` ou `?vue=feu` dans l'adresse). Elles cherchent parmi les objets de tous vos
  personnages (sacs, banques, courrier, banques de guilde) ceux que la classe portera au niveau 60,
  sans les objets liés à un autre personnage.
- **BiS de mes objets** : chaque objet reçoit une valeur, ses caractéristiques (statistiques,
  puissance des sorts, soins, critique, toucher, puissance d'attaque, mana toutes les 5 s, défense,
  dégâts par seconde…) pondérées pour la spécialisation choisie (poids approchés pour les 26
  spécialisations). Chaque emplacement prend le meilleur ; deux anneaux et deux bijoux différents
  (un objet unique ne compte qu'une fois) ; une arme à deux mains face à une paire d'armes.
- **Bonus d'ensemble** : pour chaque ensemble dont vous avez au moins deux pièces, les combinaisons
  de pièces sont essayées et gardées quand le total, bonus compris, y gagne. Les ensembles du choix
  sont listés avec leurs bonus actifs.
- **Résistance au feu** : le plus de résistance au feu par emplacement, bonus d'ensemble compris
  (« +8 à toutes les résistances »), puis la valeur pour la spécialisation ; un objet porté reste
  quand rien n'apporte plus de résistance. Total comparé à celui des objets portés.
- Tableau par emplacement : l'objet choisi et ses principales caractéristiques, où il est, ce que le
  personnage porte et l'écart. Les effets déclenchés et « Utilise : » ne comptent pas (✱, détail au
  survol).
- Les caractéristiques viennent des bulles Wowhead (suffixes aléatoires compris, y compris pour les
  objets portés). « Voir le BiS » lit celles qui manquent pendant 8 s après le guide ; le bouton
  **Lire les caractéristiques** continue (20 s par clic, les plus hauts niveaux d'objet d'abord).

## Site 0.48.0 — 2026-12-10

Fiche d'un personnage : le BiS niveau 60 de sa spécialisation, d'après les guides Wowhead pour
WoW Forever, comparé à ce qu'il porte et à ce que vos personnages gardent. Migration
`0033_character_bis` (ajouts seuls).

### Ajouté

- Section **BiS niveau 60** de la fiche (`/characters/<id>#bis`, entrée « BiS » du sommaire) :
  choix de la spécialisation (26, toutes celles dont Wowhead publie un guide ; pas le druide
  farouche) et bouton « Voir le BiS niveau 60 ». Le serveur lit le guide chez Wowhead, le garde en
  base et retient la spécialisation du personnage ; « Actualiser depuis Wowhead » le relit.
- Un tableau par emplacement du guide (tête… bijoux, puis les tables d'armes) : le meilleur objet
  (deux pour les anneaux et les bijoux), son rang, sa source (boss et donjon, quête, métier,
  réputation, monnaie) avec un lien vers Wowhead, et où il est : **Porté**, dans ses sacs, sa
  banque, son courrier ou en vente, chez un autre personnage ou en banque de guilde (à envoyer),
  **lié** à un autre personnage, ou **à obtenir**. Quand il manque, les mieux classés que le
  personnage a déjà sont proposés en attendant. Les colonnes « Porté » et « Meilleur en réserve »
  (calcul de la page Équipement, avec l'écart de niveau d'objet) complètent la ligne.
- Choix du contenu : **Tous les raids** (le guide tel quel), **Avec Onyxia**, **Sans raid**. Le raid
  d'un objet est reconnu au boss ou à la zone de sa source (Onyxia, Cœur du Magma…), ou au nom du
  raid (Barrow Deeps, Hyjal). Le 2026-12-10, aucun guide ne classe encore d'objet de raid : sous
  chaque emplacement, le butin du repaire d'Onyxia (guide de raid Wowhead) que la classe peut porter
  est listé à part, non classé.
- Compteurs : BiS portés, à équiper, chez un autre personnage, à obtenir.

### Modifié

- Noms des objets : les objets de WoW Forever que sa table `ItemSparse` ne nomme pas (le serveur du
  jeu les envoie en jeu, comme les casques du palier 2 d'Onyxia) prennent le nom français de la
  table de WoW Classic Era, comme leurs niveaux depuis le site 0.21.0. Le contrôle quotidien
  télécharge les deux tables au premier démarrage, puis à chaque nouvelle version de l'une d'elles.
  Classic Era injoignable : les noms qu'il a déjà donnés restent.

## Site 0.47.0 — 2026-12-09

Personnages : ce que chaque emplacement rapportera en points d'héritage. Aucune migration.

### Ajouté

- Colonne Héritage du tableau d'un compte : une pastille dorée « +1 point d'héritage », ou
  « +2 points d'héritage » quand l'emplacement porte deux métiers de production, pour les métiers
  qui lui sont confiés et pas encore à 150 sur le compte. Un emplacement dont les paliers sont
  déjà atteints affiche « Point acquis ». Un métier confié à un autre emplacement ne compte pas :
  le point n'est gagné qu'une fois par compte.
- Bannière du compte : le total des points que le plan rapportera encore (« Héritage 1 / 6 ·
  +5 prévus »).

## Site 0.46.0 — 2026-12-08

Accueil et page Personnages séparés ; plan des personnages par compte, points d'héritage et
cooldowns visés. Migration `0032_character_roster` (ajouts seuls).

### Ajouté

- **Accueil** : lien à part dans l'en-tête, devant les trois menus (et en tête du menu sur
  téléphone). Il mène à `/`, la page principale d'avant, inchangée (podium, cooldowns, liste des
  personnages, or, opportunités).
- **Personnages** (`/characters`, menu Personnages) : un tableau par compte, sous la bannière du
  compte. Chaque ligne donne l'icône et la couleur de la classe, le personnage (lien vers sa fiche,
  royaume, niveau) et les deux métiers prévus avec leur icône, leur niveau et une barre vers 300.
  Les emplacements du plan sans personnage sont marqués **À créer** (ligne hachurée, icônes
  grisées). Un personnage de la classe, libre sur le compte, est proposé pour le lien : bouton
  « Lier » sur la ligne, ou « Lier les N personnages trouvés » pour tout le compte ; les paires qui
  partagent le plus de métiers passent d'abord. « Modifier » change la classe et les métiers, lie
  ou délie un personnage (de la classe prévue seulement ; changer de classe délie), ou retire
  l'emplacement. Un métier prévu que le personnage n'a pas est « pas encore appris » ; un métier
  qu'il a en plus est signalé (« Aussi : … »). Les personnages hors plan suivent, avec « + Plan »
  pour les y ajouter (classe et métiers principaux repris, lien posé).
- **Importer un plan** : coller un tableau (« Démoniste Couture Dépeçage », une ligne par
  personnage, tabulations acceptées). Une ligne « Compte Aedot » choisit le compte des lignes
  suivantes, sinon le compte choisi dans la liste ; ajout à la suite ou remplacement du plan des
  comptes cités. Les titres et tableaux annexes sont ignorés et rapportés ; un métier inconnu ou
  en double bloque l'import, avec le numéro de ligne.
- **Points d'héritage** : pour chaque compte planifié, les six métiers d'artisanat (couture,
  alchimie, enchantement, travail du cuir, forge, ingénierie) à monter à 150. Personnage désigné :
  le premier du plan qui prévoit le métier, ou celui choisi dans la liste. Le palier se coche seul
  dès qu'un personnage du compte atteint 150 (synchronisation), sinon à la main ; points par
  compte et points restants sur l'ensemble des comptes.
- **Cooldowns à terme** : étoffe lunaire, transmutation d'arcanite et sel de fonderoc raffiné,
  nombre de personnages du plan qui pourront les faire par compte et au total, et ceux qui les
  font déjà d'après Craft Tracker.

### Modifié

- La fiche d'un personnage relève désormais du menu Personnages ; son lien « Tous les
  personnages » mène à la nouvelle page. La recherche (Ctrl+K) propose aussi l'Accueil.

## Site 0.45.1 — 2026-12-07

Niveau maximum (60) : plus de progression vers un niveau 61 qui n'existe pas. Aucune migration.

### Corrigé

- Accueil : le podium n'affiche plus « Vers le niveau 61 · 0 % » pour un personnage de niveau 60,
  mais « Niveau maximum » ; les cartes et la liste n'y montrent plus de barre ni de pourcentage
  d'expérience. Le jeu donne au niveau 60 une expérience 0 / 217 400 qui n'est pas une
  progression. Le tri « Progression du niveau » range ces personnages avec ceux sans expérience
  connue, à la fin.
- Fiche du personnage : la tuile Niveau dit « Niveau maximum » au lieu de la barre d'expérience ;
  la courbe de la section Progression et la page **Niveaux** n'ajoutent plus « · 0 % » au niveau
  60.
- **Temps par niveau** : le niveau 60 n'est plus un niveau « en cours » (ni colonne claire dans le
  graphique, ni ligne « 60 (en cours) » dans le tableau, qui s'arrête à « 59 → 60 »). Le temps de
  jeu passé au niveau 60 reste signalé à part, avec le `/played` au moment du passage au 60
  (« Niveau 60 atteint en ») ; ce dernier sert aussi de point de départ au temps cumulé. La tuile
  Temps de jeu indique « dont … au niveau 60 ». Ces temps viennent du jeu (temps du niveau en
  cours), donc sont connus même si Allemano Ledger a été installé après le passage au 60.

## Site 0.45.0 — 2026-12-06

Commissions : plan du jour pour une réputation voulue, suivi des remises du jour et liste
d'achats. Migration `0031_writs_tracking_shopping` (ajouts seuls).

### Ajouté

- **Réputation voulue** (`/writs?rep=`) : le plan du jour prend les commissions au prix complet,
  les moins chères d'abord, jusqu'à la réputation demandée ; chacune une fois, car une commission
  se rend une fois par jour mais des commissions différentes ne se limitent pas entre elles. Par
  défaut, ce qui manque au personnage le plus avancé pour son palier suivant (3 000 sans
  personnage). Résumé : réputation gagnée, nombre de commissions, coût et prix du point ; plan
  regroupé par zone de remise, dans la couleur de la zone ; les commissions du plan marquées
  « Au plan » dans le tableau.
- **Suivi du jour** : « Suivre aujourd'hui » crée une tâche journalière par commission du plan dans
  les Listes, pour les personnages cochés. Chaque remise se coche depuis la page Commissions (plan
  et tableau) ou depuis Listes, et repart à zéro à la réinitialisation quotidienne ; « Retirer les
  commissions du suivi » efface ces tâches seulement.
- Page **Économie → Achats** (`/shopping`) : liste d'achats gardée en base. Le bouton « + » d'une
  commission y ajoute la commission et l'objet demandé, ou ses composants quand la fabrication est
  retenue ; « Tout le plan dans la liste d'achats » ajoute tout le plan. Un objet déjà listé voit
  sa quantité augmenter. Prix « The Market » de NaowhForever (maison au choix), total à acheter,
  quantité en sac et en banque, quantité modifiable, objets cochés une fois achetés.

### Modifié

- Tableau des commissions plus étroit : une colonne **Récompense** (bourse moyenne et réputation)
  remplace « Bourse moyenne » et « Réputation » ; rangs en boutons au-dessus des filtres ; maison
  des prix en liste déroulante, avec l'âge du dernier scan.
- Estimations par personnage : le palier suivant avec les commissions les moins chères qui le
  donnent (en un jour si elles suffisent), Exalté au rythme du plan du jour. Les estimations ne
  supposent plus dix commissions au plus par jour.

## Site 0.44.0 — 2026-12-06

Page Commissions : les quêtes de réputation de l'Administration commerciale d'Azeroth, et ce
qu'elles coûtent à l'hôtel des ventes. Sans migration.

### Ajouté

- Page **Économie → Commissions** (`/writs`) : les 150 commissions d'artisan de WoW Forever, avec
  l'objet à livrer, le PNJ et la zone de remise (coordonnées), le prix de la commission et de
  l'objet à l'hôtel des ventes, le coût de fabrication au prix des composants, la bourse moyenne,
  ce que rapporte la remise et le coût de 100 points de réputation. Filtres par rang, métier, zone
  et « je sais fabriquer » ; les objets que vos personnages savent fabriquer sont marqués.
- Prix de la page tirés de **NaowhForever** : « The Market », médiane du dernier jour relevé dans
  la maison (celle du dernier scan rapide si elle est plus récente), le plus bas prix à côté ;
  Auctionator pour un objet absent du relevé. Maison la plus récemment scannée par défaut, les
  autres au choix. Premier usage des prix NaowhForever par le site (`lib/economy/naowh.ts`).
- Commissions **regroupées par zone de remise** (en-tête par zone : nombre, réputation, clients, ce
  que la zone rapporte), dans l'ordre du tri ; « Une seule liste » au choix. Une couleur par zone,
  la même dans le tableau (liseré, pastille du lieu) et dans le plan du jour.
- Les dix moins chères (plan du jour), la réputation de vos personnages auprès de la faction avec
  une estimation en jours et en or jusqu'au palier suivant et à Exalté, et les caisses détournées
  avec le coût de la faveur marchande et des faux reçus de livraison.
- `tools/make-writs-data.mjs` : génère les données des commissions (addon Craftman's Helper,
  GPL-3.0 ; noms français de Wowhead).

## Site 0.43.0 — 2026-12-06

Comptes regroupés avec leurs personnages, et cooldowns suivis (étoffe lunaire, barre d'arcanite)
mis en avant et notifiés sur le téléphone. Migration `0030_watched_cooldowns` (ajouts seuls).

### Ajouté

- Page **Comptes** : chaque compte liste ses personnages (classe, niveau, serveur, métiers, or),
  avec une pastille par cooldown suivi (prêt, ou compte à rebours). Les comptes favoris d'abord.
- Panneau **Cooldowns suivis** en haut de la page Comptes et de l'accueil : un bloc par cooldown
  suivi, chaque personnage avec son état et son compte à rebours en direct, et l'état des
  notifications du téléphone.
- **Paramètres → Cooldowns suivis** : cooldowns à suivre, par recette (étoffe lunaire et
  transmutation d'arcanite par défaut), et délai du rappel avant la fin de la recharge (15 min à
  12 h, une heure par défaut).

### Modifié

- Notifications `cooldown.soon`, `cooldown.ready` et `cooldown.idle` : seulement pour les cooldowns
  suivis (les transmutations d'une heure de WoW Forever n'inondent plus le téléphone) ; le rappel
  part au délai choisi au lieu d'une heure fixe. Le résumé du matin couvre toujours tous les
  cooldowns. Les cases restent à cocher dans Paramètres → Notifications.

## Site 0.42.0 — 2026-12-02

Premiers vrais fichiers `CraftTracker.lua` (alchimie et couture ouvertes en jeu le 2026-12-02), écrits
par Craft Tracker **2.1.0**, installé le matin même : format différent de la 2.0.0 lue jusqu'ici.
Aucune migration.

### Ajouté

- `POST /api/sync` accepte un cooldown d'**objet** (`itemId` au lieu de `spellId`) : le tamis à sel,
  que Craft Tracker 2.1.0 relève depuis les sacs. Rangé sous l'opposé de son identifiant d'objet,
  sans confusion possible avec un sort.

### Corrigé

- Fin de recharge décalée de 2^32 ms (49,7 jours) quand le PC a redémarré pendant la recharge : le
  jeu compte le temps depuis le démarrage du PC, sur 32 bits. Constaté sur l'étoffe lunaire, annoncée
  dans 52,8 jours au lieu de 3,1. Une fin à plus de 30 jours qui retombe dans les 30 jours une fois
  ce décalage retiré est corrigée au lieu d'être écartée.
- Recettes « à cooldown » de NaowhForever : l'addon marque toutes les recettes d'une fenêtre de
  métier relevée pendant le temps de recharge global d'un craft, et ne retire jamais ce marquage
  (102 recettes de couture sur 102 chez un tailleur). Elles apparaissaient en « état inconnu » sur
  l'accueil et étaient exclues des crafts conseillés. Un métier dont au moins 4 recettes, et plus de
  la moitié, sont marquées n'a plus de recette à cooldown d'après NaowhForever. Une recette dont
  Craft Tracker a vu le sort en recharge reste à cooldown pour le moteur économique (page Craft),
  avec ou sans marquage. Les listes déjà reçues sont corrigées au prochain envoi de leur compte.
- Cycle observé : seuil abaissé de 2 h à 55 min, celui de Craft Tracker 2.1.0, qui suit les
  transmutations d'une heure de WoW Forever.

## Agent 0.14.0 — 2026-12-02

À installer une fois le site 0.42.0 déployé : un site plus ancien refuse un cooldown d'objet.

### Corrigé

- Lecture du format de Craft Tracker 2.1.0, que l'agent 0.13.0 ne transmettait pas (personnage
  « absent d'AltBoard », cooldowns « incomplets ») : personnages rangés sous leur GUID et rattachés
  par lui, nom complet, cooldowns `spell:<id>` et `item:<id>` (tamis à sel). Le format 2.0.x reste lu,
  ainsi que les clés « Prénom - » des personnages pas encore reconnectés depuis la mise à jour de
  l'addon. Libellé envoyé : celui qu'affiche l'addon. Document au format 11 : chaque compte est
  renvoyé une fois.

## Site 0.41.0 — 2026-12-01

Troisième lot d'Allemano Professions Manager ([ROADMAP-PROFESSIONS](ROADMAP-PROFESSIONS.md),
PROF-20 à PROF-23). Migration `0029` : une table et deux colonnes ajoutées, rien de modifié. Agent
inchangé.

### Ajouté

- Notifications des cooldowns de métier par le webhook n8n existant
  ([NOTIFICATIONS](docs/NOTIFICATIONS.md)) : `cooldown.ready` (disponible), `cooldown.soon`
  (dans moins d'une heure), `cooldown.idle` (inutilisé depuis plus d'un jour), `cooldown.daily`
  (résumé à 8 h). Une annonce par fin de recharge et par type, regroupée par passage ; l'état réel
  est envoyé (disponibilité estimée, composants manquants), jamais des données obsolètes. **À
  cocher soi-même** dans Paramètres : la mise à jour n'en envoie aucune d'elle-même.
- Rapport hebdomadaire : ligne des cooldowns de métier lancés, quand Craft Tracker en a relevé.
- `GET /api/read/professions` ([API](docs/API.md)) : cooldowns, plan du jour, liste de courses,
  recettes et métiers à monter en JSON, pour n8n, Claude ou un script. Jetons de lecture `wabr_`
  créés et révoqués dans **Paramètres → Accès en lecture**, distincts des jetons d'agent, débit
  limité.
- Page Production : exports Excel, JSON et CSV par vue (`GET /api/export/professions`).

### Non fait

- Récoltes (PROF-23) : abandonné. Craft Tracker ne les relève pas et aucun addon complémentaire
  ne sera créé (PROF-24).
- Serveur MCP dédié : la route de lecture peut être appelée par un serveur MCP existant.
- Exception Cloudflare Access pour `/api/read/*` : à créer en production si un outil hors du
  réseau local doit lire.

## Site 0.40.0 — 2026-12-01

Deuxième lot d'Allemano Professions Manager ([ROADMAP-PROFESSIONS](ROADMAP-PROFESSIONS.md),
PROF-13 à PROF-19). Aucune migration, aucune route d'API, aucun changement de l'agent.

### Ajouté

- Page **Production** (`/production`, groupe Économie) : plan du jour par personnage, le plus
  rentable d'abord, avec les composants pris chez le personnage, envoyés par un autre personnage du
  même royaume et du même camp, ou à acheter ; liste de courses consolidée (quantité, prix unitaire,
  marchand ou hôtel des ventes, total) ; meilleure recette de chaque cooldown partagé (coût, vente
  nette, bénéfice, marge, par jour, semaine et mois au cycle observé, personnages qui la
  connaissent) ; autres crafts rentables faisables avec vos stocks ; métiers à monter. Chaque action
  reste à faire à la main en jeu.
- Page **Statistiques de production** (`/production/stats`) : cooldowns lancés, quantité, valeur
  et bénéfice potentiel au prix actuel, taux d'utilisation, cooldowns oubliés, inactivité, ventes
  relevées par EZAuctioneer, évolution des rangs de métier ; par compte, métier, cooldown et
  personnage ; graphiques par jour ; 7, 30, 90, 365 jours ou période libre.
- Page Métiers : **matrice des métiers** (rangs de chaque personnage et état de chaque cooldown,
  « Recette non apprise » quand les recettes du métier ont été relevées).
- Fiche personnage : ses cooldowns de métier.
- Accueil : lien vers la page Production sous les indicateurs des cooldowns.

### Non fait

- Coût de montée des métiers et durée d'amortissement : aucune source ne donne les recettes par
  rang ni les chances de gain de point.
- Bénéfice réellement réalisé : seules les ventes relevées sont connues, sans preuve qu'elles
  viennent d'un craft.

## Site 0.39.0 — 2026-12-01

Premier lot d'Allemano Professions Manager ([ROADMAP-PROFESSIONS](ROADMAP-PROFESSIONS.md)) : les
cooldowns de métier relevés par l'addon Craft Tracker, pour l'agent 0.13.0. Migration `0028` :
six tables ajoutées, rien de modifié.

### Ajouté

- `POST /api/sync` accepte le bloc `craftTracker` d'un compte : la fin de recharge de chaque
  cooldown de métier en cours, par personnage
  ([CRAFTTRACKER-DATA-MODEL](docs/CRAFTTRACKER-DATA-MODEL.md)). Les cooldowns partagés (toutes les
  transmutations) sont des groupes appris des libellés et des sorts reçus, en français comme en
  anglais, sans liste ni durée codées en dur. Une fin de recharge ne recule jamais, quel que soit le
  PC ; un même fichier n'est importé qu'une fois ; chaque nouvelle fin compte une utilisation, une
  seule pour deux PC. La réponse ajoute `cooldownImports`, `cooldownDuplicates`, `cooldownEntries`
  et `cooldownUses`.
- Accueil : **centre de contrôle des métiers**. Une ligne par personnage et par cooldown partagé :
  état (disponible, en recharge, bientôt disponible, disponibilité estimée, composants manquants,
  données obsolètes, état inconnu), compte à rebours à la seconde, fin de recharge à l'heure de
  Bruxelles, composants en stock sur le personnage, coût, vente nette et bénéfice au prix du marché.
  Compteurs recalculés en continu, filtres (personnage, compte, serveur, métier, cooldown,
  disponibilité, rentabilité) et tris ; disponibles d'abord. Une recette à cooldown connue mais
  jamais vue en recharge reste « état inconnu », jamais « disponible ». Personnages par métier, sans
  liste figée.
- Bénéfice par jour et potentiel sur 7 et 30 jours au rythme le plus soutenu déjà observé (deux
  utilisations d'un même personnage) : la durée tirée d'un fichier n'est qu'un minimum et
  gonflerait le calcul.

## Agent 0.13.0 — 2026-12-01

À installer une fois le site 0.39.0 déployé : un site plus ancien refuse le document.

### Ajouté

- Lecture de `CraftTracker.lua` (addon Craft Tracker 2.0.0), sans jamais exécuter le fichier :
  cooldowns en cours de chaque personnage, rattachés par leur nom à ceux d'AltBoard du même compte.
  Document au format 10 ; `watch` surveille aussi ce fichier. Un personnage inconnu ou ambigu n'est
  pas transmis (information) ; un format inconnu ou un fichier illisible donne un avertissement, sans
  bloquer la synchronisation. Version de l'addon lue dans son TOC.

## Site 0.38.0 — 2026-11-28

Pour les prix NaowhForever de l'agent 0.12.0. Migration `0027` : six tables ajoutées, rien de
modifié.

### Ajouté

- `POST /api/sync` accepte le bloc `naowhMarket` d'un compte : les prix de l'hôtel des ventes que
  relève l'addon NaowhForever, plus bas prix, médiane pondérée par la quantité et nombre d'annonces de
  chaque objet, avec ses jours d'historique ([NAOWH-MARKET-DATA-MODEL](docs/NAOWH-MARKET-DATA-MODEL.md)).
  Le serveur garde le dernier prix connu de chaque objet et accumule les jours, que l'addon oublie
  après 14 jours. Un fichier plus ancien venu d'un autre PC ne fait reculer aucun prix. La réponse
  ajoute `naowhHousesImported`, `naowhHousesUnchanged`, `naowhPrices` et `naowhDays`.
- Il accepte aussi `naowhFeeds` : le flux de prix livré avec l'addon, tiré des données de Blizzard,
  pour toutes les maisons de la région, Horde et Blackwater compris. Seule la version la plus récente
  de chaque maison est gardée. La réponse ajoute `naowhFeedHousesImported` et
  `naowhFeedHousesUnchanged`.

### Modifié

- Une heure de ces prix datée de plus d'une heure dans le futur fait refuser le document
  (`future_timestamp`) : un prix daté trop tard ne serait plus jamais remplacé.

Ces prix ne sont encore ni affichés ni lus par le moteur de l'économie : c'est le lot suivant.

## Agent 0.12.0 — 2026-11-28

À installer une fois le site 0.38.0 déployé : un site plus ancien refuse le document. S'installe
seul depuis un agent 0.9.0 ou plus récent.

### Ajouté

- Lecture des prix de l'hôtel des ventes de `NaowhForever.lua` (`ahPrices` et `marketHistory`),
  dans la même lecture que les recettes : plus bas prix, médiane, annonces et heure de passage de
  chaque objet, jours d'historique. Document au format 9 : chaque compte est renvoyé une fois. Les
  variantes à suffixe, rangées par nom traduit, ne sont pas transmises.
- Lecture du flux de prix de l'addon (`Interface\AddOns\NaowhForever_AuctionData\Prices.lua`) :
  seulement le littéral `ns.AuctionFeed`, sans jamais exécuter le fichier. Seule la région qu'un scan
  Naowh des comptes désigne est envoyée (20 objets au moins à 1 % près, comme l'addon) ; sans scan,
  une information le dit. `watch` ne le renvoie que s'il a changé (`naowhFeedHashes` dans
  `state.json`).
- `scan` affiche, par maison, le nombre d'objets et de jours d'historique, puis le résumé du flux.
- Une clé de maison, un prix ou un jour invalide donnent un avertissement, sans bloquer la
  synchronisation.

### Modifié

- Le document grossit d'environ 1 Mo par maison et de 1,1 Mo pour le flux. Sur le PC de référence :
  de 7,9 à 12,2 Mo, pour une limite de 24 Mo.

## Site 0.37.3 — 2026-11-27

Aucune migration, aucun changement d'agent.

### Corrigé

- Un personnage pouvait rester un niveau en dessous de son niveau réel, avec une expérience
  « 0 / 0 » et un départ de guilde qui n'avait pas eu lieu. Sur WoW Forever, AltBoard relève parfois
  l'identité juste après un passage de niveau, quand le client donne encore l'ancien niveau, et ne la
  relit plus tant que le personnage ne gagne pas d'expérience. Aekiss Valtharion était à 48 sur le
  site au lieu de 49. À la réception, le niveau en cours d'Allemano Ledger remplace un niveau
  d'AltBoard plus bas, une expérience 0 / 0 devient inconnue, et la guilde et l'expérience reposée
  déjà connues restent ([ALTBOARD-DATA-MODEL](docs/ALTBOARD-DATA-MODEL.md), section 7).

## Site 0.37.2 — 2026-11-24

Aucune migration, aucun changement d'agent.

### Ajouté

- Page **Finances** : une note sous la dépense « Courrier » dit ce qu'elle contient (port,
  contre-remboursements, or envoyé aux personnages d'un autre compte WoW) et prévient
  qu'Allemano Ledger 0.7.3 y range parfois des achats et des dépôts à l'hôtel des ventes. Le
  2026-11-19, 6,67 po d'achats notés par EZAuctioneer y figuraient, avec 0 au poste « Hôtel des
  ventes ». Les montants déjà relevés ne peuvent pas être corrigés : l'addon ne garde que des
  totaux par jour ([LEDGER-DATA-MODEL](docs/LEDGER-DATA-MODEL.md)).

## Agent 0.11.2 — 2026-11-24

S'installe seul depuis un agent 0.9.0 ou plus récent une fois le site redéployé avec lui.

### Corrigé

- Chaque synchronisation était marquée `partial` : Auctionator 352 range sur WoW Forever les
  variantes à suffixe aléatoire sous des clés `gr:<objet>:<suffixe anglais>` (« of the Monkey »),
  que l'agent comptait comme « clés d'objet non reconnues » (32 935 sur un fichier réel). Elles sont
  ignorées sans avertissement : la clé simple de l'objet, déjà transmise, porte le plus bas prix de
  toutes ses variantes, et les prix par variante viennent des scans d'EZAuctioneer.

## Site 0.37.1 — 2026-11-24

Pour l'agent 0.11.1. Aucune migration.

### Corrigé

- Depuis le build 71037 de WoW Forever (2026-11-21), le jeu ne donne plus le royaume
  (`GetRealmName()` rend `""`). `POST /api/sync` accepte un `realm` vide et une clé de marché
  d'EZAuctioneer sans royaume (`3::Alliance:faction`). Le royaume manquant est déduit avant tout
  traitement (`lib/sync/realms.ts`) : celui du personnage déjà connu par son GUID, sinon celui des
  personnages du même serveur (`Player-6947-…`), dans le document puis en base. Un marché sans
  royaume prend celui des personnages du compte joués sans royaume, écrit comme dans les marchés
  connus (« CAMWOW EU5 Realm 5 PvE ») : ses scans rejoignent l'historique existant. Ce qui reste
  introuvable est écarté avec un avertissement ; aucun royaume vide n'est enregistré.

## Agent 0.11.1 — 2026-11-24

S'installe seul depuis un agent 0.9.0 ou plus récent une fois le site 0.37.1 déployé (un site plus
ancien refuserait un royaume vide).

### Corrigé

- Les personnages connectés depuis le build 71037 de WoW Forever n'étaient plus envoyés : l'addon
  enregistre un royaume vide, que l'agent prenait pour un personnage inexploitable (« nom, royaume ou
  lastSeen absent »). Leur niveau, leur or et le reste restaient figés sur le site à la dernière
  synchronisation du 21 novembre. Ils sont transmis avec un royaume vide, que le site déduit.
- Les scans d'EZAuctioneer faits depuis le même build étaient écartés (« marché « 3::Alliance:faction »
  non reconnu ») : ils sont transmis, le site leur rend leur royaume.
- Document au format 8 : chaque compte est renvoyé une fois après la mise à jour, sans attendre que
  le jeu réécrive ses fichiers.

## Site 0.37.0 — 2026-11-23

Pour le portefeuille de revente, les donjons et les erreurs d'addon de l'agent 0.11.0. Migration
`0026_resale_runs_errors` : sept tables ajoutées, rien de modifié.

### Ajouté

- **Page Revente** (menu Économie, [RESALE](docs/RESALE.md)) : le portefeuille de l'addon
  EZAuctioneer. Gain réalisé, ventes, commission, invendus et issues inconnues tels que l'addon les
  compte ; capital engagé, valeur du stock au prix du marché du site et plus-value latente,
  commission déduite ; positions et annonces en cours (écart du prix demandé au marché) ; résultat
  par objet tiré du journal (gain net des dépôts perdus, rendement) ; bilan par personnage et par
  PC ; les 60 dernières opérations ; les affaires repérées au dernier scan de chaque hôtel des
  ventes, calculs de l'addon repris tels quels.
- `POST /api/sync` accepte `ezAuctioneer.portfolios` et `ezAuctioneer.deals`, `runs` par
  personnage et `addonErrors` par compte. Le journal de revente, que l'addon limite à 200 entrées,
  s'accumule sans doublon ; bilan, positions et annonces sont remplacés à chaque envoi. Le fichier
  d'EZAuctioneer étant propre à chaque PC, les portefeuilles sont rangés par compte et par PC. La
  réponse ajoute `resalePortfolios`, `resaleEvents` et `resaleDeals`.
- Un portefeuille est rattaché au personnage par son nom exact ou, comme EZAuctioneer n'enregistre
  que le prénom sur WoW Forever, par son prénom quand un seul personnage du compte le porte.
- **Fiche d'un personnage**, section « Donjons » : chaque run d'instance relevé par Allemano Ledger
  (instance, durée, expérience, or net, butin estimé), à part des sessions de jeu qu'il recoupe.
- **Comptes** : les erreurs Lua que l'addon AltBoard a gardées sur chaque PC, dépliables sous la
  carte du compte, avec l'emplacement, l'heure et la version de l'addon.

## Agent 0.11.0 — 2026-11-23

S'installe seul depuis un agent 0.9.0 ou 0.10.0 une fois le site 0.37.0 déployé (un site plus
ancien refuserait ses nouveaux champs).

### Ajouté

- `EZAuctioneer.lua` : le portefeuille de revente de chaque personnage (bilan, positions, annonces
  suivies, journal des opérations) et les bonnes affaires du dernier scan de chaque marché
  (`lastDeals`), sans les noms ni les liens d'objets. La liste des portefeuilles part toujours,
  vide au besoin, pour que le site remette à zéro ceux qui ont été vidés en jeu. Une affaire d'un
  type inconnu est ignorée sans avertissement.
- `AllemanoLedger.lua` : les « runs » d'instance (début, fin, durée, zone, expérience, or, butin),
  jamais comptés parmi les sessions.
- `AltBoard.lua` : les dix dernières erreurs Lua de l'addon (`AltBoardDB.errors`).
- Document au format 7 : chaque compte est renvoyé une fois après la mise à jour.

### Modifié

- `token set` refuse un texte qui n'a pas la forme d'un jeton (code de sortie 2, le texte n'est
  jamais répété), comme la fenêtre. `token.dat` est écrit dans un fichier temporaire puis
  substitué d'un coup : une coupure ne laisse jamais un jeton à moitié écrit.
- Clés d'objets et de marchés d'EZAuctioneer vérifiées comme le fait le serveur (chiffres ASCII
  seulement, pas de saut de ligne final), pour qu'une valeur inattendue soit écartée au lieu de
  faire refuser tout le document.

## Site 0.36.0 — 2026-11-23

Alertes de prix envoyées au webhook des notifications (n8n). Migration `0025_price_alert_notices` :
une colonne ajoutée.

### Ajouté

- Événement `price.alert` (case « Alerte de prix déclenchée » dans **Paramètres → Notifications**,
  cochée d'office) : quand le dernier prix d'un objet atteint un seuil posé sur sa fiche, le webhook
  reçoit l'objet, le marché, le prix, le seuil, l'heure et la source du relevé, et le lien vers la
  page de l'objet. Une fois par franchissement : l'alerte se réarme quand le prix repasse de l'autre
  côté du seuil. Un seuil déjà franchi quand il est posé, ou avant le déploiement, n'est pas annoncé.

## Site 0.35.0 — 2026-11-23

Scans d'EZAuctioneer dans le moteur de prix. Aucune migration.

### Ajouté

- Un marché d'EZAuctioneer est **relié** à un marché d'Auctionator quand leurs prix concordent sur
  les 14 derniers jours (30 objets-jours communs au moins, rapport médian entre 0,9 et 1,1, 40 % des
  objets-jours à moins de 5 % d'écart) et qu'ils sont du même client et de la même faction. Le nom
  du royaume, qui diffère d'un addon à l'autre, n'entre pas en compte.
- Les scans des marchés reliés complètent les relevés d'Auctionator : jours sans relevé d'Auctionator,
  plus bas et plus haut du jour, objets qu'Auctionator ne relève pas. Le dernier prix est le dernier
  scan quand il est plus récent que le fichier d'Auctionator. Crafts, opportunités, hausses et
  baisses, valeur des inventaires et du patrimoine, alertes de prix en profitent.
- Page **Marché** : chaque marché d'EZAuctioneer dit s'il est repris dans les prix, avec sa
  concordance, ou pourquoi il est écarté. Page d'un objet : le dernier prix dit s'il vient d'un scan
  d'EZAuctioneer, avec son heure.

### Modifié

- Version du moteur d'opportunités portée à 2 : le classement en cache est recalculé.

## Site 0.34.0 — 2026-11-23

Carnet des personnages et listes à cocher. Migration `0024_notes_checklists` : cinq tables et deux
colonnes de `app_settings`, ajouts seuls.

### Ajouté

- Section **Carnet** sur la fiche d'un personnage : étiquettes (« principal », « reroll »,
  « banque »…, 8 au plus, proposées d'après celles déjà employées) et note libre de 2 000 caractères.
- Accueil : étiquettes en pastilles sur les cartes et dans le tableau, note sous la carte, filtre
  « Étiquette » (paramètre `etiquette` de l'adresse) ; la recherche lit aussi étiquettes et notes.
  Une étiquette de la fiche mène à l'accueil filtré.
- Page **Listes** (menu Personnages) : tâches à refaire chaque jour ou chaque semaine pour les
  personnages choisis, cochées personnage par personnage. Une coche vaut jusqu'à la remise à zéro
  suivante (par défaut chaque jour à 5 h et le mercredi, heure de Bruxelles, heure d'été comprise),
  réglable sur la page. Choix des personnages d'un coup par compte ou par étiquette ; bilan du jour et
  de la semaine. La fiche montre et coche les tâches du personnage.
- Les coches de plus de 30 jours sont purgées avec le reste de la maintenance quotidienne.

## Site 0.33.0 — 2026-11-23

Page **Craft** plus lisible. Aucune migration.

### Modifié

- Les recettes sont rangées par métier, chacun dans une section repliable dont l'intitulé donne le
  nombre de recettes, celles à crafter, celles faisables avec vos stocks, le meilleur profit et le
  profit des lots. Sans filtre, seuls les métiers qui ont une recette à crafter sont ouverts ; les
  plus rentables viennent en tête, et dans chacun les recettes à crafter d'abord.
- Recherche sur le produit, ses composants et les personnages qui connaissent la recette, sans
  accents ni casse, et filtre par métier. Ils se combinent avec la décision et « Faisables avec vos
  stocks » ; chaque compteur dit combien de recettes ce choix montrerait. L'adresse garde le tout.
- Une recherche sans résultat propose « Tout afficher ». Le tableau « Par métier » disparaît : son
  bilan est dans l'intitulé de chaque section.
- Tableaux des recettes : légende pour les lecteurs d'écran, produit en en-tête de ligne, conteneur
  focalisable quand il défile en largeur.

## Site 0.32.0 — 2026-11-23

Interface : accessibilité, préférences d'affichage, finitions et dette de code. Aucune migration.

### Ajouté

- Les pages vides proposent la prochaine étape : « Ajouter un PC », « Instructions de
  synchronisation », « Tout afficher » quand un filtre écarte tout, « Voir depuis le début » sur
  les Finances. La page **Machines** gagne les ancres `#ajouter-un-pc` et `#instructions`.

### Modifié

- **Graphiques** : un seul arrêt de tabulation par graphique, au lieu d'un par point ou par
  colonne. Les flèches passent d'un point à l'autre (Début et Fin pour les extrémités, Échap pour
  quitter), la valeur est annoncée aux lecteurs d'écran, un contour doré marque le focus.
- **Tableaux** : une légende pour les lecteurs d'écran, la première cellule de chaque ligne en
  en-tête de ligne, et un conteneur focalisable et nommé quand le tableau défile en largeur.
- **Accueil** : la vue cartes ou tableau et les comptes repliés sont gardés dans des cookies lus
  au rendu : la page arrive dans la vue choisie, sans basculer après l'affichage. Les préférences
  gardées dans le navigateur par les versions précédentes sont reprises une fois.
- Les commandes posées sur l'illustration d'un en-tête (périodes des **Finances**, boutons) ont un
  fond sombre voilé : lisibles même sur une peinture claire.
- Sur téléphone, le bouton du menu porte une icône de menu et le nom de la page en cours, tronqué
  si la place manque.
- Les durées s'écrivent partout de la même façon : « 45 s », « 12 min », « 3 h 05 », « 2 j 4 h »,
  sans zéros de queue (« 1 h », « 1 j »).
- Les textes citent l'agent 0.7.1, et non plus 0.7.0, retiré.

### Code

- Le fuseau `Europe/Brussels` n'est plus écrit qu'une fois (`PLAYER_TIME_ZONE`), avec des
  formateurs communs dans `web/src/lib/wow/format.ts`.
- Échelles, graduations, infobulle, grille et clavier des cinq graphiques mis en commun
  (`web/src/lib/chart/scale.ts`, `web/src/components/chart-parts.tsx`).
- Fichiers découpés sans changement de comportement : fiche personnage (729 lignes ramenées à
  233), accueil (filtre et tri testés à part), **Inventaires** (908 à 394), import
  `lib/sync/process.ts` (799 à 490, outils de lots communs).

## Site 0.31.0 — 2026-11-19

Pour les scans EZAuctioneer de l'agent 0.10.0. Migration `0023` : cinq tables ajoutées, rien de
modifié.

### Ajouté

- `POST /api/sync` accepte le bloc `ezAuctioneer` d'un compte : les scans de l'hôtel des ventes de
  l'addon EZAuctioneer ([EZAUCTIONEER-DATA-MODEL](docs/EZAUCTIONEER-DATA-MODEL.md)). L'addon ne
  garde que les 12 derniers scans de chaque objet ; le serveur les accumule, sans doublon, d'un
  envoi à l'autre et d'un compte à l'autre. Un contenu déjà reçu n'est pas réimporté. La réponse
  ajoute `scanMarketsImported`, `scanMarketsUnchanged` et `scanSamples`.
- **Page d'un objet**, section « Scans EZAuctioneer », par hôtel des ventes : dernier prix
  (25e percentile) et heure du scan, variation sur 24 h, unités en vente, nombre de scans de la
  période et courbe du prix scan par scan. Une variante à suffixe est signalée sans courbe.
- **Page Marché** : taille de chaque hôtel des ventes vu par EZAuctioneer (dernier scan, enchères,
  objets, scans des 7 derniers jours).
- Purge quotidienne : au-delà de 60 jours, les relevés de chaque jour (heure de Bruxelles) sont
  résumés (plus bas, médiane, plus haut, unités, nombre de scans) puis supprimés. Le prix de chaque
  jour reste sur la courbe.

### Modifié

- Un scan EZAuctioneer daté de plus d'une heure dans le futur fait refuser le document
  (`future_timestamp`), comme les horodatages des personnages.
- Courbes en pièces d'or : graduations au cuivre près quand les prix ne varient que de quelques
  cuivres, au lieu de cinq graduations identiques.

Les prix d'EZAuctioneer ne changent pas encore les calculs de l'économie : ses marchés (nom du
royaume donné par le jeu) restent séparés de ceux d'Auctionator (« PvE »).

## Agent 0.10.0 — 2026-11-19

S'installe seul depuis un agent 0.9.0 dès que le site 0.31.0 est déployé.

### Ajouté

- Lecture de `EZAuctioneer.lua` (addon EZAuctioneer, base version 3 à 5), à côté d'`AltBoard.lua` :
  pour chaque hôtel des ventes, les relevés de chaque objet (heure, prix, unités) et les rapports
  de scan (enchères, objets, origine), sans double. Document au format 6. Ne sont jamais
  transmis : le portefeuille de revente, les noms des personnages, les bonnes affaires calculées
  en jeu et les réglages de l'addon.
- `scan` affiche, par hôtel des ventes, le nombre d'objets et de scans.
- La surveillance réagit aussi à ce fichier.
- Un fichier illisible, une version de base inconnue, une clé ou un relevé invalide donnent un
  avertissement, sans bloquer la synchronisation.

## Site 0.30.0 — 2026-11-16

### Modifié

- **Fiche d'un personnage, Équipement** : le tableau devient une fiche à la manière de la fenêtre
  Personnage du jeu. L'armure est à gauche (tête à poignets) et à droite (mains à bijoux), les trois
  armes sont en bas. Chaque emplacement montre sa case d'icône au liseré de qualité, le nom de
  l'objet, son niveau et son enchantement. Un emplacement vide reste visible.
- Au centre de la fiche : le médaillon de la classe, le niveau d'objet moyen, les emplacements
  garnis (chemise et tabard mis à part), les objets enchantés et le compte des objets par qualité.
  La bulle de chaque objet ne change pas.
- La fiche et les statistiques prennent toute la largeur sur grand écran. Les statistiques passent
  alors sur trois colonnes.
- Sur téléphone, la fiche tient sur une seule colonne, avec le centre en premier.

## Site 0.29.0 — 2026-11-16

Pour la mise à jour automatique de l'agent 0.9.0. Migration `0022` : données seulement.

### Ajouté

- `GET /api/sync/agent` : l'exécutable de l'agent que le site sert, pour un jeton d'agent valide,
  avec sa version et son SHA-256 en en-têtes. Même limite de débit et mêmes échecs
  d'authentification comptés que `/api/sync`. Il passe par le même contournement de Cloudflare
  Access que `/api/sync`.
- La réponse de `/api/sync` donne `latestAgentSha256` à côté de `latestAgentVersion`, à un agent
  authentifié seulement : l'agent ne remplace son exécutable que par un fichier de cette empreinte.
- Informations d'un agent (`notices`, à partir de l'agent 0.9.0) : gardées au journal des
  synchronisations avec le code `agent_notice`, affichées en gris sur la page **Machines**
  (« Information »), sans rendre la synchronisation partielle.

### Modifié

- L'avertissement « Baganator : N personnages absents d'AltBoard sur ce compte » d'un agent 0.8.x
  est rangé parmi les informations : il rendait chaque synchronisation partielle. La migration
  `0022` fait de même pour l'historique et recalcule l'état des synchronisations concernées.

## Agent 0.9.0 — 2026-11-16

Cette version s'installe encore à la main (page **Machines**), une dernière fois : les suivantes
s'installent seules.

### Ajouté

- **Mise à jour automatique** : quand le site sert une version plus récente, la surveillance la
  télécharge depuis le site, vérifie son SHA-256, lance sa commande `selfcheck` et ne l'installe
  que si elle démarre et dit la bonne version. Elle remplace l'exécutable au même endroit, la
  lance, et la nouvelle version prend la relève ; une bulle le dit. Si la nouvelle version ne
  prend pas la relève en 90 secondes, l'ancienne revient d'elle-même. Une version qui échoue
  n'est plus essayée : elle est annoncée comme avant, à télécharger depuis la page Machines.
  Un téléchargement manqué (site injoignable, empreinte fausse) est réessayé une heure plus tard.
  - Désactivable dans **Réglages** ou par `config set autoUpdate off`. Seule la surveillance en
    arrière-plan se met à jour ; lancée depuis un terminal, elle annonce seulement.
- **Réglages** (pied de la fenêtre) : dossier du jeu, choisi dans une boîte de dialogue et vérifié
  (nombre de comptes AltBoard trouvés), pris en compte dès la synchronisation suivante sans
  redémarrer ; interrupteur de la mise à jour automatique.
- Commande `selfcheck` : lit la configuration, l'état, le jeton et les comptes, construit le
  document sans l'envoyer. La CI la lance sur l'exécutable publié.

### Modifié

- Un compte illisible (fichier en cours d'écriture par le jeu, corrompu) n'empêche plus l'envoi
  des autres comptes : il est signalé comme un échec, une fois au journal, et réessayé.
- La surveillance relève les dates des fichiers toutes les 3 secondes au lieu de garder
  `WTF\Account` ouvert : le dossier du jeu peut être renommé ou déplacé pendant qu'elle tourne.
- « Baganator : N personnages absents d'AltBoard » devient une information (`notices`), plus un
  avertissement : la synchronisation n'est plus partielle pour autant.
- Format du document : `5` (champ `notices`). Demande le site 0.29.0 : un site plus ancien refuse
  le document dès qu'il porte une information (`unrecognized_keys`). Déployer le site d'abord.

## Site 0.28.0 — 2026-11-14

Nouvelles fonctions (lot D de l'audit du 2026-11-13). Migration `0021` : ajouts seuls.

### Ajouté

- Page **Comparer** (menu Personnages, lien sur chaque fiche) : deux à quatre personnages côte à
  côte, choisis dans l'adresse (`/compare?c=1&c=2`). Identité, statistiques, équipement, métiers,
  réputations et temps passé sur chaque niveau ; la meilleure valeur de chaque ligne est en or.
- Page **Patrimoine** (menu Économie) : par personnage et par compte, l'or plus la valeur de
  marché des sacs, de la banque, du courrier et des ventes en cours, et les banques de guilde de
  chaque compte. Chaque montant mène à **Inventaires** filtré sur le personnage et l'endroit.
- Filtres, gardés dans l'adresse de la page :
  - **Réputations** : faction, groupe, compte, personnage ;
  - **Métiers** : métier, compte, personnage ;
  - **Activité** : sorte de changement (niveau, or, niveau d'objet, métier, réputation, guilde),
    compte, personnage.
- **Temps de jeu** : tableau par personnage (/played, 12 dernières semaines, sessions, dernière
  session).
- Ctrl+K : les recettes (qui sait fabriquer un objet, par le nom de l'objet) et les factions
  (combien de personnages, meilleur palier, lien vers **Réputations** filtré).
- Export Excel de la vue affichée : **Inventaires** (mêmes filtres et même tri que la page) et
  **Finances** (période choisie). Feuille **Objectifs** dans l'export complet.
- Notifications (**Paramètres → Notifications**) : webhook sortant, pour n8n par exemple, sur
  quatre événements (niveau gagné, objectif atteint, serveur de jeu de nouveau en ligne, PC muet
  depuis N jours) et un rapport hebdomadaire le lundi matin ; jeton facultatif, bouton d'essai.
  Rien du passé n'est annoncé à l'activation ; l'adresse et le jeton ne sont jamais
  réaffichés ni journalisés. Détail dans `docs/NOTIFICATIONS.md`.

## Site 0.27.0 — 2026-11-14

Performance et durée de conservation (lot C de l'audit du 2026-11-13). Rien n'était lent au
volume actuel (base de 54 Mo) : ces changements comptent quand l'historique grossit.

### Ajouté

- Purge quotidienne : journal des synchronisations gardé 180 jours (la dernière de chaque PC
  reste), 30 calculs d'opportunités par marché (plus ceux d'un audit du jour). L'historique des
  personnages et des prix n'est jamais purgé. Détail dans `docs/DATABASE.md`.
- Neuf index (migration `0020`) : lectures par période de **Activité**, **Niveaux**, **Temps de
  jeu** et du journal des synchronisations, clés étrangères touchées par la purge.

### Modifié

- **Opportunités**, **Marché**, **Craft**, **Farm**, **Audit** et la fiche d'un objet gardent le
  calcul du moteur en mémoire tant que sa base ne change pas (synchronisation, import de prix,
  réglages, jour, noms des objets) : une petite requête au lieu de douze et du recalcul complet.
- **Inventaires** : un survol ne redessine plus que la grille de la case survolée ; la vue par
  catégorie ne met en page que les catégories visibles à l'écran.
- La fiche d'un personnage ne lit plus le document complet de ses 200 derniers relevés, seulement
  ce que l'historique affiche.
- État des serveurs : une lecture indexée par service au lieu d'un parcours de toute la table.
- Accueil : les quatre lectures de la liste partent ensemble.
- **Niveaux**, période « Tout » : un relevé par personnage et par jour, choisi en SQL.

### Corrigé

- Assistant : réponse attendue 90 s au plus, reprise comprise (120 s par essai, deux essais
  avant) ; Cloudflare coupait la page à 100 s, avec une erreur 524 au lieu du message.
- Bulles d'objets : un identifiant que le site ne connaît pas (ni relevé, ni dans la table des
  objets du jeu) ne déclenche plus d'appel à Wowhead.
- Journal du serveur : une erreur de base non attrapée n'y écrit plus les paramètres de sa
  requête (adresse e-mail, empreinte de jeton, texte saisi).
- **Marché** : trois violations de la CSP dans la console. React masque les morceaux différés
  d'une grande page par `style="display:none"` ; cet attribut, et lui seul, est admis par son
  empreinte (`style-src-attr`).

## Site 0.26.0 — 2026-11-14

### Ajouté

- **Fiche d'un personnage :**
  - bulles d'objets sur l'équipement, comme dans les inventaires ;
  - effet de chaque enchantement (« Intelligence +2 », « Croisé ») au lieu de son numéro, lu dans
    la bulle Wowhead de l'objet enchanté (paramètre `ench`) puis gardé en base trente jours ;
  - lien « Améliorations en réserve » vers **Équipement** pour ce personnage ;
  - « Monnaies » dans le sommaire ;
  - personnage précédent et suivant, dans l'ordre de l'accueil.
- Liens entre les pages :
  - **Comptes** vers l'accueil filtré sur le compte (`/?compte=`) ;
  - **Métiers** vers l'accueil filtré sur le métier (`/?metier=`) ;
  - fiche d'un objet du **Marché** vers **Inventaires** (`/inventory?q=`).
- Lien « Aller au contenu », premier arrêt du clavier sur chaque page.

### Modifié

- Texte secondaire (`--faint`) éclairci en `#8590a8` : 5:1 au moins sur toutes les surfaces (AA).
- Sur écran tactile, les champs de saisie passent à 16 px : Safari sur iPhone n'agrandit plus la
  page à chaque saisie.
- Sur téléphone, la première colonne d'un tableau large reste en place quand il défile.
- Une fois connecté, une adresse inconnue affiche sa page 404 avec l'en-tête et le menu du tableau
  de bord, toujours avec le code 404. Cadre partagé : `components/dashboard-shell.tsx`.

### Corrigé

- Le formulaire de recherche du **Marché** suit le préfixe du site (`WOW_BASE_PATH`) : il
  utilise `next/form`.

## Site 0.25.0 — 2026-11-14

### Ajouté

- **Dernière version de l'agent dans les réponses de `POST /api/sync`** (`latestAgentVersion`),
  pour tout jeton valide, refus compris : l'agent 0.8.1 annonce lui-même sa mise à jour.
- **File d'attente des envois** : un seul traité à la fois, quatre au plus en attente, 20 secondes
  chacun. Au-delà, `503 sync_busy` avec `Retry-After: 30`, sans rien écrire.
- Test de garde : chaque route d'API et chaque action serveur doit commencer par vérifier la
  session, sauf une liste publique explicite (`/api/health`, `/api/sync`, le manifeste, connexion
  et déconnexion).
- Sonde Prometheus du chemin public de l'agent (`GET /api/sync`, attendu en `405`) : tunnel et
  contournement Access sont désormais surveillés, sans consommer la limite d'échecs
  d'authentification.

### Modifié

- **Délais côté serveur** pour toute transaction qui prend le verrou des synchronisations :
  `lock_timeout` 8 s, `statement_timeout` 12 s, `idle_in_transaction_session_timeout` 30 s. Un
  verrou tenu trop longtemps donne `503 sync_busy`, un traitement trop long `503 timeout` avec
  `Retry-After: 120`, noté en échec dans le journal des synchronisations. Réinitialiser les
  personnages ou supprimer un compte pendant une synchronisation affiche « Une synchronisation est
  en cours : réessayez dans quelques secondes. »
- Le journal du serveur note la taille du document reçu (`bytes`) et les envois retardés
  (`sync.busy`, file ou verrou).

### Corrigé

- **Document refusé à chaque essai** pour trop d'avertissements ou des textes trop longs : au-delà
  de 50 avertissements, le serveur garde les 49 premiers et les résume en un dernier ; un
  avertissement de plus de 400 caractères ou un nom de machine de plus de 120 est raccourci au lieu
  de faire refuser le document.

## Agent 0.8.1 — 2026-11-14

### Ajouté

- **Mise à jour annoncée** : quand le site sert une version plus récente, une bulle, une ligne au
  journal et le lien « Mise à jour X disponible » dans la fenêtre, qui ouvre la page Machines. Une
  fois par version, même après un redémarrage.
- **Remplacement d'une version plus ancienne** : lancé alors qu'une surveillance plus ancienne
  tourne (y compris antérieure à 0.8.1), le nouvel exécutable l'arrête, prend sa place et réécrit
  le démarrage avec Windows s'il désignait l'ancien. Lancer une version plus ancienne rouvre
  seulement la fenêtre de celle qui tourne.
- **Jeton refusé** (révoqué, inconnu ou lié à un autre PC) : la fenêtre l'affiche en rouge et ouvre
  la saisie d'elle-même, une fois ; la bulle s'intitule « Jeton refusé ».

### Modifié

- Un refus du serveur dit sa cause : jusqu'à trois champs en cause pour un document refusé, et le
  conseil de mettre l'agent à jour si le refus persiste ; un jeton refusé invite à en saisir un
  nouveau.
- L'agent respecte `Retry-After` (une heure au plus) avant de réessayer.
- Avant l'envoi, au plus 50 avertissements par compte, et les textes raccourcis aux limites du
  serveur.
- Fonctionne avec le site 0.18.0 et suivants ; l'annonce de mise à jour demande le site 0.25.0, qui
  sert aussi cet agent sur la page Machines.

## Site 0.24.0 — 2026-11-13

### Ajouté

- **Caractéristiques des objets dans les bulles**, comme sur Wowhead : niveau d'objet, liaison,
  emplacement et type, dégâts, vitesse et dégâts par seconde, armure, caractéristiques,
  résistances, durabilité, niveau requis, effets « Équipé », « Utilise » et « Chances quand vous
  touchez », ensemble (pièces et bonus), objet créé par une recette et ses composants, prix de
  vente. Les valeurs sont celles de WoW Forever, suffixes aléatoires compris (« de l'ours ») ;
  les couleurs sont celles du jeu. Sur les pages Inventaires (les deux présentations), la fiche
  d'un personnage et la page Équipement.
  - Lues chez Wowhead (base WoW Forever, en français) à la première ouverture d'une bulle, puis
    gardées en base 30 jours : seul le numéro de l'objet est envoyé. Une bulle épinglée mène à la
    fiche Wowhead de l'objet.
  - Objet que Wowhead ne décrit pas encore (les plus récents de WoW Forever) : la bulle garde les
    lignes tirées des tables du jeu et le signale.
- Route `GET /api/items/tooltip` et migration `0019_item_tooltips` (table `item_tooltips`, ajout
  seul).

### Modifié

- La page Inventaires est **rangée par catégorie par défaut**, comme les sacs du jeu ; les autres
  tris restent au menu « Trier par » (`?tri=quantite` pour l'ancien ordre).
- Présentation par catégorie : une fenêtre par groupe (Équipement, Consommables, Artisanat,
  Autres) avec son nombre d'objets et sa valeur ; chaque catégorie montre son nombre d'objets et sa
  valeur, et se replie d'un clic. Un lien du sommaire rouvre la catégorie repliée qu'il vise.

## Site 0.23.0 — 2026-11-13

### Ajouté

- **Page Équipement** (`/gear`, menu Personnages) : pour une classe ou un personnage et un niveau
  de 1 à 60, le meilleur équipement en réserve chez tous les personnages, emplacement par
  emplacement, comme sur la fiche du jeu.
  - Choix par médaillons de classe ou par personnage (son niveau par défaut), curseur de niveau,
    lieux fouillés (sacs, banque, courrier, banques de guilde ; enchères en option). L'adresse
    garde le choix (`?pour=guerrier&niveau=45`).
  - Chaque emplacement montre le meilleur objet (deux pour les doigts et les bijoux, le même
    s'il est détenu en deux exemplaires), son détenteur et l'endroit, puis quatre autres choix
    repliés. La bulle du jeu donne le détail.
  - Seul ce que la classe porte à ce niveau compte : niveau requis, mailles et plaques au
    niveau 40, armes apprises, boucliers, ambidextrie (voleur 10, guerrier et chasseur 20 ; une
    arme à une main peut alors aller en main gauche, sans être proposée deux fois), reliques. Un
    objet lié quand ramassé ne compte que chez son détenteur.
  - Classement par niveau d'objet ; une armure plus légère que celle de la classe perd dix
    niveaux par rang (un guerrier de niveau 45 préfère des plaques 33 à des mailles 40). Option
    « Armure en plaques seulement ».
  - Pour un personnage : ce qu'il porte, l'écart avec l'objet porté (+8, mesuré comme le
    classement) et l'option « Améliorations seulement ».
- La bulle d'un objet indique sa liaison : lié quand ramassé, quand équipé, quand utilisé, objet
  de quête.
- Migration `0018_item_specs_bonding` : colonne `bonding` de `item_specs`, tirée de la table
  `ItemSparse` ; les lignes existantes sont reprises par l'import suivant, au démarrage.

### Modifié

- Page Inventaires plus proche du jeu : les filtres forment une fenêtre en rangées titrées
  (Afficher, Équipement, Chercher dans) ; le sommaire et les titres des catégories portent une
  icône du jeu.

## Site 0.22.0 — 2026-11-13

### Ajouté

- **Catégories sur la page Inventaires**, comme le rangement des sacs du jeu : armes, armures, sacs
  et carquois, nourriture et boissons, potions, élixirs et flacons, parchemins, bandages,
  améliorations d'objets, flèches et balles, tissu, cuir, métal et pierre, viande et poisson,
  herbes, élémentaire, enchantement, pièces et explosifs, recettes, réactifs, quête, clés,
  mascottes et montures, divers et camelote (tout objet gris).
  - Nouveau tri « Catégorie » (`?tri=categorie`). Dans « Tous les objets », la grille se découpe
    en sections titrées, avec un sommaire pour sauter de l'une à l'autre ; dans une section, la
    meilleure qualité d'abord. Dans « Sac par sac », les cases suivent le même ordre.
  - Nouveau filtre « Catégorie » (`?cat=cuir`), limité aux catégories des objets détenus.
- Le contrôle quotidien de wago.tools importe la classe et la sous-classe de tous les objets,
  plus seulement des armures et des armes.
- Migration `0017_item_specs_all_items` : la table `item_specs` accepte tous les objets ; ses
  lignes sont reprises par l'import suivant, au démarrage, même avec Classic Era injoignable (les
  niveaux déjà pris dans Classic Era restent).

## Site 0.21.0 — 2026-11-13

### Ajouté

- **Filtres d'équipement sur la page Inventaires** (ligne « Équipement » des filtres) :
  - **type** d'armure (tissu, cuir, mailles, plaques, boucliers, bijoux et divers, reliques) ou
    d'arme (épées, haches et masses à une ou deux mains, dagues, armes de pugilat et d'hast, bâtons,
    arcs, armes à feu, arbalètes, baguettes, armes de jet, cannes à pêche) ;
  - **emplacement** (tête, torse, mains, doigt…) ;
  - **tranche de niveau requis** (de … à …) ;
  - **pour** une classe (tout ce qu'elle peut apprendre à porter) ou pour un personnage (ce qu'il
    peut porter à son niveau, mailles et plaques au niveau 40 comprises) ;
  - nouveau tri « Niveau requis ». Tous ces filtres se gardent dans l'adresse
    (`?type=cuir&nmin=20&nmax=30&pour=chasseur`).
- **Bulle d'objet** : emplacement et type, classes autorisées, niveau requis et niveau d'objet,
  comme en jeu, sur la page Inventaires et dans l'inventaire de la fiche d'un personnage.
- Le contrôle quotidien de wago.tools importe les caractéristiques des armures et des armes : type
  et emplacement de WoW Forever, niveaux et classes de WoW Forever ou, à défaut, de WoW Classic Era
  (sans Classic Era joignable au premier import, WoW Forever seul, complété ensuite).
  Les objets propres à WoW Forever dont aucun niveau n'est publié sont signalés sous la grille
  quand un filtre de niveau est actif.
- Migration `0016_item_specs` : table `item_specs` (ajout seul).

## Site 0.20.0 — 2026-11-12

### Ajouté

- **Valeur des inventaires.** Chaque objet est estimé à sa valeur de marché sur l'hôtel des ventes
  relevé le plus récemment, commission non déduite, comme la colonne « Valeur détenue » du Marché.
  - La bulle d'objet affiche le prix unitaire et la valeur de la pile. Épinglée, elle mène au cours
    de l'objet au marché.
  - Total estimé en tête de la page Inventaires, puis par personnage et par banque de guilde dans la
    vue sac par sac. Les exemplaires sans prix connu ne sont pas comptés ; le total le signale.
  - Nouveau tri « Valeur » (`?tri=valeur`) : les objets sans prix passent en dernier.
- **Échéances proches.** Un courrier ou une vente qui expire dans les 3 jours porte le temps restant
  au coin de sa case (« 20 h », « 2 j »). Bouton « Bientôt échus » (`?bientot=1`) sur la page
  Inventaires. Sur l'accueil, le bloc « À surveiller » liste le courrier à récupérer, avec un lien
  vers les objets concernés.
- **Recherche globale** : loupe dans l'en-tête, ou Ctrl+K (⌘K sur Mac). Personnages, objets
  (possédés d'abord, puis ceux déjà vus à l'hôtel des ventes) et pages du menu, sans tenir compte
  des accents ; flèches et Entrée au clavier. Route `GET /api/search`.
- **Icônes des objets partout** : devant les noms d'objets du Marché, du Craft, des Opportunités et
  du Farm, et dans l'équipement d'un personnage. Le contrôle de wago.tools importe aussi la table
  `Item` du jeu, qui donne l'icône des objets que l'addon n'a jamais relevés.
- Migration `0015_item_icons` : table `item_icons` (ajout seul).

### Modifié

- **Fiche d'un personnage** : l'inventaire (sacs, banque, courrier, enchères) s'affiche en fenêtre de
  sac comme sur la page Inventaires, avec la même bulle, une recherche locale, la valeur estimée et
  un lien vers la page Inventaires limitée à ce personnage.
- Sur téléphone, les informations de la fiche d'un personnage passent sous son nom au lieu de
  l'écraser.

## Site 0.19.0 — 2026-11-12

### Modifié

- **Page Inventaires à la manière du jeu.**
  - **Recherche en vedette** : grand champ en tête de page, touche `/` pour s'y placer, croix pour
    l'effacer. Sur téléphone, les filtres se replient derrière un bouton « Filtres ».
  - **Tous les objets** : une grille de cases comme les sacs du jeu, avec l'icône de l'objet, un
    liseré à la couleur de sa qualité (à partir de « peu commun ») et la quantité au coin.
  - **Bulle d'objet** au survol, au clavier ou au toucher : nom à la couleur de la qualité, total,
    puis chaque détenteur (personnage et endroit, ou guilde et onglet) avec sa quantité et
    l'échéance d'un courrier ou d'une vente. Un clic la garde ouverte ; Échap ou un clic ailleurs
    la referme.
  - **Sac par sac** : une fenêtre par personnage (portrait, niveau, royaume) puis par banque de
    guilde, chaque endroit ou onglet en grille de cases. Choisir un personnage ouvre cette vue.
  - Le tri (quantité, nom, qualité) range aussi les cases de chaque endroit.

### Ajouté

- **Icônes des objets** : le contrôle quotidien de wago.tools importe aussi la table
  `ManifestInterfaceData` du jeu, qui relie l'identifiant d'icône relevé par l'addon à son nom. Les
  images viennent du CDN de Blizzard ; une icône propre à WoW Forever, absente de ce CDN, devient le
  point d'interrogation du jeu.
- Migration `0014_icon_files` : table `icon_files` (ajout seul).

## Site 0.18.0 — 2026-11-12

### Ajouté

- **Page Inventaires** (menu Personnages) : tout ce que possèdent les personnages, en une page.
  - **Endroits** : sacs et banque relevés par AltBoard, courrier, ventes en cours et banques de
    guilde relevés par Baganator. Chaque endroit s'active ou se masque d'un bouton.
  - **Par objet** : le total d'un objet, tous détenteurs confondus, puis chaque détenteur
    (personnage et endroit, ou guilde et onglet) avec sa quantité. Tri par quantité, nom ou qualité.
  - **Par personnage** : le contenu de chaque personnage par endroit, avec la date du relevé, puis
    les banques de guilde par onglet, avec leur or.
  - Recherche par nom (sans accent) ou par identifiant, filtres par compte, personnage et qualité
    minimale. Les courriers et ventes dont l'échéance est passée sont masqués (bouton « Échus »).
    L'état des filtres est porté par l'adresse de la page.
- **Fiche d'un personnage** : panneaux « Courrier » et « Enchères en cours », avec l'échéance de
  chaque objet.
- **Objets** : la recherche compte aussi le courrier et les ventes en cours.
- Contrat de `POST /api/sync` : bloc facultatif `baganator` par compte (courrier, ventes, banques de
  guilde), envoyé par l'agent 0.8.0. Voir [BAGANATOR-DATA-MODEL](docs/BAGANATOR-DATA-MODEL.md).
- Migration `0013_baganator_holdings` : tables `character_holdings`, `character_holding_sources`,
  `guild_banks`, `guild_bank_items` (ajouts seuls).

### Déploiement

- Déployer ce site **avant** d'installer l'agent 0.8.0 sur les PC : un serveur antérieur refuse le
  bloc `baganator`.

## Agent 0.8.0 — 2026-11-12

### Ajouté

- Lit `Syndicator.lua`, le fichier de l'addon **Baganator** : courrier, ventes en cours et banques
  de guilde de chaque compte. Sacs et banque restent ceux d'AltBoard. Fichier facultatif : absent,
  rien ne change ; illisible, un avertissement est joint et la synchronisation continue.
- Syndicator nomme les personnages sans GUID : chacun est rattaché au personnage d'AltBoard du même
  nom sur le compte, le plus récemment vu en cas d'homonymes. Un nom inconnu d'AltBoard n'est pas
  transmis ; un avertissement le signale.
- `scan` affiche le résumé : objets au courrier, objets aux enchères, banques de guilde.
- `watch` synchronise aussi quand `Syndicator.lua` change.
- Exige le site 0.18.0.

## Site 0.17.0 — 2026-11-12

### Ajouté

- **Page Application** (menu Gestion). Elle indique comment installer AltBoard sur l'appareil
  utilisé : le bouton « Installer » quand Chrome est prêt, sinon les étapes pour Android, iPhone ou
  ordinateur. Elle explique aussi les cas où le menu du navigateur ne propose rien : page ouverte
  depuis une autre application, application déjà installée, navigation privée.
- Le **diagnostic** de cette page montre ce que le navigateur dit de l'appareil : navigateur,
  affichage, pointeur, manifeste reçu ou non, service worker, invite de Chrome, application déjà
  installée, bandeau tu. « Copier le diagnostic » le met en texte, pour le transmettre.
- « Réafficher le bandeau » annule un « Compris » ou un « Plus tard ».

### Corrigé

- **Bandeau d'installation absent sur certains téléphones.** Un téléphone à stylet (Galaxy à
  S Pen) annonce un pointeur précis, comme un ordinateur, et le bandeau ne s'affichait jamais. Le
  téléphone est maintenant reconnu aussi par le système que déclare le navigateur.
- Le bandeau se taisait pour toujours après une installation, même si l'application avait été
  désinstallée depuis. Quand Chrome sait dire si l'application est installée, sa réponse
  l'emporte : le manifeste se déclare dans `related_applications`.
- Le bandeau, sans invite de Chrome, renvoie vers la page Application (« Pas dans le menu ? »).

## Site 0.16.0 — 2026-11-11

### Ajouté

- **Bandeaux illustrés WoW Forever.** Les illustrations officielles de World of Warcraft: Forever
  habillent le site : trois peintures et dix-sept paysages du jeu, tirés des annonces de Blizzard.
  - **Page de connexion** : la grande peinture de l'annonce en plein écran, derrière le formulaire
    en verre dépoli.
  - **En-tête de chaque page** : une illustration propre à la page, par exemple des galions au
    couchant pour Finances, un port pour Marché, une forge pour Artisanat. Elle est assombrie du
    côté du titre et apparaît en fondu.
  - **Accueil** : la peinture des héros en grand bandeau, une illustration sur chaque carte du
    podium et un paysage par compte sur les bannières des comptes.
- Les illustrations ne sont pas copiées dans le dépôt. Le serveur les lit sur le CDN de Blizzard,
  les réduit à la taille de l'écran (WebP) et les garde en cache, comme les icônes. Le navigateur
  ne contacte que ce site. Sans elles (CDN injoignable), les bandeaux gardent leur décor sombre.

### Modifié

- Cache de l'optimiseur d'images plafonné à 64 Mo. Les variantes d'images s'arrêtent à 1920 pixels
  de large.

## Site 0.15.1 — 2026-11-11

### Corrigé

- **Bandeau d'installation absent sur téléphone.** Chrome ne propose l'installation qu'après trente
  secondes de visite et un appui, et d'autres navigateurs jamais. Sans cette proposition, le bandeau
  indique désormais le chemin au bout de huit secondes : menu ⋮ puis « Installer l'application »
  (sur iPhone : Partager puis « Sur l'écran d'accueil »). « Compris » le tait trente jours. Si
  Chrome propose l'installation ensuite, le bandeau passe au bouton « Installer ». Il est aussi
  présent sur la page de connexion, et ne revient plus une fois l'application installée.
- **Pages refaites entièrement à chaque chargement.** Cloudflare remplaçait les adresses e-mail
  (noms des comptes) du HTML par « [email protected] ». React ne retrouvait plus le texte du serveur
  (erreur 418) et reconstruisait toute la page dans le navigateur. Les pages portent maintenant
  `Cache-Control: no-transform`, que Cloudflare respecte.

## Site 0.15.0 — 2026-11-11

### Ajouté

- **Favoris depuis l'accueil** : une étoile à côté du nom de chaque compte, sur Mes personnages,
  l'ajoute aux favoris ou l'en retire en un clic. L'étoile change tout de suite. Les personnages du
  compte passent alors en premier, sous une bannière dorée, ou rejoignent les autres comptes.
- **Filtre « Favoris »** dans la barre de l'accueil : seuls les personnages des comptes favoris
  restent affichés. Le bouton apparaît dès qu'un compte est favori. Sur téléphone, il se réduit à
  l'étoile.
- **La liste de l'accueil garde son état** : la recherche, les filtres, le tri et le filtre
  « Favoris » sont recopiés dans l'adresse (`?q=…&tri=nom&favoris=1`). Ouvrir une fiche puis
  revenir retrouve la liste telle qu'on l'a laissée, et le lien se partage ou se met en signet.
- **Application Android proposée** : sur téléphone, un bandeau « Installer AltBoard » apparaît en
  bas de l'écran dès que Chrome permet l'installation. Installée, l'application a son icône,
  s'ouvre en plein écran et figure parmi les applications du téléphone. « Plus tard » tait le
  bandeau trente jours. Rien n'est proposé sur ordinateur.
- Raccourcis de l'application (appui long sur l'icône) : Objectifs, Opportunités, Finances,
  Serveurs.
- **Page « Hors ligne »** : sans réseau, l'application affiche une page à ses couleurs avec un
  bouton « Réessayer », au lieu de l'erreur du navigateur. Un service worker minimal la sert ; il
  ne met rien en cache, les données restent toujours fraîches.

### Modifié

- Les comptes « mis en avant » s'appellent désormais des **favoris**. Sur la page Comptes, le bouton
  devient « Ajouter aux favoris » ou « Retirer des favoris ». Il réagit aussi dès le clic.

### Sécurité

- CSP : `worker-src 'self'` ajouté. Sans lui, `'strict-dynamic'` aurait refusé le service worker.
  `/sw.js` répond sans session, comme le manifeste : fichier fixe, sans donnée.

### Corrigé

- Un favori qui ne s'enregistre pas le dit. Si le serveur est injoignable, si la base échoue ou si
  le compte a été supprimé entre-temps, l'étoile reprend son état et un court message s'affiche à
  côté. Avant, l'erreur restait muette ou remplaçait toute la page.

## Site 0.14.0 — 2026-11-11

### Modifié

- **Page Finances repensée** :
  - Le bilan de la période est mis en vedette, comparé à la période précédente de même longueur :
    écart en or et en pourcentage, flèche, en vert ou en rouge selon que la nouvelle est bonne.
    Les revenus et les dépenses ont chacun leur écart. Une jauge montre la part des revenus
    repartie en dépenses.
  - Nouveau graphique avec les revenus au-dessus de l'axe et les dépenses en dessous. Le bilan de
    chaque jour (ou mois) y apparaît en repère. Les couleurs or et bleu ont été vérifiées pour la
    vision des couleurs.
  - Trois chiffres marquants : le meilleur jour, le jour le plus coûteux et le personnage le plus
    rentable.
  - Les sources de revenus et de dépenses sont classées en barres, avec montant et part.
  - Le tableau des personnages montre l'icône de classe et la part de chacun dans les revenus.
  - Le meilleur jour est signalé dans le détail. La période se choisit dans l'en-tête.
  - Chiffres clés : bilan moyen par jour joué.

## Site 0.13.0 — 2026-11-10

### Ajouté

- **Noms des objets à jour sans intervention** : le serveur vérifie la dernière version du jeu chez
  wago.tools une minute après son démarrage, puis chaque jour, et importe la table des objets à
  chaque nouvelle version. Plus de « Objet 6264 » sur Craft, Marché ou Opportunités tant que
  wago.tools répond. Le bouton de la page Paramètres force toujours un import.
- **Craft, colonne « Vos composants »** : pour chaque recette, l'état des stocks (tout en stock et
  combien de fois, à compléter chez un marchand, en partie, rien), puis chaque composant avec la
  quantité détenue face à la quantité demandée et ses détenteurs (personnage, sacs ou banque).
  Nouveau filtre « Faisables avec vos stocks », combinable avec la décision.
- **Opportunités « Vendre » et « Garder »** : la quantité détenue et ses détenteurs, au dernier
  relevé, sur la page Opportunités comme à l'accueil ; un objet vendu depuis le calcul est signalé.
- Fiche d'un objet du marché : emplacement du stock de chaque personnage (sacs, banque).

### Modifié

- **Design de toutes les pages** : un en-tête commun (`PageHeader`) avec l'emblème de la rubrique
  du menu (Personnages, Économie, Gestion), le titre agrandi, la présentation dessous, un halo et
  un filet dorés. Chiffres clés avec liseré doré, titres de section prolongés d'un filet, états
  vides avec un sceau, en-têtes de tableau teintés et lignes alternées.
- Fiche d'un personnage : grande icône de la classe en fond de l'en-tête, comme sur le podium.
- Page de connexion : blason, titre et halo doré au-dessus du formulaire.

### Corrigé

- Import des noms : le téléchargement de la table (5,5 Mo) dispose de 5 minutes au lieu d'une ;
  il a pris près de deux minutes sur le serveur de production. Le bouton n'attend plus que
  45 secondes, sous la limite du proxy Cloudflare : au-delà, l'import continue sur le serveur.

## Site 0.12.0 — 2026-11-10

### Ajouté

- **Comptes mis en avant** : bouton bascule « Mettre en avant à l'accueil » sur la page Comptes.
  Sur l'accueil, les comptes mis en avant passent en premier, sous une bannière dorée ; les autres
  suivent sous l'intertitre « Autres comptes ». Le choix survit aux synchronisations.
- **Podium** en tête de l'accueil : les trois personnages les plus hauts (niveau, puis expérience
  gagnée dans le niveau, puis niveau d'objet), la première place au centre. Un personnage masqué
  dans l'addon n'y monte pas. Sa médaille le suit dans les cartes et le tableau.
- Migration `0012_account_featured` : colonne `wow_accounts.featured` (ajout seul, `false` par
  défaut).

### Modifié

- **Accueil redessiné** : nouvel en-tête (nombre de personnages et de comptes, comptes en avant,
  dernière synchronisation, état des serveurs en pastilles), personnages remontés juste après les
  chiffres clés et « À surveiller ». La courbe de l'or, les meilleures opportunités et les frises
  de 24 heures des serveurs passent en bas de page.
- Cartes des personnages : guilde sous le nom, dernière zone connue en pied de carte, médaille
  du podium. En-têtes de compte avec leurs chiffres en pastilles.

## Agent 0.7.1 — 2026-11-09

### Corrigé

- La synchronisation échouait à chaque cycle après la mise à jour depuis l'agent 0.6.0 ou plus
  ancien : « erreur inattendue (ArgumentNullException) : Value cannot be null. (Parameter
  'dictionary') ». Le `state.json` écrit par ces versions n'a pas d'empreinte du cache de noms,
  que l'agent 0.7.0 lisait comme nulle au lieu de vide. Une clé manquante ou nulle de
  `state.json` est maintenant lue comme vide. Remplace la 0.7.0, à ne pas installer.

## Agent 0.7.0 — 2026-11-09

### Ajouté

- Lit les **finances par jour** d'Allemano Ledger (`days`) : revenus et dépenses par source,
  transferts entre personnages, valeur marchande du butin, or en fin de journée, temps connecté.
  800 jours au plus par personnage.
- Lit les **noms des objets** du cache local de chaque client (`Cache\ADB\<langue>\DBCache.bin`,
  langue de `WTF\Config.wtf`) et les envoie quand ce cache a changé (empreinte gardée dans
  `state.json`). Un cache seul modifié ne déclenche pas d'envoi : il part avec le suivant. Cache
  absent ou illisible : avertissement, la synchronisation continue.
- Exige le site 0.11.0 : un serveur antérieur refuse ces nouveaux champs.

## Site 0.11.0 — 2026-11-09

### Ajouté

- Page **Finances** (menu Économie) : revenus, dépenses, bilan, bilan par heure de jeu, butin
  ramassé et transferts entre personnages sur 7, 30 ou 90 jours ou depuis le début ; revenus par
  jour (par mois sur tout l'historique), détail par source, par personnage et par jour. Données
  d'Allemano Ledger, transmises par l'agent 0.7.0.
- Noms des objets du **cache du jeu** envoyés par l'agent 0.7.0 : ils remplacent ceux de
  wago.tools (correctifs du serveur de jeu compris) ; seule la langue du site (`frFR`) est gardée.
  **Paramètres → Noms des objets** en donne le nombre.
- Contrat de `POST /api/sync` : champs facultatifs `finances` (personnage) et `itemNames`
  (document) ; la réponse ajoute `itemNamesStored`.
- Migration `0011_character_ledger_days` : table `character_ledger_days` (ajout seul).

### Déploiement

- Déployer ce site **avant** d'installer l'agent 0.7.0 sur les PC.

## Site 0.10.0 — 2026-11-09

### Ajouté

- **Alertes de prix** : sur la fiche d'un objet, un seuil bas (« prévenir sous ») et un seuil haut
  (« prévenir au-dessus de »), saisis en or (« 12,5 ») ou en unités (« 12 po 50 pa »). Ils sont
  comparés au dernier prix relevé. Une alerte déclenchée s'affiche dans le bloc **À surveiller** de
  l'accueil, en tête de la page Marché (liste des alertes, retrait sur place) et d'un badge dans le
  tableau des objets. Aucune notification.
- **Noms des objets jamais possédés** : **Paramètres → Noms des objets** importe la table des
  objets du jeu publiée par wago.tools pour la dernière version du client WoW Forever, en français
  (19 324 objets pour 1.60.1.70862). Marché, Craft, Farm, Opportunités, l'assistant et les
  objectifs « objet possédé » nomment désormais les objets vus seulement à l'hôtel des ventes ou
  dans une recette. Le nom relevé par l'addon reste prioritaire. La recherche du Marché trouve ces
  objets par leur nom.
- Migration `0010_item_names_price_alerts` : tables `item_names` et `price_alerts` (ajouts seuls).

## Site 0.9.0 — 2026-11-09

### Ajouté

- Accueil : bloc **À surveiller**, calculé à partir des données déjà synchronisées : PC muets depuis
  7 jours, sacs pleins ou à 2 places près, métiers arrivés au maximum de leur palier, équipement
  incomplet (à partir du niveau 10), personnages pas vus en jeu depuis 14 jours, banque jamais
  relevée. Les personnages masqués dans l'addon n'y figurent pas.
- Accueil : courbe de l'**or cumulé** de tous les personnages sur 90 jours. Entre deux relevés,
  chaque personnage garde sa dernière valeur connue.
- Objectifs : progression « Objectifs 2/5 » sur chaque carte, colonne dans le tableau et filtre
  (en cours, tous atteints, sans objectif). Nouvelle page **Objectifs** : un tableau par modèle, ses
  objectifs en colonnes, les personnages en lignes.
- Page **Réputations** : chaque faction avec les personnages qui la connaissent, du meilleur palier
  au moins bon, groupée comme dans le jeu.
- Page **Temps de jeu** : total par compte, résumé des 12 dernières semaines (heures, sessions,
  expérience, répartition par étiquette) et carte jour × heure, à l'heure de Bruxelles.
- Page **Machines** : un PC sans synchronisation depuis 7 jours est signalé (« Muet depuis N
  jours »), avec une liste en tête de page.
- Site installable sur le téléphone : manifeste `app.webmanifest`, icônes (dont une icône
  adaptative et une pour iOS), couleur de thème. Le manifeste et les icônes répondent sans session,
  le système les lisant parfois sans le cookie du site.

## Site 0.8.2 — 2026-11-09

### Ajouté

- Page Comptes : **Supprimer ce compte…** sur chaque fiche. La confirmation rappelle ce qui
  disparaît (personnages et leur historique, relevés de marché, liens aux PC) et redemande le mot de
  passe. Les prix déjà relevés restent. Prévu pour la copie d'un dossier `WTF\Account` vue une
  seule fois ([DATABASE](docs/DATABASE.md#suppression-dun-compte)).

### Modifié

- La réinitialisation des personnages et la suppression d'un compte partagent la même vérification
  du mot de passe, chacune avec son propre compteur de tentatives.

## Site 0.8.1 — 2026-11-08

### Modifié

- Page Machines : le bouton principal **Télécharger AltBoardSync.exe** donne directement
  l'exécutable, sans archive à extraire. L'archive ZIP avec ses instructions reste proposée en lien
  secondaire.

## Site 0.8.0 — 2026-11-08

### Ajouté

- Page Comptes : la **référence complète** de chaque compte (nom du dossier `WTF\Account`,
  « 123456789#1 ») s'affiche dans un badge doré, avec un bouton de copie. Elle arrive avec l'agent
  0.6.0 ; d'ici là, le badge montre le libellé masqué et la mention « masquée ». L'export tableur
  donne la même référence.
- `POST /api/sync` accepte `folderName` par compte. Le serveur vérifie qu'il correspond à
  l'empreinte du compte (`422` sinon) et ne l'efface pas quand un agent plus ancien renvoie le
  compte. Migration `0009_account_folder_name` (ajout de colonne seul).

### Modifié

- Confidentialité : le nom du dossier de compte est désormais transmis et gardé en base, à la
  demande du propriétaire ([SECURITY](docs/SECURITY.md)). Il reste absent des journaux de l'agent
  et des textes envoyés au serveur d'IA.

## Agent 0.6.0 — 2026-11-08

### Ajouté

- Envoie le nom complet du dossier de chaque compte (`folderName`), pour la page Comptes. Un nom
  hors ASCII imprimable n'est pas envoyé : le serveur ne pourrait pas le vérifier.
- Après la mise à jour, chaque compte est renvoyé une fois sans attendre que le jeu réécrive ses
  fichiers.

## Site 0.7.2 — 2026-11-08

### Modifié

- Page Opportunités : l'audit du jour devient **Analyse IA du marché**, en tête de page, juste
  sous le choix du marché. Le bouton **Lancer l'analyse IA** (puis **Relancer**) fait rédiger le
  bilan par le serveur d'IA, et le texte s'affiche aussitôt dessous. Pendant l'analyse, la page
  prévient qu'elle peut durer jusqu'à deux minutes. Serveur d'IA éteint : la section le dit.

### Exploitation

- Page **Serveurs** : deux serveurs de jeu européens surveillés depuis le 2026-11-08,
  `37.244.29.131:3724` (royaume) et `34.187.88.149:3724` (monde), relevés sur un client en jeu
  et saisis dans **Paramètres** ([SERVER-STATUS](docs/SERVER-STATUS.md#adresses-en-service)).

## Site 0.7.1 — 2026-11-08

### Modifié

- Navigation principale en trois groupes déroulants : **Personnages** (accueil, Objets, Métiers,
  Niveaux, Activité), **Économie** (Opportunités, Marché, Craft, Farm, Audit) et **Gestion**
  (Comptes, Machines, Serveurs, Paramètres). L'en-tête tient sur une ligne à toutes les largeurs ;
  le groupe de la page en cours est en or, avec le nom de la page sur grand écran. Sur téléphone,
  un seul bouton, nommé d'après la page, ouvre les trois groupes. Une liste se ferme au choix
  d'une page, à un clic ailleurs, avec Échap ou quand le focus quitte la navigation.

## Site 0.7.0 — 2026-11-08

### Ajouté

- **Objectifs** par personnage, en tête de sa page : manuels (cochés à la main) ou automatiques,
  cochés seuls à la synchronisation et datés (niveau, métier, réputation, objet possédé, or,
  niveau d'objet, monnaie). Atteint une fois, un objectif le reste. Progression affichée
  (« 212 / 300 »), ordre modifiable. Modèles réutilisables, qui survivent à la réinitialisation
  des personnages et s'appliquent sans doublon. Migration `0007_goals`.
- Page **Objets** : qui possède un objet, et combien, sur tous les personnages (sacs, banque,
  équipement). Recherche par nom, sans tenir compte des accents ni de la casse, ou par
  identifiant.
- **Audit du jour** sur la page Opportunités : sur demande, l'assistant rédige un bilan du marché
  à partir des seuls faits du moteur, avec la même vérification des nombres. Un par marché et par
  jour, conservé avec le calcul dont il vient ; les 8 derniers restent lisibles. Migration
  `0008_economy_audits`.
- Page **Machines** : badge « À mettre à jour » sur un agent plus ancien que celui du site, et
  liste des PC concernés près du téléchargement. Sous chaque ligne du journal, les erreurs et
  avertissements de la synchronisation (dix au plus).
- `GET /api/health` rend la version et le commit en service.

### Modifié

- Le déploiement automatique ne met en service qu'un commit de `main` dont la CI a réussi ; CI en
  cours, absente ou illisible : il attend le passage suivant.
- Une synchronisation avec avertissements est enregistrée `partial`, avec leur nombre.

### Corrigé

- Failles connues de Next.js et de zod : Next.js 16.4.5, React 19.3.1, zod 4.6.7, drizzle-orm
  0.45.4, `@types/node` aligné sur Node 24.
- Les journaux et `sync_errors` ne contiennent plus le texte SQL ni les valeurs d'une requête en
  échec : seuls le type de l'erreur, son code PostgreSQL ou réseau et la contrainte en cause.
- Une date postérieure à l'heure du serveur de plus d'une heure (horloge d'un PC en avance) est
  refusée en 422 `future_timestamp`, au lieu de faire ignorer les envois suivants.

## Agent 0.5.1 — 2026-11-08

### Corrigé

- La surveillance ne s'arrête plus sur une erreur imprévue : le cycle est journalisé, signalé et
  repris au suivant. Avant, toute exception fermait l'agent sans ligne au journal.
- Un jeton illisible (dossier copié d'un autre PC, mot de passe Windows réinitialisé) est signalé
  avec sa cause, sans arrêter la surveillance.
- Le délai de 60 s couvre tout l'échange avec le serveur, corps de la réponse compris. Une réponse
  muette ou coupée devient un échec dit, au lieu de bloquer les envois jusqu'au redémarrage.

## Site 0.6.0 — 2026-11-08

### Ajouté

- La page Opportunités sonde le serveur de l'assistant local (3 s), sans retarder le reste de la
  page. Machine éteinte ou injoignable : la page le dit, masque le formulaire et propose
  « Réessayer ». Claude n'est pas sondé.

### Modifié

- Le projet s'appelle **WoW AltBoard** : titre des pages, en-tête (« AltBoard » seul sur
  téléphone), page de connexion. Dépôt GitHub `wnx82/wow-altboard`. Les noms de l'addon, de
  l'agent `AltBoardSync`, de la base et de la pile Komodo ne changent pas.
- Une question posée pendant une panne reçoit sa cause : serveur injoignable (machine éteinte),
  connexion coupée pendant la réponse, ou délai dépassé. Avant : « L'assistant ne répond pas ».

## Site 0.5.0 — 2026-11-07

### Ajouté

- `WOW_AI_REASONING_EFFORT` (`none`, `minimal`, `low`, `medium` ou `high`) : transmis en
  `reasoning_effort` à l'API compatible OpenAI. Essai réel sur Ollama : avec `none`, `qwen3.5:9b`
  répond en 2 à 4 s ; sans ce réglage, sa réflexion remplit le contexte ou dépasse le délai.

### Corrigé

- Une réponse coupée par le serveur (`finish_reason: "length"`, contexte plein) n'est plus
  signalée « illisible » : le message donne la cause et les deux remèdes.

## Site 0.4.0 — 2026-11-06

### Ajouté

- L'assistant de la page Opportunités peut utiliser **Claude** : `WOW_AI_PROVIDER=anthropic` et
  `WOW_AI_API_KEY`, une clé d'API Anthropic. Il passe par l'API Messages, avec le SDK officiel
  `@anthropic-ai/sdk`. Le modèle par défaut est `claude-opus-5-5` ; `WOW_AI_MODEL` en choisit un
  autre. Si les filtres de sécurité déclinent une question, l'API la repose au modèle de repli
  recommandé. La vérification des nombres de la réponse ne change pas.

### Modifié

- Sans `WOW_AI_PROVIDER`, l'assistant utilise toujours l'API compatible OpenAI (`WOW_AI_URL`,
  `WOW_AI_MODEL`). Un fournisseur inconnu désactive l'assistant.

## Site 0.3.0 — 2026-11-06

### Ajouté

- Économie : import des prix de l'hôtel des ventes (addon **Auctionator**) et des recettes connues
  de chaque personnage (addon **NaowhForever**), envoyés par l'agent 0.5.0. Un même fichier n'est
  importé qu'une fois ; les relevés de plusieurs comptes et PC se fusionnent jour par jour.
- Moteur économique déterministe ([ECONOMY-ENGINE](docs/ECONOMY-ENGINE.md)) :
  - prix : valeur de marché, médianes, variations, volatilité, liquidité, prix anormaux et
    confiance ;
  - rentabilité des crafts : un composant possédé coûte ce qu'il rapporterait, profit au prix
    prudent, commission réglable ;
  - signal de farm ;
  - opportunités classées (crafter, transformer, vendre, garder, acheter, farmer, ne pas crafter),
    chacune avec les valeurs qui la fondent.

  Aucune valeur n'est inventée : sans 3 jours de relevés, la décision est « attendre ».
- Nouvelles pages :
  - **Opportunités** et **Marché** ;
  - fiche d'objet : courbe de prix, quantités en vente, profit passé des recettes ;
  - **Craft** ;
  - **Farm** : sessions mesurées entre deux relevés des sacs, po/h ;
  - **Audit**.

  Les meilleures opportunités s'affichent aussi sur l'accueil.
- **Paramètres** : début de l'historique et commission de l'hôtel des ventes.
- `GET /api/economy/facts` : faits structurés du moteur.
- Assistant facultatif, désactivé par défaut (`WOW_AI_URL`, `WOW_AI_MODEL`, `WOW_AI_API_KEY`). Il
  explique ces faits sans rien calculer ; une réponse qui cite un nombre absent des faits est
  refusée.

### Modifié

- `POST /api/sync` : blocs `auctionator` et `recipes` facultatifs par compte ; taille maximale
  du document portée à 24 Mio.
- Un montant négatif s'affiche avec son signe ; il apparaissait à 0.

### Production

- Migrations `0005_economy` et `0006_farm_open_session`, appliquées au déploiement. Régler
  ensuite **Début de l'historique** au 2026-11-04 dans **Paramètres** : les jours antérieurs
  viennent de la bêta.

## Agent 0.5.0 — 2026-11-06

### Ajouté

- Lit `Auctionator.lua` (prix, que le client sérialise en CBOR) et `NaowhForever.lua` (recettes),
  à côté d'`AltBoard.lua`. Ces deux fichiers sont facultatifs : absents ou illisibles, ils ne
  bloquent jamais la synchronisation.
- `watch` synchronise aussi quand seul l'un de ces deux fichiers change.
- `scan` et `sync` affichent le nombre d'objets relevés par hôtel des ventes et de recettes.

## Site 0.2.1 — 2026-10-30

### Corrigé

- Page **Machines** : le bouton **Télécharger l'agent** passe en haut de la page. Il restait sous
  les cartes des machines, invisible sans faire défiler.

## Site 0.2.0 — 2026-10-29

### Ajouté

- Page **Machines** : l'agent se télécharge depuis le site, en archive ZIP de 6,8 Mo avec ses
  instructions (`LISEZMOI.txt`), ou en exécutable seul de 11,8 Mo, avec sa version et son
  empreinte SHA-256. L'image le publie depuis les sources du dépôt ; session requise (`GET /api/agent/zip`,
  `GET /api/agent`).
- Instructions d'installation : les addons AltBoard et Allemano Ledger vont dans
  `_forever_\Interface\AddOns`.

### Production

- Fin de la bêta : base sauvegardée, puis personnages de la bêta réinitialisés (14 supprimés) ;
  les fichiers de la bêta renvoyés ensuite sont ignorés.
- Serveurs surveillés : portail européen `eu.actual.battle.net:1119` à la place de celui de la bêta,
  libellé « EU », historique de la bêta effacé. Aucune adresse de jeu européenne n'est encore
  vérifiée.

## Agent 0.4.1 — 2026-10-29

### Corrigé

- Le dossier par défaut était le client de la bêta (`…\World of Warcraft\_classic_beta_`) : à la
  sortie officielle, l'agent n'aurait pas lu le nouveau client. Le défaut devient la racine
  `World of Warcraft`, qui lit chaque client installé, et une configuration fixée sur
  `_classic_beta_` passe d'elle-même à la racine qui le contient.

## Agent 0.4.0 — 2026-10-07

### Ajouté

- Saisie du jeton dans la fenêtre : plus besoin de ligne de commande pour installer un PC.

## Agent 0.3.0 — 2026-10-06

### Ajouté

- Fenêtre de l'agent et journal des modifications envoyées, personnage par personnage.

## Agent 0.2.0 — 2026-10-06

### Ajouté

- Synchronisation automatique (`watch`) à chaque écriture du jeu, démarrage à l'ouverture de
  session, icône dans la zone de notification.

## Site 0.1.0 — 2026-10-04 au 2026-10-16

Première mise en ligne le 2026-10-04, puis évolutions publiées sans changement de version.

### Ajouté

- `POST /api/sync` authentifié par jeton, validé, transactionnel et idempotent.
- Tableau de bord : personnages regroupés par compte, fiche personnage, comptes, machines et
  jetons, export Excel.
- Temps de jeu par niveau, sessions et courbe d'expérience (addon Allemano Ledger).
- Pages **Métiers**, **Activité** et **Niveaux**.
- État des serveurs WoW Forever EU (page **Serveurs**, miniatures sur l'accueil), contrôlés toutes
  les cinq minutes.
- Page **Paramètres** : serveurs surveillés réglables, réinitialisation des personnages pour la
  sortie officielle.
- Versions du site et de l'agent en pied de page.

### Exploitation

- Pile Komodo sur Proxmox (2026-10-05), déploiement automatique à chaque push sur `main`,
  sauvegarde quotidienne, surveillance par Prometheus, alerte ntfy des déploiements en échec.

### Sécurité

- Session vérifiée par chaque page du tableau de bord, préchargements compris (2026-10-11).

## Agent 0.1.0 — 2026-10-04

### Ajouté

- Commande `sync` : découverte des comptes, lecture stable de `AltBoard.lua` et
  `AllemanoLedger.lua`, parser SavedVariables, envoi au serveur.
