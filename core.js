/* 계산, 표기 점검, 버전 비교 로직. 화면과 무관한 순수 함수만 둔다. */
(function (root) {
  const DAY = 86400000;
  const pad = n => String(n).padStart(2, '0');

  // ---------- 숫자 ----------
  const num = v => {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').replace(/[−–]/g, '-').replace(/[,\s원%배]/g, '').replace(/^\((.*)\)$/, '-$1').replace(/^[△▲]/, '-');
    return s === '' || isNaN(s) ? NaN : Number(s);
  };
  const fmt = (n, d = 0) => !isFinite(n) ? '-' : Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const round = (n, d) => { const p = 10 ** d; return Math.sign(n) * Math.round((Math.abs(n) + 1e-9) * p) / p; };

  // ---------- 일자 (UTC 일수 기준) ----------
  const day = s => { const m = String(s || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); if (!m) return NaN; const t = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); return t.getUTCMonth() === m[2] - 1 && t.getUTCDate() === +m[3] ? t / DAY : NaN; };
  const iso = d => { if (!isFinite(d)) return ''; const t = new Date(d * DAY); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()); };
  const dot = d => iso(d).replace(/-/g, '.');
  const dow = d => '일월화수목금토'[new Date(d * DAY).getUTCDay()];
  const addMonths = (d, n) => {
    const t = new Date(d * DAY), y = t.getUTCFullYear(), m = t.getUTCMonth() + n;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Date.UTC(y, m, Math.min(t.getUTCDate(), last)) / DAY;
  };
  const HOL = {};
  `2026:0101신정 0216설연휴 0217설날 0218설연휴 0302삼일절대체 0501노동절 0505어린이날 0525부처님오신날대체 0603지방선거일 0717제헌절 0817광복절대체 0924추석연휴 0925추석 1005개천절대체 1009한글날 1225성탄절
2027:0101신정 0208설연휴 0209설대체 0301삼일절 0503노동절대체 0505어린이날 0513부처님오신날 0719제헌절대체 0816광복절대체 0914추석연휴 0915추석 0916추석연휴 1004개천절대체 1011한글날대체 1227성탄절대체
2028:0126설연휴 0127설날 0128설연휴 0301삼일절 0412국회의원선거일 0501노동절 0502부처님오신날 0505어린이날 0606현충일 0717제헌절 0815광복절 1002추석연휴 1003추석 1004추석연휴 1005추석대체 1009한글날 1225성탄절
2029:0101신정 0212설연휴 0213설날 0214설연휴 0301삼일절 0501노동절 0507어린이날대체 0521부처님오신날대체 0606현충일 0717제헌절 0815광복절 0921추석연휴 0924추석대체 1003개천절 1009한글날 1225성탄절
2030:0101신정 0204설연휴 0205설대체 0301삼일절 0327대통령선거일 0501노동절 0506어린이날대체 0509부처님오신날 0606현충일 0612지방선거일 0717제헌절 0815광복절 0911추석연휴 0912추석 0913추석연휴 1003개천절 1009한글날 1225성탄절`
    .split('\n').forEach(l => { const [y, r] = l.split(':'); r.split(' ').forEach(x => HOL[`${y}-${x.slice(0, 2)}-${x.slice(2, 4)}`] = x.slice(4)); });
  const HOL_RANGE = [2026, 2030];
  const holName = (d, extra) => (extra && extra.includes(iso(d)) && '추가 휴일') || HOL[iso(d)] || '';
  const isBiz = (d, extra) => { const w = new Date(d * DAY).getUTCDay(); return w !== 0 && w !== 6 && !holName(d, extra); };
  const adjust = (d, mode, extra) => { if (mode === 'none' || !mode) return d; const s = mode === 'prev' ? -1 : 1; while (!isBiz(d, extra)) d += s; return d; };
  const addBiz = (d, n, extra) => { const s = n < 0 ? -1 : 1; let k = Math.abs(n); while (k > 0) { d += s; if (isBiz(d, extra)) k--; } return d; };
  const countBiz = (a, b, extra) => { let n = 0; for (let d = a; d <= b; d++) if (isBiz(d, extra)) n++; return n; };
  const outOfHol = (...ds) => ds.some(d => { const y = +iso(d).slice(0, 4); return y < HOL_RANGE[0] || y > HOL_RANGE[1]; });
  const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const splitDays = (a, b) => { // [a,b) 구간을 평년일수, 윤년일수로 분리
    let d365 = 0, d366 = 0, s = a;
    while (s < b) { const y = +iso(s).slice(0, 4), e = Math.min(b, Date.UTC(y + 1, 0, 1) / DAY); isLeap(y) ? d366 += e - s : d365 += e - s; s = e; }
    return [d365, d366];
  };

  // ---------- CF ----------
  // t: {name, side:'asset'|'debt', amt(원), rate(%), fee(%), start, end, freq(개월, 0=만기일시), timing:'post'|'pre', amort:'bullet'|'equal', basis:'365'|'act'|'360', roll:'none'|'next'|'prev', rollAcc, cut:'floor'|'round', prepay:[{date, amt}]}
  function schedule(t, extra) {
    const s0 = day(t.start), e0 = day(t.end), errs = [];
    if (!isFinite(s0) || !isFinite(e0) || e0 <= s0) return { rows: [], errs: [`${t.name || '무제'}: 실행일과 만기일 확인 필요`] };
    if (!(t.amt > 0)) return { rows: [], errs: [`${t.name || '무제'}: 금액 확인 필요`] };
    const marks = [s0];
    if (t.freq > 0) for (let k = 1; ; k++) { const d = addMonths(s0, k * t.freq); if (d >= e0) break; marks.push(d); }
    marks.push(e0);
    const roll = d => adjust(d, t.roll, extra);
    const acc = marks.map((d, i) => i && t.rollAcc ? roll(d) : d), payd = marks.map((d, i) => i ? roll(d) : d);
    for (let i = marks.length - 2; i >= 1; i--) if (acc[i] >= acc[i + 1]) { marks.splice(i, 1); acc.splice(i, 1); payd.splice(i, 1); }
    const nPer = marks.length - 1;
    const pre = (t.prepay || []).map(p => ({ d: day(p.date), amt: p.amt })).filter(p => p.amt > 0).sort((a, b) => a.d - b.d);
    pre.forEach(p => { if (!(p.d > acc[0] && p.d < acc[nPer])) errs.push(`${t.name}: 조기상환일 ${iso(p.d) || '미입력'}이 대출기간 밖`); });
    if (t.timing === 'pre' && pre.length) return { rows: [], errs: [...errs, `${t.name}: 이자 선급 조건의 조기상환은 선취이자 환급 조건이 계약마다 달라 계산하지 않음. 후급으로 바꾸거나 조기상환을 비우고 환급액을 기타 입출금에 입력 필요`] };
    const sliced = t.amort === 'equal' ? Math.floor(t.amt / nPer) : 0;
    const rows = []; let bal = t.amt;
    const interest = (b, d1, d2) => {
      const days = d2 - d1; let a = days, l = 0, f;
      if (t.basis === 'act') { [a, l] = splitDays(d1, d2); f = a / 365 + l / 366; } else f = days / (t.basis === '360' ? 360 : 365);
      return { days, d365: a, d366: l, int: Math.floor(b * t.rate / 100 * f + (t.cut === 'round' ? 0.5 : 0) + 1e-6) };
    };
    for (let i = 0; i < nPer; i++) {
      const cuts = [acc[i], ...new Set(pre.filter(p => p.d > acc[i] && p.d <= acc[i + 1] && p.d < acc[nPer]).map(p => p.d)), acc[i + 1]].filter((d, j, a) => !j || d > a[j - 1]);
      for (let j = 0; j < cuts.length - 1; j++) {
        const a = cuts[j], b = cuts[j + 1], last = j === cuts.length - 2, x = interest(bal, a, b);
        let prin = pre.filter(p => p.d === b && p.d < acc[nPer]).reduce((s, p) => s + p.amt, 0);
        if (last) prin += i === nPer - 1 ? Infinity : sliced;
        if (prin !== Infinity && prin > bal) errs.push(`${t.name}: ${iso(b)} 상환액이 잔액을 초과하여 잔액까지만 반영`);
        prin = Math.min(prin, bal);
        rows.push({ no: rows.length + 1, from: a, to: b, pay: last ? payd[i + 1] : roll(b), intPay: t.timing === 'pre' ? (j ? a : payd[i]) : (last ? payd[i + 1] : roll(b)), open: bal, prin, close: bal - prin, rate: t.rate, ...x });
        bal -= prin;
        if (bal <= 0 && !(i === nPer - 1 && last)) { return { rows, errs, end: b }; }
      }
    }
    return { rows, errs, end: e0 };
  }

  // 국내 원천징수: 소득세(법인세) 14%와 지방소득세(세액의 10%)를 각각 10원 미만 절사
  const wht = v => { const a = Math.floor((v * 14 / 100 + 1e-6) / 10) * 10, b = Math.floor((a / 10 + 1e-6) / 10) * 10; return a + b; };
  const hangul = n => { n = Math.round(Number(n)); if (!(n > 0)) return ''; const D = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], U = ['', '십', '백', '천'], B = ['', '만', '억', '조', '경']; let out = '', i = 0; while (n > 0) { const q = n % 10000; if (q) { let t = ''; String(q).split('').reverse().forEach((c, j) => { if (+c) t = (c === '1' && j ? '' : D[+c]) + U[j] + t; }); out = t + B[i] + out; } n = Math.floor(n / 10000); i++; } return out; };
  const hnum = s => { const D = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 }, U = { 십: 10, 백: 100, 천: 1000 }, B = { 만: 1e4, 억: 1e8, 조: 1e12 }; let tot = 0, sec = 0, d = 0; for (const c of s) { if (D[c]) d = D[c]; else if (U[c]) { sec += (d || 1) * U[c]; d = 0; } else if (B[c]) { tot += (sec + d || 1) * B[c]; sec = d = 0; } else return NaN; } return tot + sec + d; };

  function xirr(flows) { // [{d, v}]
    const f = flows.filter(x => x.v); if (!f.some(x => x.v > 0) || !f.some(x => x.v < 0)) return NaN;
    const d0 = Math.min(...f.map(x => x.d)), npv = r => f.reduce((s, x) => s + x.v / (1 + r) ** ((x.d - d0) / 365), 0);
    let lo = -0.99, hi = 10, a = npv(lo), b = npv(hi);
    if (a * b > 0) return NaN;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2, c = npv(m); if (a * c <= 0) { hi = m; } else { lo = m; a = c; } }
    return (lo + hi) / 2 * 100;
  }

  // 원장(ledger) 방식: 모든 현금흐름을 한 줄씩 적고 일자별로 합산한다
  function cashflow(m) {
    const ledger = [], errs = [], tr = [];
    m.tranches.forEach((t, i) => {
      const r = schedule(t, m.extra); errs.push(...r.errs); const sg = t.side === 'asset' ? 1 : -1, nm = t.name || `트랜치 ${i + 1}`;
      if (!r.rows.length) { tr.push({ t, ...r }); return; }
      const own = [], put = (d, item, v) => { if (v) { ledger.push({ d, src: nm, item, v: v * sg, ti: i }); own.push({ d, v }); } };
      const s0 = day(t.start), fee = Math.round(t.amt * (t.fee || 0) / 100);
      put(s0, '원금 실행', -t.amt); put(s0, '취급수수료', fee);
      r.rows.forEach(x => { put(x.intPay, '이자', x.int); put(x.pay, '원금 상환', x.prin); });
      let tax = 0;
      if (t.wht && t.side === 'asset') r.rows.forEach(x => { const w = wht(x.int); if (!w) return; tax += w; ledger.push({ d: x.intPay, src: nm, item: '원천징수', v: -w, ti: i }); if (t.refund > 0) ledger.push({ d: adjust(addMonths(x.intPay, t.refund), 'next', m.extra), src: nm, item: '원천징수 환급', v: w, ti: i }); });
      const yrs = (day(t.end) - s0) / 365;
      tr.push({ t, ...r, fee, tax, totInt: r.rows.reduce((s, x) => s + x.int, 0), irr: xirr(own), allin: t.rate + (t.fee || 0) / yrs, yrs });
    });
    (m.misc || []).forEach(x => { const d = day(x.date), v = num(x.amt); if (!x.item && !x.date && !x.amt) return; if (!isFinite(d) || !isFinite(v)) { errs.push(`기타 항목 "${x.item || '무제'}": 일자 또는 금액 확인 필요`); return; } ledger.push({ d, src: '기타', item: x.item || '기타', v, ti: -1 }); });
    ledger.sort((a, b) => a.d - b.d || b.v - a.v);
    const days = [...new Set(ledger.map(x => x.d))]; let bal = num(m.open) || 0; const open = bal;
    const rows = days.map(d => {
      const L = ledger.filter(x => x.d === d), inn = L.filter(x => x.v > 0).reduce((s, x) => s + x.v, 0), out = L.filter(x => x.v < 0).reduce((s, x) => s + x.v, 0);
      bal += inn + out; return { d, inn, out, net: inn + out, bal, L };
    });
    const neg = rows.filter(r => r.bal < 0);
    const check = open + ledger.reduce((s, x) => s + x.v, 0) - bal;
    tr.forEach(x => { if (x.rows.length) { const p = x.rows.reduce((s, r) => s + r.prin, 0); if (p !== x.t.amt) errs.push(`${x.t.name}: 상환 합계 ${fmt(p)}원이 실행액 ${fmt(x.t.amt)}원과 불일치`); } });
    const offs = rows.filter(r => !isBiz(r.d, m.extra)).map(r => r.d);
    if (rows.length && outOfHol(rows[0].d, rows[rows.length - 1].d)) errs.push(`공휴일은 ${HOL_RANGE[0]}~${HOL_RANGE[1]}년만 내장. 그 외 연도는 주말만 반영되므로 추가 휴일 입력 필요`);
    return { ledger, rows, tr, errs, neg, check, open, end: bal, offs };
  }

  // ---------- LTV ----------
  function ltv({ loan, price, shares, step = 5, max = 55, base, prior = 0 }) {
    const debt = loan + prior, col = price * shares, v = debt / col * 100;
    const rows = []; for (let c = 0; c <= max + 1e-9; c += step) { const p = price * (1 - c / 100), k = p * shares; rows.push({ cut: c, price: p, col: k, ltv: debt / k * 100 }); }
    const at = x => { const p = debt / (x / 100) / shares; return { ltv: x, price: p, chg: (p / price - 1) * 100 }; };
    const b = base > 0 ? { price: base, col: base * shares, ltv: debt / (base * shares) * 100 } : null;
    return { debt, col, ltv: v, rows, at, base: b };
  }

  // ---------- 숫자 재계산 ----------
  const dec = s => { const m = String(s ?? '').replace(/[^\d.\-]/g, '').match(/\.(\d+)$/); return m ? m[1].length : 0; };
  const half = s => 0.5 * 10 ** -dec(s);
  const F = {
    ratio: o => o[0] / o[1] * 100, growth: o => (o[1] - o[0]) / Math.abs(o[0]) * 100, sum: o => o.reduce((a, b) => a + b, 0),
    diff: o => o[0] - o[1], product: o => o.reduce((a, b) => a * b, 1), multiple: o => o[0] / o[1]
  };
  const KIND = { ratio: '비율', growth: '증감률', sum: '합계', diff: '차이', product: '곱', multiple: '배수' };
  function recompute(c) {
    const f = F[c.op], o = (c.operands || []).map(num), st = num(c.stated), scale = Number(c.scale) || 1;
    if (!f || !o.length || o.some(x => !isFinite(x)) || !isFinite(st)) return { state: 'skip', why: '검산식 구성 불가' };
    if (['ratio', 'growth', 'diff', 'multiple'].includes(c.op) && o.length !== 2) return { state: 'skip', why: '항목 수 확인 필요' };
    const calc = f(o) * scale; if (!isFinite(calc)) return { state: 'skip', why: '분모 0' };
    const h = half(c.stated), gap = calc - st; let lo = Infinity, hi = -Infinity;
    const exact = (c.op === 'sum' || c.op === 'diff') && /^(원|주|명|건|개|대)$/.test(String(c.unit || '').trim()), dv = (c.operands || []).map(x => exact ? 0 : half(x));
    if (o.length > 6) { const s = dv.reduce((a, b) => a + b, 0) * Math.abs(scale); lo = calc - s; hi = calc + s; if (c.op === 'product') lo = hi = calc; }
    else for (let m = 0; m < 1 << o.length; m++) { const v = f(o.map((x, i) => x + (m >> i & 1 ? dv[i] : -dv[i]))) * scale; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const eps = 1e-9 * Math.max(1, Math.abs(st));
    const state = Math.abs(gap) <= h + eps ? 'ok' : (lo <= st + h + eps && hi >= st - h - eps ? 'round' : 'bad');
    return { state, calc, gap, d: Math.max(dec(c.stated), c.op === 'sum' || c.op === 'diff' ? 0 : 1) };
  }
  const inSource = (v, src) => { const k = String(v ?? '').replace(/[,\s%원배]/g, '').replace(/^[-△▲(]+|\)$/g, ''); return k !== '' && new RegExp('(^|[^\\d.])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\d]|\\.\\d)').test(String(src).replace(/(\d),(?=\d{3})/g, '$1')); };

  // ---------- 표기 점검 ----------
  const TRANS = [[/에 대하여 고려/, '번역어투'], [/를 가능하게 (한|하)/, '번역어투'], [/을 가능하게 (한|하)/, '번역어투'], [/에 의해 (수행|결정|제공)(되|됨)/, '번역어투'], [/함에 있어서?/, '번역어투'], [/되어(지|진|집)/, '이중 피동'], [/에도 불구하고 이는/, '번역어투'], [/하는 것이 가능/, '번역어투'], [/로부터의 /, '번역어투'], [/에 있어서의?/, '번역어투']];
  function lint(text, tone) {
    const out = [], L = String(text).split('\n'), add = (ln, rule, hit, fix) => out.push({ ln: ln + 1, rule, hit, fix: !!fix });
    const pick = (l, i, n = 12) => l.slice(Math.max(0, i - n), i + n).trim();
    const dt = { "'YY.MM.DD": [], 'YYYY.MM.DD': [], 'YYYY-MM-DD': [], 'YYYY년 M월': [] }, co = {};
    L.forEach((l, i) => {
      let m;
      for (const x of l.matchAll(/—|(?<=[ \t])–(?=[ \t])/g)) add(i, 'Em Dash 사용', pick(l, x.index), true);
      for (const x of l.matchAll(/[·ㆍ・]/g)) add(i, '중간점 사용', pick(l, x.index), true);
      for (const [r, n] of TRANS) if ((m = l.match(r))) add(i, n, pick(l, m.index));
      if ((m = l.match(/(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)/u))) add(i, '이모지 사용', pick(l, m.index), true);
      if ((m = l.match(/\*\*[^*]+\*\*/))) add(i, '마크다운 볼드', m[0], true);
      for (const x of l.matchAll(/['’‘]\d{2}\.\d{1,2}\.\d{1,2}/g)) dt["'YY.MM.DD"].push(i);
      for (const x of l.matchAll(/(?<!\d)20\d{2}\.\d{1,2}\.\d{1,2}/g)) dt['YYYY.MM.DD'].push(i);
      for (const x of l.matchAll(/(?<![\d-])20\d{2}-\d{2}-\d{2}(?![\d-])/g)) dt['YYYY-MM-DD'].push(i);
      for (const x of l.matchAll(/20\d{2}년 ?\d{1,2}월 ?\d{1,2}일/g)) dt['YYYY년 M월'].push(i);
      for (const x of l.matchAll(/(㈜|\(주\)|주식회사)\s?([가-힣A-Za-z0-9]{2,})|([가-힣A-Za-z0-9]{2,})(㈜|\(주\)|주식회사)/g)) {
        const nm = (x[2] || x[3]).replace(/(은|는|이|가|을|를|의|와|과|에|로|앞|및|임)$/, ''); const form = x[2] ? x[1] + ' ○○' : '○○ ' + x[4].trim();
        ((co[nm] ??= {})[form] ??= []).push(i);
      }
      const t = l.replace(/^[\s\-#*ㅇ○①-⑳\d.)]+/, '').replace(/[|\s]+$/, '');
      if (tone === 'in' && (m = t.match(/(습니다|입니다|드립니다|바랍니다)\.?$/)) && !/재가하여 주시기 바랍니다/.test(t)) add(i, '음슴체 문서에 경어체', t.slice(-18));
      if (tone === 'ex' && !l.startsWith('|') && !l.startsWith('#') && t.length > 14 && (m = t.match(/(임|함|음|됨|필요|예정)\.?$/))) add(i, '격식체 문서에 음슴체', t.slice(-18));
    });
    L.forEach((l, i) => {
      for (const x of l.matchAll(/(?<![\d.\-])['’‘]?(\d{4}|\d{2})[.\-](\d{1,2})[.\-](\d{1,2})\.?\s?\(([일월화수목금토])\)/g)) { const d = day(`${x[1].length === 2 ? '20' + x[1] : x[1]}-${x[2]}-${x[3]}`); if (!isFinite(d)) add(i, '없는 일자', x[0]); else if (dow(d) !== x[4]) add(i, '요일 불일치', `${x[0]} → ${dow(d)}요일`); }
      for (const x of l.matchAll(/(20\d{2})년 ?(\d{1,2})월 ?(\d{1,2})일 ?\(([일월화수목금토])\)/g)) { const d = day(`${x[1]}-${x[2]}-${x[3]}`); if (!isFinite(d)) add(i, '없는 일자', x[0]); else if (dow(d) !== x[4]) add(i, '요일 불일치', `${x[0]} → ${dow(d)}요일`); }
      for (const x of l.matchAll(/([\d,]{4,})\s?원\s?\(\s?(?:일)?금\s?([일이삼사오육륙칠팔구십백천만억조]+)\s?원/g)) if (hnum(x[2]) !== num(x[1])) add(i, '한글 금액 불일치', `${x[1]} → ${hangul(num(x[1]))}`);
    });
    const used = Object.entries(dt).filter(x => x[1].length);
    if (used.length > 1) { used.sort((a, b) => b[1].length - a[1].length); used.slice(1).forEach(([k, v]) => add(v[0], '일자 형식 혼용', `${k} ${v.length}건 (다수: ${used[0][0]})`)); }
    Object.entries(co).forEach(([n, f]) => { const k = Object.keys(f); if (k.length > 1) add(f[k[1]][0], '회사명 표기 혼용', `${n}: ${k.join(', ')}`); });
    return out;
  }
  const autofix = t => String(t).replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(\d['’]?[ \t]*)[—–]([ \t]*['’‘]?\d)/g, '$1~$2').replace(/(^|[\s(|:])[—–](?=\d)/gm, '$1-')
    .replace(/^([ \t]*)[·ㆍ・][ \t]*/gm, '$1- ').replace(/(\d)[·ㆍ・](?=\d)/g, '$1.')
    .replace(/[ \t]*—[ \t]*/g, ', ').replace(/(\S)[ \t]+–[ \t]+(?=\S)/g, '$1, ').replace(/[ \t]*[·ㆍ・][ \t]*/g, ', ')
    .replace(/(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)/gu, '').replace(/^([ \t]*[-|]?[ \t]*), /gm, '$1');

  // ---------- 문서 구조 ----------
  const cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n'));
  const isSep = l => /^\s*\|?[\s:|-]*-{2,}[\s:|-]*\|?\s*$/.test(l) && l.includes('|');
  const clean = s => s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
  function lines(text) {
    const out = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach(l => {
      let m; if (!l.trim() || isSep(l) || /^\s*(-{3,}|={3,})\s*$/.test(l)) { if (!l.trim()) out.push({ k: 'gap' }); return; }
      if (l.trim().startsWith('|')) out.push({ k: 'row', c: cells(clean(l)) });
      else if ((m = l.match(/^(#{1,4})\s+(.*)/))) out.push({ k: 'h', lv: m[1].length, c: [clean(m[2])] });
      else if (/^\s*-\s*다\s*음\s*-\s*$/.test(l) || /^\s*\*\s*(첨부|붙임|별첨)/.test(l)) out.push({ k: 'p', c: [clean(l.trim())] });
      else if ((m = l.match(/^(\s*)[-*•ㅇ]\s+(.*)/))) out.push({ k: 'li', lv: Math.min(2, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), c: [clean(m[2])] });
      else out.push({ k: 'p', c: [clean(l.trim())] });
    });
    return out;
  }
  // 줄 목록 → 블록 (표는 행을 묶음)
  function blocks(ls) {
    const out = []; let t = null;
    ls.forEach(l => { if (l.k === 'row') { if (!t) out.push(t = { k: 'table', rows: [] }); t.rows.push(l); } else { t = null; if (l.k !== 'gap') out.push(l); } });
    return out;
  }
  const lcs = (a, b, eq) => {
    const n = a.length, m = b.length, W = m + 1, T = new Uint32Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i * W + j] = eq(a[i], b[j]) ? T[(i + 1) * W + j + 1] + 1 : Math.max(T[(i + 1) * W + j], T[i * W + j + 1]);
    const ops = []; let i = 0, j = 0;
    while (i < n && j < m) if (eq(a[i], b[j])) ops.push(['=', a[i++], b[j++]]); else if (T[(i + 1) * W + j] >= T[i * W + j + 1]) ops.push(['-', a[i++]]); else ops.push(['+', b[j++]]);
    while (i < n) ops.push(['-', a[i++]]); while (j < m) ops.push(['+', b[j++]]);
    return ops;
  };
  const words = s => s.match(/\s+|[\d][\d,.]*|[가-힣]+|[A-Za-z]+|[^\s]/g) || [];
  const wdiff = (a, b) => { const out = []; lcs(words(a), words(b), (x, y) => x === y).forEach(([o, x]) => { const l = out[out.length - 1]; l && l.o === o ? l.t += x : out.push({ o, t: x }); }); return out; };
  // 결과: 각 줄에 runs(칸별 [{o:'='|'+'|'-', t}])를 붙인 목록
  function diff(A, B) {
    const key = l => l.k + (l.lv || '') + '\u0001' + l.c.join('\u0002'), a = lines(A).filter(l => l.k !== 'gap'), b = lines(B).filter(l => l.k !== 'gap');
    const ops = lcs(a.map(l => ({ l, s: key(l) })), b.map(l => ({ l, s: key(l) })), (x, y) => x.s === y.s), out = [];
    const all = (l, o) => ({ ...l, runs: l.c.map(t => [{ o, t }]), st: o });
    const sim = (x, y) => { if (x.k !== y.k || x.c.length !== y.c.length) return 0; const p = words(x.c.join(' ')), q = words(y.c.join(' ')), s = new Set(p); return q.filter(w => s.has(w)).length / Math.max(p.length, q.length, 1); };
    for (let i = 0; i < ops.length;) {
      if (ops[i][0] === '=') { out.push(all(ops[i][2].l, '=')); i++; continue; }
      const D = [], I = []; while (i < ops.length && ops[i][0] !== '=') { (ops[i][0] === '-' ? D : I).push(ops[i][1].l); i++; }
      let j = 0;
      D.forEach(d => { const k = I.findIndex((x, n) => n >= j && sim(d, x) > 0.35); if (k < 0) { out.push(all(d, '-')); return; } while (j < k) out.push(all(I[j++], '+')); const y = I[j++]; out.push({ ...y, runs: y.c.map((t, n) => wdiff(d.c[n], t)), st: '~' }); });
      while (j < I.length) out.push(all(I[j++], '+'));
    }
    return out;
  }

  root.Core = { num, fmt, round, day, iso, dot, dow, addMonths, HOL, HOL_RANGE, holName, isBiz, adjust, addBiz, countBiz, outOfHol, splitDays, schedule, wht, hangul, hnum, xirr, cashflow, ltv, recompute, inSource, KIND, lint, autofix, lines, blocks, diff, wdiff };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof globalThis !== 'undefined' ? globalThis : this);
