/* Word, Excel 생성과 첨부파일 글자 추출 */
const LIB = {
  docx: 'lib/docx.js', ExcelJS: 'lib/exceljs.js',
  mammoth: 'lib/mammoth.js', XLSX: 'lib/xlsx.js',
  pdfjsWorker: 'lib/pdf.worker.js', pdfjsLib: 'lib/pdf.js'
};
const libP = {}, who = () => { const o = ibCfg.org(); return o.dept || o.co || '작성자'; };
const lib = n => window[n] ? Promise.resolve(window[n]) : libP[n] ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = LIB[n]; s.onload = () => window[n] ? ok(window[n]) : no(new Error(n)); s.onerror = () => { delete libP[n]; no(new Error('파일 처리 모듈을 불러오지 못함. 네트워크 확인 필요')); }; document.head.append(s); });

// ---------- 첨부 읽기: [{name, text, pages?}] ----------
async function readFile(f, step) {
  const ext = (f.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '', buf = await f.arrayBuffer();
  const sig = new Uint8Array(buf.slice(0, 4)), zip = sig[0] === 0x50 && sig[1] === 0x4b;
  if (['txt', 'md', 'csv', 'tsv', 'json', 'html', 'htm'].includes(ext)) {
    let t = new TextDecoder('utf-8').decode(buf); if (t.includes('\uFFFD')) t = new TextDecoder('euc-kr').decode(buf);
    if (/^html?$/.test(ext)) t = new DOMParser().parseFromString(t, 'text/html').body.innerText || '';
    return [{ name: f.name, text: t }];
  }
  if (ext === 'docx') {
    if (!zip) throw new Error('암호 또는 DRM이 적용된 Word 파일로 보임. 해제 후 다시 첨부 필요');
    const m = await lib('mammoth'), r = await m.convertToHtml({ arrayBuffer: buf }), d = new DOMParser().parseFromString(r.value, 'text/html');
    d.querySelectorAll('table').forEach(t => { const rows = [...t.rows].map(x => '| ' + [...x.cells].map(c => c.textContent.trim().replace(/\s+/g, ' ')).join(' | ') + ' |'); const p = d.createElement('pre'); p.textContent = rows.join('\n'); t.replaceWith(p); });
    return [{ name: f.name, text: [...d.body.children].map(e => (/^H\d/.test(e.tagName) ? '## ' : '') + (/^[UO]L$/.test(e.tagName) ? [...e.children].map(li => '- ' + li.textContent).join('\n') : e.textContent)).filter(x => x.trim()).join('\n') }];
  }
  if (['xlsx', 'xlsm', 'xls', 'xlsb'].includes(ext)) {
    const X = await lib('XLSX'); let wb; try { wb = X.read(buf, { cellDates: true }); } catch { throw new Error('열 수 없는 Excel 파일. 암호 또는 DRM 여부 확인 필요'); }
    return wb.SheetNames.map(n => ({ name: `${f.name} [${n}]`, text: X.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false, dateNF: 'yyyy-mm-dd' }).split('\n').map(l => l.replace(/,+$/, '')).filter(Boolean).join('\n') })).filter(x => x.text.trim());
  }
  if (ext === 'pdf') {
    await lib('pdfjsWorker'); const P = await lib('pdfjsLib'); let doc;
    try { doc = await P.getDocument({ data: buf, isEvalSupported: false }).promise; } catch (e) { throw new Error(e?.name === 'PasswordException' ? '암호가 걸린 PDF. 해제 후 다시 첨부 필요' : '열 수 없는 PDF. DRM 여부 확인 필요'); }
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      step?.(`${f.name} ${i}/${doc.numPages}쪽`);
      const c = await (await doc.getPage(i)).getTextContent(), L = [];
      c.items.forEach(x => { if (!x.str?.trim()) return; const y = x.transform[5], h = Math.abs(x.transform[3]) || 8, l = L.find(l => Math.abs(l.y - y) < h * .45); const o = { x: x.transform[4], w: x.width, s: x.str, h }; l ? l.a.push(o) : L.push({ y, a: [o] }); });
      pages.push(L.sort((a, b) => b.y - a.y).map(l => { let out = '', end = null; l.a.sort((a, b) => a.x - b.x).forEach(o => { if (end != null) { const gap = o.x - end; out += gap > o.h * 1.4 ? ' | ' : gap > o.h * .18 ? ' ' : ''; } out += o.s; end = o.x + o.w; }); return out; }).join('\n'));
    }
    const len = pages.join('').replace(/\s/g, '').length;
    if (len < doc.numPages * 20) throw new Error('글자가 추출되지 않는 스캔 PDF. 문자인식(OCR) 후 첨부하거나 본문을 직접 붙여넣기 필요');
    return [{ name: f.name, pages }];
  }
  throw new Error(['hwp', 'hwpx'].includes(ext) ? '한글 파일은 읽지 못함. PDF 또는 Word로 변환 후 첨부 필요' : ext === 'doc' ? '구버전 .doc은 읽지 못함. .docx로 저장 후 첨부 필요' : '지원하지 않는 형식 (Word, Excel, PDF, 텍스트 가능)');
}

