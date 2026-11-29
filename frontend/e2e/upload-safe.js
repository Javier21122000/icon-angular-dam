async (page) => {
  const base = __BASE__,
    root = __OUTPUT__,
    prefix = __PREFIX__ + 'transfer-' + Date.now();
  const results = [],
    responses = [];
  let blockedAnalysis = 0;
  const assert = (value, message) => {
    if (!value) throw new Error(message);
  };
  // Deliberate fault injection only for AI: upload/storage/media remain real.
  await page.route('**/analyze', (route) => {
    blockedAnalysis++;
    return route.abort('blockedbyclient');
  });
  page.on('response', (res) => {
    if (new URL(res.url()).pathname === '/api/assets' && res.request().method() === 'POST')
      responses.push(res.status());
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/login');
  await page.locator('#email').fill(__EMAIL__);
  await page.locator('#password').fill(__PASSWORD__);
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();
  await page.waitForURL('**/assets');
  await page.locator('#files').waitFor({ state: 'attached' });
  await page.locator('input[name=q]').fill(prefix);
  await page.waitForURL((u) => u.searchParams.get('q') === prefix);
  await page.waitForFunction(() => !document.querySelector('.skeleton-grid'));
  const images = await page.evaluate(() => {
    window.__iconProgress = [];
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData)
        this.upload.addEventListener('progress', (e) =>
          window.__iconProgress.push({ loaded: e.loaded, total: e.total }),
        );
      return send.call(this, body);
    };
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f0f0f2';
    ctx.fillRect(0, 0, 1200, 1600);
    ctx.fillStyle = '#242426';
    ctx.fillRect(350, 400, 500, 800);
    ctx.fillRect(190, 420, 820, 220);
    return {
      jpeg: canvas.toDataURL('image/jpeg', 0.9).split(',')[1],
      png: canvas.toDataURL('image/png').split(',')[1],
    };
  });
  await page.locator('#files').setInputFiles([
    {
      name: prefix + '-non-confidential-still-life-long-filename-shirt.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(images.jpeg, 'base64'),
    },
    {
      name: prefix + '-non-confidential-still-life.png',
      mimeType: 'image/png',
      buffer: Buffer.from(images.png, 'base64'),
    },
    { name: prefix + '-invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('Not an image') },
  ]);
  await page.waitForFunction(() =>
    document
      .querySelector('.queue')
      ?.textContent.includes('2 caricate, 1 non caricate, 0 in corso.'),
  );
  await page.waitForFunction(
    () =>
      !Array.from(document.querySelectorAll('.queue-row')).some((el) =>
        el.textContent.includes('Analisi in corso'),
      ),
  );
  assert(responses.filter((s) => s === 201).length === 2, 'Expected two real 201 uploads');
  assert(
    responses.some((s) => s === 415 || s === 422),
    'Invalid content not rejected',
  );
  const progress = await page.evaluate(() => window.__iconProgress);
  assert(
    progress.some((e) => e.loaded > 0 && e.total > 0),
    'No real XHR progress observed',
  );
  assert(
    (await page.locator('.overall progress').getAttribute('value')) === '100',
    'Overall transfer incomplete',
  );
  assert(
    blockedAnalysis === 2,
    'Automatic analysis was not attempted once for each uploaded asset',
  );
  await page.screenshot({ path: root + '/upload-real-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.queue').scrollIntoViewIfNeeded();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.screenshot({ path: root + '/upload-real-mobile.png' });
  results.push({
    name: 'multiple real upload and invalid-content isolation',
    result: 'PASS',
    statuses: responses,
    assetsCreated: 2,
    fixturePrefix: prefix,
  });
  results.push({
    name: 'individual XHR progress and weighted total, terminal upload distinct from AI',
    result: 'PASS',
    progressEvents: progress.length,
    totalPercent: 100,
  });
  results.push({
    name: 'cost guard (AI deliberately blocked, no success simulated)',
    result: 'PASS',
    blockedAnalysisRequests: blockedAnalysis,
    providerCalls: 0,
  });
  return results;
};
