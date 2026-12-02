using System.Text.Json.Serialization;

namespace AltBoardSync.Core.Sync;

// Document envoyé à POST /api/sync. Toute évolution incompatible incrémente SchemaVersion.
// Les horodatages issus d'AltBoard restent des secondes Unix, telles qu'écrites par l'addon.

public sealed record SyncPayload(
    int SchemaVersion,
    string AgentVersion,
    DateTimeOffset GeneratedAt,
    MachinePayload Machine,
    IReadOnlyList<AccountPayload> Accounts)
{
    public const int CurrentSchemaVersion = 1;

    /// <summary>
    /// Noms des objets lus dans le cache local du jeu, un ensemble par client ; absents quand le cache
    /// n'a pas changé depuis le dernier envoi accepté (voir <see cref="Economy.ItemNameCache"/>).
    /// </summary>
    public IReadOnlyList<ItemNamesPayload>? ItemNames { get; init; }

    /// <summary>
    /// Flux de prix livré avec NaowhForever, un par client (agent 0.12.0) : seulement la région des
    /// scans du joueur, et absent quand le fichier n'a pas changé depuis le dernier envoi accepté.
    /// </summary>
    public IReadOnlyList<NaowhFeedPayload>? NaowhFeeds { get; init; }
}

public sealed record MachinePayload(Guid Uuid, string Hostname, string? DisplayName);

public sealed record AccountPayload(
    string AccountKey,
    string FolderHint,
    string Flavor,
    int? AddonSchema,
    string? AddonVersion,
    SourceFilePayload File,
    IReadOnlyList<CharacterPayload> Characters,
    IReadOnlyList<ItemPayload> Items,
    IReadOnlyList<string> Warnings)
{
    /// <summary>Nom complet du dossier du compte (« 123456789#1 ») ; absent s'il ne peut pas être vérifié par le serveur.</summary>
    public string? FolderName { get; init; }

    /// <summary>Base de prix de l'addon Auctionator du même compte ; absente si l'addon n'est pas installé.</summary>
    public AuctionatorPayload? Auctionator { get; init; }

    /// <summary>Recettes apprises relevées par l'addon NaowhForever du même compte ; absentes si l'addon n'en a relevé aucune.</summary>
    public RecipesPayload? Recipes { get; init; }

    /// <summary>Courrier, enchères en cours et banques de guilde relevés par l'addon Baganator du même compte ; absents sans l'addon.</summary>
    public BaganatorPayload? Baganator { get; init; }

    /// <summary>
    /// Relevés de chaque scan complet de l'hôtel des ventes par l'addon EZAuctioneer du même compte
    /// (agent 0.10.0), portefeuilles de revente et bonnes affaires (agent 0.11.0) ; absents sans
    /// aucun des trois.
    /// </summary>
    public EzAuctioneerPayload? EzAuctioneer { get; init; }

    /// <summary>
    /// Prix de l'hôtel des ventes relevés par NaowhForever (Auction Prices, The Market) du même compte
    /// (agent 0.12.0) : dernier scan et historique journalier de chaque maison ; absents sans maison relevée.
    /// </summary>
    public NaowhMarketPayload? NaowhMarket { get; init; }

    /// <summary>
    /// Cooldowns de métier relevés par l'addon Craft Tracker du même compte (agent 0.13.0) ; absents
    /// sans l'addon ou quand son fichier est illisible.
    /// </summary>
    public CraftTrackerPayload? CraftTracker { get; init; }

    /// <summary>
    /// Dernières erreurs Lua de l'addon AltBoard (<c>AltBoardDB.errors</c>, agent 0.11.0). Liste vide
    /// quand l'addon n'en garde aucune, pour effacer celles déjà reçues ; absente quand le fichier
    /// n'a pas de liste d'erreurs.
    /// </summary>
    public IReadOnlyList<AddonErrorPayload>? AddonErrors { get; init; }

    /// <summary>
    /// Informations sans gravité (site 0.29.0 et suivants) : gardées avec la synchronisation sans la
    /// rendre partielle, contrairement à <see cref="Warnings"/>. Absentes quand il n'y en a pas.
    /// </summary>
    public IReadOnlyList<string>? Notices { get; init; }
}

