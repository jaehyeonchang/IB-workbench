// 공공데이터포털 금융위원회_주식시세정보(V3) 중계. 인증키와 조회 내용은 저장하거나 기록하지 않음
const H = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-type': 'application/json; charset=utf-8' };
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: H });
export async function onRequestPost({ request, env }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return J({ code: 'R1', message: '허용되지 않은 호출' }, 403);
  let b; try { b = await request.json(); } catch { return J({ code: 'R2', message: '잘못된 요청' }, 400); }
  const { key, code, name, begin, end } = b || {}, d = /^20\d{6}$/;
  if (!/^[\w+/=-]{40,200}$/.test(key || '') || !d.test(begin || '') || !d.test(end || '') || !(code ? /^[0-9A-Z]{6}$/.test(code) : typeof name === 'string' && name.trim() && name.length <= 40)) return J({ code: 'R2', message: '인증키 또는 종목 입력 형식 확인 필요' }, 400);
  const q = new URLSearchParams({ serviceKey: key, resultType: 'json', numOfRows: code ? '500' : '200', pageNo: '1', beginBasDt: begin, endBasDt: end }); if (code) q.set('likeSrtnCd', code); else q.set('likeItmsNm', name.trim());
  let r, t; try { r = await fetch(`${env?.PRICE_BASE || 'https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3'}?${q}`, { headers: { 'user-agent': 'IB-workbench/1.0 (+https://github.com/jaehyeonchang/IB-workbench)', accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(25000) }); t = await r.text(); } catch { return J({ code: 'R3', message: '공공데이터포털 응답 없음' }, 502); }
  let j = null; try { j = JSON.parse(t); } catch {}
  const h = j?.response?.header;
  if (!h || String(h.resultCode) !== '00') { const m = t.match(/<returnReasonCode>(\d+)</)?.[1] || String(h?.resultCode || ''), k = /NOT_REGISTERED|Unauthorized/i.test(t) || r.status === 401 || m === '30' ? '30' : /DENIED|Forbidden/i.test(t) || r.status === 403 || m === '20' ? '20' : /LIMITED_NUMBER|quota/i.test(t) || r.status === 429 || m === '22' ? '22' : m === '31' || /DEADLINE/i.test(t) ? '31' : 'R4'; return J({ code: k, message: `공공데이터포털 오류 (${r.status}${m ? ', ' + m : ''})` }, 502); }
  const i = j.response.body?.items?.item, a = Array.isArray(i) ? i : i ? [i] : [];
  return J({ code: '00', items: a.map(x => ({ d: x.basDt, c: x.srtnCd, n: x.itmsNm, m: x.mrktCtg, p: x.clpr, v: x.vs, h: x.hipr, l: x.lopr, q: x.trqu, a: x.trPrc, s: x.lstgStCnt, k: x.mrktTotAmt })) });
}