// ---------- Word ----------
// style: house(심사신청서, IM, 분석), approval(품의), plain(메일, 공문)
const RX = { part: /^([IVX]{1,4}\.|\[별첨)/, sec: /^\d{1,2}\.\s/, sub: /^\d{1,2}\)\s/, cap: /^\[\s.+\]/, note: /^(주\d*\)|\(출처|\(단위|※|\*(?!\s*(첨부|붙임|별첨)))/, circ: /^[①-⑳]/, tot: /^(소계|합계|총\s?출자|총계|계)/, num: /^[\s(△▲\-+[]*[\d,.]+\]?\s*(%p|%|배|원|억원|백만원|bp|x|주|부|건)?[)\s]*$/ };
async function toDocx({ title, text, sub, font, base, style = 'house', cover, head }) {
  const D = await lib('docx'), ap = style === 'approval', B = '1F3864', fnt = { ascii: font, hAnsi: font, eastAsia: font, cs: font }, date = new Date().toISOString(); let id = 1;
  const ls = base != null ? Core.diff(base, text) : Core.lines(text).map(l => l.k === 'gap' ? l : { ...l, runs: l.c.map(t => [{ o: '=', t }]) });
  const T = (t, o = {}) => new D.TextRun({ text: t, font: fnt, size: 20, ...o }), P = (c, o = {}) => new D.Paragraph({ children: Array.isArray(c) ? c : [c], ...o });
  const run = (r, o = {}) => r.flatMap(x => x.t.split('\n').map((t, i) => { const p = { text: t, font: fnt, size: 20, ...o, ...(i ? { break: 1 } : {}) }; return x.o === '=' ? new D.TextRun(p) : new (x.o === '+' ? D.InsertedTextRun : D.DeletedTextRun)({ ...p, id: id++, author: who(), date }); }));
  const A = D.AlignmentType, ln = (c, z = 4) => ({ style: D.BorderStyle.SINGLE, size: z, color: c }), no = { style: D.BorderStyle.NONE, size: 0, color: 'auto' }, fill = c => ({ type: D.ShadingType.CLEAR, fill: c, color: 'auto' });
  const W = ap ? 9640 : 9978, K = ap ? '808080' : '262626', kids = [];
  const cell = (ch, w, o = {}) => new D.TableCell({ width: { size: w, type: D.WidthType.DXA }, margins: { top: 40, bottom: 40, left: 90, right: 90 }, verticalAlign: D.VerticalAlign.CENTER, children: ch, ...o });
  const box = (bs) => ({ top: bs, bottom: bs, left: bs, right: bs });
  if (cover) {
    kids.push(P([], { spacing: { before: 1500 } }), new D.Table({ width: { size: W, type: D.WidthType.DXA }, columnWidths: [W], rows: [new D.TableRow({ height: { value: 2700, rule: D.HeightRule.ATLEAST }, children: [cell(cover.lines.map(t => P(T(t, { size: 32, bold: true, color: B }), { alignment: A.CENTER, spacing: { before: 120, after: 120 } })), W, { borders: box(ln(B, 12)) })] })] }),
      P(T(cover.date, { size: 22, bold: true }), { alignment: A.CENTER, spacing: { before: 700 } }), P(T(cover.dept, { size: 22, bold: true }), { alignment: A.RIGHT, spacing: { before: 2600 } }));
  } else if (head) {
    const g = ln('808080'), gr = (t, w, x = {}) => cell([P(T(t, { size: 16 }), { alignment: x.al || A.CENTER })], w, { borders: box(g), ...(x.h ? { shading: fill('DDDDDD') } : {}), ...(x.rs ? { rowSpan: x.rs } : {}) });
    kids.push(P(T('품의서', { size: 32 }), { alignment: A.CENTER, spacing: { after: 260 } }));
    const L = [['문서번호', '(시스템 자동 채번)'], ['보존기간', '10년'], ['부서 / 직위', head.dept], ['작성자', head.who], ['공개여부', '공개']], cw = [1150, 2900, 560, 1257, 1257, 1258, 1258];
    kids.push(new D.Table({ width: { size: W, type: D.WidthType.DXA }, columnWidths: cw, rows: L.map((r, i) => new D.TableRow({ children: [gr(r[0], cw[0], { h: 1 }), gr(r[1], cw[1], { al: A.LEFT }), ...(i === 0 ? [gr('기안결재', cw[2], { h: 1, rs: 5 }), ...['기안', '검토', '검토', '승인'].map((t, k) => gr(t, cw[3 + k]))] : i === 1 ? [head.name, '[ ]', '[ ]', '[ ]'].map((t, k) => gr(t, cw[3 + k], { rs: 4 })) : [])] })) }), P([], { spacing: { after: 120 } }));
    const c2 = [2500, 5640, 1500]; kids.push(new D.Table({ width: { size: W, type: D.WidthType.DXA }, columnWidths: c2, rows: [['부서', '사전협의내용 요약', '사전협의자'], ['[ ]', '[ ]', '[ ]']].map((r, i) => new D.TableRow({ children: r.map((t, k) => gr(t, c2[k], { h: !i })) })) }), P([], { spacing: { after: 160 } }));
  } else if (title) { kids.push(P(T(title, { size: 32, bold: true, color: B }), { spacing: { after: 60 } })); if (sub) kids.push(P(T(sub, { size: 17, color: '666666' }), { spacing: { after: 220 } })); }
  let parts = 0;
  Core.blocks(ls).forEach(b => {
    if (b.k === 'table') {
      const n = Math.max(...b.rows.map(r => r.runs.length)), one = n === 1, solo = one && b.rows.length === 1, len = Array.from({ length: n }, (_, j) => Math.min(60, Math.max(6, ...b.rows.map(r => Math.max(...(r.runs[j] || [{ t: '' }]).map(x => x.t).join('').split('\n').map(s => s.length)))))), tot = len.reduce((a, c) => a + c, 0);
      const w = len.map(x => Math.max(n > 7 ? 620 : 860, Math.round(W * x / tot))), k = W / w.reduce((a, c) => a + c, 0), cw = w.map(x => Math.floor(x * k));
      const bd = ap ? box(ln(K)) : { top: ln(K), bottom: ln(K) }, lab = !one && !ap && n > 1;
      kids.push(new D.Table({ width: { size: cw.reduce((a, c) => a + c, 0), type: D.WidthType.DXA }, columnWidths: cw, rows: b.rows.map((r, i0) => { const i = i0 + (solo ? 1 : 0), tt = i && RX.tot.test((r.runs[0] || []).map(x => x.t).join('').trim());
        return new D.TableRow({ cantSplit: !one && JSON.stringify(r.c).length < 900, tableHeader: !i, children: cw.map((c, j) => {
          const rr = r.runs[j] || [{ o: '=', t: '' }], str = rr.map(x => x.t).join(''), isN = i && j && (RX.num.test(str) || str.trim() === '-'), ft = i && j === 0 && lab;
          return cell([P(run(rr, { size: 18, ...(!i ? { bold: true, color: ap ? '000000' : 'FFFFFF' } : tt || ft ? { bold: true } : {}) }), { alignment: !i || ft || (ap && !j && n > 1) ? A.CENTER : isN ? A.RIGHT : A.LEFT })], c, {
            borders: { ...(ap ? bd : { ...bd, left: j ? ln(!i ? 'FFFFFF' : K) : no, right: j < n - 1 ? ln(!i ? 'FFFFFF' : K) : no }) },
            ...(!i ? { shading: fill(ap ? 'BFBFBF' : B) } : one || tt ? { shading: fill('F2F2F2') } : ft ? { shading: fill('E8ECF4') } : ap && !j && n === 2 ? { shading: fill('F2F2F2') } : {}) });
        }) }); }) }), P([], { spacing: { after: 60, line: 160 } }));
      return;
    }
    const t = b.c[0], r = b.runs[0], o = {};
    if (RX.part.test(t) && (b.k === 'h' || t.length < 60)) { kids.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, keepNext: true, pageBreakBefore: !!(cover || parts), shading: fill('1F3864'), spacing: { before: 120, after: 120 }, children: run(r, { size: 26, bold: true, color: 'FFFFFF' }) })); parts++; }
    else if (b.k === 'h') { const s1 = RX.sec.test(t) || b.lv < 3; kids.push(new D.Paragraph({ heading: s1 ? D.HeadingLevel.HEADING_2 : D.HeadingLevel.HEADING_3, keepNext: true, spacing: { before: s1 ? 240 : 160, after: 80 }, children: run(r, { size: s1 ? 24 : 22, bold: true, color: '000000' }) })); }
    else if (b.k === 'li') kids.push(new D.Paragraph({ numbering: { reference: 'dash', level: b.lv }, spacing: { after: 60, line: 300 }, alignment: A.BOTH, children: run(r) }));
    else if (/^-\s*(다\s*음|아\s*래)\s*-$/.test(t)) kids.push(P(run(r), { alignment: A.CENTER, spacing: { before: 120, after: 200 } }));
    else if (ap && /^(제\s*목|Title)\s*:/.test(t)) kids.push(P(run(r, { bold: true }), { spacing: { before: 60, after: 180 }, border: { top: ln('000000', 8), bottom: ln('000000', 8) } }));
    else if (RX.cap.test(t) && !/^\[확인 필요/.test(t)) kids.push(P(run(r, { bold: true }), { alignment: A.CENTER, keepNext: true, spacing: { before: 120, after: 60 } }));
    else if (RX.note.test(t)) kids.push(P(run(r, { size: 16, color: ap ? '404040' : B }), { alignment: /^\(단위/.test(t) ? A.RIGHT : A.LEFT, spacing: { after: 80 } }));
    else if (ap && RX.sec.test(t) && t.length < 50) kids.push(P(run(r, { bold: true, size: 22 }), { keepNext: true, spacing: { before: 200, after: 80 } }));
    else if (RX.circ.test(t)) kids.push(P(run(r), { alignment: A.BOTH, indent: { left: 300, hanging: 300 }, spacing: { after: 90, line: 300 } }));
    else kids.push(P(run(r), { alignment: style === 'plain' ? A.LEFT : A.BOTH, spacing: { after: 90, line: 300 } }));
  });
  const house = style === 'house', doc = new D.Document({
    creator: who(), title: title || cover?.lines.join(' ') || '', styles: { default: { document: { run: { font: fnt, size: 20 } } } },
    numbering: { config: [{ reference: 'dash', levels: [0, 1, 2].map(l => ({ level: l, format: D.LevelFormat.BULLET, text: '-', alignment: A.LEFT, style: { paragraph: { indent: { left: 240 + l * 300, hanging: 200 } } } })) }] },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: ap ? { top: 1020, bottom: 1020, left: 1133, right: 1133 } : house ? { top: 900, bottom: 850, left: 964, right: 964, header: 420, footer: 400 } : { top: 1134, bottom: 1134, left: 1133, right: 1133 } } },
      ...(house ? { headers: { default: new D.Header({ children: [P(T('CONFIDENTIAL', { size: 16, bold: true, italics: true, color: 'FF0000' }), { alignment: A.RIGHT })] }) } } : {}),
      footers: { default: new D.Footer({ children: [new D.Paragraph({ alignment: A.CENTER, children: [new D.TextRun({ children: [D.PageNumber.CURRENT], font: fnt, size: 16 })] })] }) }, children: kids }]
  });
  return D.Packer.toBlob(doc);
}

