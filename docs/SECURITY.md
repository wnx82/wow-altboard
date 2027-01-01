# Sécurité et confidentialité

## Ce qui n'est jamais collecté

L'agent ne lit, par compte, que les fichiers de quatre addons sous `SavedVariables` :
`AltBoard.lua` et, s'ils existent, `AllemanoLedger.lua` (temps de jeu, sessions, finances par jour),
`Auctionator.lua` (prix) et `NaowhForever.lua` (recettes). Depuis 0.7.0, il lit aussi, par client,
`Cache\ADB\<langue>\DBCache.bin`, dont il ne garde que les noms d'objets, et la seule ligne
`textLocale` de `WTF\Config.wtf`. Tout en lecture seule.
Il ne lit ni identifiants Battle.net, ni mot de passe, ni jeton de session du jeu, et n'envoie
aucun chemin de fichier.

| Donnée | Traitement |
|---|---|
| Nom du dossier de compte (`WTF\Account\<COMPTE>`, « 123456789#1 ») | transmis depuis l'agent 0.6.0, avec son empreinte SHA-256 et un libellé masqué (`12…#1`) : le serveur vérifie que le nom correspond à l'empreinte, le garde dans `wow_accounts.folder_name` et l'affiche sur la page Comptes. Absent des journaux et fichiers locaux de l'agent, et des textes envoyés au serveur d'IA |
| Nom d'hôte du PC | transmis, informatif |
| Noms de personnage, guildes, or, équipement, temps de jeu, sessions | transmis : c'est l'objet du tableau de bord |

Le nom du dossier est l'identifiant Battle.net suivi du numéro de licence WoW. Ce n'est pas un
secret de connexion, mais il identifie le joueur : depuis le 2026-11-08, à la demande du
propriétaire, il est en base et visible de toute personne connectée au tableau de bord. Les agents
antérieurs à 0.6.0 n'envoient que l'empreinte et le libellé masqué ; la page Comptes affiche alors
« masquée ». L'empreinte reste la clé du compte : stable entre PC, elle ne dépend pas de la version
de l'agent.

## Agent → API

| Mesure | Détail |
|---|---|
| Transport | HTTPS obligatoire ; l'agent refuse HTTP hors `localhost` |
| Authentification | jeton `wab_` + 256 bits aléatoires, en-tête `Authorization: Bearer` |
| Stockage serveur | SHA-256 du jeton uniquement ; le jeton en clair n'est affiché qu'à sa création |
| Stockage agent | chiffré par DPAPI pour l'utilisateur Windows courant ; jamais dans `config.json` ni dans les journaux |
| Liaison | un jeton appartient à la première machine (`machine_uuid`) qui l'utilise ; refusé ailleurs (403) |
| Révocation | immédiate, depuis la page Machines |
| Limitation de débit | 60 requêtes / 5 min par client ; 10 échecs d'authentification / 15 min |
| Taille | corps limité à 8 Mio, que `Content-Length` soit présent, absent ou faux |
| Validation | schéma Zod strict : champs inconnus, types, bornes, longueurs, octet nul |
| Version | `schemaVersion` inconnu refusé |
| Réponses et journaux | jamais de valeur reçue, jamais de jeton, jamais de détail technique. Une erreur n'est journalisée (journal, `sync_errors`) que par son type et son code PostgreSQL ou réseau (`web/src/lib/errors.ts`) : le message d'une requête Drizzle porte le SQL et ses paramètres, celui de PostgreSQL peut citer une valeur reçue. Une erreur non attrapée, que Next écrit lui-même, passe par un filtre qui masque les paramètres d'une requête Drizzle dans son message, sa pile et `params` (`web/src/lib/log-redaction.ts`, site 0.27.0) |
| Horloge | un horodatage de personnage plus d'une heure après l'heure du serveur fait refuser le document (`future_timestamp`) : sinon tous les envois suivants de ce personnage seraient ignorés comme plus anciens, jusqu'à cette date |
| Mise à jour automatique (agent 0.9.0, site 0.29.0) | l'agent ne télécharge un exécutable que du site auquel il synchronise (`GET /api/sync/agent`, même jeton, HTTPS), et ne l'installe que si son SHA-256 est celui que ce site annonce dans une réponse authentifiée de `/api/sync`, puis si `selfcheck` démarre et dit la version attendue. La route ne répond qu'à un jeton actif : 12 téléchargements / 15 min, échecs d'authentification partagés avec `/api/sync`. Le site est donc la source de confiance du code exécuté sur les PC : voir [Limites assumées](#limites-assumées) |

Les données d'un fichier `AltBoard.lua` sont traitées comme **non fiables** de bout en bout : le
fichier n'est jamais exécuté, le parser borne sa profondeur et sa taille, l'agent écarte les valeurs
hors limites, le serveur revalide tout.

## Tableau de bord

| Mesure | Détail |
|---|---|
| Accès | toutes les pages exigent une session ; seuls `/login`, `/api/auth/access` (jeton signé de Cloudflare Access), `/api/sync`, `/api/sync/agent` (jeton d'agent) et `/api/health` répondent sans, ainsi que le manifeste du site installable (`/app.webmanifest`), ses icônes (`/icons/*`, `/apple-icon.png`) et son service worker (`/sw.js`, qui ne met rien en cache), fichiers fixes sans donnée. L'agent (`/api/agent`, `/api/agent/zip`) n'est servi qu'avec une session |
| Double vérification | `src/proxy.ts` (présence du cookie) puis chaque page, action et route (session lue en base) ; le layout ne protège pas ses pages, un test refuse une page sans contrôle |
| Mot de passe | scrypt (N=32768, r=8, p=1), sel aléatoire, comparaison à temps constant, 12 caractères minimum |
| Session | identifiant aléatoire de 256 bits ; seule son empreinte est en base ; 30 jours ; supprimée à la déconnexion |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Secure` et préfixe `__Host-` en HTTPS (aucun `Domain`) |
| Connexion par Cloudflare Access (site 0.51.0) | sans saisie : Access a déjà vérifié l'adresse e-mail et joint un jeton signé à chaque requête (`Cf-Access-Jwt-Assertion`). `/login` renvoie à `GET /api/auth/access`, qui vérifie la signature (RS256, clés publiques de l'équipe, lues par HTTPS), l'émetteur, l'application (`aud`) et l'expiration, puis ouvre la session du compte **actif de même adresse** ; aucun compte n'est créé. L'en-tête en clair `Cf-Access-Authenticated-User-Email` n'est jamais lu : un poste du réseau local pourrait l'écrire. 30 essais / 15 min par client. Refusée ou indisponible, le formulaire à mot de passe reste affiché ; après une déconnexion aussi, avec un bouton pour revenir. Sans `WOW_ACCESS_TEAM_DOMAIN` et `WOW_ACCESS_AUD`, elle n'existe pas |
| Connexion par mot de passe | 5 tentatives / 15 min par client et par adresse ; message identique quel que soit le motif ; un hachage est calculé même pour un compte inexistant, pour que la durée de réponse ne le révèle pas |
| Redirection après connexion | chemin interne uniquement (pas de redirection ouverte), sans barre inverse ni caractère de contrôle |
| Réinitialisation des personnages | suppression définitive (**Paramètres**) : le mot de passe est redemandé, une session seule ne suffit pas ; 5 tentatives / 15 min par compte ; journalisée sans donnée de personnage (`settings.characters.reset`) |
| Suppression d'un compte | suppression définitive (**Comptes**) : confirmation en deux temps et mot de passe redemandé ; 5 tentatives / 15 min, compteur distinct ; journalisée avec le seul identifiant interne et les nombres supprimés (`account.deleted`), sans référence de compte |
| CSRF | les actions serveur de Next.js vérifient l'origine ; cookie `SameSite=Lax` ; aucune mutation par `GET`, hors l'ouverture de sa propre session par `/api/auth/access` |
| XSS | échappement de React ; aucune insertion de HTML brut ; CSP à nonce |
| Injection SQL | requêtes paramétrées (Drizzle) ; identifiants d'URL validés avant usage |
| Indexation | `X-Robots-Tag: noindex, nofollow`, `robots.txt` |

### En-têtes

`Content-Security-Policy` (à nonce, par requête) :

```text
default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'nonce-…';
style-src-attr 'unsafe-hashes' 'sha256-aqNNdDLnnrDOnTNdkJpYlAxKVJtLt9CtFLklmInuUAE='; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self';
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

Les pages n'utilisent aucun style en ligne : couleurs de classe et de qualité passent par des
attributs `data-*`, les jauges par l'élément `<progress>`, les graphiques par des attributs SVG.
Seul attribut `style` admis, par son empreinte : `display:none`, que React pose sur les morceaux
d'une grande page envoyés en différé dans un contexte SVG (`<svg aria-hidden="true"
style="display:none">`, vu sur **Marché**, site 0.27.0). Aucun autre attribut ni bloc de style n'est
admis.

Icônes de classe et de métier : elles viennent du CDN de Blizzard (`render.worldofwarcraft.com`),
mais c'est **le serveur** qui les récupère, par l'optimiseur d'images de Next.js (`/_next/image`).
Le navigateur ne contacte que ce site : la CSP reste à `img-src 'self'` et Blizzard ne voit ni
l'adresse ni la navigation des visiteurs. L'optimiseur n'accepte que deux chemins, sur deux hôtes de
Blizzard (`remotePatterns` : `render.worldofwarcraft.com/eu/icons/56/**` pour les icônes,
`bnetcmsus-a.akamaihd.net/cms/**` pour les illustrations de WoW Forever des bandeaux, voir
`src/lib/wow/art.ts`) : il ne peut pas servir de relais vers une autre adresse. Les images ne sont
pas copiées dans le dépôt ; le cache est en mémoire (`tmpfs`), plafonné à 64 Mo
(`maximumDiskCacheSize`) et perdu au redémarrage.

Aussi : `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
`Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`,
`Strict-Transport-Security`, `Cache-Control: private, no-store, no-transform` sur les pages
(`no-transform` : Cloudflare ne réécrit pas le HTML, voir `src/proxy.ts`). Pas de CORS : l'API
n'est pas appelée depuis un navigateur tiers.

## Import des noms des objets

Le serveur télécharge la table des objets du jeu chez wago.tools une minute après son démarrage,
puis chaque jour quand une nouvelle version du jeu est publiée ; **Paramètres → Noms des objets**
force un import ([ECONOMY-ENGINE](ECONOMY-ENGINE.md#noms-des-objets-item-namests)).

| Mesure | Détail |
|---|---|
| Adresses | fixes, dans le code : `https://wago.tools/api/builds/wowf/latest` et `https://wago.tools/api/builds/wow_classic_era/latest`, puis le CSV de chaque version lue. La version doit avoir la forme `1.60.1.70862` ; aucune adresse ne vient d'une saisie. Redirections refusées |
| Taille et durée | lecture arrêtée au-delà de 40 Mo par fichier ; 60 s au plus pour une version, 5 min pour un fichier ; un seul import à la fois par processus |
| Contenu | trois colonnes lues (identifiant, nom, qualité) ; nom de 200 caractères au plus, caractères de contrôle retirés ; écrit en une transaction, tout ou rien. Affiché comme du texte par React, jamais comme du HTML |
| Accès et débit | import automatique sans entrée extérieure ; le bouton exige une session, 3 imports par quart d'heure et par utilisateur, et rend la main après 45 s |

## Bulles des objets (Wowhead)

La bulle d'un objet montre ses caractéristiques telles que Wowhead les publie pour WoW Forever. Le
serveur les lit à la première demande puis les garde en base (`item_tooltips`).

| Mesure | Détail |
|---|---|
| Adresse | fixe, dans le code : `https://nether.wowhead.com/tooltip/item/<n°>?dataEnv=16&locale=2`, plus `&rand=<n°>` pour un suffixe aléatoire. Les deux nombres sont lus par une expression régulière ; aucune autre partie ne vient d'une saisie. Redirections refusées |
| Données envoyées | le numéro de l'objet (et de son suffixe), rien d'autre : ni cookie, ni nom de personnage, ni compte. User-Agent générique `wow-altboard` |
| Taille, durée, débit | réponse de 256 Ko au plus, 8 s au plus ; trois lectures simultanées au plus ; une même bulle lue une fois même demandée deux fois ; après un échec, pas de nouvel essai pour cet objet avant 5 min ; relue après 30 jours (3 pour un objet inconnu). La route exige une session et compte 600 demandes par minute et par utilisateur |
| Contenu | le HTML de Wowhead est lu en lignes de texte et de couleurs connues (`lib/wow/wowhead-tooltip.ts`) : balises, liens, styles et scripts sont abandonnés ; 80 lignes et 600 caractères par morceau au plus. React l'affiche comme du texte, jamais comme du HTML |
| Navigateur | n'appelle jamais Wowhead : la CSP reste à `connect-src 'self'`. Le lien « Fiche Wowhead » d'une bulle épinglée ouvre un nouvel onglet (`noopener noreferrer`) |

## Guides et listes BiS (Wowhead, wowtbc.gg)

L'onglet BiS niveau 60 d'un personnage (`/characters/[id]/bis`) compare l'équipement au guide « Best in Slot » que Wowhead
publie pour la spécialisation (WoW Forever), et au butin du repaire d'Onyxia. Le serveur lit la
page du guide puis la garde en base (`wowhead_guides`) ; il lit de même les listes BiS et pré-BiS de
wowtbc.gg (site 0.53.0), avec les mêmes limites. Depuis le site 0.55.0, une page jamais lue l'est dès
que sa vue s'affiche dans un navigateur connecté, par la même action que les boutons : au plus une
première lecture par page (57 en tout : 30 listes, 26 guides et celui d'Onyxia). Une page déjà gardée n'est relue
que sur demande ; seule exception, des listes gardées avant le site 0.57.0, sans niveau d'objet, sont
relues une fois à l'ouverture de l'onglet.

Choisir un objet ou un enchantement du BiS (site 0.57.0) exige une session et n'appelle aucun autre site :
la spécialisation doit être de la classe du personnage, l'objet figurer à cet emplacement dans la liste
gardée, et l'enchantement dans le catalogue du code.

| Mesure | Détail |
|---|---|
| Adresses | fixes, dans le code : `https://www.wowhead.com/forever/guide/classes/<classe>/<spé>/bis-gear` pour les 26 spécialisations de `lib/wow/bis/specs.ts`, et `https://www.wowhead.com/forever/guide/raids/onyxias-lair-overview`. La spécialisation envoyée par le formulaire doit être l'une de la liste et de la classe du personnage ; aucune autre partie de l'adresse ne vient d'une saisie. Redirections refusées (un guide absent renvoie vers une autre version du jeu). Listes : `https://wowtbc.gg/page-data/warcraftforever/bis-list/<spé>/page-data.json`, une adresse fixe par spécialisation (30) |
| Données envoyées | aucune : ni cookie, ni nom de personnage, ni compte. User-Agent générique `wow-altboard` |
| Taille, durée, débit | page de 4 Mo au plus, 15 s au plus ; deux lectures simultanées au plus ; une même page lue une fois même demandée deux fois ; relue au-delà de 24 h quand le BiS est demandé, ou sur « Actualiser » au-delà de 2 min. L'action exige une session et compte 20 demandes par 10 minutes et par utilisateur |
| Contenu | seuls sont gardés : les identifiants d'objets, les rangs et les sources des tables, réduits à du texte (balises abandonnées, 240 caractères au plus), et les noms, qualités et icônes que la page cite (`lib/wow/bis/guide.ts`). Rien n'est exécuté : le texte du guide est lu comme une chaîne JSON, les noms comme du JSON. React affiche tout comme du texte, jamais comme du HTML. Les listes sont du JSON vérifié champ par champ (`lib/wow/bis/lists.ts`) : seuls les objets et enchantements qu'elles citent sont gardés, noms et sources de 200 caractères au plus |
| Enchantements | catalogue figé dans le code (`lib/wow/bis/enchants-data.ts`), généré par `tools/make-bis-sources.mjs` : aucune lecture en service |
| Portraits des boss | identifiants fixés dans le code (`lib/wow/bis/sources-data.ts`), jamais tirés d'une réponse lue en service. L'optimiseur d'images de Next.js les lit dans trois dossiers permis (`next.config.ts`) : `render.worldofwarcraft.com/eu/npcs/zoom/`, `wow.zamimg.com/uploads/screenshots/small/` et `wow.zamimg.com/modelviewer/classicplus/webthumbs/npc/` |
| Navigateur | n'appelle jamais Wowhead ni wowtbc.gg : la CSP reste à `img-src 'self'`, et les liens « ↗ » vers les guides, les listes et les sources ouvrent un nouvel onglet (`noopener noreferrer`) |

Les vues « BiS de mes objets » et « Résistance au feu » lisent les caractéristiques des objets
possédés dans leurs bulles Wowhead (section précédente, mêmes adresses, mêmes limites et même table
`item_tooltips`). Choisir une spécialisation en lit pendant 8 s au plus ; le bouton « Lire les
caractéristiques » pendant 20 s au plus, les plus hauts niveaux d'objet d'abord, trois à la fois. Cette
seconde lecture part seule à la première ouverture de ces vues, tant qu'aucune bulle n'est gardée.
Seuls les objets que les personnages possèdent et que la classe peut porter sont demandés ; une
bulle déjà gardée (ou que Wowhead n'a pas) n'est pas redemandée. Cette action exige une session et
compte 20 demandes par 10 minutes et par utilisateur. Le rendu de la page ne lit que ce que la base
garde : il n'appelle ni Wowhead ni wowtbc.gg.

## Sondes vers les serveurs de jeu

La page **Serveurs** fait ouvrir au serveur web des connexions TCP sortantes
([SERVER-STATUS](SERVER-STATUS.md)).

| Mesure | Détail |
|---|---|
| Cibles | celles de l'environnement du serveur (`WOW_STATUS_*_TARGETS`), choisies par l'exploitant, ou celles qu'un utilisateur connecté enregistre dans **Paramètres** ; validées, huit au plus par service |
| Cibles saisies sur le site | **publiques seulement**. Une adresse IP de boucle locale, privée, de lien local, partagée par l'opérateur ou réservée est refusée à la saisie, y compris écrite en IPv6. Un nom d'hôte est résolu par la sonde elle-même, qui refuse de se connecter si une seule des adresses obtenues n'est pas publique (`EBLOCKED`) : la règle porte sur l'adresse jointe, pas sur le texte saisi. Sans elle, la sonde dirait à qui tient une session quels ports sont ouverts sur le réseau interne du serveur |
| Aucune cible jointe à une demande | l'action du bouton **Actualiser** ne reçoit aucun paramètre ; aucune route n'accepte d'adresse à sonder sur-le-champ |
| Accès | pages et actions exigent une session, comme le reste du tableau de bord |
| Débit | un tour à la fois ; deux demandes manuelles à moins de 10 s ne valent qu'un contrôle ; afficher la page ne sonde rien |
| Contenu | aucun octet n'est envoyé aux serveurs sondés : la connexion est refermée dès qu'elle est acceptée |
| Journal et base | code d'erreur seulement (`ECONNREFUSED`), jamais le message, qui contient l'adresse |
| Navigateur | n'ouvre aucune connexion vers les serveurs de jeu : la CSP reste à `connect-src 'self'` |

## Lecture par jeton (Claude, n8n)

`GET /api/read/professions` (site 0.41.0, [API](API.md#get-apireadprofessions)).

| Mesure | Détail |
|---|---|
| Authentification | jeton `wabr_` + 256 bits aléatoires, en-tête `Authorization: Bearer`, ou session du tableau de bord |
| Séparation | table (`read_tokens`) et préfixe distincts des jetons d'agent : un jeton d'agent ne lit rien, un jeton de lecture ne synchronise rien |
| Stockage | SHA-256 du jeton uniquement ; le jeton en clair n'est affiché qu'à sa création ; dernier usage daté |
| Droits | lecture seule d'un document : aucune écriture en base hors `last_used_at`, aucun paramètre libre hors `market` (entier validé) |
| Révocation | immédiate, depuis **Paramètres → Accès en lecture** ; création et révocation demandent la session et sont journalisées (`read_token.created`, `read_token.revoked`, identifiant seul) |
| Limitation de débit | 30 lectures / min par jeton ou par session ; 20 jetons refusés / 15 min par client |
| Données | celles de la page Production : personnages, comptes sous leur libellé masqué, cooldowns, stocks utiles, prix. Ni empreinte de compte, ni jeton, ni adresse e-mail |
| Journal | `read.professions` (identifiant du jeton ou de l'utilisateur, nombre de cooldowns), `read.auth.failed` ; jamais le jeton |
| Exposition | derrière Cloudflare Access en production : aucune exception n'est créée par le site |

## Notifications (webhook sortant)

Le serveur envoie des événements en `POST` à une adresse réglée dans **Paramètres**
([NOTIFICATIONS](NOTIFICATIONS.md)).

| Mesure | Détail |
|---|---|
| Adresse | saisie par un utilisateur connecté : `http` ou `https` seulement, 500 caractères au plus, sans identifiants (`user:pass@`) ni fragment. Jamais réaffichée : la page n'en montre que `schéma://hôte/…`, un champ vide garde la valeur en place |
| Adresses privées admises | contrairement aux sondes des serveurs de jeu, une adresse du réseau local est acceptée : n8n y tourne. Le serveur ne fait que poster ; il ne renvoie au navigateur que le statut HTTP de l'essai, jamais le corps de la réponse, qui est abandonné sans être lu |
| Jeton | facultatif, envoyé en `Authorization: Bearer`. Stocké **en clair** dans `app_settings` (il doit être renvoyé tel quel) ; jamais réaffiché, jamais journalisé, jamais dans l'export Excel |
| Redirections | refusées : une redirection emporterait le jeton vers une autre adresse |
| Données envoyées | noms des personnages et des PC, niveaux, objectifs, or, temps joué, état du serveur de jeu, cooldowns de métier (personnage, royaume, libellé masqué du compte, état, bénéfice). Ni compte Battle.net, ni jeton d'agent, ni adresse e-mail |
| Débit et durée | un passage par minute, envois un par un, 10 s au plus chacun, sans nouvel essai ; bouton **Envoyer un essai** : 5 essais par tranche de 5 min et par utilisateur ; l'action ne reçoit aucune adresse, elle n'utilise que celle enregistrée |
| Journal | type d'événement, statut HTTP, durée, raison d'un échec ; ni l'adresse ni le jeton. Un changement de réglage n'est noté que par ce qui a changé (`replaced`, `kept`, `removed`) |
| Navigateur | n'appelle jamais le webhook : la CSP reste à `connect-src 'self'` |

## Base de données

- Base et rôle dédiés ; le rôle n'a accès à aucune base d'un autre projet (vérifié en production).
- Le code refuse toute connexion vers une base étrangère au projet (`web/src/db/env.ts`).
- Les tests ne tournent que sur `wow_altboard*_test`.

## Secrets

| Secret | Où |
|---|---|
| Chaînes de connexion | `deploy/.env` sur le serveur, `web/.env.local` en développement — jamais versionnés |
| Jeton d'agent | `token.dat` (DPAPI) sur le PC ; empreinte en base |
| Mot de passe du tableau de bord | hash scrypt en base |
| Jeton du webhook des notifications | en clair en base (`app_settings`), saisi dans **Paramètres** ; jamais réaffiché ni journalisé |

Le dépôt ne contient que des identifiants de développement locaux (`dev-only-password`, base Docker
liée à `127.0.0.1`) et des fixtures anonymisées. Le source de l'addon, sous droits réservés, n'est
pas versionné.

## Conteneur

Utilisateur non privilégié, système de fichiers en lecture seule, toutes capacités retirées,
`no-new-privileges`. Le port n'est publié que sur l'adresse du réseau local de l'hôte : le tunnel
Cloudflare, dans un autre conteneur LXC, est le seul chemin depuis Internet. Connexions sortantes
hors base : le CDN d'icônes de Blizzard, wago.tools pour la table des noms des objets (chaque jour),
Wowhead pour les bulles des objets (à la demande, gardées en base), les clés publiques de Cloudflare
Access (à la connexion) et, si des adresses sont
configurées, les sondes vers les serveurs de jeu et le webhook des notifications.

## Limites assumées

| Limite | Conséquence | Évolution |
|---|---|---|
| Limitation de débit en mémoire | remise à zéro au redémarrage ; non partagée entre instances | Redis partagé si l'application passe à plusieurs instances |
| Un seul niveau d'accès | tout compte du tableau de bord voit tout et gère les jetons | rôles, si d'autres personnes y accèdent |
| Pas de second facteur dans l'application | depuis le site 0.51.0, Cloudflare Access est la seule barrière d'un visiteur dont l'adresse a un compte ici : qui ouvre la boîte e-mail (ou la session Access) entre sans mot de passe. Les suppressions définitives le redemandent toujours ; `/api/sync`, exclu d'Access, n'est protégé que par le jeton d'agent | second facteur exigé dans la politique d'Access ; TOTP si Access est retiré |
| Identité du client derrière le proxy | `cf-connecting-ip`, posé par Cloudflare ; le port de l'origine restant joignable du réseau local, un poste de ce réseau peut falsifier l'en-tête | fermer l'origine au réseau local (cloudflared dans la pile) |
| Application Access commune à tout le domaine | « HomeTunnelGuard » couvre `*.ekreativ.be` : le jeton reçu par un autre service du domaine porte la même `aud` et ouvrirait ce site jusqu'à son expiration, si ce service le rejouait | application Access propre à `wow.ekreativ.be`, et son étiquette dans `WOW_ACCESS_AUD` |
| Un seul rôle de base | le rôle applicatif administre l'instance PostgreSQL de la pile, dédiée à l'application | séparer migration et application si le besoin apparaît |
| Agent non signé, confiance dans le site | l'empreinte vient du même site que l'exécutable : qui contrôle l'image du site, ou la branche `main` qui la construit, fait exécuter son code par les agents dont la mise à jour automatique est active. Le jeton seul ne suffit pas : il ne change ni l'exécutable servi ni son empreinte | signature de l'exécutable (Authenticode, ou clé publique embarquée dans l'agent) si d'autres personnes contribuent au dépôt ; `config set autoUpdate off` sur un PC qui ne doit pas suivre |
