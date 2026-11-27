import { normalizeEmail } from './email.util.js';

it('normalizeEmail rimuove spazi e converte in minuscolo', () => {
  expect(normalizeEmail('  Demo@Example.COM ')).toBe('demo@example.com');
});
