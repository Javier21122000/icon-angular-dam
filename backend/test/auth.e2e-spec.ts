import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DataSource } from 'typeorm';
import { seedDemoUser } from '../src/database/seeds/demo-user.seed.js';
import { createTestApp } from './support/test-app.js';

const DEMO = {
  email: 'Demo@Example.com',
  password: 'password-demo-sicura',
  displayName: 'Operatore demo',
  bcryptRounds: 4,
};

describe('Auth (e2e, PostgreSQL reale)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let http: () => ReturnType<typeof request>;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    http = () => request(app.getHttpServer());
    await seedDemoUser(dataSource, DEMO);
  });

  afterAll(() => app.close());

  const login = (body: object) => http().post('/api/auth/login').send(body);

  describe('seed utente demo', () => {
    it('è idempotente e salva email normalizzata e hash, non la password', async () => {
      expect(await seedDemoUser(dataSource, DEMO)).toBe(false);
      const rows = await dataSource.query(
        'SELECT email, password_hash FROM users',
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].email).toBe('demo@example.com');
      expect(rows[0].password_hash).toMatch(/^\$2[aby]\$/);
      expect(rows[0].password_hash).not.toContain(DEMO.password);
    });

    it('rifiuta password troppo corte', async () => {
      await expect(
        seedDemoUser(dataSource, {
          ...DEMO,
          email: 'x@example.com',
          password: 'corta',
        }),
      ).rejects.toThrow(/DEMO_PASSWORD/);
    });
  });

  describe('POST /api/auth/login', () => {
    it('200 con token e utente, senza passwordHash', async () => {
      const res = await login({
        email: '  DEMO@example.com ',
        password: DEMO.password,
      }).expect(200);

      expect(res.body).toEqual({
        accessToken: expect.any(String),
        tokenType: 'Bearer',
        expiresIn: 3600,
        user: {
          id: expect.any(String),
          email: 'demo@example.com',
          displayName: 'Operatore demo',
        },
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    });

    it('401 INVALID_CREDENTIALS con password errata', async () => {
      const res = await login({
        email: DEMO.email,
        password: 'sbagliata',
      }).expect(401);
      expect(res.body).toEqual({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Email o password non corrette.',
      });
    });

    it('stessa risposta per email inesistente', async () => {
      const res = await login({
        email: 'nessuno@example.com',
        password: 'x',
      }).expect(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('400 INVALID_INPUT con email non valida o campi extra', async () => {
      const res = await login({
        email: 'non-email',
        password: 'x',
        admin: true,
      }).expect(400);
      expect(res.body).toMatchObject({
        statusCode: 400,
        code: 'INVALID_INPUT',
      });
      expect(res.body.details).toEqual(
        expect.arrayContaining([
          'email deve essere un indirizzo email valido',
          expect.stringContaining('admin'),
        ]),
      );
    });

    it('400 INVALID_INPUT con JSON malformato', async () => {
      const res = await http()
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email":')
        .expect(400);
      expect(res.body.code).toBe('INVALID_INPUT');
    });
  });

  describe('GET /api/auth/me', () => {
    it('200 con il token del login', async () => {
      const { body } = await login({
        email: DEMO.email,
        password: DEMO.password,
      });
      const res = await http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${body.accessToken}`)
        .expect(200);
      expect(res.body).toEqual(body.user);
    });

    it('401 UNAUTHORIZED senza token', async () => {
      const res = await http().get('/api/auth/me').expect(401);
      expect(res.body).toEqual({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Autenticazione richiesta o sessione scaduta.',
      });
    });

    it('401 con token non valido, scaduto o firmato con altra chiave', async () => {
      const jwt = app.get(JwtService);
      const [{ id }] = await dataSource.query('SELECT id FROM users LIMIT 1');
      const expired = await jwt.signAsync({ sub: id }, { expiresIn: -10 });
      const forged = await jwt.signAsync(
        { sub: id },
        { secret: 'altra-chiave-lunga-almeno-32-caratteri!!' },
      );
      for (const token of ['non-un-jwt', expired, forged]) {
        await http()
          .get('/api/auth/me')
          .set('Authorization', `Bearer ${token}`)
          .expect(401);
      }
    });

    it("401 se l'utente del token non esiste più", async () => {
      const jwt = app.get(JwtService);
      const token = await jwt.signAsync({
        sub: '00000000-0000-4000-8000-000000000000',
      });
      await http()
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    });
  });

  describe('rotte pubbliche e formato errori', () => {
    it('GET /api/health resta pubblico e vede il DB', async () => {
      const res = await http().get('/api/health').expect(200);
      expect(res.body.database).toBe('up');
    });

    it('rotta inesistente: 404 NOT_FOUND senza messaggi interni', async () => {
      const res = await http().get('/api/non-esiste').expect(404);
      expect(res.body).toEqual({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Risorsa non trovata.',
      });
    });
  });
});