/// <summary>
/// Syndicator.lua, les données de Baganator. Characters : chaque personnage d'AltBoard que Baganator
/// connaît, listes vides comprises (un courrier relevé puis retiré doit disparaître).
/// </summary>
public sealed record BaganatorPayload(SourceFilePayload File, IReadOnlyList<CharacterHoldingsPayload> Characters, IReadOnlyList<GuildBankPayload> Guilds);

public sealed record CharacterHoldingsPayload(string Guid, IReadOnlyList<HoldingPayload> Mail, IReadOnlyList<HoldingPayload> Auctions);

/// <summary>Un objet du courrier ou mis aux enchères : quantité totale et échéance la plus proche (secondes Unix).</summary>
public sealed record HoldingPayload(string Key, int Count, long? ExpiresAt);

/// <summary>Banque de guilde, telle que relevée à sa dernière ouverture. Royaume : celui que donne le jeu pour la guilde.</summary>
public sealed record GuildBankPayload(string Name, string Realm, long? MoneyCopper, IReadOnlyList<GuildBankTabPayload> Tabs);

public sealed record GuildBankTabPayload(int Index, string? Name, IReadOnlyList<ItemCountPayload> Items);

public sealed record SourceFilePayload(string Hash, DateTimeOffset ModifiedAt, long Size);

/// <summary>Auctionator.lua : un relevé de prix par hôtel des ventes, et les prix marchands en cache.</summary>
public sealed record AuctionatorPayload(SourceFilePayload File, int DbVersion, IReadOnlyList<MarketPayload> Markets, IReadOnlyList<VendorPricePayload> VendorPrices);

/// <summary>
/// Un hôtel des ventes, sous la clé qu'Auctionator lui donne (sur WoW Forever : la règle du royaume,
/// « PvE »). ContentHash ne change que si les relevés changent.
/// </summary>
public sealed record MarketPayload(string Key, string ContentHash, IReadOnlyList<MarketItemPayload> Items);

/// <summary>
/// Un objet. LastMin : dernier prix minimum vu, à l'unité, en pièces de cuivre. Days : un tableau
/// <c>[jour, plus bas, plus haut, quantité]</c> par jour Auctionator (0 = 2020-01-01), plus bas et
/// plus haut étant ceux des prix minimums relevés ce jour-là ; quantité absente (null) si non relevée.
/// </summary>
public sealed record MarketItemPayload(string Key, long? LastMin, IReadOnlyList<long?[]> Days);

/// <summary>Prix d'achat chez un marchand, à l'unité, en pièces de cuivre (pas toujours entier).</summary>
public sealed record VendorPricePayload(string Key, double Price);

/// <summary>
/// EZAuctioneer.lua : les relevés des derniers scans complets, par marché (liste vide quand seuls
/// des portefeuilles ou des bonnes affaires sont transmis). Portfolios : toujours présent depuis 0.11.0,
/// vide quand aucun portefeuille n'a de contenu ; Deals : absent sans contenu.
/// </summary>
public sealed record EzAuctioneerPayload(SourceFilePayload File, int Schema, IReadOnlyList<ScanMarketPayload> Markets)
{
    /// <summary>Journal de revente de chaque personnage (agent 0.11.0), trié par clé.</summary>
    public IReadOnlyList<PortfolioPayload>? Portfolios { get; init; }

    /// <summary>Classement des bonnes affaires du dernier scan de chaque marché (agent 0.11.0), trié par marché.</summary>
    public IReadOnlyList<MarketDealsPayload>? Deals { get; init; }
}

/// <summary>
/// Portefeuille d'un personnage, sous la clé qu'EZAuctioneer lui donne : <c>région:royaume:personnage</c>
/// (royaume vide s'il était inconnu). Ni nom ni lien d'objet : les clés d'objet suffisent.
/// </summary>
public sealed record PortfolioPayload(
    string Key,
    PortfolioStatsPayload Stats,
    IReadOnlyList<PortfolioPositionPayload> Positions,
    IReadOnlyList<PortfolioAuctionPayload> Auctions,
    IReadOnlyList<PortfolioLogEntryPayload> Log);

/// <summary>
/// Bilan réalisé, en pièces de cuivre : gain net des ventes (dépôts perdus déduits), commissions
/// payées, dépôts perdus ; et nombre de ventes, d'annonces expirées ou annulées, d'annonces à l'issue inconnue.
/// </summary>
public sealed record PortfolioStatsPayload(long Realized, long Sales, long Cuts, long Expired, long DepositsLost, long Unknown);

