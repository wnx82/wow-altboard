// Caractères de contrôle : un navigateur les retire d'une adresse, si bien que « /<tabulation>/hôte »
// y devient « //hôte ». La barre oblique inverse y vaut une barre oblique.
const UNSAFE = /[\u0000-\u001f\u007f\\]/;

/** Destination après connexion : uniquement un chemin interne, jamais une adresse fournie telle quelle. */
export function safeNext(value: unknown): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !UNSAFE.test(value) ? value : "/";
}
