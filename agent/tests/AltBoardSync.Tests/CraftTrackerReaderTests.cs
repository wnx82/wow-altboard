using System.Text;
using System.Text.Json;
using AltBoardSync.Core.Discovery;
using AltBoardSync.Core.IO;
using AltBoardSync.Core.Lua;
using AltBoardSync.Core.Professions;
using AltBoardSync.Core.Sync;

namespace AltBoardSync.Tests;

// Fixtures crafttracker-fr.lua et -en.lua : déduites du code source de Craft Tracker 2.0.0 (Core.lua) ;
// crafttracker-2.1-fr.lua : calquée sur de vrais fichiers de la 2.1.0 (noms et GUID fictifs). Voir docs/CRAFTTRACKER-DATA-MODEL.md.
public class CraftTrackerReaderTests
{
    [Fact]
    public void French_file_is_read_with_trimmed_labels_and_invalid_entries_counted()
    {
        var warnings = new List<string>();
        var characters = CraftTrackerReader.Read(Fixture.Parse("crafttracker-fr.lua"), warnings)!;

        Assert.Equal(["Alpha - ", "Bravo - ", "Charlie - Royaume Fictif", "Inconnu - "], characters.Select(c => c.Key));
        var alpha = characters[0];
        Assert.Equal(("Alpha", ""), (alpha.Name, alpha.Realm));
        // « Transmutation » sans l'espace finale du client français ; triés par libellé.
        Assert.Equal(["Transmutation", "Étoffe lunaire"], alpha.Cooldowns.Select(c => c.Label));
        Assert.Equal(new CooldownPayload("Transmutation", 1796150000) { SpellId = 17187, Icon = 136243 }, alpha.Cooldowns[0]);
        Assert.Null(alpha.Guid);
        Assert.Equal(("Charlie", "Royaume Fictif"), (characters[2].Name, characters[2].Realm));
        Assert.Empty(characters[2].Cooldowns);

        // Sans sort, fin en texte, fin hors bornes, personnage qui n'est pas une table.
        Assert.Equal(["Craft Tracker : 4 entrées incomplètes ou mal formées, ignorées."], warnings);
    }

    [Theory]
    [InlineData("Alpha - ", "Alpha", "")]
    [InlineData("Alpha - Royaume Fictif", "Alpha", "Royaume Fictif")]
    [InlineData("Alpha -", "Alpha", "")]
    [InlineData("Alpha", "Alpha", "")]
    public void Character_key_is_split_into_name_and_realm(string key, string name, string realm)
    {
        Assert.Equal((name, realm), CraftTrackerReader.SplitKey(key));
    }

    [Theory]
    [InlineData("OtherDB = { }")]
    [InlineData("CraftTrackerDB = 3")]
    public void Without_CraftTrackerDB_nothing_is_read(string lua)
    {
        Assert.Null(CraftTrackerReader.Read(Parse(lua), []));
    }

    [Fact]
    public void A_fresh_install_gives_an_empty_list_without_warning()
    {
        var warnings = new List<string>();
        Assert.Empty(CraftTrackerReader.Read(Parse("CraftTrackerDB = { [\"options\"] = { } }"), warnings)!);
        Assert.Empty(CraftTrackerReader.Read(Parse("CraftTrackerDB = { [\"chars\"] = { } }"), warnings)!);
        Assert.Empty(warnings);
    }

    [Fact]
    public void An_unknown_future_format_is_reported_not_thrown()
    {
        var warnings = new List<string>();
        Assert.Empty(CraftTrackerReader.Read(Parse("CraftTrackerDB = { [\"chars\"] = \"v3\" }"), warnings)!);
        Assert.Equal(["Craft Tracker : format non reconnu (CraftTrackerDB.chars n'est pas une table), cooldowns non transmis."], warnings);
    }

    [Fact]
    public void Characters_are_attached_by_full_name_then_first_name_with_the_realm_as_tie_breaker()
    {
        var tracked = CraftTrackerReader.Read(Fixture.Parse("crafttracker-fr.lua"), [])!.ToList();
        tracked.Add(new CraftTrackerCharacter("Delta - ", null, "Delta", "", [new CooldownPayload("Transmutation", 1796100000) { SpellId = 11480 }]));
        var notices = new List<string>();

        var attached = CraftTrackerReader.Attach(
            tracked,
            [
                Character("Player-1-0000000A", "Alpha Fictive", ""),
                Character("Player-1-0000000B", "Bravo", "Realm5"),
                Character("Player-1-0000000C", "Charlie Un", "Royaume Fictif"),
                Character("Player-1-0000000D", "Charlie Deux", "Autre Royaume"),
                Character("Player-1-0000000E", "Delta Un", ""),
                Character("Player-1-0000000F", "Delta Deux", ""),
            ],
            notices);

        Assert.Equal(["Player-1-0000000A", "Player-1-0000000B", "Player-1-0000000C"], attached.Select(c => c.Guid));
        Assert.Equal([17187, 18560], attached[0].Cooldowns.Select(c => c.SpellId!.Value));
        Assert.Equal([11479], attached[1].Cooldowns.Select(c => c.SpellId!.Value));
        Assert.Empty(attached[2].Cooldowns);
        Assert.Equal(
            [
                "Craft Tracker : 1 personnage absent d'AltBoard sur ce compte (Inconnu) : ses cooldowns ne sont pas transmis.",
                "Craft Tracker : 1 personnage au nom porté par plusieurs personnages d'AltBoard (Delta) : ses cooldowns ne sont pas transmis.",
            ],
            notices);
    }

