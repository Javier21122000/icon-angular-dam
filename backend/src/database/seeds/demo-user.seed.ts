import bcrypt from 'bcrypt';
import type { DataSource } from 'typeorm';
import { normalizeEmail } from '../../users/email.util.js';
import { User } from '../../users/entities/user.entity.js';

export interface DemoUserInput {
  email: string;
  password: string;
  displayName: string;
  bcryptRounds: number;
}

/** bcrypt considera solo i primi 72 byte della password. */
export const BCRYPT_MAX_BYTES = 72;

export function validateDemoUserInput(input: DemoUserInput): string[] {
  const errors: string[] = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.push('DEMO_EMAIL non è un indirizzo email valido');
  }
  if (input.password.length < 8) {
    errors.push('DEMO_PASSWORD deve avere almeno 8 caratteri');
  }
  if (Buffer.byteLength(input.password, 'utf8') > BCRYPT_MAX_BYTES) {
    errors.push(
      `DEMO_PASSWORD supera ${BCRYPT_MAX_BYTES} byte (limite bcrypt)`,
    );
  }
  if (!input.displayName.trim() || input.displayName.length > 100) {
    errors.push('DEMO_DISPLAY_NAME deve avere da 1 a 100 caratteri');
  }
  return errors;
}

/**
 * Crea l'utente demo se non esiste. Idempotente: se l'email esiste già il
 * record non viene modificato (nemmeno la password). Usa ON CONFLICT, quindi
 * è sicuro anche con esecuzioni concorrenti.
 *
 * @returns true se l'utente è stato creato, false se esisteva già.
 */
export async function seedDemoUser(
  dataSource: DataSource,
  input: DemoUserInput,
): Promise<boolean> {
  const errors = validateDemoUserInput(input);
  if (errors.length > 0) {
    throw new Error(`Dati utente demo non validi:\n- ${errors.join('\n- ')}`);
  }
  const passwordHash = await bcrypt.hash(input.password, input.bcryptRounds);
  const result = await dataSource
    .createQueryBuilder()
    .insert()
    .into(User)
    .values({
      email: normalizeEmail(input.email),
      passwordHash,
      displayName: input.displayName.trim(),
    })
    .orIgnore()
    .returning(['id'])
    .execute();
  return result.raw.length > 0;
}
