using AltBoardSync.Core.Lua;
using AltBoardSync.Core.Sync;

namespace AltBoardSync.Core.Professions;

/// <summary>Un personnage tel que Craft Tracker le nomme (« Prénom - Royaume »), avec ses cooldowns.</summary>
public sealed record CraftTrackerCharacter(string Key, string Name, string Realm, IReadOnlyList<CooldownPayload> Cooldowns);

/// <summary>
/// Lit les cooldowns de métier relevés par l'addon Craft Tracker (<c>CraftTrackerDB.chars</c>, voir
/// docs/CRAFTTRACKER-DATA-MODEL.md). L'addon ne garde que l'état courant : pour chaque personnage et
/// chaque libellé de cooldown, le dernier sort vu et l'heure de fin, à l'heure du serveur de jeu.
/// Rien n'est déduit ici ; une entrée incomplète est ignorée et comptée dans un avertissement.
/// </summary>
public static class CraftTrackerReader
{
    public const int MaxCharacters = 200;
    public const int MaxCooldownsPerCharacter = 50;
    public const int MaxLabelLength = 80;

    /// <summary>Heures de fin admises : de 2001 à l'an 3000, comme les autres horodatages du document.</summary>
    private const long MinExpires = 1_000_000_000;
    private const long MaxExpires = 32_503_680_000;

    /// <summary>
    /// Personnages et cooldowns du fichier, triés par clé. Null quand le fichier ne contient pas
    /// <c>CraftTrackerDB</c> ; une liste vide quand l'addon n'a encore rien relevé.
    /// </summary>
    public static IReadOnlyList<CraftTrackerCharacter>? Read(IReadOnlyDictionary<string, LuaValue> globals, List<string> warnings)
    {
        if (!globals.TryGetValue("CraftTrackerDB", out var root) || root.AsTable() is not { } db) return null;
        if (db.Get("chars") is null) return [];
        if (db.Get("chars")?.AsTable() is not { } chars)
        {
            // Une version future de l'addon qui changerait de format ne doit rien faire échouer.
            warnings.Add("Craft Tracker : format non reconnu (CraftTrackerDB.chars n'est pas une table), cooldowns non transmis.");
            return [];
        }

        var result = new List<CraftTrackerCharacter>();
        var ignored = 0;
        foreach (var (key, value) in chars.Entries)
        {
            if (key.Kind != LuaKeyKind.String || key.Text is not { Length: > 0 } text || value.AsTable() is not { } character)
            {
                ignored++;
                continue;
            }

            if (result.Count == MaxCharacters)
            {
                warnings.Add($"Craft Tracker : plus de {MaxCharacters} personnages, les suivants sont ignorés.");
                break;
            }

            var cooldowns = new List<CooldownPayload>();
            if (character.Get("cooldowns")?.AsTable() is { } entries)
            {
                foreach (var (label, raw) in entries.Entries)
                {
                    if (cooldowns.Count == MaxCooldownsPerCharacter) break;
                    var cooldown = ReadCooldown(label, raw);
                    if (cooldown is null) ignored++;
                    else cooldowns.Add(cooldown);
                }
            }

            var (name, realm) = SplitKey(text);
            if (name.Length == 0)
            {
                ignored++;
                continue;
            }

            cooldowns.Sort(CompareCooldowns);
            result.Add(new CraftTrackerCharacter(text, name, realm, cooldowns));
        }

        if (ignored > 0) warnings.Add($"Craft Tracker : {ignored} entrées incomplètes ou mal formées, ignorées.");
        result.Sort((a, b) => string.CompareOrdinal(a.Key, b.Key));
        return result;
    }

    /// <summary>« Prénom - Royaume » : le royaume est vide sur WoW Forever depuis le build 71037 (« Prénom - »).</summary>
    public static (string Name, string Realm) SplitKey(string key)
    {
        var separator = key.IndexOf(" -", StringComparison.Ordinal);
        if (separator < 0) return (key.Trim(), "");
        var realm = key[(separator + 2)..].Trim();
        return (key[..separator].Trim(), realm);
    }

    private static CooldownPayload? ReadCooldown(LuaKey key, LuaValue raw)
    {
        if (key.Kind != LuaKeyKind.String || raw.AsTable() is not { } entry) return null;
        // « Transmutation : Arcanite » donne « Transmutation » (avec une espace finale en français).
        var label = key.Text?.Trim();
        if (string.IsNullOrEmpty(label)) return null;
        if (label.Length > MaxLabelLength) label = label[..MaxLabelLength].TrimEnd();

        var spellId = entry.Get("spellID")?.AsInt32();
        var expires = entry.Get("expires")?.AsInt64();
        if (spellId is not > 0 || expires is not (>= MinExpires and <= MaxExpires)) return null;
        var icon = entry.Get("icon")?.AsInt32() is { } value and > 0 ? value : (int?)null;
        return new CooldownPayload(label, spellId.Value, expires.Value) { Icon = icon };
    }