    [Fact]
    public void Two_keys_of_one_character_keep_the_latest_end_per_spell()
    {
        var attached = CraftTrackerReader.Attach(
            [
                // Clé d'avant le build 71037 (royaume relevé), puis clé GUID de Craft Tracker 2.1.0.
                new CraftTrackerCharacter("Alpha - Royaume", null, "Alpha", "Royaume", [
                    new CooldownPayload("Transmutation", 1796000000) { SpellId = 17187 },
                    new CooldownPayload("Étoffe lunaire", 1795000000) { SpellId = 18560 },
                ]),
                new CraftTrackerCharacter("Player-1-0000000A", "Player-1-0000000A", "Alpha Fictive", "", [new CooldownPayload("Transmutation", 1796100000) { SpellId = 17187 }]),
            ],
            [Character("Player-1-0000000A", "Alpha Fictive", "Royaume")],
            []);

        var cooldowns = Assert.Single(attached).Cooldowns;
        Assert.Equal([("Transmutation", 17187, 1796100000L), ("Étoffe lunaire", 18560, 1795000000L)], cooldowns.Select(c => (c.Label, c.SpellId!.Value, c.Expires)));
    }

    [Fact]
    public void Version_2_1_file_is_read_by_guid_with_spell_and_item_cooldowns()
    {
        var warnings = new List<string>();
        var characters = CraftTrackerReader.Read(Fixture.Parse("crafttracker-2.1-fr.lua"), warnings)!;

        Assert.Equal(["Bravo - ", "Player-9999-0000000A", "Player-9999-0000000F"], characters.Select(c => c.Key));
        var alpha = characters[1];
        Assert.Equal(("Player-9999-0000000A", "Alpha Fictive", ""), (alpha.Guid, alpha.Name, alpha.Realm));
        // Libellé affiché par l'addon : celui du groupe quand les transmutations finissent ensemble, sinon
        // le nom du sort ; le tamis à sel est un objet. Fin d'origine, même décalée de 2^32 ms (le site corrige).
        Assert.Equal(
            [
                new CooldownPayload("Etoffe lunaire", 1800781262) { SpellId = 18560, Icon = 132149 },
                new CooldownPayload("Tamis à sel", 1796200000) { ItemId = 15846, Icon = 133849 },
                new CooldownPayload("Transmutation", 1796150000) { SpellId = 17187, Icon = 136243 },
                new CooldownPayload("Transmutation : Fer en or", 1796003600) { SpellId = 11479, Icon = 136243 },
            ],
            alpha.Cooldowns);

        // Personnage pas encore reconnecté depuis la mise à jour : clé « Prénom - », cooldowns au nouveau format.
        var bravo = characters[0];
        Assert.Equal((null, "Bravo", ""), (bravo.Guid, bravo.Name, bravo.Realm));
        Assert.Equal([("Transmutation : Mithril en vrai-argent", 11480)], bravo.Cooldowns.Select(c => (c.Label, c.SpellId!.Value)));
        Assert.Equal(("Inconnu Fictif", 0), (characters[2].Name, characters[2].Cooldowns.Count));

        // Genre inconnu, fin en texte.
        Assert.Equal(["Craft Tracker : 2 entrées incomplètes ou mal formées, ignorées."], warnings);
    }

    [Fact]
    public void Version_2_1_characters_are_attached_by_guid_and_old_keys_by_name()
    {
        var tracked = CraftTrackerReader.Read(Fixture.Parse("crafttracker-2.1-fr.lua"), [])!;
        var notices = new List<string>();

        var attached = CraftTrackerReader.Attach(
            tracked,
            [
                // Même nom que le personnage de la clé GUID, autre GUID : seul le GUID compte.
                Character("Player-9999-0000000A", "Alpha Fictive", ""),
                Character("Player-9999-0000000B", "Alpha Fictive", ""),
                Character("Player-9999-0000000C", "Bravo Fictif", ""),
            ],
            notices);

        Assert.Equal(["Player-9999-0000000A", "Player-9999-0000000C"], attached.Select(c => c.Guid));
        Assert.Equal([18560, null, 17187, 11479], attached[0].Cooldowns.Select(c => c.SpellId));
        Assert.Equal([null, 15846, null, null], attached[0].Cooldowns.Select(c => c.ItemId));
        Assert.Equal([11480], attached[1].Cooldowns.Select(c => c.SpellId!.Value));
        Assert.Equal(["Craft Tracker : 1 personnage absent d'AltBoard sur ce compte (Inconnu Fictif) : ses cooldowns ne sont pas transmis."], notices);
    }

