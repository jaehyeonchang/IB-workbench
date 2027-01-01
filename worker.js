// Cloudflare Workers 진입점. /api/dart만 처리하고 나머지는 정적 파일로 응답
import { onRequestGet, onRequestPost } from './functions/api/dart.js';
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/dart') return env.ASSETS.fetch(request);
    if (request.method === 'GET') return onRequestGet();
    if (request.method === 'POST') return onRequestPost({ request, env });
    return new Response(null, { status: 405 });
  }
};
