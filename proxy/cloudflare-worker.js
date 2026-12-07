/*
 * Kleiner Proxy für die Wunschliste (Cloudflare Worker, kostenlos).
 *
 * Wozu? Browser dürfen Geizhals- und Idealo-Seiten nicht direkt von einer anderen
 * Website aus lesen. Dieser Worker holt die Seite und gibt sie mit der nötigen
 * Freigabe (CORS) an die Wunschliste weiter. Außer Geizhals und Idealo ruft er auch
 * Shop-Seiten ab (Ersatz-Preisquelle). Er antwortet nur Anfragen von den unten
 * eingetragenen Websites. Soll er nur bestimmte Shops abrufen, trage sie in
 * ALLOWED_TARGET ein (Beispiel steht darunter).
 *
 * Einrichtung (ca. 5 Minuten):
 *  1. Kostenloses Konto auf https://dash.cloudflare.com anlegen.
 *  2. "Workers & Pages" > "Create" > "Create Worker" > Namen vergeben > "Deploy".
 *  3. "Edit code" öffnen, den gesamten Inhalt dieser Datei einfügen, "Deploy".
 *  4. Die Adresse des Workers kopieren, z. B. https://wunschliste.DEINNAME.workers.dev
 *  5. In der Wunschliste: Menü ⋯ > "Verbindung zu Geizhals/Idealo" >
 *     Eigener Proxy:  https://wunschliste.DEINNAME.workers.dev/?url=
 *     dann "Verbindung testen" und "Speichern".
 */

// Websites, die diesen Proxy benutzen dürfen
const ALLOWED_ORIGINS = [
  'https://hagatsch303.github.io',
  'http://localhost:8000',
];

// Seiten, die abgerufen werden dürfen: alle https-Adressen (Geizhals, Idealo und Shop-Seiten)
const ALLOWED_TARGET = /^https:\/\/[^/]+\//i;
// Strenger, nur ausgewählte Seiten:
// const ALLOWED_TARGET = /^https:\/\/(www\.)?(geizhals\.(de|at|eu)|idealo\.(de|at)|mpb\.com|eu\.mozaracing\.com|fanatec\.com)\//i;

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(origin) });
    if (!['GET', 'POST'].includes(request.method)) return new Response('Nur GET und POST erlaubt', { status: 405, headers: corsHeaders(origin) });
    if (origin && !ALLOWED_ORIGINS.includes(origin)) return new Response('Herkunft nicht erlaubt', { status: 403 });

    const target = new URL(request.url).searchParams.get('url') || '';
    if (!ALLOWED_TARGET.test(target)) {
      return new Response('Adresse nicht erlaubt', { status: 400, headers: corsHeaders(origin) });
    }

    const isPost = request.method === 'POST'; // z. B. Preisverlauf-Schnittstelle
    const upstream = await fetch(target, {
      method: request.method,
      body: isPost ? await request.text() : undefined,
      headers: {
        ...(isPost ? { 'Content-Type': request.headers.get('Content-Type') || 'application/json' } : {}),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/json',
        'Accept-Language': 'de-DE,de;q=0.9',
      },
      redirect: 'follow',
      // Ergebnisse 30 Minuten zwischenspeichern, um die Seiten nicht unnötig oft abzufragen
      cf: isPost ? undefined : { cacheTtl: 1800, cacheEverything: true },
    });

    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { ...corsHeaders(origin), 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=1800' },
    });
  },
};
