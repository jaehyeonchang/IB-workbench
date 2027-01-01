// Cloudflare Workers 진입점. /api/dart와 /api/price만 처리하고 나머지는 정적 파일로 응답
import * as dart from './functions/api/dart.js';
import * as price from './functions/api/price.js';
const R = { '/api/dart': dart, '/api/price': price };
export default {
  async fetch(request, env) {
    const h = R[new URL(request.url).pathname]; if (!h) return env.ASSETS.fetch(request);
    const f = request.method === 'GET' ? h.onRequestGet : request.method === 'POST' ? h.onRequestPost : null;
    return f ? f({ request, env }) : new Response(null, { status: 405 });
  }
};
