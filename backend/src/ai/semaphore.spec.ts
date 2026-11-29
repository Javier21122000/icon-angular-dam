import { Semaphore } from './semaphore.js';

it('Semaphore non supera mai il limite di operazioni contemporanee', async () => {
  const sem = new Semaphore(2);
  let active = 0;
  let peak = 0;
  const task = () =>
    sem.run(async () => {
      peak = Math.max(peak, ++active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
    });
  await Promise.all(Array.from({ length: 10 }, task));
  expect(peak).toBe(2);
});
