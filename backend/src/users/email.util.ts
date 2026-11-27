/** Forma canonica dell'email: senza spazi esterni e in minuscolo. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