// ---------- Excel 공통 ----------
const XF = { name: '맑은 고딕', size: 10 }, xb = { style: 'thin', color: { argb: 'FFBFC6D4' } }, XB = { top: xb, bottom: xb, left: xb, right: xb };
const xHead = (ws, r, a) => a.forEach((v, i) => { const c = ws.getCell(r, i + 1); c.value = v; c.font = { ...XF, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = XB; });
const xRow = (ws, r, a, o = {}) => a.forEach((v, i) => { const c = ws.getCell(r, i + 1); c.value = v; c.font = { ...XF, color: { argb: o.input?.includes(i) ? 'FF0000FF' : 'FF000000' } }; c.border = XB; c.alignment = { vertical: 'top', wrapText: !!o.wrap }; const f = o.f?.[i]; if (f) { c.numFmt = f; c.alignment = { horizontal: 'right', vertical: 'middle' }; } });
const xBlob = async wb => new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
const xd = d => new Date(d * 86400000), WON = '#,##0;[Red]-#,##0;"-"', DT = 'yyyy-mm-dd';

// RFI. kind: 'lender'(대주 송부용, 회신만) | 'company'(회사 송부용, 질의만) | 'inner'(내부용 전체)
async function rfiXlsx(rows, deal, kind, ver, day) {
  const E = await lib('ExcelJS'), wb = new E.Workbook(), N = 'FF1F4E78', SEC = 'FFD9E1F2', LN = { style: 'thin', color: { argb: 'FFBFBFBF' } }, BX = { top: LN, bottom: LN, left: LN, right: LN };
  const sheet = (name, title, cols, list, secs) => {
    const ws = wb.addWorksheet(name, { views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }] }); ws.getColumn(1).width = 2; ws.getColumn(2).width = 2; cols.forEach((c, i) => ws.getColumn(3 + i).width = c[1]);
    ws.getCell('C2').value = title; ws.getCell('C2').font = { ...XF, size: 14, bold: true }; ws.getCell('C3').value = [ibCfg.org().co, ibCfg.org().dept].filter(Boolean).join(' '); ws.getCell('C3').font = { ...XF, size: 9, color: { argb: 'FF595959' } };
    cols.forEach((c, i) => { const x = ws.getCell(4, 3 + i); x.value = c[0]; x.font = { ...XF, bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: N } }; x.alignment = { horizontal: 'center', vertical: 'middle' }; x.border = BX; });
    let r = 5, cur = null; list.forEach(q => {
      if (secs && q.s !== cur) { cur = q.s; ws.mergeCells(r, 3, r, 2 + cols.length); const x = ws.getCell(r, 3); x.value = `${q.s}. ${q.sec || '추가 질의'}`; x.font = { ...XF, bold: true }; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SEC } }; x.border = BX; r++; }
      cols.forEach((c, i) => { const x = ws.getCell(r, 3 + i); x.value = c[2](q) || ''; x.font = XF; x.border = BX; x.alignment = { vertical: 'middle', wrapText: true, horizontal: c[1] < 14 ? 'center' : 'left' }; }); r++;
    }); ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  };
  const inn = q => /^\s*(심사|내부|당사)/.test(q.from || ''), base = [['No', 7, q => q.no], ['구분', 14, q => q.cat], ['세부 항목', 22, q => q.item]];
  if (kind !== 'company') { const L = rows.filter(q => !inn(q)); if (L.length) sheet('대주 질의사항', `${deal} 대주 질의사항  |  v${ver} (${day})`, [...base, ['질의 내용', 60, q => q.q], ['비고', 100, q => q.a], ...(kind === 'inner' ? [['분류', 16, q => q.cls], ['근거 (내부용)', 30, q => q.basis], ['상태', 12, q => q.st]] : [])], L, true); }
  if (kind === 'inner') { const L = rows.filter(inn); if (L.length) sheet('심사부 질의', `${deal} 심사부 질의`, [['구분', 14, q => q.cat], ['질의', 60, q => q.q], ['답변', 100, q => q.a], ['근거 및 수정메모 (내부용, 송부 시 삭제)', 40, q => q.basis]], L, false); }
  if (kind !== 'lender') { const L = rows.filter(q => q.ask); if (L.length) sheet('회사 질의사항', `${deal} 질의사항  |  v${ver} (${day})`, [...base, ['질의 내용', 85, q => q.ask], ['우선순위', 10, q => q.pri || '높음'], ['비고', 60, () => ''], ['답변현황', 12, q => q.st === '회신 완료' ? '완료' : '']], L, true); }
  return wb.worksheets.length ? xBlob(wb) : null;
}
// 기존 RFI Excel에서 No, 구분, 세부 항목, 질의 내용, 비고 열을 찾아 읽는다
async function readRfi(f) {
  const X = await lib('XLSX'); let wb; try { wb = X.read(await f.arrayBuffer()); } catch { throw new Error('열 수 없는 Excel 파일. 암호 또는 DRM 여부 확인 필요'); }
  return wb.SheetNames.map((name, si) => {
    const A = X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' }), h = A.findIndex(r => r.some(c => /^(no\.?|번호)$/i.test(String(c).trim())) && r.some(c => /질의/.test(c))); if (h < 0) return null;
    const H = A[h].map(c => String(c).trim()), ix = (...rx) => { for (const x of rx) { const i = H.findIndex(c => x.test(c)); if (i >= 0) return i; } return -1; }, c = { no: ix(/^(no\.?|번호)$/i), cat: ix(/^구분$/), item: ix(/세부/), q: ix(/^질의( ?내용)?$/, /질의/), a: ix(/회신|답변 ?내용|^답변$/, /^비고$/), pri: ix(/우선/) };
    const rows = []; let sec = ''; for (const r of A.slice(h + 1)) { const g = i => i < 0 ? '' : String(r[i] ?? '').trim(), no = g(c.no).match(/^(\d{1,3})\s*[-.]\s*(\d{1,3})$/), st = r.find(x => String(x).trim()); if (no && g(c.q)) rows.push({ s: +no[1], i: +no[2], sec, cat: g(c.cat), item: g(c.item), q: g(c.q), a: g(c.a), pri: g(c.pri) }); else if (/^\d{1,3}\.\s*\S/.test(String(st || '')) && !g(c.q)) sec = String(st).trim().replace(/^\d{1,3}\.\s*/, ''); }
    return rows.length ? { name: name + (wb.Workbook?.Sheets?.[si]?.Hidden ? ' (숨김)' : ''), rows } : null;
  }).filter(Boolean);
}

