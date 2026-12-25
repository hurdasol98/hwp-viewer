/* Browser tests for multi-column layout, equation rendering, document editor,
   table editing tools, and HWPX/HTML round-trip export. */
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

(async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage({ viewport: { width: 1400, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);

    // 1. Equation parser & renderer tests
    const eqRes = await page.evaluate(() => {
      const E = window.HWPViewer.Equation;
      const frac = E.render('x = {-b +- sqrt{b^2 - 4ac}} OVER {2a}', document);
      const sum = E.render('SUM FROM i=1 TO n x_i^2', document);
      const mat = E.render('PMATRIX{1 & 2 # 3 & 4}', document);
      const cases = E.render('f(x) = CASES{1 & x >= 0 # 0 & x < 0}', document);
      const greek = E.render('alpha + Alpha + SIGMA + omega', document);
      const setOp = E.render('A CAP B UNION C', document);
      const pua = E.render('P(A \uE04D B)', document);
      const intEq = E.render('INT FROM 0 TO inf e^{-x} dx', document);
      const rootEq = E.render('ROOT 3 OF {x + 1}', document);
      const vecEq = E.render('vec{v} + hat{x} + bar{y}', document);
      const empty = E.render('', document);
      return {
        fracScript: frac.dataset.eqScript,
        hasFrac: !!frac.querySelector('.hx-eq-frac'),
        hasSqrt: !!frac.querySelector('.hx-eq-sqrt'),
        fracPm: frac.textContent.includes('±'),
        hasSum: sum.textContent.includes('∑') && !!sum.querySelector('.hx-eq-bigop'),
        hasMat: !!mat.querySelector('.hx-eq-mat') && mat.querySelectorAll('.hx-eq-mat > span').length === 2,
        hasCases: !!cases.querySelector('.hx-eq-mat') && cases.textContent.includes('{') && cases.textContent.includes('≥'),
        greekText: greek.textContent,
        setNotBig: !setOp.querySelector('.hx-eq-bigop') && setOp.textContent.includes('∩') && setOp.textContent.includes('∪'),
        puaPipe: pua.textContent.includes('|'),
        intText: intEq.textContent,
        hasRootIdx: !!rootEq.querySelector('.hx-eq-root-idx') && rootEq.querySelector('.hx-eq-root-idx').textContent === '3',
        hasAccent: vecEq.querySelectorAll('.hx-eq-accent').length === 3,
        emptyFallback: empty.classList.contains('hx-eq-fallback'),
        minusPlusCase: E.lookupSymbol('MINUSPLUS') === '∓' && E.lookupSymbol('minusplus') === null,
      };
    });
    assert.equal(eqRes.hasFrac, true, 'fraction rendered');
    assert.equal(eqRes.hasSqrt, true, 'sqrt rendered');
    assert.equal(eqRes.fracPm, true, '+- mapped to ±');
    const quadCheck = await page.evaluate(() => {
      const q = HWPViewer.Equation.render('x = {-b +- sqrt{b^2 - 4ac}} OVER {2a}', document);
      const num = q.querySelector('.hx-eq-num-part')?.textContent || '';
      const den = q.querySelector('.hx-eq-den-part')?.textContent || '';
      return { num, den };
    });
    assert(!quadCheck.num.includes('x') && !quadCheck.num.includes('='), 'OVER numerator excludes preceding x =');
    assert.equal(quadCheck.den, '2a', 'OVER denominator is 2a');
    assert.equal(eqRes.hasSum, true, 'SUM rendered as bigop');
    assert.equal(eqRes.hasMat, true, 'PMATRIX rendered as 2-row matrix');
    assert.equal(eqRes.hasCases, true, 'CASES rendered with left brace and ≥');
    assert.equal(eqRes.greekText, 'α+Α+Σ+ω', 'Greek case sensitivity matches rhwp');
    assert.equal(eqRes.setNotBig, true, 'CAP/UNION are small operators, not bigop');
    assert.equal(eqRes.puaPipe, true, 'HWP PUA U+E04D mapped to |');
    assert(eqRes.intText.includes('∫') && eqRes.intText.includes('∞'), 'integral and infinity');
    assert.equal(eqRes.hasRootIdx, true, 'ROOT 3 OF rendered with index 3');
    assert.equal(eqRes.hasAccent, true, 'vec/hat/bar accents rendered');
    assert.equal(eqRes.emptyFallback, true, 'empty equation uses fallback');
    assert.equal(eqRes.minusPlusCase, true, 'MINUSPLUS case rule matches rhwp');
    console.log('PASS equation parser and pure-DOM renderer');

    // 2. Multi-column HWPX (sameSz=1, explicit columnBreak, separator) and proportional (sameSz=0)
    const multiColRes = await page.evaluate(() => {
      const enc = t => new TextEncoder().encode(t);
      const xml = '<sec>' +
        '<p><run><secPr><pagePr width="59528" height="84188"><margin left="4000" right="4000" top="4000" bottom="4000" header="0" footer="0"/></pagePr></secPr>' +
        '<ctrl><colPr type="NEWSPAPER" layout="LEFT" colCount="2" sameSz="1" sameGap="1500"><colLine type="SOLID" width="0.2 mm" color="#333333"/></colPr></ctrl>' +
        '<t>COL1_TEXT</t></run></p>' +
        '<p columnBreak="1"><run><t>COL2_TEXT</t></run></p>' +
        '<p columnBreak="1"><run><t>PAGE2_COL1</t></run></p>' +
        '</sec>';
      const out = document.createElement('div');
      document.body.appendChild(out);
      const info = HWPViewer.Hwpx.render({
        'Contents/header.xml': enc('<head/>'),
        'Contents/section0.xml': enc(xml),
      }, out, document);
      const sec = out.querySelector('.hx-section');
      HWPViewer.Layout.layoutSection(sec, info);
      const cards = sec.querySelectorAll('.hx-pagecard');
      const p1Cols = cards[0].querySelectorAll('.hx-col');
      const hasSep = !!cards[0].querySelector('.hx-col-sep > span');
      const r1 = {
        pages: cards.length,
        colCount: p1Cols.length,
        col1: p1Cols[0]?.textContent,
        col2: p1Cols[1]?.textContent,
        page2Col1: cards[1]?.querySelector('.hx-col')?.textContent,
        hasSep,
      };
      out.remove();

      // Proportional widths (sameSz=0) + mirror direction on 2nd page
      const xmlProp = '<sec>' +
        '<p><run><secPr><pagePr width="59528" height="84188"><margin left="4000" right="4000" top="4000" bottom="4000" header="0" footer="0"/></pagePr></secPr>' +
        '<ctrl><colPr type="NEWSPAPER" layout="MIRROR" colCount="2" sameSz="0" sameGap="0">' +
        '<colSz width="8000" gap="768"/><colSz width="24000" gap="0"/>' +
        '</colPr></ctrl><t>LEFT_NARROW</t></run></p>' +
        '<p columnBreak="1"><run><t>RIGHT_WIDE</t></run></p>' +
        '<p pageBreak="1"><run><t>EVEN_PAGE</t></run></p>' +
        '</sec>';
      const out2 = document.createElement('div');
      document.body.appendChild(out2);
      const info2 = HWPViewer.Hwpx.render({
        'Contents/header.xml': enc('<head/>'),
        'Contents/section0.xml': enc(xmlProp),
      }, out2, document);
      const sec2 = out2.querySelector('.hx-section');
      HWPViewer.Layout.layoutSection(sec2, info2);
      const c2 = sec2.querySelectorAll('.hx-pagecard');
      const b0 = c2[0].querySelector('.hx-cols');
      const b1 = c2[1].querySelector('.hx-cols');
      const w0 = parseFloat(b0.querySelectorAll('.hx-col')[0].style.flexBasis);
      const w1 = parseFloat(b0.querySelectorAll('.hx-col')[1].style.flexBasis);
      const r2 = { dir0: b0.style.flexDirection, dir1: b1.style.flexDirection, w0, w1 };
      out2.remove();
      return { r1, r2 };
    });
    assert.equal(multiColRes.r1.pages, 2, '3 columns across 2-col layout produces 2 pages');
    assert.equal(multiColRes.r1.colCount, 2, '2 columns rendered');
    assert.equal(multiColRes.r1.col1, 'COL1_TEXT');
    assert.equal(multiColRes.r1.col2, 'COL2_TEXT');
    assert.equal(multiColRes.r1.page2Col1, 'PAGE2_COL1');
    assert.equal(multiColRes.r1.hasSep, true, 'column separator line rendered');
    assert.equal(multiColRes.r2.dir0, 'row', 'odd page mirror direction is row');
    assert.equal(multiColRes.r2.dir1, 'row-reverse', 'even page mirror direction flips to row-reverse');
    assert(multiColRes.r2.w1 > multiColRes.r2.w0 * 2.5, 'proportional widths preserved (24000 vs 8000)');
    console.log('PASS HWPX multi-column, explicit columnBreak, separator, proportional widths and mirror direction');

    // 3. HWP 5.0 binary cold (ColumnDef) parsing + eqed rendering
    const hwpColRes = await page.evaluate(() => {
      const lib = HWPLIB.CFB;
      function rec(tag, level, payload) {
        const out = new Uint8Array(4 + payload.length);
        new DataView(out.buffer).setUint32(0, tag | (level << 10) | (payload.length << 20), true);
        out.set(payload, 4);
        return out;
      }
      function u16Text(s) {
        const b = new Uint8Array(s.length * 2);
        const dv = new DataView(b.buffer);
        for (let i = 0; i < s.length; i++) dv.setUint16(i * 2, s.charCodeAt(i), true);
        return b;
      }
      function para(text, flags = 0, extra = []) {
        const hdr = new Uint8Array(22);
        hdr[11] = flags;
        return [...rec(66, 0, hdr), ...rec(67, 1, u16Text(text)), ...extra];
      }
      // Build cold control header payload: 'cold'(4) + attr(u16) + gap(i16) + attr2(u16) + sepType(u8) + sepWidth(u8) + sepColor(u32)
      const coldBuf = new Uint8Array(16);
      const dv = new DataView(coldBuf.buffer);
      coldBuf.set([0x64, 0x6c, 0x6f, 0x63], 0); // 'cold' LE = 0x636f6c64
      dv.setUint16(4, (2 << 2) | (1 << 12), true); // count=2, sameWidth=true
      dv.setInt16(6, 1200, true); // spacing
      dv.setUint16(8, 0, true);
      coldBuf[10] = 1; // solid
      coldBuf[11] = 2; // 0.15mm
      dv.setUint32(12, 0x00ff0000, true); // BGR blue -> #0000ff
      const eqScript = 'a OVER b';
      const eqPayload = new Uint8Array(4 + 2 + eqScript.length * 2);
      const eqdv = new DataView(eqPayload.buffer);
      eqdv.setUint16(4, eqScript.length, true);
      for (let i = 0; i < eqScript.length; i++) eqdv.setUint16(6 + i * 2, eqScript.charCodeAt(i), true);
      const eqHdr = new Uint8Array([0x64, 0x65, 0x71, 0x65]); // 'eqed' LE
      const body = new Uint8Array([
        ...para('HWP_C1', 0, [...rec(71, 1, coldBuf)]),
        ...para('HWP_C2', 8), // columnBreak flag = 8
        ...rec(66, 0, new Uint8Array(22)),
        ...rec(67, 1, new Uint8Array([11,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0])),
        ...rec(71, 1, eqHdr),
        ...rec(88, 2, eqPayload),
      ]);
      const fh = new Uint8Array(256);
      fh.set(new TextEncoder().encode('HWP Document File'));
      fh[35] = 5;
      const c = lib.utils.cfb_new();
      lib.utils.cfb_add(c, 'FileHeader', fh);
      lib.utils.cfb_add(c, 'DocInfo', rec(16, 0, new Uint8Array([1, 0])));
      lib.utils.cfb_add(c, 'BodyText/Section0', body);
      const arr = lib.write(c, { type: 'array', fileType: 'cfb' });
      const bin = Array.from(arr, x => String.fromCharCode(x)).join('');
      const out = document.createElement('div');
      document.body.appendChild(out);
      const info = HWPViewer.Hwp.render(bin, out, document);
      const sec = out.querySelector('.hx-section');
      HWPViewer.Layout.layoutSection(sec, info);
      const cols = sec.querySelectorAll('.hx-col');
      const eq = sec.querySelector('.hx-eq');
      const res = {
        pages: sec.querySelectorAll('.hx-pagecard').length,
        colCount: cols.length,
        col1: cols[0]?.textContent,
        col2: cols[1]?.textContent,
        hasFrac: !!eq?.querySelector('.hx-eq-frac'),
        eqScript: eq?.dataset.eqScript,
        sepExists: !!sec.querySelector('.hx-col-sep > span'),
      };
      out.remove();
      return res;
    });
    assert.equal(hwpColRes.pages, 1, 'HWP 2-col columnBreak stays on page 1');
    assert.equal(hwpColRes.colCount, 2, 'HWP cold creates 2 columns');
    assert.equal(hwpColRes.col1, 'HWP_C1');
    assert(hwpColRes.col2.includes('HWP_C2'));
    assert.equal(hwpColRes.hasFrac, true, 'HWP eqed renders fraction');
    assert.equal(hwpColRes.eqScript, 'a OVER b');
    assert.equal(hwpColRes.sepExists, true, 'HWP cold separator rendered');
    console.log('PASS HWP 5.0 cold multi-column and eqed equation rendering');

    // 4. Editor flow: New doc, edit text, undo/redo, insert table + row/col/border/bg, insert equation, switch columns
    await page.locator('#btnNewDoc').click();
    assert(await page.locator('#editorToolbar').isVisible(), 'editor toolbar visible on new doc');
    assert.equal(await page.locator('#btnEdit').textContent(), '보기 모드');

    // Type inside paragraph
    await page.evaluate(() => {
      const p = document.querySelector('#hxPage p.hx-p');
      p.textContent = '편집된 본문 테스트';
      p.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(420);
    assert(await page.locator('#editBadge').textContent().then(t => t.includes('수정됨')), 'dirty badge shown');

    // Undo / Redo
    await page.locator('#edUndo').click();
    assert.equal(await page.locator('#hxPage p.hx-p').textContent(), '여기에 내용을 입력하세요.', 'undo restored text');
    await page.locator('#edRedo').click();
    assert.equal(await page.locator('#hxPage p.hx-p').textContent(), '편집된 본문 테스트', 'redo reapplied text');

    // Insert Table via modal
    await page.evaluate(() => {
      const p = document.querySelector('#hxPage p.hx-p');
      const r = document.createRange();
      r.selectNodeContents(p);
      r.collapse(false);
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    });
    await page.locator('#edInsTable').click();
    await page.locator('#tblRows').fill('2');
    await page.locator('#tblCols').fill('2');
    await page.locator('#tblApply').click();
    assert.equal(await page.locator('#hxPage table').count(), 1, 'table inserted');
    assert.equal(await page.locator('#hxPage table tr').count(), 2, '2 rows created');

    // Focus inside cell -> table tools appear -> add row & col & border & bg
    await page.evaluate(() => {
      const td = document.querySelector('#hxPage table tr:nth-child(2) td:nth-child(1)');
      td.querySelector('.hx-p').textContent = '셀값';
      const r = document.createRange();
      r.selectNodeContents(td.querySelector('.hx-p'));
      r.collapse(false);
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await page.waitForTimeout(60);
    assert(await page.locator('#edTableTools').isVisible(), 'table tools visible inside cell');
    await page.locator('#edRowBelow').click();
    assert.equal(await page.locator('#hxPage table tr').count(), 3, 'row added');
    await page.locator('#edColRight').click();
    assert.equal(await page.locator('#hxPage table tr:first-child td').count(), 3, 'col added');
    await page.locator('#edBorderPreset').selectOption('all');

    // Insert Equation via modal
    await page.evaluate(() => {
      const h = document.querySelector('#hxPage h1');
      const r = document.createRange();
      r.selectNodeContents(h);
      r.collapse(false);
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    });
    await page.locator('#edInsEq').click();
    await page.locator('#eqInput').fill('{a + b} OVER c');
    assert(await page.locator('#eqPreview .hx-eq-frac').count() === 1, 'equation modal live preview works');
    await page.locator('#eqApply').click();
    assert.equal(await page.locator('#hxPage .hx-eq[data-eq-script="{a + b} OVER c"]').count(), 1, 'equation inserted');

    // Toggle 2-column layout in editor
    await page.locator('#edCols').selectOption('2');
    assert.equal(await page.locator('#hxPage .hx-col').count(), 2, 'editor switched to 2-column layout');
    console.log('PASS editor text/undo/redo/table/equation/column tools');

    // 5. HWPX Export & Round-trip Reopen + HTML Export
    const [hwpxDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btnSaveHwpx').click(),
    ]);
    assert(hwpxDl.suggestedFilename().endsWith('.hwpx'), 'downloads .hwpx file');
    const hwpxPath = await hwpxDl.path();
    const hwpxBuf = require('node:fs').readFileSync(hwpxPath);
    assert(hwpxBuf[0] === 0x50 && hwpxBuf[1] === 0x4b, 'exported HWPX is a valid ZIP');

    const [htmlDl] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btnSaveHtml').click(),
    ]);
    assert(htmlDl.suggestedFilename().endsWith('.html'), 'downloads .html file');
    const htmlOut = require('node:fs').readFileSync(await htmlDl.path(), 'utf8');
    assert(htmlOut.includes('편집된 본문 테스트') && htmlOut.includes('hx-eq-frac') && htmlOut.includes('hx-col'), 'HTML export preserves text, equations, columns');

    // Verify HWPX XML validity & reopen inside viewer!
    await page.locator('#btnReset').click();
    await page.locator('#fileInput').setInputFiles(hwpxPath);
    await page.waitForFunction(() => document.querySelectorAll('#hxPage .hx-pagecard').length > 0);
    const reopened = await page.evaluate(() => ({
      text: window.HWPViewer.extractText(document.querySelector('#hxPage')),
      tables: document.querySelectorAll('#hxPage table').length,
      rows: document.querySelectorAll('#hxPage table tr').length,
      cols: document.querySelectorAll('#hxPage .hx-col').length,
      eqs: document.querySelectorAll('#hxPage .hx-eq').length,
      eqScript: document.querySelector('#hxPage .hx-eq')?.dataset.eqScript,
      hasFrac: !!document.querySelector('#hxPage .hx-eq .hx-eq-frac'),
    }));
    assert(reopened.text.includes('편집된 본문 테스트'), 'round-trip preserves edited body text');
    assert(reopened.text.includes('셀값'), 'round-trip preserves edited table cell text');
    assert.equal(reopened.tables, 1, 'round-trip preserves table');
    assert.equal(reopened.rows, 3, 'round-trip preserves 3 rows');
    assert.equal(reopened.cols, 2, 'round-trip preserves 2-column layout');
    assert.equal(reopened.eqs, 1, 'round-trip preserves equation');
    assert.equal(reopened.eqScript, '{a + b} OVER c', 'round-trip preserves equation script');
    assert.equal(reopened.hasFrac, true, 'reopened equation renders fraction');
    assert.deepEqual(errors, [], 'no uncaught page errors');
    console.log('PASS HWPX export, HTML export, and full HWPX round-trip reopen');
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
