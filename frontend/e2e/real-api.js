async (page) => {
  const base = __BASE__;
  const out = __OUTPUT__;
  const files = __FILES__;
  const result = { realBackend: true, mocks: false, checks: [], aiResponses: [], pageErrors: [] };
  page.on('pageerror', (error) => result.pageErrors.push(error.message));
  const listResponse = (r) =>
    new URL(r.url()).pathname === '/api/assets' && r.request().method() === 'GET';
  const applyFilters = async () => {
    await page.waitForFunction(() => {
      const form = document.querySelector('.filters'),
        params = new URL(location.href).searchParams;
      return (
        (params.get('q') || '') === form.elements.q.value &&
        (params.get('tag') || '') === form.elements.tag.value &&
        (params.get('status') || '') ===
          (form.querySelector('input[type=radio]:checked')?.value || '')
      );
    });
    await page.waitForFunction(() => !document.querySelector('.skeleton-grid'));
  };
  const backToLibrary = async () => {
    const response = page.waitForResponse(listResponse);
    await page.getByRole('link', { name: /Torna alla libreria/ }).click();
    await response;
    await page.waitForURL(/\/assets(?:\?|$)/);
    await page.locator('.result-count').waitFor();
  };
  const check = (condition, label) => {
    if (!condition) throw new Error(label);
    result.checks.push(label);
  };
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(base + '/assets');
    await page.waitForURL(/\/login/);
    check(page.url().includes('returnUrl'), 'guard anonymous access');
    await page.getByRole('button', { name: 'Accedi', exact: true }).click();
    check(
      await page.locator('#email').evaluate((el) => el === document.activeElement),
      'invalid login focuses first field',
    );
    await page.getByLabel('Email', { exact: true }).fill(__EMAIL__);
    await page.getByLabel('Password', { exact: true }).fill(__PASSWORD__);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: out + '/login-desktop.png' });
    await page.getByRole('button', { name: 'Accedi', exact: true }).click();
    await page.waitForURL('**/assets');
    await page.locator('#files').waitFor({ state: 'attached' });
    let running = 0,
      maxRunning = 0;
    const pending = new Set();
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        /\/assets\/[^/]+\/analyze$/.test(new URL(request.url()).pathname)
      ) {
        pending.add(request);
        running++;
        maxRunning = Math.max(maxRunning, running);
      }
    });
    page.on('response', async (response) => {
      const request = response.request();
      if (pending.has(request)) {
        pending.delete(request);
        running--;
        let body = {};
        try {
          body = await response.json();
        } catch {}
        result.aiResponses.push({
          status: response.status(),
          code: body.code ?? null,
          aiStatus: body.aiStatus ?? null,
          name: body.originalName ?? null,
        });
      }
    });
    page.on('requestfailed', (request) => {
      if (pending.delete(request)) running--;
    });
    await page.evaluate(() => {
      window.__iconProgress = [];
      const send = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function (body) {
        if (body instanceof FormData)
          this.upload.addEventListener('progress', (event) =>
            window.__iconProgress.push({ loaded: event.loaded, total: event.total }),
          );
        return send.call(this, body);
      };
    });
    await page.locator('#files').setInputFiles(files);
    await page.waitForFunction(
      () =>
        document
          .querySelector('.queue')
          ?.textContent.includes('3 caricate, 2 non caricate, 0 in corso.'),
      {},
      { timeout: 60000 },
    );
    check(
      (await page.locator('.queue').innerText()).includes('File troppo grande'),
      'oversized file rejected before upload',
    );
    check(
      await page.evaluate(() => window.__iconProgress.some((e) => e.loaded > 0 && e.total > 0)),
      'real XHR progress',
    );
    await page.waitForFunction(
      () =>
        !Array.from(document.querySelectorAll('.queue-row')).some((el) =>
          /Analisi in (corso|coda)/.test(el.textContent),
        ),
      {},
      { timeout: 260000 },
    );
    check(maxRunning <= 2 && result.aiResponses.length > 0, 'automatic analysis concurrency <=2');
    result.maxAnalysisConcurrency = maxRunning;
    await page.getByRole('button', { name: 'Chiudi esiti conclusi' }).click();
    await page.locator('input[name=q]').fill(__PREFIX__);
    await page.locator('app-choice').nth(1).locator('summary').click();
    await page
      .locator('app-choice')
      .nth(1)
      .getByRole('radio', { name: '12 fotografie', exact: true })
      .check();
    await applyFilters();
    await page.waitForFunction(() => document.querySelectorAll('.asset-card').length === 3);
    await page.locator('.asset-card img').first().waitFor();
    check(
      await page
        .locator('.asset-card img')
        .first()
        .evaluate((img) => img.naturalWidth > 0),
      'signed thumbnail rendered',
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: out + '/gallery-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    check(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'gallery mobile no overflow',
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: out + '/gallery-mobile.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('.photo-link').filter({ hasText: 'shirt' }).click();
    await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
    await page.waitForFunction(() => document.querySelector('.canvas img')?.naturalWidth > 0);
    check(
      (await page.locator('dl').innerText()).includes('30/03/2025 02:30:00'),
      'EXIF civil time retained through DST',
    );
    const preview = await page.locator('.canvas img').getAttribute('src');
    const media = await page.request.get(preview);
    check(media.status() === 200, 'signed preview without JWT');
    const invalid = new URL(preview);
    invalid.searchParams.set('sig', 'invalid');
    check((await page.request.get(invalid.href)).status() === 403, 'altered signature rejected');
    // Failure is a real backend outcome, never replaced by generated results.
    if (await page.getByRole('button', { name: 'Riprova analisi', exact: true }).count()) {
      result.retryAttempted = true;
      const retry = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/analyze'), {
        timeout: 140000,
      });
      await page.getByRole('button', { name: 'Riprova analisi', exact: true }).click();
      await retry;
      await page.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll('p[role=status]')).some((el) =>
            /Analisi in (corso|coda)/.test(el.textContent),
          ),
        {},
        { timeout: 140000 },
      );
    } else result.retryAttempted = false;
    await page.getByRole('button', { name: 'Approva', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Stato aggiornato.' }).waitFor();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: out + '/detail-desktop.png', fullPage: true });
    for (const width of [1920, 1280, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      check(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'detail no overflow ' + width,
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: out + '/detail-mobile.png', fullPage: true });
    const oldDetailUrl = page.url();
    await page
      .getByRole('button', { name: 'Fotografia successiva', exact: true })
      .or(page.getByRole('button', { name: 'Fotografia precedente', exact: true }))
      .first()
      .click();
    await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
    await page.waitForURL((url) => url.href !== oldDetailUrl);
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('button')).some(
        (el) => el.textContent.trim() === 'Approva' && !el.disabled,
      ),
    );
    check(true, 'neighbor has independent revision');
    await backToLibrary();
    await page.locator('app-choice').nth(0).locator('summary').click();
    await page
      .locator('app-choice')
      .nth(0)
      .getByRole('radio', { name: 'Approvate', exact: true })
      .check();
    await applyFilters();
    await page.waitForFunction(() => document.querySelectorAll('.asset-card').length === 1);
    check(
      (await page.locator('.asset-card').textContent()).includes('shirt'),
      'revision persisted and status filter',
    );
    const downloadPromise = page.waitForEvent('download');
    const exportPromise = page.waitForResponse((r) =>
      new URL(r.url()).pathname.endsWith('/assets/export.csv'),
    );
    await page.getByRole('button', { name: 'Esporta', exact: true }).click();
    await page.getByRole('radio', { name: /^Risultati filtrati/ }).check();
    await page.getByRole('button', { name: 'Scarica CSV', exact: true }).click();
    const exported = await exportPromise;
    const download = await downloadPromise;
    check(
      exported.status() === 200 &&
        exported.request().headers()['authorization']?.startsWith('Bearer '),
      'authenticated CSV download',
    );
    check(
      !new URL(exported.url()).searchParams.has('page') &&
        !new URL(exported.url()).searchParams.has('limit'),
      'CSV exports all applied filters without pagination',
    );
    const csv = await exported.text();
    check(
      csv.includes('Nome file') &&
        csv.includes('shirt') &&
        csv.includes('Approvata') &&
        !csv.includes('bag.jpg'),
      'CSV contains filtered persisted data',
    );
    result.csvFilename = download.suggestedFilename();
    await page.getByRole('button', { name: 'Chiudi esportazione' }).click();
    await page.locator('.photo-link').first().click();
    await page.getByRole('heading', { name: 'Descrizione', exact: true }).waitFor();
    const completed = result.aiResponses.some(
      (r) => r.status === 200 && r.aiStatus === 'COMPLETED' && r.name?.endsWith('shirt.jpg'),
    );
    result.aiSuccessVerified = completed;
    if (completed) {
      check(
        !(await page.locator('aside').last().innerText()).includes('Descrizione non disponibile'),
        'AI description populated',
      );
    }
    result.aiUnavailableVerified = (await page.locator('body').innerText()).includes(
      'Analisi AI non disponibile',
    );
    await backToLibrary();
    await page.locator('input[name=tag]').fill('nonexistent-qa-tag');
    await applyFilters();
    await page.getByRole('heading', { name: 'Nessuna fotografia trovata' }).waitFor();
    check(true, 'empty filtered state');
    await page.getByRole('button', { name: 'Azzera', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.asset-card').length > 0);
    if (!(await page.getByRole('button', { name: 'Successiva', exact: true }).isDisabled())) {
      await page.getByRole('button', { name: 'Successiva', exact: true }).click();
      await page.waitForURL(/page=2/);
      await page.locator('.asset-card').first().waitFor();
      check(true, 'pagination page 2');
    }
    await page.locator('.photo-link').first().focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
    check(true, 'keyboard Enter opens card');
    await backToLibrary();
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Aggiorna archivio e anteprime' }).click();
    await page.getByRole('heading', { name: 'Archivio non disponibile' }).waitFor();
    check(true, 'real offline network error state');
    await page.context().setOffline(false);
    await page.getByRole('button', { name: 'Riprova', exact: true }).click();
    await page.locator('.asset-card').first().waitFor();
    check(true, 'network recovery');
    const missing = await page.request.get(base + '/api/assets/not-a-uuid', {
      headers: { Authorization: exported.request().headers()['authorization'] },
    });
    check(missing.status() === 404, 'real missing asset API 404');
    const fallback = await page.request.get(base + '/assets/not-a-uuid');
    check(
      fallback.status() === 200 && (await fallback.text()).includes('app-root'),
      'static SPA deep-link fallback',
    );
    await page.evaluate(() => {
      history.pushState({}, '', '/assets/not-a-uuid');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.getByRole('heading', { name: 'Fotografia non disponibile' }).waitFor();
    check(true, 'real missing asset error');
    await page.getByRole('button', { name: 'Esci dallo spazio' }).click();
    await page.waitForURL('**/login');
    await page.goto(base + '/assets');
    await page.waitForURL(/\/login/);
    check(true, 'logout protects routes');
    check(result.pageErrors.length === 0, 'no JavaScript page errors');
    result.result = 'PASS';
    return result;
  } catch (error) {
    result.result = 'FAIL';
    result.error = error.message;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: out + '/failure.png', fullPage: true });
    return result;
  }
};
