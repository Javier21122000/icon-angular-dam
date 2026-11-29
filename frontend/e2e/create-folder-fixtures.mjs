// Public synthetic QA data only. Uses the existing backend Sharp dependency read-only.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const sharp = createRequire(new URL('../../backend/package.json', import.meta.url))('sharp');
const root = resolve(process.argv[2] || '/tmp/icon-folder-fixtures');
const prefix = process.argv[3] || `qa-manual-${Date.now()}-`;
if (!/^[a-zA-Z0-9-]+$/.test(prefix)) throw new Error('Use a unique simple QA prefix');
for (const path of ['select/nested/deep', 'select/empty', 'drop/nested'])
  mkdirSync(root + '/' + path, { recursive: true });
const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#eeeeef"/><path fill="#252527" d="M300 250 170 350l100 160 60-35v450h240V475l60 35 100-160-130-100c-60 70-140 70-200 0z"/></svg>',
);
await sharp(svg)
  .jpeg()
  .toFile(root + '/select/' + prefix + '01.jpg');
await sharp(svg)
  .png()
  .toFile(root + '/select/nested/deep/' + prefix + '02.png');
await sharp(svg)
  .jpeg()
  .toFile(root + '/drop/nested/' + prefix + '03.jpg');
writeFileSync(root + '/select/' + prefix + 'rejected.txt', 'Not an image');
writeFileSync(root + '/drop/nested/' + prefix + 'rejected.dat', 'Invalid image');
console.log(`Synthetic folders ready: ${root}; prefix: ${prefix}`);
