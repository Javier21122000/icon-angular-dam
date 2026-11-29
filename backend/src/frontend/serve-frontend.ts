import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

/** File con hash di 8 caratteri nel nome (es. chunk-B4MPGYno.js): contenuto immutabile. */
const HASHED = /-[A-Za-z0-9_]{8}\.(js|css|woff2?|svg|png|jpg|webp)$/;

/**
 * Serve il build Angular dallo stesso servizio dell'API (unico dominio):
 * file statici e fallback SPA su index.html per le rotte del client.
 * Tutto ciò che inizia con /api resta all'API, anche se non esiste (404 JSON).
 */
export function serveFrontend(app: INestApplication, directory: string): void {
  const root = resolve(directory);
  const index = join(root, 'index.html');
  if (!existsSync(index)) {
    throw new Error(
      `FRONTEND_DIST_DIR non contiene index.html: ${root}. Esegui il build del frontend.`,
    );
  }
  const express = app as NestExpressApplication;

  express.useStaticAssets(root, {
    index: false,
    redirect: false,
    setHeaders: (res, file) => {
      res.setHeader(
        'Cache-Control',
        HASHED.test(basename(file))
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      );
    },
  });

  express.use((req: Request, res: Response, next: NextFunction) => {
    const api = req.path === '/api' || req.path.startsWith('/api/');
    const page =
      (req.method === 'GET' || req.method === 'HEAD') &&
      !/\.[a-z0-9]+$/i.test(req.path) &&
      req.accepts(['html', 'json']) === 'html';
    if (api || !page) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
}
