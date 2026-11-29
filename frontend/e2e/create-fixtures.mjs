// QA only: uses Sharp already installed with the backend, without changing it.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const sharp = createRequire(new URL('../../backend/package.json', import.meta.url))('sharp');
const output = resolve(process.argv[2] || '/tmp/icon-qa-fixtures');
const prefix = process.argv[3] || 'qa-icon-';
if (!/^[a-zA-Z0-9-]+$/.test(prefix)) throw new Error('Use a simple unique test prefix');
mkdirSync(output, { recursive: true });
const shapes = {
  shirt: '<path d="M220 120 L150 150 90 280 165 320 200 250 200 600 440 600 440 250 475 320 550 280 490 150 420 120 Q320 210 220 120" fill="#242424"/>',
  bag: '<rect x="160" y="230" width="320" height="350" rx="20" fill="#ac805c"/><path d="M230 260 V180 Q320 60 410 180 V260" fill="none" stroke="#765033" stroke-width="25"/>',
  shoe: '<path d="M120 400 L190 300 320 350 400 410 520 450 Q560 540 480 540 H150 Q90 510 120 400" fill="#fdfdfd" stroke="#999" stroke-width="8"/><path d="M110 500 H530" stroke="#aaa" stroke-width="20"/>',
};
for (const [name, shape] of Object.entries(shapes)) {
  await sharp(Buffer.from(`<svg width="640" height="720" xmlns="http://www.w3.org/2000/svg"><rect width="640" height="720" fill="#e5e5e1"/>${shape}</svg>`)).jpeg({ quality: 90 }).withExif({ IFD0: { Make: 'ICON synthetic', Model: 'Test fixture' }, IFD2: { DateTimeOriginal: '2025:03:30 02:30:00' } }).toFile(`${output}/${prefix}${name}.jpg`);
}
writeFileSync(`${output}/${prefix}invalid.jpg`, 'synthetic invalid image');
const max = Number(process.env.MAX_UPLOAD_BYTES || 26214400);
if (!Number.isSafeInteger(max) || max < 1 || max > 100*1024*1024) throw new Error('QA fixture limit must be between 1 byte and 100 MiB');
writeFileSync(`${output}/${prefix}oversized.png`, Buffer.alloc(max + 1));
console.log(output);