// CF: 조건 → 이자일정 → 원장 → CF. 이자, 잔액, 합계는 모두 수식
async function cfXlsx(m, R, name) {
  const E = await lib('ExcelJS'), wb = new E.Workbook(); wb.calcProperties.fullCalcOnLoad = true;
  const A = wb.addWorksheet('조건'), S = wb.addWorksheet('이자일정'), L = wb.addWorksheet('원장'), C = wb.addWorksheet('CF'), v = (formula, result) => ({ formula, result });
  A.getCell('A1').value = name + ' CF'; A.getCell('A1').font = { ...XF, size: 14, bold: true }; A.getCell('A2').value = '단위: 원. 파란 글자는 입력값. 금액, 금리, 수수료율 변경 시 전 시트 자동 반영. 일자, 주기, 상환방식 변경 시에는 화면에서 다시 내려받기 필요'; A.getCell('A2').font = { ...XF, size: 9 };
  xHead(A, 4, ['트랜치', '구분', '금액', '금리', '수수료율', '실행일', '만기일', '이자주기', '이자지급', '상환방식', '일수기준', '원 미만']);
  R.tr.forEach((x, i) => { const t = x.t; xRow(A, 5 + i, [t.name, t.side === 'asset' ? '기초자산(유입)' : '조달(유출)', t.amt, t.rate / 100, (t.fee || 0) / 100, xd(Core.day(t.start)), xd(Core.day(t.end)), t.freq ? t.freq + '개월' : '만기일시', t.timing === 'pre' ? '선급' : '후급', t.amort === 'equal' ? '균등분할' : '만기일시', { 365: '365일 고정', act: '실제일수(윤년 366)', 360: '360일' }[t.basis], t.cut === 'round' ? '반올림' : '절사'], { input: [2, 3, 4], f: { 2: WON, 3: '0.00%', 4: '0.00%', 5: DT, 6: DT } }); });
  const o = 5 + R.tr.length + 1; A.getCell(o, 1).value = '기초 잔액'; A.getCell(o, 3).value = R.open; A.getCell(o, 3).numFmt = WON; A.getCell(o, 3).font = { ...XF, color: { argb: 'FF0000FF' } };
  [20, 15, 18, 9, 9, 12, 12, 10, 10, 11, 18, 9].forEach((w, i) => A.getColumn(i + 1).width = w);
  xHead(S, 1, ['트랜치', '회차', '기산일', '종료일', '평년일수', '윤년일수', '기초잔액', '이자', '상환원금', '기말잔액', '이자지급일', '원금지급일']);
  let r = 2; const led = [];
  R.tr.forEach((x, i) => {
    const a = 5 + i, t = x.t, sg = t.side === 'asset' ? '' : '-', ng = t.side === 'asset' ? '-' : '', s0 = Core.day(t.start), z = t.side === 'asset' ? 1 : -1, n = x.rows.length;
    led.push({ d: s0, s: t.name, i: '원금 실행', c: v(`${ng}조건!C${a}`, -t.amt * z) }); led.push({ d: s0, s: t.name, i: '취급수수료', c: v(`${sg}ROUND(조건!C${a}*조건!E${a},0)`, x.fee * z) });
    const nReg = t.amort === 'equal' ? new Set(x.rows.map(q => q.to)).size : 0, per = t.amort === 'equal' && !(t.prepay || []).some(p => p.amt > 0);
    x.rows.forEach((q, j) => {
      const split = t.basis === 'act', fx = t.basis === '360' ? `(E${r}+F${r})/360` : split ? `(E${r}/365+F${r}/366)` : `(E${r}+F${r})/365`, raw = `G${r}*조건!D${a}*${fx}+${t.cut === 'round' ? '0.500001' : '0.000001'}`;
      const prin = j === n - 1 ? v(`G${r}`, q.prin) : !q.prin ? 0 : per ? v(`INT(조건!C${a}/${nReg})`, q.prin) : q.prin;
      xRow(S, r, [t.name, j + 1, xd(q.from), xd(q.to), split ? q.d365 : v(`D${r}-C${r}`, q.days), split ? q.d366 : 0, j ? v(`J${r - 1}`, q.open) : v(`조건!C${a}`, q.open), v(`INT(${raw})`, q.int), prin, v(`G${r}-I${r}`, q.close), xd(q.intPay), xd(q.pay)], { input: typeof prin === 'number' && prin ? [8] : [], f: { 2: DT, 3: DT, 4: '0', 5: '0', 6: WON, 7: WON, 8: WON, 9: WON, 10: DT, 11: DT } });
      led.push({ d: q.intPay, s: t.name, i: '이자', c: v(`${sg}이자일정!H${r}`, q.int * z) }); if (t.wht && t.side === 'asset') { const f = `(ROUNDDOWN(이자일정!H${r}*14%,-1)+ROUNDDOWN(ROUNDDOWN(이자일정!H${r}*14%,-1)*10%,-1))`, w = Core.wht(q.int); led.push({ d: q.intPay, s: t.name, i: '원천징수', c: v('-' + f, -w) }); if (t.refund > 0) led.push({ d: Core.adjust(Core.addMonths(q.intPay, t.refund), 'next', m.extra), s: t.name, i: '원천징수 환급', c: v(f, w) }); } if (q.prin) led.push({ d: q.pay, s: t.name, i: '원금 상환', c: v(`${sg}이자일정!I${r}`, q.prin * z) }); r++;
    });
  });
  [18, 6, 12, 12, 9, 9, 18, 16, 18, 18, 12, 12].forEach((w, i) => S.getColumn(i + 1).width = w); S.views = [{ state: 'frozen', ySplit: 1 }];
  R.ledger.filter(x => x.ti < 0).forEach(x => led.push({ d: x.d, s: '기타', i: x.item, c: x.v })); led.sort((a, b) => a.d - b.d);
  let rb = R.open; const crows = [...new Set(led.map(x => x.d))].map(d => R.rows.find(q => q.d === d) || { d, L: [], net: 0 }).map(q => (rb += q.net, { ...q, bal: rb }));
  xHead(L, 1, ['일자', '구분', '항목', '금액']); led.forEach((x, i) => xRow(L, 2 + i, [xd(x.d), x.s, x.i, x.c], { input: typeof x.c === 'number' ? [3] : [], f: { 0: DT, 3: WON } })); [12, 20, 24, 20].forEach((w, i) => L.getColumn(i + 1).width = w); L.views = [{ state: 'frozen', ySplit: 1 }];
  const e = led.length + 1, src = [...new Set(led.map(x => x.s))], lt = i => C.getColumn(i).letter, k = src.length;
  xHead(C, 1, ['일자', ...src, '순현금흐름', '누적 잔액', '비고']);
  crows.forEach((q, i) => { const n = i + 2, f = { 0: DT }; for (let j = 1; j <= k + 2; j++) f[j] = WON;
    xRow(C, n, [xd(q.d), ...src.map((s, j) => v(`SUMIFS(원장!$D$2:$D$${e},원장!$A$2:$A$${e},$A${n},원장!$B$2:$B$${e},${lt(j + 2)}$1)`, q.L.filter(x => x.src === s).reduce((a, x) => a + x.v, 0))), v(`SUM(B${n}:${lt(k + 1)}${n})`, q.net), v(i ? `${lt(k + 3)}${n - 1}+${lt(k + 2)}${n}` : `조건!C${o}+${lt(k + 2)}${n}`, q.bal), v(`IF(${lt(k + 3)}${n}<0,"잔액 부족","")`, q.bal < 0 ? '잔액 부족' : '')], { f }); });
  const z = crows.length + 2; xRow(C, z, ['합계', ...[...src, 1].map((_, j) => v(`SUM(${lt(j + 2)}2:${lt(j + 2)}${z - 1})`, j < k ? R.ledger.filter(x => x.src === src[j]).reduce((a, x) => a + x.v, 0) : R.end - R.open)), '', ''], { f: Object.fromEntries([...src, 1].map((_, j) => [j + 1, WON])) });
  xRow(C, z + 1, ['검산', v(`ROUND(조건!C${o}+SUM(원장!D2:D${e})-${lt(k + 3)}${z - 1},0)`, 0), '0이면 일치'], { f: { 1: '0' } });
  [12, ...src.map(() => 18), 18, 18, 12].forEach((w, i) => C.getColumn(i + 1).width = w); C.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }];
  return xBlob(wb);
}

