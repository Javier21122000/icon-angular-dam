async (page) => {
  let ai = 0;
  await page.route('**/analyze', (route) => {
    ai++;
    return route.abort();
  });
  const assert = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  await page.goto('http://127.0.0.1:4301/login');
  await page.locator('#email').fill(__EMAIL__);
  await page.locator('#password').fill(__PASSWORD__);
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();
  await page.waitForSelector('.asset-card');
  assert(
    (await page.locator('app-selection-actions').count()) === 0,
    'Context actions visible at zero',
  );
  await page.locator('.photo-selection input').first().check();
  await page.waitForSelector('app-selection-actions');
  await page.getByRole('button', { name: 'Deseleziona tutto', exact: true }).click();
  await page.locator('app-selection-actions').waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.photo-link').first().click();
  await page.waitForSelector('.canvas img');
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1024, height: 700 },
  ]) {
    await page.setViewportSize(size);
    const bounds = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      viewport: innerHeight,
      canvas: document.querySelector('.canvas').getBoundingClientRect().bottom,
      inspector: getComputedStyle(document.querySelector('aside')).overflowY,
    }));
    assert(
      bounds.height <= bounds.viewport + 1,
      'Page overflows desktop: ' + JSON.stringify(bounds),
    );
    assert(
      bounds.canvas <= bounds.viewport && bounds.inspector === 'auto',
      'Canvas/inspector bounds',
    );
  }
  const before = await page.locator('.canvas').boundingBox();
  await page.getByRole('button', { name: 'Fotografia successiva', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('.detail')?.getAttribute('aria-busy') === 'false',
  );
  const after = await page.locator('.canvas').boundingBox();
  assert(
    Math.abs(before.y - after.y) < 1 && Math.abs(before.height - after.height) < 1,
    'Canvas layout shift',
  );
  assert((await page.evaluate(() => scrollY)) === 0, 'Viewport moved');
  await page.getByRole('button', { name: 'Apri viewer a tutto schermo' }).click();
  await page.waitForSelector('app-photo-viewer dialog[open]');
  const fittedPercent = await page.locator('app-photo-viewer output').textContent();
  await page.getByRole('button', { name: 'Aumenta zoom' }).click();
  await page.waitForFunction(
    (before) => document.querySelector('app-photo-viewer output')?.textContent !== before,
    fittedPercent,
  );
  const stage = await page.locator('.stage').boundingBox();
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width / 2 + 40, stage.y + stage.height / 2 + 60);
  await page.mouse.up();
  assert(
    !(await page.locator('.stage img').getAttribute('style')).includes('translate(0px,0px)'),
    'Pan failed',
  );
  await page.getByRole('button', { name: 'Adatta', exact: true }).click();
  await page.getByRole('button', { name: '1:1', exact: true }).click();
  await page.waitForFunction(() =>
    document.querySelector('app-photo-viewer output')?.textContent.includes('100'),
  );
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(
    () => document.querySelector('.detail')?.getAttribute('aria-busy') === 'false',
  );
  assert(
    (await page.locator('app-photo-viewer dialog[open]').count()) === 1,
    'Viewer closed on navigation',
  );
  await page.keyboard.press('Escape');
  await page.locator('app-photo-viewer dialog[open]').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Mobile overflow',
  );
  await page.getByRole('button', { name: 'Apri viewer a tutto schermo' }).click();
  await page.getByRole('button', { name: 'Chiudi viewer' }).click();
  assert(ai === 0, 'AI attempted');
  return {
    result: 'PASS',
    checks:
      'context toolbar, desktop bounds 1440/1024, stable navigation, inspector, mobile 390, viewer zoom/pan/reset/navigation/Escape/close',
    providerCalls: 0,
  };
};