/// <summary>Stock d'un objet : unités détenues (en vente comprises), leur coût d'achat total, unités en vente suivies, date d'ouverture.</summary>
public sealed record PortfolioPositionPayload(string Key, long Qty, long Cost, long Listed, long? OpenedAt);

/// <summary>
/// Annonce suivie, sous son identifiant d'enchère : unités encore en vente, prix unitaire, part du
/// dépôt encore engagée, commission (fraction de 0 à 1), marché et date de mise en vente.
/// </summary>
public sealed record PortfolioAuctionPayload(long Id, string Key, long Qty, long Unit, long? Deposit, double? Cut, string? Market, long? PostedAt);

/// <summary>
/// Une opération du journal : achat (<c>buy</c>), mise en vente (<c>post</c>), vente (<c>sale</c>),
/// vente annoncée sans quantité (<c>pending</c>), expiration, annulation, issue inconnue, retrait.
/// Amount : prix total payé ou encaissé ; Gain : gain net d'une vente ; Source : origine d'un achat.
/// </summary>
public sealed record PortfolioLogEntryPayload(
    long At, string Kind, string Key, long Qty, long? Amount, long? Fee, long? Gain, long? Unit, long? Deposit, string? Source);

/// <summary>Bonnes affaires d'un marché, dans l'ordre du classement de l'addon. At : fin du scan qui les a produites.</summary>
public sealed record MarketDealsPayload(string Market, long? At, IReadOnlyList<DealPayload> Entries);

/// <summary>
/// Une bonne affaire : revente à l'HV (<c>resale</c>) ou au marchand (<c>vendor</c>). Cost : prix
/// total du lot ; Resale : prix de revente unitaire retenu ; Profit : gain net estimé ; Roi : gain
/// rapporté au coût. Listings : annonces de l'objet dans le scan ; Thin : marché étroit ; Live :
/// dernière vérification en direct (<c>live</c>, <c>gone</c> ou <c>checking</c>).
/// </summary>
public sealed record DealPayload(
    string Key, string Kind, string? Source, long Qty, long Cost, long Resale, long Profit, double Roi, long? Listings, bool? Thin, string? Live);

/// <summary>Une erreur Lua gardée par AltBoard : heure (secondes Unix), endroit, message et version de l'addon.</summary>
public sealed record AddonErrorPayload(long At, string Where, string Message, string? Version);

/// <summary>
/// Un marché, sous la clé qu'EZAuctioneer lui donne : <c>région:royaume:faction:faction</c> pour un
/// HV de faction, <c>région:royaume:neutral</c> pour l'HV neutre. Scans : résumé des derniers scans
/// réussis connus de l'addon. ContentHash ne change que si les scans ou les relevés changent.
/// </summary>
public sealed record ScanMarketPayload(string Key, string ContentHash, IReadOnlyList<ScanPayload> Scans, IReadOnlyList<ScanItemPayload> Items);

/// <summary>
/// Un scan réussi. At : fin du scan, en secondes Unix (heure du serveur de jeu), la même que celle de
/// ses relevés. Auctions : enchères lues ; Items : objets distincts ; Origin : « own » (scan
/// d'EZAuctioneer) ou « external » (scan d'un autre addon, analysé par EZAuctioneer).
/// </summary>
public sealed record ScanPayload(long At, int? Auctions, int? Items, string? Origin);

/// <summary>
/// Un objet (<c>i:1234</c>, ou avec son suffixe aléatoire <c>i:1234:s5</c>). Samples : un tableau
/// <c>[heure, prix, unités]</c> par scan, du plus ancien au plus récent ; prix au 25e percentile
/// pondéré par les unités en vente, à l'unité, en pièces de cuivre ; unités en vente dans ce scan.
/// </summary>
public sealed record ScanItemPayload(string Key, IReadOnlyList<long[]> Samples);

/// <summary>NaowhForever.lua : recettes apprises, par personnage.</summary>
public sealed record RecipesPayload(SourceFilePayload File, IReadOnlyList<CharacterRecipesPayload> Characters);

public sealed record CharacterRecipesPayload(string Guid, IReadOnlyList<RecipePayload> Recipes);

