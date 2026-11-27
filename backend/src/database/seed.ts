import dataSource from './data-source.js';
import { seedDemoUser } from './seeds/demo-user.seed.js';

/** Entry point di `npm run seed`. Richiede le migrazioni già applicate. */
async function main() {
  const email = process.env.DEMO_EMAIL;
  const password = process.env.DEMO_PASSWORD;
  if (!email || !password) {
    throw new Error('DEMO_EMAIL e DEMO_PASSWORD sono obbligatorie per il seed');
  }
  await dataSource.initialize();
  try {
    const created = await seedDemoUser(dataSource, {
      email,
      password,
      displayName: process.env.DEMO_DISPLAY_NAME ?? 'Operatore demo',
      bcryptRounds: Number(process.env.BCRYPT_ROUNDS ?? 12),
    });
    console.log(
      created
        ? 'Utente demo creato.'
        : 'Utente demo già presente: nessuna modifica.',
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exit(1);
});