// LTV
async function ltvXlsx(p, R, name) {
  const E = await lib('ExcelJS'), wb = new E.Workbook(), ws = wb.addWorksheet('LTV'), v = (formula, result) => ({ formula, result }); wb.calcProperties.fullCalcOnLoad = true;
  ws.getCell('A1').value = name + ' LTV 민감도'; ws.getCell('A1').font = { ...XF, size: 14, bold: true };
  const I = [['인수금융 (원)', p.loan, WON], ['선순위 차입금 (원)', p.prior, WON], ['담보주식수 (주)', p.shares, WON], [`기준주가 (원, ${p.date || '일자 확인 필요'})`, p.price, WON]];
  I.forEach((x, i) => xRow(ws, 3 + i, x.slice(0, 2), { input: [1], f: { 1: x[2] } })); xRow(ws, 7, ['담보가치 (원)', v('B5*B6', R.col)], { f: { 1: WON } }); xRow(ws, 8, ['LTV', v('(B3+B4)/B7', R.ltv / 100)], { f: { 1: '0.0%' } });
  xHead(ws, 10, ['주가 하락률', '주가 (원)', '담보가치 (원)', 'LTV']); R.rows.forEach((r, i) => { const n = 11 + i; xRow(ws, n, [-r.cut / 100, v(`$B$6*(1+A${n})`, r.price), v(`B${n}*$B$5`, r.col), v(`($B$3+$B$4)/C${n}`, r.ltv / 100)], { input: [0], f: { 0: '0%', 1: '#,##0', 2: WON, 3: '0.0%' } }); });
  [34, 20, 22, 12].forEach((w, i) => ws.getColumn(i + 1).width = w); return xBlob(wb);
}
// 타임테이블
async function ttXlsx(rows, name) {
  const E = await lib('ExcelJS'), wb = new E.Workbook(), ws = wb.addWorksheet('타임테이블'), K = { '회사': 'FFDCE6FF', '당사': 'FFFFF3C9', '공동': 'FFE3F4EC', '기타': 'FFFFFFFF' };
  ws.getCell('A1').value = name + ' 타임테이블'; ws.getCell('A1').font = { ...XF, size: 14, bold: true }; xHead(ws, 3, ['일자', '요일', '영업일', '절차', '주체', '비고']);
  rows.forEach((r, i) => { xRow(ws, 4 + i, [xd(r.d), Core.dow(r.d), r.biz ? '' : '휴일', r.item, r.who, r.note || ''], { wrap: true, f: { 0: DT } }); for (let c = 1; c < 7; c++) ws.getCell(4 + i, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: K[r.who] || 'FFFFFFFF' } }; });
  const b = 5 + rows.length; ws.getCell(b, 1).value = '범례'; Object.entries(K).slice(0, 3).forEach(([k, c], i) => { const x = ws.getCell(b, 2 + i); x.value = k; x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c } }; x.border = XB; });
  [13, 7, 9, 46, 10, 34].forEach((w, i) => ws.getColumn(i + 1).width = w); return xBlob(wb);
}