/// <summary>Une recette : sort de métier, ligne de métier, objet produit et quantité produite par fabrication.</summary>
public sealed record RecipePayload(int SpellId, int? SkillLine, int OutputItemId, int OutputQuantity, bool Cooldown, IReadOnlyList<ReagentPayload> Reagents);

public sealed record ReagentPayload(int ItemId, int Quantity);

/// <summary>
/// CraftTracker.lua : cooldowns de métier par personnage (agent 0.13.0), triés par GUID. Envoyé dès que
/// le fichier est lisible, même sans cooldown : le site sait alors que l'état du compte est frais.
/// </summary>
public sealed record CraftTrackerPayload(SourceFilePayload File, IReadOnlyList<CharacterCooldownsPayload> Characters)
{
    /// <summary>Version de l'addon (« ## Version: » de CraftTracker.toc), quand elle est lisible.</summary>
    public string? AddonVersion { get; init; }
}

public sealed record CharacterCooldownsPayload(string Guid, IReadOnlyList<CooldownPayload> Cooldowns);

/// <summary>
/// Un cooldown : libellé affiché par l'addon (localisé ; celui du groupe quand plusieurs recettes
/// partagent la recharge), heure de fin à l'heure du serveur de jeu (secondes Unix), icône (identifiant
/// de fichier). Soit SpellId (sort de la recette), soit ItemId (objet à recharge, le tamis à sel : Craft
/// Tracker 2.1.0, format 11).
/// </summary>
public sealed record CooldownPayload(string Label, long Expires)
{
    public int? SpellId { get; init; }
    public int? ItemId { get; init; }
    public int? Icon { get; init; }
}

/// <summary>NaowhForever.lua : prix de l'hôtel des ventes, par maison, triés par clé.</summary>
public sealed record NaowhMarketPayload(SourceFilePayload File, IReadOnlyList<NaowhHousePayload> Houses);

/// <summary>
/// Une maison, sous la clé de l'addon : <c>&lt;royaume&gt;-&lt;camp&gt;</c>, le camp étant Alliance, Horde
/// ou Blackwater (HV neutre). ScannedAt : dernier scan complet ; MedianAt : dernier scan rapide, le seul
/// qui donne les médianes ; RecordedAt : dernière écriture de l'historique (secondes Unix, heure du
/// serveur du jeu). Items : un tableau <c>[objet, plus bas, médiane, annonces, revu à]</c> par objet, trié
/// par objet : plus bas prix d'achat immédiat et médiane pondérée par la quantité, à l'unité, en pièces de
/// cuivre ; annonces avec prix d'achat immédiat (une pile compte une fois) ; « revu à » : prix relevé depuis
/// le scan en parcourant l'hôtel des ventes. Seul l'objet est toujours présent, avec au moins un des deux
/// prix. Days : historique de l'addon. ContentHash ne change que si l'un de ces champs change.
/// </summary>
public sealed record NaowhHousePayload(
    string Key, string ContentHash, long? ScannedAt, long? MedianAt, long? RecordedAt, IReadOnlyList<long?[]> Items, IReadOnlyList<NaowhDayPayload> Days);

/// <summary>Un jour d'historique (AAAA-MM-JJ, en UTC comme l'addon) : un tableau <c>[objet, médiane, annonces]</c> par objet, trié par objet.</summary>
public sealed record NaowhDayPayload(string Day, IReadOnlyList<long?[]> Items);

/// <summary>
/// Flux de prix de NaowhForever_AuctionData pour une région (1 : Amériques, 3 : Europe). Time : heure
/// des données de Blizzard (celles de la maison la plus ancienne), pas celle de la publication.
/// </summary>
public sealed record NaowhFeedPayload(string Flavor, SourceFilePayload File, long Time, int Region, IReadOnlyList<NaowhFeedHousePayload> Houses);

/// <summary>
/// Un hôtel des ventes de Blizzard, sous son identifiant, avec son camp (Alliance, Horde, Blackwater).
/// Items : un tableau <c>[objet, plus bas, médiane, annonces]</c> par objet, trié par objet.
/// </summary>
public sealed record NaowhFeedHousePayload(int Id, string Faction, IReadOnlyList<long?[]> Items);