    private static int CompareCooldowns(CooldownPayload a, CooldownPayload b)
    {
        var byLabel = string.CompareOrdinal(a.Label, b.Label);
        return byLabel != 0 ? byLabel : a.SpellId.CompareTo(b.SpellId);
    }

    /// <summary>
    /// Rattache chaque personnage de Craft Tracker au GUID d'AltBoard du même compte : même nom (« Prénom
    /// Nom »), sinon même prénom, le royaume départageant quand l'addon en donne un. Plusieurs candidats
    /// ou aucun : le personnage est ignoré, et nommé dans une information. Deux clés pour un même GUID
    /// (royaume relevé avant puis après le build 71037) fusionnent : pour un libellé, la fin la plus
    /// tardive l'emporte.
    /// </summary>
    public static IReadOnlyList<CharacterCooldownsPayload> Attach(
        IReadOnlyList<CraftTrackerCharacter> tracked, IReadOnlyList<CharacterPayload> characters, List<string> notices)
    {
        var byGuid = new SortedDictionary<string, Dictionary<string, CooldownPayload>>(StringComparer.Ordinal);
        var unknown = new SortedSet<string>(StringComparer.Ordinal);
        var ambiguous = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var character in tracked)
        {
            var candidates = Candidates(character, characters);
            if (candidates.Count == 0)
            {
                unknown.Add(character.Name);
                continue;
            }

            if (candidates.Count > 1)
            {
                ambiguous.Add(character.Name);
                continue;
            }

            if (!byGuid.TryGetValue(candidates[0].Guid, out var cooldowns)) byGuid[candidates[0].Guid] = cooldowns = new(StringComparer.Ordinal);
            foreach (var cooldown in character.Cooldowns)
            {
                if (!cooldowns.TryGetValue(cooldown.Label, out var known) || cooldown.Expires > known.Expires) cooldowns[cooldown.Label] = cooldown;
            }
        }

        if (unknown.Count > 0) notices.Add(Describe(unknown, "absent d'AltBoard sur ce compte", "absents d'AltBoard sur ce compte"));
        if (ambiguous.Count > 0) notices.Add(Describe(ambiguous, "au nom porté par plusieurs personnages d'AltBoard", "aux noms portés par plusieurs personnages d'AltBoard"));

        return byGuid
            .Select(entry =>
            {
                var list = entry.Value.Values.ToList();
                list.Sort(CompareCooldowns);
                return new CharacterCooldownsPayload(entry.Key, list);
            })
            .ToList();
    }

    private static List<CharacterPayload> Candidates(CraftTrackerCharacter tracked, IReadOnlyList<CharacterPayload> characters)
    {
        var sameRealm = characters.Where(c => RealmMatches(tracked.Realm, c.Realm)).ToList();
        var exact = sameRealm.Where(c => string.Equals(c.Name, tracked.Name, StringComparison.Ordinal)).ToList();
        if (exact.Count > 0) return exact;
        return sameRealm.Where(c => string.Equals(FirstName(c.Name), tracked.Name, StringComparison.Ordinal)).ToList();
    }

    /// <summary>Royaume absent d'un côté ou de l'autre : il ne départage rien.</summary>
    private static bool RealmMatches(string tracked, string known) =>
        tracked.Length == 0 || known.Length == 0 || string.Equals(Compact(tracked), Compact(known), StringComparison.OrdinalIgnoreCase);

    private static string Compact(string realm) => new([.. realm.Where(ch => ch is not (' ' or '-' or '\''))]);

    private static string FirstName(string name)
    {
        var space = name.IndexOf(' ');
        return space < 0 ? name : name[..space];
    }

    /// <summary>Noms cités au plus dans une information.</summary>
    private const int MaxNamedCharacters = 10;

    private static string Describe(IReadOnlyCollection<string> names, string one, string many)
    {
        var shown = string.Join(", ", names.Take(MaxNamedCharacters));
        if (names.Count > MaxNamedCharacters) shown += $" et {names.Count - MaxNamedCharacters} autres";
        return names.Count == 1
            ? $"Craft Tracker : 1 personnage {one} ({shown}) : ses cooldowns ne sont pas transmis."
            : $"Craft Tracker : {names.Count} personnages {many} ({shown}) : leurs cooldowns ne sont pas transmis.";
    }
}
