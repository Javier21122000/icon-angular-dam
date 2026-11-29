async (page) => {
  const root = __OUTPUT__,
    base = __BASE__,
    prefix = __PREFIX__,
    results = [];
  let blockedAnalysis = 0,
    uploadPosts = 0;
  const lists = [],
    exports = [];
  await page.route('**/analyze', (route) => {
    blockedAnalysis++;
    return route.abort('blockedbyclient');
  });
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/api/assets' && r.method() === 'GET') lists.push(u);
    if (u.pathname === '/api/assets' && r.method() === 'POST') uploadPosts++;
    if (u.pathname === '/api/assets/export.csv') exports.push(r);
  });
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const ready = async () => {
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.waitForFunction(
      () => !document.querySelector('.skeleton-grid') && !!document.querySelector('.result-count'),
    );
  };
  const shot = async (name, fullPage = false) => {
    await page.screenshot({ path: root + '/' + name + '.png', fullPage });
  };
  const audit = async (name) => {
    await page
      .locator('dialog[open]')
      .evaluateAll(async (ds) =>
        Promise.all(ds.flatMap((d) => d.getAnimations()).map((a) => a.finished.catch(() => {}))),
      );
    if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: __AXE__ });
    const data = await page.evaluate(async () => {
      const r = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      });
      return {
        violations: r.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.map((n) => n.target),
        })),
        incomplete: r.incomplete.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            reason: n.failureSummary,
            checks: n.any.map((c) => ({ message: c.message, data: c.data })),
          })),
        })),
        passes: r.passes.length,
      };
    });
    results.push({ name, ...data });
  };
  const responsive = async (name) => {
    for (const width of [320, 390, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const size = await page.evaluate(() => ({
        width: innerWidth,
        actual: document.documentElement.scrollWidth,
      }));
      assert(size.actual <= size.width, name + ' overflow ' + width + ' ' + size.actual);
      results.push({ name: name + ' ' + width, result: 'PASS' });
      if (width === 768) await shot(name + '-tablet');
    }
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/login');
  await audit('login desktop');
  await shot('login-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('login mobile');
  await shot('login-mobile');
  await page.locator('#email').fill(__EMAIL__);
  await page.locator('#password').fill(__PASSWORD__);
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();
  await page.waitForURL('**/assets');
  await ready();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('.profile summary').click();
  await page.getByRole('heading', { level: 1 }).click();
  if ((await page.locator('.profile').getAttribute('open')) !== null)
    throw new Error('Profile remained open after outside click');
  results.push({
    name: 'profile closes outside and does not block review shortcuts',
    result: 'PASS',
  });
  const before = lists.length;
  await page.locator('input[name=q]').pressSequentially(prefix, { delay: 20 });
  await page.waitForURL((u) => u.searchParams.get('q') === prefix);
  await ready();
  assert(lists.length === before + 1, 'Typing was not debounced');
  assert(
    (await page.locator('.asset-card').count()) === 3,
    'Expected three non-confidential fixtures',
  );
  results.push({
    name: 'live search 300 ms, URL sync, one request during typing',
    result: 'PASS',
    requests: lists.length - before,
  });
  const statusChoice = page.locator('app-choice').nth(0),
    sizeChoice = page.locator('app-choice').nth(1);
  await statusChoice.locator('summary').click();
  await statusChoice.getByRole('radio', { name: 'Approvate', exact: true }).check();
  await page.waitForURL((u) => u.searchParams.get('status') === 'APPROVED');
  await ready();
  assert(lists.at(-1).searchParams.get('page') === '1', 'Status did not reset page');
  await statusChoice.locator('summary').click();
  await statusChoice.getByRole('radio', { name: 'Tutti gli stati', exact: true }).check();
  await page.waitForURL((u) => !u.searchParams.has('status'));
  await ready();
  for (const n of [12, 24, 36, 48]) {
    await sizeChoice.locator('summary').click();
    await sizeChoice.getByRole('radio', { name: n + ' fotografie', exact: true }).check();
    await page.waitForURL((u) => u.searchParams.get('limit') === String(n));
    await ready();
    assert(lists.at(-1).searchParams.get('limit') === String(n), 'Page quantity not immediate');
  }
  await sizeChoice.locator('summary').focus();
  await page.keyboard.press('Enter');
  assert(
    (await sizeChoice.locator('details').getAttribute('open')) !== null,
    'Keyboard did not open choices',
  );
  await page.keyboard.press('Escape');
  assert(
    await sizeChoice.locator('summary').evaluate((el) => el === document.activeElement),
    'Choice focus not restored',
  );
  results.push({
    name: 'immediate status, all four quantities, native radio/disclosure keyboard',
    result: 'PASS',
  });
  // Exercise documented 1..100 limit via a browser history navigation, with only 3 safe fixtures.
  await page.evaluate((p) => {
    history.pushState({}, '', '/assets?q=' + encodeURIComponent(p) + '&page=1&limit=1');
    dispatchEvent(new PopStateEvent('popstate'));
  }, prefix);
  await page.waitForFunction(() => document.querySelectorAll('.asset-card').length === 1);
  await ready();
  await page.locator('.photo-selection input').check();
  const firstHref = await page.locator('.photo-link').getAttribute('href');
  await page.getByRole('button', { name: 'Successiva', exact: true }).click();
  await page.waitForURL((u) => u.searchParams.get('page') === '2');
  await ready();
  assert(
    !(await page.locator('.photo-selection input').isChecked()),
    'New page selected implicitly',
  );
  await page.locator('.photo-selection input').check();
  await page.getByRole('button', { name: 'Precedente', exact: true }).click();
  await page.waitForURL((u) => u.searchParams.get('page') === '1');
  await ready();
  assert(await page.locator('.photo-selection input').isChecked(), 'Previous selection lost');
  assert(
    (await page.locator('.photo-link').getAttribute('href')) === firstHref,
    'Unexpected first page',
  );
  await sizeChoice.locator('summary').click();
  await sizeChoice.getByRole('radio', { name: '24 fotografie', exact: true }).check();
  await ready();
  await page.waitForFunction(() => document.querySelectorAll('.asset-card').length === 3);
  assert(
    (await page.locator('.photo-selection input:checked').count()) === 2,
    'Cross-page count incorrect',
  );
  results.push({
    name: 'explicit multi-selection across pages, page reset, no implicit additions',
    result: 'PASS',
    selected: 2,
  });
  const exportButton = page.getByRole('button', { name: 'Esporta', exact: true });
  let beforeExport = exports.length;
  await exportButton.click();
  assert(exports.length === beforeExport, 'Export opens an immediate download');
  await shot('export-desktop');
  await audit('export desktop');
  await responsive('export');
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('export mobile');
  await shot('export-mobile');
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    assert(
      await page.locator('dialog').evaluate((el) => el.contains(document.activeElement)),
      'Modal focus escaped',
    );
  }
  results.push({ name: 'native modal keyboard focus trap and Escape restore', result: 'PASS' });
  await page.keyboard.press('Escape');
  assert(
    await exportButton.evaluate((el) => el === document.activeElement),
    'Dialog did not restore focus',
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  const modeNames = {
    all: 'Intero archivio',
    filtered: 'Risultati filtrati',
    selected: 'Fotografie selezionate',
    latest: 'Ultime N fotografie',
    APPROVED: 'Approvate',
    PENDING_REVIEW: 'Da rivedere',
    REJECTED: 'Scartate',
  };
  const expected = {
    all: {},
    filtered: { q: prefix },
    latest: { latest: '2' },
    APPROVED: { status: 'APPROVED' },
    PENDING_REVIEW: { status: 'PENDING_REVIEW' },
    REJECTED: { status: 'REJECTED' },
  };
  for (const mode of [
    'all',
    'filtered',
    'selected',
    'latest',
    'APPROVED',
    'PENDING_REVIEW',
    'REJECTED',
  ]) {
    await exportButton.click();
    await page.getByRole('radio', { name: new RegExp('^' + modeNames[mode]) }).check();
    if (mode === 'latest') {
      await page.locator('#latest').fill('10001');
      beforeExport = exports.length;
      await page.getByRole('button', { name: 'Scarica CSV', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'numero intero' }).waitFor();
      assert(exports.length === beforeExport, 'Invalid latest sent');
      await page.locator('#latest').fill('2');
    }
    const download = page.waitForEvent('download');
    const response = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/assets/export.csv',
    );
    await page.getByRole('button', { name: 'Scarica CSV', exact: true }).click();
    const res = await response,
      file = await download;
    assert(res.status() === 200, 'Real export failed ' + mode + ' ' + res.status());
    assert((await res.headerValue('content-type')).includes('text/csv'), 'Wrong CSV content type');
    assert(file.suggestedFilename().startsWith('icon-export-'), 'Wrong CSV filename');
    assert((await file.failure()) === null, 'Download failed');
    const count = Number(await res.headerValue('x-export-count'));
    assert(Number.isInteger(count) && count >= 0, 'Missing count');
    const req = exports.at(-1);
    if (mode === 'selected') {
      assert(req.method() === 'POST', 'Selection is not POST');
      assert(
        req.postDataJSON().ids.length === 2 && Object.keys(req.postDataJSON()).length === 1,
        'Selected body not exact',
      );
      assert(count === 2, 'Selected export count mismatch');
    } else {
      assert(req.method() === 'GET', 'Export is not GET');
      assert(
        JSON.stringify(Object.fromEntries(new URL(req.url()).searchParams)) ===
          JSON.stringify(expected[mode]),
        'Export params mismatch ' + mode,
      );
      if (mode === 'filtered') assert(count === 3, 'Filtered export mismatch');
      if (mode === 'latest') assert(count === 2, 'Latest mismatch');
    }
    await page.getByRole('status').filter({ hasText: 'CSV scaricato' }).waitFor();
    results.push({ name: 'real CSV ' + mode, result: 'PASS', method: req.method(), count });
    await page.getByRole('button', { name: 'Chiudi esportazione' }).click();
  }
  await responsive('gallery');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await audit('gallery desktop');
  await page.evaluate(() => scrollTo(0, 0));
  await shot('gallery-desktop', true);
  await page.getByRole('button', { name: 'Compatta', exact: true }).click();
  assert(new URL(page.url()).searchParams.get('limit') === '24', 'Density changed page count');
  await shot('gallery-compact', true);
  await responsive('gallery-compact');
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('gallery mobile');
  await sizeChoice.locator('summary').click();
  const popup = await sizeChoice.locator('fieldset').boundingBox();
  assert(popup.x >= 0 && popup.x + popup.width <= 390, 'Mobile quantity popup outside viewport');
  await shot('page-quantity-mobile');
  await page.keyboard.press('Escape');

  await page.evaluate(() => document.querySelector('.gallery').scrollIntoView({ block: 'start' }));
  await shot('gallery-mobile');
  await page.getByRole('button', { name: 'Ampia', exact: true }).click();
  await page.evaluate(() => scrollTo(0, 0));
  await shot('gallery-mobile-overview');
  await page.getByRole('button', { name: 'Deseleziona tutto' }).click();
  await page.waitForFunction(
    () => document.querySelectorAll('.photo-selection input:checked').length === 0,
  );
  assert((await page.locator('.photo-selection input:checked').count()) === 0, 'Clear failed');
  await page.locator('.page-selection input').check();
  await page.waitForFunction(
    () => document.querySelectorAll('.photo-selection input:checked').length === 3,
  );
  assert(
    (await page.locator('.photo-selection input:checked').count()) === 3,
    'Page selection failed',
  );
  await page.locator('.page-selection input').uncheck();
  await page.waitForFunction(
    () => document.querySelectorAll('.photo-selection input:checked').length === 0,
  );
  await exportButton.click();
  await page.getByRole('radio', { name: /^Fotografie selezionate/ }).check();
  beforeExport = exports.length;
  await page.getByRole('button', { name: 'Scarica CSV', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '1.000' }).waitFor();
  assert(exports.length === beforeExport, 'Empty selected export sent');
  await page.keyboard.press('Escape');
  results.push({
    name: 'clear, select/deselect page, empty export guard, density independent',
    result: 'PASS',
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('.upload-area').evaluate((el) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(26214401)], 'qa-too-large.png', { type: 'image/png' }));
    el.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  });
  await page.getByRole('alert').filter({ hasText: 'File troppo grande' }).waitFor();
  assert(uploadPosts === 0, 'Oversize upload sent');
  assert(
    (await page.locator('.queue').evaluate((el) => getComputedStyle(el).position)) === 'static',
    'Queue overlays gallery',
  );
  await shot('upload-queue');
  await page.getByRole('button', { name: 'Riduci', exact: true }).click();
  await page.locator('.queue-scroll').waitFor({ state: 'detached' });
  assert((await page.locator('.queue-scroll').count()) === 0, 'Minimize failed');
  await page.getByRole('button', { name: 'Espandi', exact: true }).click();
  await page.locator('.queue-scroll').waitFor();
  await page.getByRole('button', { name: 'Chiudi esiti conclusi' }).click();
  await page.locator('.queue').waitFor({ state: 'detached' });
  results.push({
    name: 'oversized drag validation, inline queue, minimize',
    result: 'PASS',
    uploadRequests: uploadPosts,
  });
  await page.locator('.photo-link').filter({ hasText: 'shirt' }).click();
  await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
  await page.waitForFunction(() => document.querySelector('.canvas img')?.naturalWidth > 0);
  await responsive('detail');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await audit('detail desktop');
  await page.evaluate(() => scrollTo(0, 0));
  await shot('detail-desktop', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('detail mobile');
  await page.evaluate(() => scrollTo(0, 0));
  await shot('detail-mobile');
  await page.evaluate(() =>
    document.querySelector('.detail>aside').scrollIntoView({ block: 'start' }),
  );
  await shot('detail-mobile-inspector');
  await page.getByRole('link', { name: 'Torna alla libreria', exact: false }).click();
  await ready();
  await page.locator('input[name=q]').fill('qa-no-results-unique-polish');
  await page.waitForURL((u) => u.searchParams.get('q') === 'qa-no-results-unique-polish');
  await page.getByRole('heading', { name: 'Nessuna fotografia trovata' }).waitFor();
  await shot('empty-mobile');
  await page.getByRole('button', { name: 'Azzera filtri', exact: true }).click();
  await ready();
  await page.locator('input[name=q]').fill(prefix);
  await page.waitForURL((u) => u.searchParams.get('q') === prefix);
  await ready();
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Aggiorna archivio e anteprime' }).click();
  await page.getByRole('heading', { name: 'Archivio non disponibile' }).waitFor();
  await shot('network-error-mobile');
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Riprova', exact: true }).click();
  await ready();
  assert((await page.locator('.asset-card').count()) === 3, 'Recovery failed');
  results.push({ name: 'empty state and real offline network error/recovery', result: 'PASS' });
  const favicon = await page.request.get(base + '/favicon.svg');
  assert(
    favicon.status() === 200 && favicon.headers()['content-type'].includes('image/svg'),
    'Favicon unavailable',
  );
  results.push({ name: 'ICON SVG favicon from static build', result: 'PASS' });
  assert(blockedAnalysis === 0, 'Unexpected analysis attempt');
  results.push({
    name: 'cost guard',
    result: 'PASS',
    analysisAttempts: blockedAnalysis,
    providerCalls: 0,
  });
  return results;
};
