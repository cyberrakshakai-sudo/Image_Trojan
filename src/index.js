const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = url.origin;

    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });

    /* ---------- beacon endpoint ---------- */
    if (url.pathname === '/log' && req.method === 'POST') {
      let body = {};
      try { body = JSON.parse((await req.text()) || '{}'); } catch {}
      const rec = {
        ...body,
        ts: new Date().toISOString(),
        ip: req.headers.get('CF-Connecting-IP'),
        country: req.headers.get('CF-IPCountry'),
        city: req.cf?.city ?? null,
        region: req.cf?.region ?? null,
        cfLat: req.cf?.latitude ?? null,
        cfLon: req.cf?.longitude ?? null,
        asn: req.cf?.asn ?? null,
        asOrg: req.cf?.asOrganization ?? null,
        ua: req.headers.get('User-Agent'),
        isBot: /bot|crawler|preview|facebookexternalhit|whatsapp|slack|telegram|discord/i
          .test(req.headers.get('User-Agent') || ''),
      };
      await env.LOGS.put(`log:${Date.now()}:${crypto.randomUUID()}`, JSON.stringify(rec));
      return new Response('ok', { headers: CORS });
    }

    /* ---------- lure page: HTML served at a .jpg URL ---------- */
    const page = url.pathname.match(/^\/i\/([\w-]{4,40})\.jpg$/);
    if (page) {
      return new Response(renderPage(page[1], origin), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    /* ---------- actual image bytes ---------- */
    const img = url.pathname.match(/^\/img\/([\w-]{4,40})\.jpg$/);
    if (img) {
      const buf = await env.IMAGES.get(`img/${img[1]}.jpg`, 'arrayBuffer');
      if (!buf) return new Response('404', { status: 404 });
      return new Response(buf, {
        headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' },
      });
    }

    /* ---------- dashboard ---------- */
    if (url.pathname === '/dash') {
      if (url.searchParams.get('token') !== env.DASH_TOKEN) return new Response('403', { status: 403 });
      return new Response(DASH_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    if (url.pathname === '/api/logs') {
      if (url.searchParams.get('token') !== env.DASH_TOKEN) return new Response('403', { status: 403 });
      const { keys } = await env.LOGS.list({ prefix: 'log:' });
      const sorted = keys.map(k => k.name).sort().reverse().slice(0, 300);
      const out = [];
      for (const k of sorted) {
        const v = await env.LOGS.get(k);
        if (v) out.push(JSON.parse(v));
      }
      return new Response(JSON.stringify(out), {
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    return new Response('ok');
  },
};
