/* DART 전자공시 조회: 회사 찾기, 재무제표 불러오기, 자료와 Excel로 변환. 중계 기능(/api/dart)이 있는 주소에서만 동작 */
const DART = (() => {
  const RP = { 11011: '사업보고서', 11012: '반기보고서', 11013: '1분기보고서', 11014: '3분기보고서' }, FS = { CFS: '연결', OFS: '별도' }, SJ = ['BS', 'IS', 'CIS', 'CF'];
  const MSG = { '010': 'DART 인증키가 올바르지 않음. 설정에서 확인 필요', '011': '사용이 중지된 DART 인증키', '012': 'DART가 중계 서버의 접속을 허용하지 않음', '013': '조회된 자료가 없음. 연도, 보고서, 연결/별도 확인 필요', '020': 'DART 조회 한도 초과', '800': 'DART 시스템 점검 중', '901': '보유기간이 만료된 DART 인증키' };
  const api = { on: false, RP, FS };
  api.probe = async () => { try { const r = await fetch('api/dart', { cache: 'no-store' }); api.on = r.ok && (await r.json()).dart === 1; } catch { api.on = false; } return api.on; };
  const bad = (s, m) => { const e = new Error(MSG[s] || m || 'DART 조회 실패'); e.st = s; return e; };
  async function req(ep, p) {
    let r; try { r = await fetch('api/dart', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ep, p, key: ibCfg.dart() }) }); } catch { throw bad('', '연결 실패. 인터넷 상태 확인 필요'); }
    if (!r.ok) { let j = {}; try { j = await r.json(); } catch {} throw bad(j.status, j.message); }
    if (ep === 'corpCode' || ep === 'document') return new Uint8Array(await r.arrayBuffer());
    let j; try { j = await r.json(); } catch { throw bad('', 'DART 응답을 읽지 못함'); } if (j.status !== '000') throw bad(j.status, j.message); return j;
  }
  // ---- 회사 목록 (zip 안의 xml 1개)
  async function unzip(u) {
    const d = new DataView(u.buffer, u.byteOffset, u.byteLength); let e = u.length - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
    const c = d.getUint32(e + 16, true), m = d.getUint16(c + 10, true), z = d.getUint32(c + 20, true), o = d.getUint32(c + 42, true), s = o + 30 + d.getUint16(o + 26, true) + d.getUint16(o + 28, true), b = u.subarray(s, s + z);
    return m === 0 ? new TextDecoder().decode(b) : await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  const ent = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim(), tag = (s, t) => ent(s.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] || '');
  const idb = (mode, fn) => new Promise((ok, no) => { const q = indexedDB.open('ibpub-dart', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onerror = () => no(q.error); q.onsuccess = () => { const t = q.result.transaction('k', mode), r = fn(t.objectStore('k')); t.oncomplete = () => { ok(r.result); q.result.close(); }; t.onerror = () => no(t.error); }; });
  let corps = null;
  api.corps = async () => {
    if (corps) return corps; try { const c = await idb('readonly', s => s.get('corps')); if (c && Date.now() - c.at < 7 * 864e5) return corps = c.a; } catch {}
    const u = await req('corpCode'), x = await unzip(u); if (!x) { const t = new TextDecoder().decode(u); throw bad(tag(t, 'status'), tag(t, 'message')); }
    const a = (x.match(/<list>[^]*?<\/list>/g) || []).map(l => [tag(l, 'corp_code'), tag(l, 'corp_name'), tag(l, 'stock_code')]).filter(c => /^\d{8}$/.test(c[0])); if (!a.length) throw bad('', '회사 목록을 읽지 못함');
    corps = a; idb('readwrite', s => s.put({ at: Date.now(), a }, 'corps')).catch(() => {}); return a;
  };
  const nz = s => s.replace(/주식회사|\(주\)|㈜|\s/g, '').toLowerCase();
  api.find = (a, q) => { const k = nz(q); if (!k) return []; return a.filter(c => nz(c[1]).includes(k) || c[2] === k).map(c => { const n = nz(c[1]); return [c, (n === k || c[2] === k ? 0 : n.startsWith(k) ? 2 : 4) + (c[2] ? 0 : 1), n.length]; }).sort((x, y) => x[1] - y[1] || x[2] - y[2]).slice(0, 40).map(x => x[0]); };
  // ---- 재무제표
  const num = s => { const t = String(s ?? '').replace(/,/g, '').trim(); return t && t !== '-' && isFinite(t) ? +t : null; };
  const cols = (sj, annual) => annual ? [['thstrm_amount', r => r.thstrm_nm || '당기'], ['frmtrm_amount', r => r.frmtrm_nm || '전기'], ['bfefrmtrm_amount', r => r.bfefrmtrm_nm || '전전기']]
    : sj === 'BS' ? [['thstrm_amount', r => r.thstrm_nm || '당기말'], ['frmtrm_amount', r => r.frmtrm_nm || '전기말']]
    : sj === 'CF' ? [['thstrm_amount', r => (r.thstrm_nm || '당기') + ' 누적'], ['frmtrm_q_amount', r => (r.frmtrm_q_nm || '전년 동기') + ' 누적'], ['frmtrm_amount', r => r.frmtrm_nm || '전기']]
    : [['thstrm_amount', r => (r.thstrm_nm || '당기') + ' 3개월'], ['thstrm_add_amount', r => (r.thstrm_nm || '당기') + ' 누적'], ['frmtrm_q_amount', r => (r.frmtrm_q_nm || '전년 동기') + ' 3개월'], ['frmtrm_add_amount', r => (r.frmtrm_q_nm || r.frmtrm_nm || '전년 동기') + ' 누적']];
  const KEY = [['매출액', ['IS', 'CIS'], ['ifrs-full_Revenue', 'ifrs_Revenue'], /^(매출액|수익\(매출액\)|매출|영업수익)$/], ['영업이익', ['IS', 'CIS'], ['dart_OperatingIncomeLoss'], /^영업이익(\(손실\))?$/], ['당기순이익', ['IS', 'CIS'], ['ifrs-full_ProfitLoss', 'ifrs_ProfitLoss'], /^(당기|분기|반기)순이익(\(손실\))?$/], ['자산총계', ['BS'], ['ifrs-full_Assets', 'ifrs_Assets'], /^자산총계$/], ['부채총계', ['BS'], ['ifrs-full_Liabilities', 'ifrs_Liabilities'], /^부채총계$/], ['자본총계', ['BS'], ['ifrs-full_Equity', 'ifrs_Equity'], /^자본총계$/], ['영업활동현금흐름', ['CF'], ['ifrs-full_CashFlowsFromUsedInOperatingActivities', 'ifrs_CashFlowsFromUsedInOperatingActivities'], /^영업활동.*현금흐름$/]];
  function build(list, rp) {
    const annual = String(rp) === '11011', sec = {};
    for (const sj of SJ) { const rows = list.filter(r => r.sj_div === sj); if (!rows.length) continue; const c = cols(sj, annual).filter(([k]) => rows.some(r => num(r[k]) !== null)); sec[sj] = { nm: rows[0].sj_nm || sj, heads: c.map(([k, f]) => f(rows.find(r => num(r[k]) !== null))), rows: rows.map(r => ({ id: r.account_id, nm: r.account_nm, v: c.map(([k]) => num(r[k])) })) }; sec[sj].keys = c.map(x => x[0]); }
    const kv = KEY.map(([name, sjs, ids, re]) => {
      for (const sj of sjs) { const s = sec[sj]; if (!s) continue; let i = s.rows.findIndex(r => ids.includes(r.id)); if (i < 0) i = s.rows.findIndex(r => re.test(r.nm.replace(/\s/g, ''))); if (i < 0) continue;
        const has = k => s.keys.indexOf(k), pick = (...k) => { for (const x of k) { const j = has(x); if (j >= 0) return j; } return -1; }, flow = !annual && (sj === 'IS' || sj === 'CIS');
        const a = flow ? pick('thstrm_add_amount', 'thstrm_amount') : pick('thstrm_amount'), b = !flow ? (sj === 'CF' && !annual ? pick('frmtrm_q_amount') : pick('frmtrm_amount')) : s.keys[a] === 'thstrm_add_amount' ? pick('frmtrm_add_amount') : pick('frmtrm_q_amount');
        return { name, sj, i, a, b, cur: a < 0 ? null : s.rows[i].v[a], prev: b < 0 ? null : s.rows[i].v[b], ha: s.heads[a], hb: b < 0 ? '' : s.heads[b], src: s.rows[i].nm }; }
      return { name, cur: null, prev: null };
    });
    return { sec, kv, rcept: list[0]?.rcept_no || '', cur: list.find(r => r.currency)?.currency || 'KRW' };
  }
  api.fetch = async ({ corp, year, rp, fs }) => {
    const info = await req('company', { corp_code: corp }), go = async d => ({ div: d, ...build((await req('fs', { corp_code: corp, bsns_year: String(year), reprt_code: String(rp), fs_div: d })).list || [], rp) });
    const meta = { name: info.corp_name, acc: info.acc_mt, year, rp }, want = fs === 'BOTH' ? ['CFS', 'OFS'] : [fs], out = [], miss = [];
    for (const d of want) { try { out.push({ ...meta, ...await go(d) }); } catch (e) { if (e.st === '013' && want.length > 1) miss.push(FS[d]); else throw e; } } if (!out.length) throw bad('013'); return { out, miss };
  };
  const w = n => n === null || n === undefined ? '' : n.toLocaleString('ko-KR', { maximumFractionDigits: 2 }), eok = (n, c) => n === null ? '-' : c === 'KRW' ? (n / 1e8).toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : w(n);
  const gr = (a, b) => a === null || b === null ? '-' : b <= 0 || a < 0 ? (b > 0 ? '적자전환' : b < 0 ? (a > 0 ? '흑자전환' : a < 0 ? '적자지속' : '산정 불가') : '산정 불가') : ((a / b - 1) * 100).toFixed(1) + '%';
  const unit = c => c === 'KRW' ? '원' : c, title = f => `DART ${f.name} ${f.year}년 ${RP[f.rp]} ${FS[f.div]}`;
  api.title = title; api.gr = gr;
  api.ratios = f => { const g = n => f.kv.find(x => x.name === n), d = (a, b) => a === null || b === null || b <= 0 ? null : a / b * 100, R = (n, a, b) => ({ name: n, by: `${a} / ${b}`, cur: d(g(a).cur, g(b).cur), prev: d(g(a).prev, g(b).prev) }); return [R('부채비율', '부채총계', '자본총계'), R('영업이익률', '영업이익', '매출액')]; };
  api.text = f => {
    const u = f.cur === 'KRW' ? '억원' : f.cur, cell = s => String(s).replace(/\|/g, '/').replace(/\s+/g, ' '), pc = n => n === null ? '-' : n.toFixed(1) + '%';
    return [`출처: DART 전자공시, ${f.name}, ${f.year}년 ${RP[f.rp]}, ${FS[f.div]} 재무제표, 접수번호 ${f.rcept}, 결산월 ${f.acc || '-'}월, 조회일 ${new Date().toLocaleDateString('sv')}`,
      `[ 주요 계정 (단위: ${u}, 코드로 환산 및 계산) ]`, '| 계정 | 당기 | 비교기 | 증감률 | 기간 기준 |', '|---|---|---|---|---|', ...f.kv.map(k => `| ${k.name} | ${eok(k.cur, f.cur)} | ${eok(k.prev, f.cur)} | ${gr(k.cur, k.prev)} | ${cell(k.ha || '계정 확인 필요')}${k.hb ? ' / ' + cell(k.hb) : ''} |`), ...api.ratios(f).map(r => `| ${r.name} (${r.by}) | ${pc(r.cur)} | ${pc(r.prev)} | - | |`), '주) 차입금 합계는 회사마다 계정 구분이 달라 자동 합산하지 않음. 아래 원문 계정에서 확인 필요',
      ...Object.values(f.sec).flatMap(s => ['', `[ ${s.nm} 원문 (단위: ${unit(f.cur)}) ]`, `| 계정 | ${s.heads.map(cell).join(' | ')} |`, `|---|${s.heads.map(() => '---').join('|')}|`, ...s.rows.map(r => `| ${cell(r.nm)} | ${r.v.map(w).join(' | ')} |`)])].join('\n');
  };
  const col = i => String.fromCharCode(65 + i);
  api.xlsx = async fs => {
    const E = await lib('ExcelJS'), wb = new E.Workbook(), v = (formula, result) => ({ formula, result: result ?? '' }); wb.calcProperties.fullCalcOnLoad = true;
    for (const f of fs) {
      const t = (new Set(fs.map(x => x.rcept)).size > 1 ? f.year + { 11011: '년', 11012: '반기', 11013: '1Q', 11014: '3Q' }[f.rp] + '_' : '') + FS[f.div], krw = f.cur === 'KRW', D = krw ? 1e8 : 1, sm = wb.addWorksheet(`요약_${t}`), at = {};
      for (const [sj, s] of Object.entries(f.sec)) { const ws = wb.addWorksheet(`${s.nm.replace(/[\\/?*[\]:]/g, '').slice(0, 16)}_${t}`); at[sj] = ws.name; ws.getCell('A1').value = `${f.name} ${f.year}년 ${RP[f.rp]} ${t} ${s.nm} (단위: ${unit(f.cur)}, 접수번호 ${f.rcept})`; ws.getCell('A1').font = { ...XF, bold: true }; xHead(ws, 3, ['계정', ...s.heads, '표준계정 ID']); s.rows.forEach((r, i) => xRow(ws, 4 + i, [r.nm, ...r.v.map(x => x ?? ''), r.id], { f: Object.fromEntries(r.v.map((_, j) => [j + 1, '#,##0;[Red]-#,##0'])) })); ws.getColumn(1).width = 44; s.heads.forEach((_, j) => ws.getColumn(j + 2).width = 24); ws.getColumn(s.heads.length + 2).width = 48; ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 3 }]; }
      sm.getCell('A1').value = `${f.name} ${f.year}년 ${RP[f.rp]} ${t} 주요 계정 (단위: ${krw ? '억원' : f.cur})`; sm.getCell('A1').font = { ...XF, size: 14, bold: true }; xHead(sm, 3, ['계정', '당기', '비교기', '증감률', '기간 기준']);
      f.kv.forEach((k, i) => { const n = 4 + i, rf = j => `'${at[k.sj]}'!${col(j + 1)}${4 + k.i}/${D}`, ok = k.cur !== null && k.prev !== null && k.prev > 0 && k.cur >= 0; xRow(sm, n, [k.name, k.cur === null ? '' : v(rf(k.a), k.cur / D), k.prev === null ? '' : v(rf(k.b), k.prev / D), ok ? v(`B${n}/C${n}-1`, k.cur / k.prev - 1) : gr(k.cur, k.prev), [k.ha, k.hb].filter(Boolean).join(' / ') || '계정 확인 필요'], { f: { 1: '#,##0.0;[Red]-#,##0.0', 2: '#,##0.0;[Red]-#,##0.0', 3: '0.0%' } }); });
      const rn = n => 4 + f.kv.findIndex(k => k.name === n); api.ratios(f).forEach((r, i) => { const [a, b] = r.by.split(' / ').map(rn), n = 4 + f.kv.length + i; xRow(sm, n, [r.name, r.cur === null ? '-' : v(`B${a}/B${b}`, r.cur / 100), r.prev === null ? '-' : v(`C${a}/C${b}`, r.prev / 100), '', r.by], { f: { 1: '0.0%', 2: '0.0%' } }); });
      sm.getCell(`A${7 + f.kv.length}`).value = `출처: DART 전자공시, 접수번호 ${f.rcept}`; [26, 18, 18, 12, 40].forEach((x, i) => sm.getColumn(i + 1).width = x);
    }
    return xBlob(wb);
  };
  // ---- 자동 재무분석: 최신 사업보고서와 그 이후 분기/반기보고서를 찾아 가져옴
  api.match = (a, q) => {
    const s = q.replace(/(의|에 대한)?\s*(재무\s*분석|재무\s*제표|실적).*$/, '').replace(/\s*(좀|해줘|해주세요|분석)\s*$/, '').trim(), r = api.find(a, s), k = nz(s), ex = r.filter(c => nz(c[1]) === k || c[2] === k), li = ex.filter(c => c[2]);
    return { q: s, r, hit: li.length === 1 ? li[0] : ex.length === 1 ? ex[0] : r.length === 1 ? r[0] : null };
  };
  api.auto = async (corp, step = () => {}) => {
    step('회사 정보 확인 중'); const info = await req('company', { corp_code: corp }), now = new Date(), Y = now.getFullYear(), M = now.getMonth() + 1, meta = { name: info.corp_name, acc: info.acc_mt };
    const one = async (y, rp, d) => { try { return { ...meta, year: y, rp, div: d, ...build((await req('fs', { corp_code: corp, bsns_year: String(y), reprt_code: rp, fs_div: d })).list || [], rp) }; } catch (e) { if (e.st === '013') return null; throw e; } };
    let A = null; for (const y of [Y - 1, Y - 2, Y - 3]) { for (const d of ['CFS', 'OFS']) { step(`${y}년 사업보고서 ${FS[d]} 조회 중`); if (A = await one(y, '11011', d)) break; } if (A) break; }
    if (!A) throw bad('013', '');
    let Q = null; const due = { 11014: 11, 11012: 8, 11013: 5 };
    for (let y = Y; y > A.year && !Q; y--) for (const rp of ['11014', '11012', '11013']) { if (y === Y && info.acc_mt === '12' && M < due[rp]) continue; step(`${y}년 ${RP[rp]} 조회 중`); if (Q = await one(y, rp, A.div)) break; }
    return { A, Q };
  };
  const AC = {
    매출액: [['IS', 'CIS'], /_Revenue$/, /^(매출액|수익\(매출액\)|매출|영업수익)$/], 매출원가: [['IS', 'CIS'], /_CostOfSales$/, /^매출원가$/], 매출총이익: [['IS', 'CIS'], /_GrossProfit$/, /^매출총이익(\(손실\))?$/], 판매비와관리비: [['IS', 'CIS'], /_TotalSellingGeneralAdministrativeExpenses$/, /^판매비와(일반)?관리비$/], 영업이익: [['IS', 'CIS'], /^dart_OperatingIncomeLoss$/, /^영업이익(\(손실\))?$/], 당기순이익: [['IS', 'CIS'], /^ifrs(-full)?_ProfitLoss$/, /^(당기|분기|반기)순이익(\(손실\))?$/],
    금융수익: [['IS', 'CIS'], /_FinanceIncome$/, /^금융(수익|이익)$/], 금융비용: [['IS', 'CIS'], /_FinanceCosts$/, /^금융(비용|원가)$/], 법인세차감전순이익: [['IS', 'CIS'], /_ProfitLossBeforeTax$/, /^법인세(비용)?차감전(계속영업)?(순)?이익(\(손실\))?$/],
    유동자산: [['BS'], /^ifrs(-full)?_CurrentAssets$/, /^유동자산$/], 비유동자산: [['BS'], /^ifrs(-full)?_NoncurrentAssets$/, /^비유동자산$/], 자산총계: [['BS'], /^ifrs(-full)?_Assets$/, /^자산총계$/], 유동부채: [['BS'], /^ifrs(-full)?_CurrentLiabilities$/, /^유동부채$/], 비유동부채: [['BS'], /^ifrs(-full)?_NoncurrentLiabilities$/, /^비유동부채$/], 부채총계: [['BS'], /^ifrs(-full)?_Liabilities$/, /^부채총계$/], 자본금: [['BS'], /^ifrs(-full)?_IssuedCapital$/, /^자본금$/], 자본총계: [['BS'], /^ifrs(-full)?_Equity$/, /^자본총계$/], 현금및현금성자산: [['BS'], /^ifrs(-full)?_CashAndCashEquivalents$/, /^현금및현금성자산$/],
    영업활동현금흐름: [['CF'], /_CashFlowsFromUsedInOperatingActivities$/, /^영업활동.*현금흐름$/], 투자활동현금흐름: [['CF'], /_CashFlowsFromUsedInInvestingActivities$/, /^투자활동.*현금흐름$/], 재무활동현금흐름: [['CF'], /_CashFlowsFromUsedInFinancingActivities$/, /^재무활동.*현금흐름$/]
  };
  const row = (f, [sjs, id, re]) => { for (const sj of sjs) { const s = f.sec[sj]; if (!s) continue; const r = s.rows.find(r => id.test(r.id || '')) || s.rows.find(r => re.test(r.nm.replace(/\s/g, ''))); if (r) return { sj, r, keys: s.keys }; } return null; };
  const at = (x, ...ks) => { if (x) for (const k of ks) { const j = x.keys.indexOf(k); if (j >= 0) return x.r.v[j]; } return null; };
  // 공시 원문(zip 안의 본문 xml)
  async function entries(u) {
    const d = new DataView(u.buffer, u.byteOffset, u.byteLength), o = []; let e = u.length - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
    let c = d.getUint32(e + 16, true); for (let n = d.getUint16(e + 10, true); n > 0; n--) { const nl = d.getUint16(c + 28, true), m = d.getUint16(c + 10, true), z = d.getUint32(c + 20, true), h = d.getUint32(c + 42, true), s = h + 30 + d.getUint16(h + 26, true) + d.getUint16(h + 28, true); o.push({ name: new TextDecoder().decode(u.subarray(c + 46, c + 46 + nl)), size: d.getUint32(c + 24, true), m, b: u.subarray(s, s + z) }); c += 46 + nl + d.getUint16(c + 30, true) + d.getUint16(c + 32, true); } return o;
  }
  api.original = async no => {
    const u = await req('document', { rcept_no: no }), E = await entries(u); if (!E) { const t = new TextDecoder().decode(u); throw bad(tag(t, 'status'), tag(t, 'message') || '공시 원문을 받지 못함'); }
    const X = E.filter(e => /\.xml$/i.test(e.name)), m = X.find(e => e.name.replace(/^.*\//, '') === no + '.xml') || X.sort((a, b) => b.size - a.size)[0]; if (!m) throw bad('014', '공시 원문 파일이 없음');
    const b = m.m === 0 ? m.b : new Uint8Array(await new Response(new Blob([m.b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('euc-kr').decode(b); }
  };
  api.req = req; api.h = { row, at, AC, eok };
  api.clear = () => { corps = null; try { indexedDB.deleteDatabase('ibpub-dart'); } catch {} };
  return api;
})();
