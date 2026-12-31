# Notifications

Le site peut prévenir un outil extérieur, n8n par exemple, quand quelque chose arrive : un niveau
gagné, un objectif atteint, le serveur de jeu qui répond de nouveau, un PC qui ne synchronise plus,
une alerte de prix franchie, un cooldown de métier disponible, un personnage au repos plein, et chaque lundi un rapport de la semaine écoulée. Il envoie chaque événement en JSON, par une
requête `POST` vers une adresse réglée dans **Paramètres → Notifications**. Le site n'envoie ni
e-mail ni message lui-même : n8n s'en charge (Discord, Telegram, e-mail…).

Code : `web/src/lib/notify/`. Tables : `app_settings` (réglages), `notification_state` et
`price_alerts.notified_at` ([DATABASE](DATABASE.md)). Sécurité : [SECURITY § Notifications](SECURITY.md#notifications-webhook-sortant).

## Réglages

| Réglage | Détail |
|---|---|
| Adresse du webhook | `http` ou `https`, 500 caractères au plus, sans identifiants (`user:pass@`) ni fragment (`#…`). Vide à l'enregistrement : l'adresse en place est gardée. Jamais réaffichée : la page n'en montre que `schéma://hôte/…` |
| Jeton (facultatif) | envoyé en `Authorization: Bearer <jeton>`, 200 caractères au plus. Vide : le jeton en place est gardé ; « Retirer le jeton » l'efface. Jamais réaffiché |
| Événements envoyés | cases à cocher ; toutes cochées par défaut, sauf les quatre des cooldowns de métier (site 0.41.0) et le repos plein (site 0.52.0), à cocher soi-même : une mise à jour du site n'envoie pas d'elle-même ces notifications, parfois nombreuses |
| PC muet au-delà de | 1 à 60 jours sans synchronisation ; 3 par défaut |
| Retirer le webhook | efface l'adresse et le jeton : plus rien n'est envoyé |
| Envoyer un essai | envoie l'événement `test` à l'adresse enregistrée et affiche le statut HTTP reçu ; cinq essais par tranche de cinq minutes |

## Configurer n8n

1. Ajouter un nœud **Webhook** : méthode `POST`, réponse « Immediately ».
2. Pour exiger le jeton : **Authentication → Header Auth**, nom `Authorization`, valeur
   `Bearer <jeton>`, le même jeton que dans **Paramètres**.
3. Copier l'adresse de production du nœud (`…/webhook/…`, pas `…/webhook-test/…`) dans
   **Paramètres → Notifications**, enregistrer, puis **Envoyer un essai**.
4. Aiguiller sur `{{ $json.body.event }}` (nœud **Switch**) ; `{{ $json.body.text }}` est une
   phrase prête à envoyer telle quelle.

Toute réponse `2xx` vaut réception. Une redirection est refusée : elle pourrait emporter le jeton
vers une autre adresse.

## Format

En-têtes : `content-type: application/json`, `user-agent: WoW-AltBoard`, et
`authorization: Bearer …` quand un jeton est enregistré. Corps :

```json
{
  "source": "wow-altboard",
  "event": "level.gained",
  "at": "2026-11-14T12:15:03.120Z",
  "text": "Élodie Brisefer atteint le niveau 26.",
  "data": { "characterId": 1, "character": "Élodie Brisefer", "from": 25, "to": 26 }
}
```

`at` est l'heure de l'envoi ; `data` dépend de l'événement.

| Case | `event` | Quand | `data` |
|---|---|---|---|
| Niveau gagné | `level.gained` | un relevé montre un niveau plus haut que le relevé précédent du même personnage ; un seul événement par personnage et par passage, même pour plusieurs niveaux ou plusieurs relevés | `characterId`, `character`, `from`, `to` |
| Objectif atteint | `goal.reached` | un objectif est daté comme atteint, automatiquement à la synchronisation ou coché à la main ; une fois par atteinte : un objectif à cocher décoché puis recoché est annoncé de nouveau | `goalId`, `goal`, `characterId`, `character`, `achievedAt` |
| Serveur de jeu de nouveau en ligne | `server.online` | le service « jeu » répond (en ligne ou en partie) après au moins deux contrôles hors ligne d'affilée ; les contrôles « inconnu » ne comptent pas | `status` (`online`, `degraded`), `latencyMs`, `checkedAt`, `downSince` |
| PC muet depuis plusieurs jours | `machine.silent` | un PC n'a rien synchronisé depuis le délai réglé ; une fois par silence : il sera de nouveau signalé seulement après une synchronisation puis un nouveau silence | `machineId`, `machine`, `lastSeenAt`, `days` |
| Alerte de prix déclenchée | `price.alert` | le dernier prix d'un objet atteint un seuil posé sur sa fiche ([ECONOMY-ENGINE § Alertes](ECONOMY-ENGINE.md#alertes-de-prix-alertsts)) ; une fois par franchissement : l'alerte se réarme quand le prix repasse de l'autre côté du seuil. Un seuil déjà franchi quand il est posé n'est pas annoncé. Le prix change à chaque relevé reçu (Auctionator, ou scan EZAuctioneer d'un marché relié) | `alertId`, `marketId`, `market`, `itemKey`, `item`, `direction` (`below`, `above`), `thresholdCopper`, `priceCopper`, `day`, `observedAt` (heure du scan, ou `null`), `source` (`auctionator`, `ezauctioneer`), `url` (page de l'objet ; `null` sans `WOW_APP_ORIGIN`) |
| Rapport hebdomadaire | `report.weekly` | le lundi à partir de 9 h (heure de Bruxelles), pour la semaine du lundi au dimanche précédents | `week`, `levels` (`name`, `from`, `to`), `levelsGained`, `goldStart`, `goldEnd`, `goldDelta` (cuivre), `playedSeconds`, `sessions`, `goals` (`character`, `label`) |
| Cooldown suivi disponible | `cooldown.ready` | un cooldown **suivi** (voir plus bas) relevé par Craft Tracker ([CRAFTTRACKER-DATA-MODEL](CRAFTTRACKER-DATA-MODEL.md)) peut être lancé ; une fois par fin de recharge. Un seul événement par passage, qui liste tous les cooldowns devenus disponibles. L'état réel est envoyé : « disponibilité estimée » quand le personnage a joué depuis le dernier fichier, « composants manquants » ; des données obsolètes (fichier de plus de 7 jours) ou un état inconnu ne sont jamais annoncés | `cooldowns` : `characterId`, `character`, `realm`, `account` (libellé masqué de l'écran), `cooldown`, `profession`, `state` (`ready`, `estimated`, `missing`), `stateLabel`, `expiresAt`, `profitCopper` (bénéfice d'une utilisation, `null` sans prix) |
| Rappel avant la fin d'un cooldown suivi | `cooldown.soon` | fin de recharge d'un cooldown suivi dans le délai réglé (une heure par défaut) ; une fois par fin de recharge | `cooldowns`, comme ci-dessus, avec `seconds` (secondes restantes) |
| Cooldown suivi inutilisé depuis plus d'un jour | `cooldown.idle` | cooldown suivi disponible depuis au moins 24 heures sans relance (le « cooldown oublié » des statistiques) ; une fois par fin de recharge | `cooldowns`, avec `seconds` (secondes depuis la fin de recharge) |
| Résumé quotidien des cooldowns | `cooldown.daily` | chaque jour à partir de 8 h (heure de Bruxelles) : cooldowns disponibles et ceux qui le seront dans les 24 heures. Rien de disponible ni d'attendu : rien n'est envoyé | `day`, `available` et `coming` (comme `cooldowns`), `profitCopper` (bénéfice disponible) |
| Repos plein (150 %) d'un personnage | `character.rested` | un personnage du niveau 10 au niveau 59 atteint 150 % de repos ; une fois par repos. Un seul événement par passage, qui liste tous les personnages concernés (voir plus bas) | `restPercent` (150), `characters` : `characterId`, `character`, `level`, `account` (libellé masqué de l'écran), `certain` (`false` : le maximum suppose que le personnage dort dans une auberge) |
| — | `test` | bouton **Envoyer un essai** | `{}` |