    [Fact]
    public void An_item_cooldown_is_sent_with_its_item_id_and_without_spell_id()
    {
        var payload = new CooldownPayload("Tamis à sel", 1796200000) { ItemId = 15846, Icon = 133849 };
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(payload, SyncJsonContext.Default.CooldownPayload));

        Assert.Equal(["label", "expires", "itemId", "icon"], json.RootElement.EnumerateObject().Select(p => p.Name));
    }

    [Fact]
    public void English_client_keeps_its_own_labels_for_the_server_to_group()
    {
        var tracked = CraftTrackerReader.Read(Fixture.Parse("crafttracker-en.lua"), [])!;
        var attached = CraftTrackerReader.Attach(tracked, [Character("Player-1-0000000A", "Alpha Fictive", "Fictional Realm")], []);

        Assert.Equal(["Mooncloth", "Transmute"], Assert.Single(attached).Cooldowns.Select(c => c.Label));
    }

    [Fact]
    public async Task Cooldowns_are_sent_with_the_account_and_change_its_fingerprint()
    {
        using var temp = new TempDirectory();
        var flavor = temp.Combine("_forever_");
        var folder = Path.GetDirectoryName(temp.AddAccount(flavor, "111111111#1", "account-four-characters.lua"))!;
        File.WriteAllText(
            Path.Combine(folder, "CraftTracker.lua"),
            "CraftTrackerDB = { [\"chars\"] = { [\"Élodie - \"] = { [\"cooldowns\"] = { [\"Transmutation \"] = { [\"spellID\"] = 17187, [\"icon\"] = 136243, [\"expires\"] = 1796150000 } } }, [\"Personne - \"] = { [\"cooldowns\"] = { } } } }",
            new UTF8Encoding(false));
        var addon = Directory.CreateDirectory(Path.Combine(flavor, "Interface", "AddOns", "CraftTracker")).FullName;
        File.WriteAllText(Path.Combine(addon, "CraftTracker.toc"), "## Interface: 16001\n## Title: Craft Tracker\n## Version: 2.0.0\n");

        var source = AccountScanner.Scan(flavor).Single();
        Assert.Equal("CraftTracker.lua", Path.GetFileName(source.CraftTrackerFilePath));
        var result = await new PayloadBuilder(new StableFileReader()).ReadAccountAsync(source);

        var tracker = result.Payload!.CraftTracker!;
        Assert.Equal("2.0.0", tracker.AddonVersion);
        Assert.EndsWith($":{tracker.File.Hash}", result.Fingerprint);
        Assert.StartsWith($"{PayloadBuilder.PayloadFormat}:", result.Fingerprint);
        Assert.Contains(result.Payload.Notices!, n => n.Contains("(Personne)", StringComparison.Ordinal));

        using var json = JsonDocument.Parse(JsonSerializer.Serialize(result.Payload, SyncJsonContext.Default.AccountPayload));
        var block = json.RootElement.GetProperty("craftTracker");
        Assert.Equal("2.0.0", block.GetProperty("addonVersion").GetString());
        var character = Assert.Single(block.GetProperty("characters").EnumerateArray());
        Assert.Equal("Player-9999-00000001", character.GetProperty("guid").GetString());
        var cooldown = Assert.Single(character.GetProperty("cooldowns").EnumerateArray());
        Assert.Equal(("Transmutation", 17187, 1796150000L, 136243), (
            cooldown.GetProperty("label").GetString(),
            cooldown.GetProperty("spellId").GetInt32(),
            cooldown.GetProperty("expires").GetInt64(),
            cooldown.GetProperty("icon").GetInt32()));
    }

    [Fact]
    public async Task A_corrupted_file_is_reported_and_the_account_still_syncs()
    {
        using var temp = new TempDirectory();
        var flavor = temp.Combine("_forever_");
        var folder = Path.GetDirectoryName(temp.AddAccount(flavor, "111111111#1", "account-four-characters.lua"))!;
        // Fichier tronqué, comme écrit par un jeu fermé brutalement.
        File.WriteAllText(Path.Combine(folder, "CraftTracker.lua"), "CraftTrackerDB = { [\"chars\"] = { [\"Élodie - \"] = { [\"cooldowns\"] = {", new UTF8Encoding(false));

        var result = await new PayloadBuilder(new StableFileReader()).ReadAccountAsync(AccountScanner.Scan(flavor).Single());

        Assert.True(result.Succeeded);
        Assert.Null(result.Payload!.CraftTracker);
        Assert.Contains(result.Payload.Warnings, w => w.StartsWith("Craft Tracker illisible, cooldowns de métier non transmis : ", StringComparison.Ordinal));
        Assert.EndsWith(":-", result.Fingerprint);
    }

    private static IReadOnlyDictionary<string, LuaValue> Parse(string lua) => SavedVariablesParser.Parse(Encoding.UTF8.GetBytes(lua));

    private static CharacterPayload Character(string guid, string name, string realm) => new() { Guid = guid, Name = name, Realm = realm, LastSeen = 1796000000 };
}
