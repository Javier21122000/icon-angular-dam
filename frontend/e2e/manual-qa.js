async (page) => {
  const base = __BASE__,
    out = __OUTPUT__,
    prefix = __PREFIX__,
    fixture = __FIXTURE_ROOT__,
    results = [];
  let blockedAI = 0,
    deleteRequests = 0,
    renameRequests = 0;
  const statuses = [];
  const check = (ok, label, extra = {}) => {
    if (!ok) throw new Error(label + ' ' + JSON.stringify(extra));
    results.push({ name: label, result: 'PASS', ...extra });
  };
  const ready = async () => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    await page.waitForFunction(() => !document.querySelector('.skeleton-grid'));
  };
  const shot = async (name) => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    await page.screenshot({ path: out + '/' + name + '.png' });
  };
  const audit = async (name) => {
    // Audit all scrollable queue rows, including text normally clipped by the viewport.
    // Restore the real layout before screenshots and interaction checks.
    const originalScroll = await page.evaluate(() => scrollY);
    const queueStyle = await page.locator('.queue-scroll').evaluateAll((nodes) =>
      nodes.map((el) => {
        const old = el.style.maxHeight;
        el.style.maxHeight = 'none';
        return old;
      }),
    );
    await page
      .locator('dialog[open]')
      .evaluateAll((ds) =>
        Promise.all(ds.flatMap((d) => d.getAnimations()).map((a) => a.finished.catch(() => {}))),
      );
    if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: __AXE__ });
    const data = await page.evaluate(async () => {
      const r = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      });
      return {
        violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
        incomplete: r.incomplete.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      };
    });
    await page
      .locator('.queue-scroll')
      .evaluateAll(
        (nodes, styles) => nodes.forEach((el, i) => (el.style.maxHeight = styles[i])),
        queueStyle,
      );
    await page.evaluate((y) => scrollTo(0, y), originalScroll);
    results.push({
      name,
      ...data,
      ...(queueStyle.length
        ? { queueContrastScope: 'all rows temporarily expanded, real layout restored' }
        : {}),
    });
  };
  // Only AI is fault-injected, never uploaded files, CRUD, listing or media.
  await page.route('**/analyze', (route) => {
    blockedAI++;
    return route.fulfill({
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '3600' },
      body: JSON.stringify({ code: 'AI_SUSPENDED', message: 'QA: quota protected' }),
    });
  });
  page.on('request', (r) => {
    if (r.method() === 'DELETE') deleteRequests++;
    if (r.method() === 'PATCH' && new URL(r.url()).pathname.endsWith('/name')) renameRequests++;
  });
  page.on('response', (r) => {
    if (r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/assets')
      statuses.push(r.status());
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/login');
  await page.locator('#email').fill(__EMAIL__);
  await page.locator('#password').fill(__PASSWORD__);
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();
  await page.waitForURL('**/assets');
  await ready();
  await page.locator('input[name=q]').fill(prefix);
  await page.waitForURL((u) => u.searchParams.get('q') === prefix);
  await ready();
  check(
    (await page.locator('.asset-card').count()) === 0,
    'test starts with a fresh non-confidential fixture prefix',
  );
  check(
    !(await page.getByText('Operatore demo', { exact: true }).count()),
    'demo name absent; discreet profile present',
  );
  await page.evaluate(() => {
    window.__qaProgress = [];
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof FormData)
        this.upload.addEventListener('progress', (e) =>
          window.__qaProgress.push({ loaded: e.loaded, total: e.total }),
        );
      return send.call(this, body);
    };
  });
  await page.locator('#folders').setInputFiles(fixture + '/select');
  await page.waitForFunction(() =>
    document
      .querySelector('.batch-summary')
      ?.textContent.includes('2 caricate, 1 non caricate, 0 in corso.'),
  );
  check(true, 'native directory selection includes nested files and isolates invalid content');
  const drop = page.locator('.upload-area');
  await drop.scrollIntoViewIfNeeded();
  const box = await drop.boundingBox(),
    cdp = await page.context().newCDPSession(page);
  const drag = { items: [], files: [fixture + '/drop'], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop'])
    await cdp.send('Input.dispatchDragEvent', {
      type,
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      data: drag,
    });
  await page.waitForFunction(() =>
    document
      .querySelector('.batch-summary')
      ?.textContent.includes('3 caricate, 2 non caricate, 0 in corso.'),
  );
  check(true, 'native CDP directory drag reads real nested FileSystemEntry objects');
  check(
    statuses.filter((s) => s === 201).length === 3 &&
      statuses.filter((s) => s === 415 || s === 422).length === 2,
    'real API mixed folder batch',
    { statuses },
  );
  check(
    (await page.locator('.file-transfer progress').count()) === 5,
    'real per-file progress retained for every terminal state',
  );
  check(
    (await page.locator('.file-heading .success').count()) === 3 &&
      (await page.locator('.file-heading .failure').count()) === 2,
    'SVG success and rejection indicators',
  );
  check(
    (await page.locator('.queue').innerText()).includes('Lotto concluso con file rifiutati.'),
    'mixed batch is not presented as complete success',
  );
  check(
    !(await page.getByText(/Controlla la connessione/).count()),
    'directory drop produces no connection error',
  );
  check(
    (await page.locator('.file-heading small').filter({ hasText: 'nested' }).count()) > 0,
    'relative subfolder paths visible',
  );
  check(
    await page.evaluate(() => window.__qaProgress.some((e) => e.loaded > 0 && e.total > 0)),
    'real XHR upload progress observed',
  );
  await page.getByRole('button', { name: /^Solo problematici/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.queue-row').length === 2);
  check(true, 'problem filter isolates only rejected files while AI waits');
  await page.getByRole('button', { name: /^Mostra tutti/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.queue-row').length === 5);
  await audit('upload desktop');
  await shot('upload-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('upload mobile');
  await shot('upload-mobile');
  await page.getByRole('button', { name: 'Riduci', exact: true }).click();
  await page.locator('.queue-scroll').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Espandi', exact: true }).click();
  await page.locator('.queue-scroll').waitFor();
  await page.getByRole('button', { name: 'Chiudi esiti conclusi' }).click();
  await page.locator('.queue').waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate((p) => {
    history.pushState({}, '', '/assets?q=' + encodeURIComponent(p) + '&page=1&limit=1');
    dispatchEvent(new PopStateEvent('popstate'));
  }, prefix);
  await page.waitForFunction(() => document.querySelectorAll('.asset-card').length === 1);
  await ready();
  await page.locator('.photo-selection input').check();
  await page.locator('.photo-link').scrollIntoViewIfNeeded();
  await page
    .locator('.photo-link')
    .evaluate((el) =>
      el.addEventListener('click', () => (window.__qaSavedScroll = scrollY), { once: true }),
    );
  await page.locator('.photo-link').click();
  const savedScroll = await page.evaluate(() => window.__qaSavedScroll);
  await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
  await page.getByText('1 di 3', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('.canvas img')?.naturalWidth > 0);
  await audit('review desktop');
  await shot('review-desktop');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const toolbar = await page.locator('.review-toolbar').boundingBox();
  check(
    toolbar.y >= 0 && toolbar.y <= 20,
    'grouped review toolbar remains reachable while scrolling',
  );
  await shot('review-sticky-desktop');
  const reviewResponse = page.waitForResponse(
    (r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname.endsWith('/status'),
  );
  await page.getByRole('button', { name: 'Approva', exact: true }).click();
  check((await reviewResponse).status() === 200, 'review persists through real API');
  await page.locator('header app-review-status .APPROVED').waitFor();
  await page.locator('main').focus();
  await page.getByText('1 di 3', { exact: true }).waitFor();
  await page.keyboard.press('ArrowRight');
  await page.waitForURL((u) => u.searchParams.get('page') === '2');
  await page.getByText('2 di 3', { exact: true }).waitFor();
  check(true, 'ArrowRight crosses page boundary with filters and total');
  await page.locator('main').focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForURL((u) => u.searchParams.get('page') === '1');
  await page.getByText('1 di 3', { exact: true }).waitFor();
  check(true, 'ArrowLeft returns across pages');
  const originalName = await page.locator('dd').first().innerText(),
    originalURL = page.url();
  await page.getByRole('button', { name: 'Rinomina fotografia', exact: true }).click();
  await page.locator('#photo-name').waitFor();
  await page.locator('#photo-name').fill('bad/name');
  await page.keyboard.press('ArrowRight');
  check(
    page.url() === originalURL,
    'Arrow shortcuts ignored during name entry and modal interaction',
  );
  const beforeRename = renameRequests;
  await page.getByRole('button', { name: 'Salva nome', exact: true }).click();
  await page.getByRole('alert').waitFor();
  check(renameRequests === beforeRename, 'invalid rename rejected before HTTP');
  await page.locator('#photo-name').fill(prefix + '-rinominata');
  await audit('rename desktop');
  await shot('rename-desktop');
  const renamedResponse = page.waitForResponse(
    (r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname.endsWith('/name'),
  );
  await page.getByRole('button', { name: 'Salva nome', exact: true }).click();
  const renamed = await (await renamedResponse).json();
  check(
    renamed.displayName.startsWith(prefix + '-rinominata.') &&
      renamed.originalName === originalName,
    'real rename changes displayName only and appends extension',
  );
  await page.getByRole('heading', { level: 1, name: renamed.displayName, exact: true }).waitFor();
  await page.getByRole('link', { name: 'Torna alla libreria', exact: true }).click();
  await ready();
  await page.waitForFunction(() => document.querySelector('.photo-selection input')?.checked);
  await page.waitForFunction(
    (y) =>
      Math.abs(
        scrollY - Math.min(y, Math.max(0, document.documentElement.scrollHeight - innerHeight)),
      ) < 3,
    savedScroll,
  );
  const restored = await page.evaluate(() => scrollY);
  check(
    Math.abs(savedScroll - restored) < 3,
    'gallery filters, selection and scroll position restored',
    { savedScroll, restored },
  );
  await page.locator('.photo-link').click();
  await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
  await page.getByText('1 di 3', { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('review mobile');
  await shot('review-mobile');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const mobileBar = await page.locator('.review-toolbar').boundingBox();
  check(mobileBar.y >= 0 && mobileBar.y <= 16, 'mobile review toolbar stays reachable');
  await shot('review-sticky-mobile');
  await page.getByRole('button', { name: 'Elimina fotografia', exact: true }).click();
  await page.getByRole('heading', { name: 'Elimina definitivamente', exact: true }).waitFor();
  await audit('delete mobile');
  await shot('delete-mobile');
  const beforeDelete = deleteRequests;
  await page.getByRole('button', { name: 'Annulla', exact: true }).click();
  check(deleteRequests === beforeDelete, 'delete cancellation does not call API');
  await page.getByRole('button', { name: 'Elimina fotografia', exact: true }).click();
  const deleteResponse = page.waitForResponse((r) => r.request().method() === 'DELETE');
  check(
    (await page.getByRole('dialog').innerText()).includes('Non potrai annullare'),
    'explicit irreversible deletion warning',
  );
  await page.getByRole('button', { name: 'Elimina definitivamente', exact: true }).click();
  check((await deleteResponse).status() === 204, 'real delete returns 204');
  await page.getByText('1 di 2', { exact: true }).waitFor();
  check(
    !(await page
      .getByRole('heading', { level: 1, name: renamed.displayName, exact: true })
      .count()),
    'delete navigates to next surviving photograph',
  );
  const reject = page.waitForResponse(
    (r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname.endsWith('/status'),
  );
  await page.getByRole('button', { name: 'Scarta', exact: true }).click();
  await reject;
  await page.locator('header app-review-status .REJECTED').waitFor();
  await page.getByRole('link', { name: 'Torna alla libreria', exact: true }).click();
  await ready();
  check(
    !(await page.getByRole('button', { name: 'Deseleziona tutto' }).count()),
    'deleted ID removed from selection',
  );
  await page.locator('.gallery app-review-status .REJECTED').waitFor();
  await audit('gallery mobile');
  await shot('gallery-mobile');
  // Delete only the three assets created by this suite. Never touch other catalog items.
  for (let i = 0; i < 2; i++) {
    await page.locator('.photo-link').first().click();
    await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
    const name = await page.getByRole('heading', { level: 1 }).innerText();
    check(name.startsWith(prefix), 'cleanup restricted to non-confidential fixture prefix');
    await page.getByRole('button', { name: 'Elimina fotografia', exact: true }).click();
    const response = page.waitForResponse((r) => r.request().method() === 'DELETE');
    await page.getByRole('button', { name: 'Elimina definitivamente', exact: true }).click();
    check((await response).status() === 204, 'fixture cleanup deletion');
    if (i === 0) {
      await page.getByText('1 di 1', { exact: true }).waitFor();
      await page.getByRole('link', { name: 'Torna alla libreria', exact: true }).click();
      await ready();
    } else {
      await page.waitForURL((u) => u.pathname === '/assets');
      await ready();
    }
  }
  check(
    (await page.locator('.asset-card').count()) === 0,
    'last deletion returns to filtered library and updates total',
  );
  for (const width of [320, 390, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    check(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'library responsive ' + width,
    );
  }
  await page.locator('.profile summary').click();
  check(
    !(await page.getByText('Operatore demo', { exact: true }).count()),
    'profile stays generic',
  );
  await page.getByRole('button', { name: 'Esci dallo spazio' }).click();
  await page.waitForURL('**/login');
  check(true, 'authentication and logout preserved');
  check(blockedAI > 0, 'cost guard', {
    blockedAIRequests: blockedAI,
    providerCalls: 0,
    aiFaultInjection: '503 AI_SUSPENDED / Retry-After 3600; no AI success simulated',
  });
  return results;
};
