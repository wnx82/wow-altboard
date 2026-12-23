import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWTVerifyGetKey } from "jose";
import { adminUsers, sessions } from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { accessConfig, loginWithAccess, offersAccess, readAccessIdentity } from "./access";
import { safeNext } from "./next-path";
import { findSession } from "./session";

const AUD = "a".repeat(64);
const CONFIG = { issuer: "https://equipe.cloudflareaccess.com", audience: AUD };
const EMAIL = "joueur@exemple.test";

let privateKey: CryptoKey;
let foreignKey: CryptoKey;
let keys: JWTVerifyGetKey;

before(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  foreignKey = (await generateKeyPair("RS256")).privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" }] });
});

type Claims = { email?: unknown; issuer?: string; audience?: string; expiresAt?: string | null; key?: CryptoKey };

function sign({ email = EMAIL, issuer = CONFIG.issuer, audience = AUD, expiresAt = "5m", key = privateKey }: Claims = {}): Promise<string> {
  const jwt = new SignJWT(email === null ? {} : { email }).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(issuer).setAudience([audience]).setIssuedAt();
  if (expiresAt !== null) jwt.setExpirationTime(expiresAt);
  return jwt.sign(key);
}

const withToken = (token: string) => new Headers({ "cf-access-jwt-assertion": token });

describe("réglage de Cloudflare Access", () => {
  test("complet et bien formé, sinon la connexion par mot de passe reste seule", () => {
    assert.deepEqual(accessConfig({ WOW_ACCESS_TEAM_DOMAIN: "equipe.cloudflareaccess.com", WOW_ACCESS_AUD: AUD }), CONFIG);
    for (const env of [
      {},
      { WOW_ACCESS_TEAM_DOMAIN: "equipe.cloudflareaccess.com" },
      { WOW_ACCESS_AUD: AUD },
      { WOW_ACCESS_TEAM_DOMAIN: "equipe.exemple.test", WOW_ACCESS_AUD: AUD },
      { WOW_ACCESS_TEAM_DOMAIN: "exemple.test/.cloudflareaccess.com", WOW_ACCESS_AUD: AUD },
      { WOW_ACCESS_TEAM_DOMAIN: "equipe.cloudflareaccess.com", WOW_ACCESS_AUD: "abc" },
    ]) {
      assert.equal(accessConfig(env), null, JSON.stringify(env));
    }
  });

  test("proposé seulement avec un jeton et un réglage", () => {
    assert.equal(offersAccess(withToken("x"), CONFIG), true);
    assert.equal(offersAccess(withToken("x"), null), false);
    assert.equal(offersAccess(new Headers(), CONFIG), false);
  });
});

describe("identité attestée par Cloudflare Access", () => {
  const read = async (token: string) => readAccessIdentity(withToken(token), CONFIG, keys);

  test("jeton valide : l'adresse, en minuscules", async () => {
    assert.deepEqual(await read(await sign({ email: "Joueur@Exemple.test" })), { status: "verified", email: EMAIL });
  });

  test("signature, émetteur, application, date ou adresse non conformes : refusé", async () => {
    const refused: [string, Claims][] = [
      ["ERR_JWS_SIGNATURE_VERIFICATION_FAILED", { key: foreignKey }],
      ["ERR_JWT_CLAIM_VALIDATION_FAILED", { issuer: "https://autre.cloudflareaccess.com" }],
      ["ERR_JWT_CLAIM_VALIDATION_FAILED", { audience: "b".repeat(64) }],
      ["ERR_JWT_EXPIRED", { expiresAt: "-1m" }],
      ["ERR_JWT_CLAIM_VALIDATION_FAILED", { expiresAt: null }],
      // Jeton de service : valide, mais sans personne derrière.
      ["no_email", { email: null }],
      ["no_email", { email: 42 }],
    ];
    for (const [reason, claims] of refused) assert.deepEqual(await read(await sign(claims)), { status: "refused", reason }, reason);
  });

  test("jeton non signé, à signature symétrique ou illisible : refusé", async () => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const claims = encode({ email: EMAIL, iss: CONFIG.issuer, aud: [AUD], exp: Math.floor(Date.now() / 1000) + 300 });
    const symmetric = await new SignJWT({ email: EMAIL }).setProtectedHeader({ alg: "HS256", kid: "k1" }).setIssuer(CONFIG.issuer).setAudience(AUD).setExpirationTime("5m").sign(new Uint8Array(32));
    for (const token of [`${encode({ alg: "none" })}.${claims}.`, symmetric, "pas-un-jeton"]) {
      assert.equal((await read(token)).status, "refused", token);
    }
  });

  test("l'en-tête en clair ne vaut rien sans jeton signé", async () => {
    const headers = new Headers({ "cf-access-authenticated-user-email": EMAIL });
    assert.deepEqual(await readAccessIdentity(headers, CONFIG, keys), { status: "refused", reason: "absent" });
  });

  test("clés illisibles : indisponible, pas refusé", async () => {
    const broken: JWTVerifyGetKey = async () => {
      throw Object.assign(new TypeError("fetch failed"), { code: "ECONNREFUSED" });
    };
    assert.deepEqual(await readAccessIdentity(withToken(await sign()), CONFIG, broken), { status: "unavailable", reason: "TypeError ECONNREFUSED" });
  });
});

describe("session ouverte par Cloudflare Access", () => {
  let database: TestDatabase;
  const now = new Date();
  before(async () => {
    database = await openTestDatabase();
    await database.reset();
    await database.db.insert(adminUsers).values([
      { email: EMAIL, passwordHash: "x" },
      { email: "inactif@exemple.test", passwordHash: "x", active: false },
    ]);
  });
  after(() => database.close());

  const login = async (email: string) => loginWithAccess(database.db, withToken(await sign({ email })), now, { config: CONFIG, keys });

  test("compte actif de même adresse : session valable et connexion datée", async () => {
    const result = await login(EMAIL);
    assert.equal(result.status, "ok");
    const session = await findSession(database.db, result.status === "ok" ? result.token : undefined, now);
    assert.equal(session?.email, EMAIL);
    const [user] = await database.db.select().from(adminUsers).where(eq(adminUsers.email, EMAIL));
    assert.equal(user.lastLoginAt?.getTime(), now.getTime());
  });

  test("adresse sans compte, compte inactif ou réglage absent : aucune session", async () => {
    await database.db.delete(sessions);
    assert.deepEqual(await login("inconnu@exemple.test"), { status: "refused" });
    assert.deepEqual(await login("inactif@exemple.test"), { status: "refused" });
    assert.deepEqual(await loginWithAccess(database.db, withToken(await sign()), now, { config: null, keys }), { status: "refused" });
    assert.equal((await database.db.select().from(sessions)).length, 0);
  });
});

test("destination après connexion : un chemin du site, jamais une autre adresse", () => {
  assert.equal(safeNext("/gear?classe=MAGE"), "/gear?classe=MAGE");
  for (const value of [undefined, null, "", "gear", "https://exemple.test", "//exemple.test", "/\\exemple.test", "/\t/exemple.test", "/\n/exemple.test", ["/gear"]]) {
    assert.equal(safeNext(value), "/", JSON.stringify(value));
  }
});
