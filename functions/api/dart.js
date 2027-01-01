// DART 중계. 이 사이트 화면에서 보낸 조회만 opendart.fss.or.kr로 전달함. 인증키와 조회 내용은 저장하거나 기록하지 않음
const YR = { corp_code: /^\d{8}$/, bsns_year: /^20\d{2}$/, reprt_code: /^1101[1-4]$/ };
const EP = {
  corpCode: ['corpCode.xml', {}],
  company: ['company.json', { corp_code: /^\d{8}$/ }],
  document: ['document.xml', { rcept_no: /^\d{14}$/ }],
  owner: ['hyslrSttus.json', YR],
  audit: ['accnutAdtorNmNdAdtOpinion.json', YR],
  bond: ['cprndNrdmpBlce.json', YR],
  fs: ['fnlttSinglAcntAll.json', { corp_code: /^\d{8}$/, bsns_year: /^20\d{2}$/, reprt_code: /^1101[1-4]$/, fs_div: /^(CFS|OFS)$/ }]
};
const H = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...H, 'content-type': 'application/json; charset=utf-8' } });
export const onRequestGet = () => J({ dart: 1 });
export async function onRequestPost({ request, env }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return J({ status: 'R1', message: '허용되지 않은 호출' }, 403);
  let b; try { b = await request.json(); } catch { return J({ status: 'R2', message: '잘못된 요청' }, 400); }
  const e = Object.hasOwn(EP, b?.ep) ? EP[b.ep] : null, key = b?.key;
  if (!e || !/^[0-9a-zA-Z]{40}$/.test(key || '')) return J({ status: 'R2', message: '잘못된 요청' }, 400);
  const q = new URLSearchParams({ crtfc_key: key });
  for (const [k, re] of Object.entries(e[1])) { const v = String(b.p?.[k] ?? ''); if (!re.test(v)) return J({ status: 'R2', message: '잘못된 요청: ' + k }, 400); q.set(k, v); }
  let r; try { r = await fetch(`${env?.DART_BASE || 'https://opendart.fss.or.kr/api'}/${e[0]}?${q}`, { headers: { 'user-agent': 'IB-workbench/1.0 (+https://github.com/jaehyeonchang/IB-workbench)', accept: '*/*' }, redirect: 'manual', signal: AbortSignal.timeout(25000) }); } catch { return J({ status: 'R3', message: 'DART 서버 응답 없음' }, 502); }
  const t = r.headers.get('content-type') || '';
  if (r.status !== 200 || /html/i.test(t)) return J({ status: 'R4', message: `DART가 중계 서버의 접속을 거절함 (${r.status})` }, 502);
  return new Response(r.body, { headers: { ...H, 'content-type': /json|xml|zip/i.test(t) ? t : 'application/octet-stream' } });
}