public sealed record CharacterPayload
{
    public required string Guid { get; init; }
    public required string Name { get; init; }
    public required string Realm { get; init; }
    public required long LastSeen { get; init; }
    public string? Class { get; init; }
    public string? Race { get; init; }
    public string? Faction { get; init; }
    public int? Level { get; init; }
    public int? Xp { get; init; }
    public int? XpMax { get; init; }
    public int? RestedXp { get; init; }
    public string? Guild { get; init; }
    public string? Zone { get; init; }
    public long? MoneyCopper { get; init; }
    public double? ItemLevel { get; init; }
    public bool Hidden { get; init; }
    public StatsPayload? Stats { get; init; }
    public long? StatsAt { get; init; }
    public IReadOnlyList<GearPayload> Gear { get; init; } = [];
    public IReadOnlyList<ProfessionPayload> Professions { get; init; } = [];
    public IReadOnlyList<ReputationPayload> Reputations { get; init; } = [];
    public IReadOnlyList<CurrencyPayload> Currencies { get; init; } = [];
    public ContainerPayload? Bags { get; init; }
    public ContainerPayload? Bank { get; init; }

    /// <summary>Temps de jeu relevé par l'addon Allemano Ledger ; absent si l'addon n'est pas installé.</summary>
    public PlaytimePayload? Playtime { get; init; }

    /// <summary>Sessions de jeu relevées par l'addon Allemano Ledger ; absent si l'addon n'en a enregistré aucune.</summary>
    public IReadOnlyList<SessionPayload>? Sessions { get; init; }

    /// <summary>Or gagné et dépensé par jour et par source, relevé par Allemano Ledger ; absent sans jour enregistré.</summary>
    public IReadOnlyList<LedgerDayPayload>? Finances { get; init; }

    /// <summary>Runs d'instance enregistrés par Allemano Ledger (agent 0.11.0), du plus ancien au plus récent ; absents sans run.</summary>
    public IReadOnlyList<RunPayload>? Runs { get; init; }
}

public sealed record StatsPayload
{
    public int? Strength { get; init; }
    public int? Agility { get; init; }
    public int? Stamina { get; init; }
    public int? Intellect { get; init; }
    public int? Spirit { get; init; }
    public int? Armor { get; init; }
    public int? Health { get; init; }
    public int? Power { get; init; }
    public string? PowerType { get; init; }
    public int? AttackPower { get; init; }
    public int? RangedAttackPower { get; init; }
    public double? Crit { get; init; }
    public double? RangedCrit { get; init; }
    public double? Hit { get; init; }
    public double? Dodge { get; init; }
    public double? Parry { get; init; }
    public double? Block { get; init; }
    public int? Defense { get; init; }
    public int? SpellPower { get; init; }
    public double? SpellCrit { get; init; }
    public int? Healing { get; init; }
    public double? SpellHit { get; init; }
    public int? ResFire { get; init; }
    public int? ResNature { get; init; }
    public int? ResFrost { get; init; }
    public int? ResShadow { get; init; }
    public int? ResArcane { get; init; }
}

public sealed record GearPayload(int Slot, int? ItemId, int? EnchantId, string? Name, int? Quality, int? ItemLevel, int? Icon, string? Link);

public sealed record ProfessionPayload(int SkillLine, string Name, int? Rank, int? Max, bool Primary, int? Icon);

public sealed record ReputationPayload(int FactionId, string Name, string? Group, int? Reaction, int? Current, int? Min, int? Max);

public sealed record CurrencyPayload(string Name, int Quantity, int? Max, int? Icon);

public sealed record ContainerPayload(long At, int? SlotsUsed, int? SlotsTotal, IReadOnlyList<ItemCountPayload> Items);

public sealed record ItemCountPayload(string Key, int Count);

/// <summary>Dernier /played connu, début du niveau en cours et niveaux terminés.</summary>
public sealed record PlaytimePayload(int? TotalSeconds, long? MeasuredAt, CurrentLevelPayload? Current, IReadOnlyList<LevelTimePayload> Levels);

public sealed record CurrentLevelPayload(int Level, int? StartTotalSeconds, long? StartedAt);

/// <summary>Un niveau terminé. PlayedSeconds est absent quand plusieurs niveaux ont été gagnés d'un coup.</summary>
public sealed record LevelTimePayload(int Level, int? PlayedSeconds, int? WallSeconds, long? ReachedAt, string? Zone);

