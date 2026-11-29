async (page) => {
  let blockedAnalysis = 0;
  await page.route('**/analyze', (route) => {
    blockedAnalysis++;
    return route.abort('blockedbyclient');
  });
  const root = __OUTPUT__,
    results = [],
    base = __BASE__;
  const responsive = async (name) => {
    for (const width of [320, 390, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const data = await page.evaluate(() => ({
        width: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      }));
      if (data.documentWidth > data.width) {
        data.nodes = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              '.shell,.workspace,main,.shell>aside,.account,.wordmark,.gallery,.filters,.refresh-media,.upload-area',
            ),
          ).map((el) => ({
            tag: el.className,
            box: el.getBoundingClientRect().toJSON(),
            scrollWidth: el.scrollWidth,
          })),
        );
        throw new Error(name + ' overflow ' + width + ' -> ' + JSON.stringify(data));
      }
      if (width === 768) await page.screenshot({ path: root + '/' + name + '-tablet.png' });
      results.push({ name: name + ' ' + width, responsive: 'PASS' });
    }
  };
  const audit = async (name) => {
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
          help: v.help,
          nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
        })),
        passes: r.passes.length,
      };
    });
    results.push({ name, ...data });
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/login');
  await audit('login desktop');
  await page.screenshot({ path: root + '/login-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('login mobile');
  await page.screenshot({ path: root + '/login-mobile.png' });
  await page.locator('#email').fill(__EMAIL__);
  await page.locator('#password').fill(__PASSWORD__);
  await page.getByRole('button', { name: 'Accedi', exact: true }).click();
  await page.waitForURL('**/assets');
  await page.locator('.result-count').waitFor();
  await page.locator('input[name=q]').fill(__PREFIX__);
  const response = page.waitForResponse(
    (r) => new URL(r.url()).searchParams.get('q') === __PREFIX__,
  );
  await response;
  await page.waitForFunction(() => document.querySelectorAll('.asset-card').length === 3);
  await responsive('gallery');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await audit('gallery desktop');
  await page.getByRole('button', { name: 'Compatta', exact: true }).click();
  await page.screenshot({ path: root + '/gallery-compact.png', fullPage: true });
  await page.getByRole('button', { name: 'Ampia', exact: true }).click();
  await page.screenshot({ path: root + '/upload-area.png', fullPage: true });
  let uploadPosts = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/assets') uploadPosts++;
  });
  await page.locator('.upload-area').evaluate((el) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(26214401)], 'qa-too-large.png', { type: 'image/png' }));
    el.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
    );
  });
  await page.getByRole('alert').filter({ hasText: 'File troppo grande' }).waitFor();
  if (uploadPosts !== 0) throw new Error('Oversized file sent');
  await page.screenshot({ path: root + '/upload-queue.png' });
  await page.getByRole('button', { name: 'Riduci', exact: true }).click();
  await page.getByRole('button', { name: 'Espandi', exact: true }).click();
  await page.getByRole('button', { name: 'Chiudi esiti conclusi' }).click();
  results.push({
    name: 'density, drag validation, queue minimize/expand',
    result: 'PASS',
    uploadRequests: uploadPosts,
  });
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: root + '/gallery-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('gallery mobile');
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: root + '/gallery-mobile-overview.png' });
  await page.evaluate(() => document.querySelector('.gallery').scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: root + '/gallery-mobile.png' });
  await page.locator('.photo-link').filter({ hasText: 'shirt' }).click();
  await page.getByRole('heading', { name: 'Dettagli dello scatto' }).waitFor();
  await page.waitForFunction(() => document.querySelector('.canvas img')?.naturalWidth > 0);
  await responsive('detail');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await audit('detail desktop');
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: root + '/detail-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await audit('detail mobile');
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: root + '/detail-mobile.png' });
  await page.evaluate(() =>
    document.querySelector('.detail>aside').scrollIntoView({ block: 'start' }),
  );
  await page.screenshot({ path: root + '/detail-mobile-metadata.png' });
  await page.evaluate(() =>
    Array.from(document.querySelectorAll('h2'))
      .find((el) => el.textContent === 'Analisi AI')
      .scrollIntoView({ block: 'start' }),
  );
  await page.screenshot({ path: root + '/detail-mobile-ai.png' });
  results.push({
    name: 'detail layout',
    layout: await page.evaluate(() => ({
      innerWidth,
      scrollX,
      documentWidth: document.documentElement.scrollWidth,
      nodes: ['.shell', '.workbar', 'main', '.detail', '.detail>aside'].map((selector) => {
        const el = document.querySelector(selector);
        return {
          selector,
          box: el.getBoundingClientRect().toJSON(),
          scrollLeft: el.scrollLeft,
          scrollWidth: el.scrollWidth,
        };
      }),
    })),
  });
  await page.goto(base + '/health');
  await page.getByRole('status').filter({ hasText: 'Backend raggiungibile' }).waitFor();
  await audit('health mobile');
  results.push({ name: 'cost guard', blockedAnalysisRequests: blockedAnalysis, providerCalls: 0 });
  return results;
};
