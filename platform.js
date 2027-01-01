/* 일반 웹 실행 환경: 저장은 이 브라우저(localStorage), 문서 작성은 사용자가 입력한 Claude API 키로 직접 호출 */
(() => {
  const P = 'ibpub.', get = (k, d) => { try { return JSON.parse(localStorage.getItem(P + k)) ?? d; } catch { return d; } }, put = (k, v) => localStorage.setItem(P + k, JSON.stringify(v));
  // ---- 저장소
  const subs = {}, data = c => get('db.' + c, {}), snap = c => ({ docs: Object.entries(data(c)).map(([id, d]) => ({ id, data: () => d })) }), fire = c => (subs[c] || []).forEach(f => f(snap(c)));
  const db = { collection: c => ({ doc: id => ({ set: async d => { const a = data(c); a[id] = d; put('db.' + c, a); setTimeout(() => fire(c)); }, delete: async () => { const a = data(c); delete a[id]; put('db.' + c, a); setTimeout(() => fire(c)); } }), onSnapshot: f => { (subs[c] ??= []).push(f); setTimeout(() => f(snap(c))); } }) };
  addEventListener('storage', e => { if (e.key?.startsWith(P + 'db.')) fire(e.key.slice((P + 'db.').length)); });
  // ---- 내려받기
  const downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'), u = URL.createObjectURL(data); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); } };
  // ---- Claude API
  const MODELS = { 'claude-opus-5-6': 'Opus 5.6 (정확도 우선)', 'claude-sonnet-5-6': 'Sonnet 5.6 (속도와 비용 우선)' };
  const rd = n => { try { return sessionStorage.getItem(P + n) || localStorage.getItem(P + n) || ''; } catch { return ''; } }; let key = rd('key'), dkey = rd('dkey'), pkey = rd('pkey');
  const stow = (n, v, keep) => { try { sessionStorage.removeItem(P + n); localStorage.removeItem(P + n); if (v) (keep ? localStorage : sessionStorage).setItem(P + n, v); } catch {} };
  const fail = (code, text, message = '') => ({ code, message, ...(text ? { text } : {}) });
  async function once(messages, o, onText, acc) {
    let r; try { r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: o.signal, headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: get('model', 'claude-opus-5-6'), max_tokens: 64000, stream: true, messages, ...(o.webSearch ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8 }] } : {}) }) }); }
    catch (e) { throw fail(o.signal?.aborted ? 'cancelled' : 'upstream_error', acc.text); }
    if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message || ''; } catch {} throw fail(r.status === 401 ? 'bad_key' : r.status === 403 ? 'forbidden' : r.status === 429 ? 'rate_limited' : r.status === 413 ? 'prompt_too_large' : /credit|billing/i.test(m) ? 'no_credit' : r.status === 400 ? 'invalid_request' : 'upstream_error', acc.text, m); }
    const rd = r.body.getReader(), dec = new TextDecoder(), blocks = []; let buf = '', stop = '', ended = false;
    const on = e => {
      if (e.type === 'content_block_start') { blocks[e.index] = { ...e.content_block }; const b = e.content_block; if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) b.content.forEach(x => x.url && acc.found.set(x.url, x.title || '')); }
      else if (e.type === 'content_block_delta') { const b = blocks[e.index], d = e.delta; if (d.type === 'text_delta') { b.text = (b.text || '') + d.text; acc.text += d.text; onText?.({ text: acc.text, delta: d.text }); } else if (d.type === 'input_json_delta') b._j = (b._j || '') + d.partial_json; else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + d.thinking; else if (d.type === 'signature_delta') b.signature = d.signature; else if (d.type === 'citations_delta') { (b.citations ??= []).push(d.citation); if (d.citation.url) acc.cited.set(d.citation.url, d.citation.title || ''); } }
      else if (e.type === 'content_block_stop') { const b = blocks[e.index]; if (b && b._j !== undefined) { try { b.input = JSON.parse(b._j || '{}'); } catch {} delete b._j; } }
      else if (e.type === 'message_delta') stop = e.delta.stop_reason || stop; else if (e.type === 'message_stop') ended = true;
      else if (e.type === 'error') throw fail(/overload|rate/i.test(e.error?.type || '') ? 'rate_limited' : 'upstream_error', acc.text, e.error?.message);
    };
    try { for (;;) { const { done, value } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); const L = buf.split('\n'); buf = L.pop(); for (const l of L) if (l.startsWith('data:')) { const s = l.slice(5).trim(); if (s) on(JSON.parse(s)); } } }
    catch (e) { if (e?.code && typeof e.code === 'string') throw e; throw fail(o.signal?.aborted ? 'cancelled' : 'upstream_error', acc.text); }
    if (!ended) throw fail('upstream_error', acc.text);
    return { stop, blocks: blocks.filter(Boolean) };
  }
  async function sample(input, o = {}) {
    if (!key) { const ok = await window.ibKey(); if (!ok) throw fail('no_key'); }
    const ms = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(m => ({ ...m })), acc = { text: '', found: new Map(), cited: new Map() }; let r;
    for (let i = 0; i < 6; i++) { r = await once(ms, o, o.onText, acc); if (r.stop !== 'pause_turn') break; ms.push({ role: 'assistant', content: r.blocks }); }
    if (r.stop === 'refusal') throw fail('refused'); if (!acc.text.trim()) throw fail('empty_completion');
    const src = acc.cited.size ? acc.cited : acc.found; return { text: acc.text, truncated: r.stop === 'max_tokens' || r.stop === 'pause_turn', sources: [...src].map(([url, title]) => ({ url, title })) };
  }
  sample.json = async (input, o) => { const { text, truncated } = await sample(input, { ...o, onText: null }); const f = text.match(/```(?:json)?\s*([\s\S]*?)```/), tries = [text, f?.[1], text.slice(text.search(/[[{]/), Math.max(text.lastIndexOf(']'), text.lastIndexOf('}')) + 1)]; if (!truncated) for (const t of tries) if (t) try { return JSON.parse(t); } catch {} throw fail('invalid_json', text); };
  sample.limits = async () => ({ webSearch: { maxSearches: 8 } });
  window.claude = { use: async n => ({ db, downloads, sample, user: { id: async () => 'local' } })[n] ?? null };
  window.ibCfg = {
    models: MODELS, hasKey: () => !!key, dart: () => dkey, price: () => pkey, model: () => get('model', 'claude-opus-5-6'), org: () => get('org', { co: '', dept: '' }), saved: () => { try { return !!(localStorage.getItem(P + 'key') || localStorage.getItem(P + 'dkey') || localStorage.getItem(P + 'pkey')); } catch { return false; } },
    set({ k, dk, pk, keep, model, co, dept }) { if (k) key = k.trim(); if (dk) dkey = dk.trim(); stow('key', key, keep); stow('dkey', dkey, keep); if (pk) { pkey = pk.trim(); if (/%[0-9A-F]{2}/i.test(pkey)) try { pkey = decodeURIComponent(pkey); } catch {} } stow('pkey', pkey, keep); if (MODELS[model]) put('model', model); put('org', { co: (co || '').trim(), dept: (dept || '').trim() }); },
    dropKey() { key = dkey = pkey = ''; stow('key'); stow('dkey'); stow('pkey'); },
    dump() { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(P + 'db.') || k === P + 'org') o[k] = localStorage.getItem(k); } return o; },
    load(o) { let n = 0; for (const [k, v] of Object.entries(o || {})) if ((k.startsWith(P + 'db.') || k === P + 'org') && typeof v === 'string') { JSON.parse(v); localStorage.setItem(k, v); n++; } return n; },
    wipe() { Object.keys(localStorage).filter(k => k.startsWith(P) || k === 'ibdesk.v1').forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); key = dkey = pkey = ''; }
  };
})();