/// <summary>
/// Une session de jeu, identifiée par son début. DurationSeconds est le temps connecté, pauses exclues.
/// InProgress : session encore ouverte quand le jeu a écrit le fichier, donc valeurs provisoires.
/// </summary>
public sealed record SessionPayload(long StartedAt, long? StoppedAt, int? DurationSeconds, int? XpGained, int? Levels, string? Zone, string? Tag, bool InProgress);

/// <summary>
/// Un run d'instance, identifié par son début. Il recoupe la session qui le contient : il n'est
/// jamais compté parmi les sessions. MoneyCopper et NetCopper : or gagné moins or dépensé pendant
/// le run ; LootValueCopper : valeur marchande des objets ramassés.
/// </summary>
public sealed record RunPayload(
    long StartedAt,
    long? StoppedAt,
    int? DurationSeconds,
    string? Zone,
    string? Tag,
    int? XpGained,
    int? Levels,
    long? MoneyCopper,
    long? NetCopper,
    long? LootValueCopper);

/// <summary>
/// Une journée d'Allemano Ledger sur ce PC, datée à l'heure locale du jeu (AAAA-MM-JJ). Montants en
/// pièces de cuivre. Income et Expense : par source (clés de <see cref="AltBoard.LedgerReader.IncomeSources"/>
/// et <see cref="AltBoard.LedgerReader.ExpenseSources"/>). TransferIn et TransferOut : or échangé avec
/// les autres personnages du joueur, ni gain ni dépense. LootValue : valeur marchande des objets
/// ramassés. Gold : or détenu au dernier mouvement du jour. PlayedSeconds : temps connecté ce jour-là.
/// </summary>
public sealed record LedgerDayPayload(
    string Day,
    IReadOnlyDictionary<string, long> Income,
    IReadOnlyDictionary<string, long> Expense,
    long TransferIn,
    long TransferOut,
    long? LootValue,
    long? Gold,
    int? PlayedSeconds);

/// <summary>
/// Noms d'objets du cache local d'un client (<c>Cache\ADB\&lt;langue&gt;\DBCache.bin</c>) : ceux que le
/// serveur du jeu a envoyés, absents des fichiers livrés avec le client. Build : version du client.
/// </summary>
public sealed record ItemNamesPayload(string Flavor, string Locale, int Build, SourceFilePayload File, IReadOnlyList<ItemNamePayload> Names);

public sealed record ItemNamePayload(int Id, string Name);

public sealed record ItemPayload(string Key, int ItemId, int? SuffixId, string? Name, int? Quality, int? Icon, string? Link);

/// <summary>Réponse de l'API à une synchronisation.</summary>
public sealed record SyncResponse
{
    public long? RunId { get; init; }
    public string? Status { get; init; }
    public int AccountsReceived { get; init; }
    public int CharactersReceived { get; init; }
    public int CharactersCreated { get; init; }
    public int CharactersUpdated { get; init; }
    public int CharactersUnchanged { get; init; }
    public int CharactersStale { get; init; }
    public int SnapshotsCreated { get; init; }
    public IReadOnlyList<SyncResponseError> Errors { get; init; } = [];
    public string? Error { get; init; }

    /// <summary>Code d'un refus (« invalid_payload », « sync_busy »…).</summary>
    public string? Code { get; init; }

    /// <summary>Champs en cause d'un document refusé : chemin et code, jamais la valeur. Absent d'une réponse sans refus.</summary>
    public IReadOnlyList<SyncResponseIssue>? Issues { get; init; }

    /// <summary>Version de l'agent servie par le site (site 0.25.0 et suivants), rendue à un agent authentifié.</summary>
    public string? LatestAgentVersion { get; init; }

    /// <summary>
    /// Empreinte SHA-256 de l'exécutable de cette version, que le site sert à <c>/api/sync/agent</c>
    /// (site 0.29.0 et suivants). Absente : la mise à jour est seulement annoncée.
    /// </summary>
    public string? LatestAgentSha256 { get; init; }
}

public sealed record SyncResponseError(string Code, string Message);

public sealed record SyncResponseIssue(string Path, string Code);

[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(SyncPayload))]
[JsonSerializable(typeof(SyncResponse))]
public sealed partial class SyncJsonContext : JsonSerializerContext;