Exemple d'alerte : « Alerte de prix : Étoffe de lin à 27 pc, seuil bas 30 pc (PvE · WoW Forever). »

Exemple de rapport : « Semaine du 9 novembre : 2 niveaux gagnés (Élodie Brisefer 24 → 26) ; or :
+2 po 50 pa 0 pc (total 3 po 50 pa 0 pc) ; temps joué : 3 h 50 en 2 sessions ; aucun objectif
atteint. » Le temps joué vient des sessions d'Allemano Ledger : chaque PC ne connaît que les
siennes. Depuis le site 0.41.0, une ligne « cooldowns de métier lancés : 9 (Transmutation 7, Étoffe
lunaire 2) » s'ajoute quand Craft Tracker en a relevé dans la semaine (`data.cooldowns` : `uses`,
`groups` avec `label` et `uses`).

Exemples de cooldowns : « Transmutation disponible pour Élodie Brisefer (composants manquants).
Bénéfice estimé : 22 po 50 pa 0 pc. », « Transmutation disponible pour Zoé D'Ambre dans 42 min. »,
« Cooldowns de métier ce matin : 1 disponible (Transmutation pour Élodie Brisefer, composants
manquants), 1 dans les 24 heures (Transmutation pour Zoé D'Ambre à 19:11). »

Les cooldowns ne sont jamais en temps réel : le jeu n'écrit le fichier de Craft Tracker qu'à la
déconnexion ou au `/reload`. « Disponible » veut dire : la fin de recharge du dernier fichier reçu
est passée. Les personnages masqués ne sont pas annoncés.

## Fonctionnement

- Un passage par minute, le premier 30 s après le démarrage du serveur ; jamais deux à la fois.
  Un événement part donc dans la minute qui suit la synchronisation ou le contrôle qui le montre.
- **Rien du passé n'est annoncé.** Au tout premier passage, les relevés, contrôles et objectifs
  déjà en base sont marqués comme vus, et les PC déjà muets comme signalés. Sans webhook, les
  passages continuent de marquer ce qu'ils voient : enregistrer une adresse ne déclenche pas une
  rafale d'anciens événements.
- Une case décochée n'est pas rattrapée : ce qui arrive pendant ce temps est perdu pour elle.
- **Cooldowns suivis** (site 0.43.0, Paramètres → Cooldowns suivis) : les seuls que `cooldown.soon`,
  `cooldown.ready` et `cooldown.idle` annoncent ; le résumé du matin les couvre tous. Désignés par
  sort (`app_settings.watched_cooldown_spells`), si bien qu'un regroupement de Craft Tracker ou une
  autre langue du client n'y change rien : un personnage en fait partie quand il a lancé ou connaît
  l'un de ces sorts. Par défaut l'étoffe lunaire (18560) et la transmutation d'arcanite (17187), ce qui
  écarte les transmutations d'une heure de WoW Forever. Le rappel part au délai choisi avant la fin
  (`cooldown_notice_minutes`, 15 min à 12 h, une heure par défaut). L'état des cooldowns non suivis
  avance quand même : en suivre un de plus n'annonce rien de son passé. Les mêmes cooldowns sont mis
  en avant sur l'accueil et la page Comptes.
- **Cooldowns de métier.** Le tableau des cooldowns n'est lu que si l'une de leurs quatre cases est
  cochée. Leur état (`notification_state.cooldown_notices` : par personnage et par cooldown, la fin
  de recharge déjà annoncée pour chaque type) est effacé quand aucune ne l'est ; le premier passage
  après l'activation le relève sans rien annoncer. Une relance (nouvelle fin de recharge) réarme les
  trois annonces. `last_cooldown_digest` retient le jour du dernier résumé.
- **Repos plein** (site 0.52.0). L'addon n'écrit le repos qu'à la déconnexion : le site l'estime
  ensuite, minute par minute. Dans une capitale le chiffre est sûr ; ailleurs, l'addon ne dit pas si
  le personnage dort dans une auberge, et le site le suppose (`certain` vaut alors `false` ; depuis le
  site 0.56.0, le texte ne porte plus de réserve). Paramètres → Repos plein coupe l'annonce d'un personnage
  (`app_settings.rest_alert_muted`) ; son état avance quand même, si bien que la rétablir n'annonce
  rien du passé. `notification_state.rested_characters` retient les personnages déjà au maximum :
  relevé sans annonce au premier passage, effacé quand la case est décochée. Un personnage joué en
  sort, et sera annoncé de nouveau à son prochain repos plein. Personnages masqués : jamais annoncés.
- **Pas de nouvel essai.** Un envoi qui échoue (réponse non `2xx`, 10 s sans réponse, adresse
  injoignable) est noté dans le journal du serveur (`notify.failed`) et abandonné.
- Les événements d'un passage partent un par un, dans l'ordre où ils ont été relevés.
- Une seule instance du site est prévue : l'état (`notification_state`) est verrouillé pendant un
  passage, mais deux instances enverraient chacune leurs événements dans la même minute.

## Journal

`notify.sent` et `notify.failed` : type d'événement, statut HTTP, durée et, en cas d'échec, la
raison (`réponse HTTP 500`, `pas de réponse en 10 s`, `webhook injoignable`). Ni l'adresse ni le
jeton. `settings.notify.saved` indique seulement ce qui a changé (`replaced`, `kept`, `removed`),
`settings.notify.removed` le retrait du webhook.
