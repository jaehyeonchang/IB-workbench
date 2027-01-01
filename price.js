/* 주가 조회: 공공데이터포털 금융위원회_주식시세정보. 종가, 시가총액, 거래량 가중평균주가 계산 */
const PRICE = (() => {
  const MSG = { 30: '등록되지 않은 인증키. 발급 직후라면 시간이 지난 뒤 다시 조회 필요', 20: '주식시세정보 활용신청이 승인되지 않은 인증키', 22: '하루 조회 한도 초과', 31: '사용 기간이 끝난 인증키' }, api = {};
  const ymd = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`, back = (s, m, d) => { const y = +s.slice(0, 4), o = +s.slice(4, 6) - 1 - m, last = new Date(y, o + 1, 0).getDate(), t = new Date(y, o, Math.min(+s.slice(6), last)); t.setDate(t.getDate() - d); return ymd(t); }, now = () => ymd(new Date());
  async function req(p) { let r, j; try { r = await fetch('api/price', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...p, key: ibCfg.price() }) }); j = await r.json(); } catch { throw Object.assign(new Error('주가 조회 연결 실패'), { st: 'net' }); } if (j.code !== '00') throw Object.assign(new Error(MSG[j.code] || j.message || '주가 조회 실패'), { st: j.code }); return j.items; }
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); };
  api.find = async name => { const a = await req({ name, begin: back(now(), 0, 14), end: tomorrow() }), m = new Map(); a.sort((x, y) => x.d < y.d ? -1 : 1).forEach(x => m.set(x.c, x)); const k = name.replace(/\s|주식회사|\(주\)|㈜/g, '').toLowerCase(), l = [...m.values()], ex = l.filter(x => x.n.replace(/\s/g, '').toLowerCase() === k); return { l, hit: ex[0] || (l.length === 1 ? l[0] : null) }; };
  api.get = async code => {
    const D = (await req({ code, begin: back(now(), 12, 20), end: tomorrow() })).filter(x => x.c === code).map(x => ({ d: x.d, n: x.n, m: x.m, p: +x.p, v: +x.v, h: +x.h, l: +x.l, q: +x.q, a: +x.a, s: +x.s, k: +x.k })).filter(x => x.p > 0).sort((a, b) => a.d < b.d ? 1 : -1); if (!D.length) throw Object.assign(new Error('조회된 주가가 없음. 상장 여부와 종목코드 확인 필요'), { st: '0' });
    const L = D[0], vw = f => { const r = D.filter(f), q = r.reduce((s, x) => s + x.q, 0); return q > 0 ? { p: r.reduce((s, x) => s + x.a, 0) / q, n: r.length, from: r.at(-1).d } : null; }, m1 = vw(x => x.d > back(L.d, 1, 0)), w1 = vw(x => x.d > back(L.d, 0, 7)), d1 = vw(x => x.d === L.d), Y = D.filter(x => x.d > back(L.d, 12, 0)), hi = Y.reduce((a, x) => x.p > a.p ? x : a), lo = Y.reduce((a, x) => x.p < a.p ? x : a);
    // 전일 대비로 역산한 기준가가 전일 종가와 다르면 권리락, 분할 등으로 봄
    const ev = D.slice(0, -1).filter((x, i) => { const b = D[i + 1].p, r = (x.p - x.v) / b; return r < 0.97 || r > 1.03; }).map(x => x.d), m0 = back(L.d, 1, 0);
    return { code, name: L.n, mk: L.m, d: L.d, p: L.p, s: L.s, k: L.k, m1, w1, d1, avg: m1 && w1 && d1 ? (m1.p + w1.p + d1.p) / 3 : null, hi, lo, ev, warn: ev.some(d => d > m0), halt: L.q === 0, days: Y.length, rows: D };
  };
  api.dt = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`; api.dot = s => `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6)}`;
  return api;
})();
