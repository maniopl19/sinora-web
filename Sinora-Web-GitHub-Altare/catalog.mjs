// Adapter for existing CCloud-GUI catalog routes. The catalog is operated by a third party.
export const DEFAULT_KEY = '4F5A9C3D9A86FA54EACEDDD635185';
export const DEFAULT_ROOTS = ['https://server-hi-speed-iran.info/api', 'https://hostinnegar.com/api', 'https://windowsdiba.info/api'];
const integer = (value, name, max=99999999) => {
  if (!/^\d+$/.test(String(value)) || Number(value) > max) throw new Error(`Invalid ${name}`);
  return Number(value);
};
export function catalogPath(pathname, params, key) {
  const k = encodeURIComponent(key);
  const sort = params.get('sort') || 'created';
  if (!['created', 'year', 'imdb'].includes(sort)) throw new Error('Invalid sort');
  const page = integer(params.get('page') || '0', 'page', 10000);
  const genre = integer(params.get('genre') || '0', 'genre');
  switch (pathname) {
    case '/api/movies': return `movie/by/filtres/${genre}/${sort}/${page}/${k}/`;
    case '/api/series': return `serie/by/filtres/${genre}/${sort}/${page}/${k}/`;
    case '/api/countries': return `country/all/${k}/`;
    case '/api/genres': return `genre/all/${k}/`;
    case '/api/country': return `poster/by/filtres/0/${integer(params.get('id'), 'id')}/${sort}/${page}/${k}/`;
    case '/api/seasons': return `season/by/serie/${integer(params.get('id'), 'id')}/${k}/`;
    case '/api/search': {
      const q = (params.get('q') || '').trim();
      if (!q || q.length > 120) throw new Error('Invalid search');
      return `search/${encodeURIComponent(q)}/${k}/`;
    }
    default: return null;
  }
}
export async function fetchCatalog(pathname, params, { roots=DEFAULT_ROOTS, key=DEFAULT_KEY, fetcher=fetch } = {}) {
  const path = catalogPath(pathname, params, key);
  if (!path) return null;
  for (const root of roots) {
    try {
      const response = await fetcher(`${root.replace(/\/+$/, '')}/${path}`, {
        headers: { 'Accept': 'application/json', 'User-Agent': 'Sinora-Web/0.1' },
        signal: AbortSignal.timeout(9000), redirect: 'error'
      });
      if (!response.ok || Number(response.headers.get('content-length') || 0) > 5_000_000) continue;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 5_000_000) continue;
      const json = JSON.parse(new TextDecoder().decode(bytes));
      const data = pathname === '/api/search' ? json?.posters : json;
      if (!Array.isArray(data)) continue;
      return data.filter(x => x && typeof x === 'object' && !Array.isArray(x));
    } catch { /* Try the next known mirror. */ }
  }
  throw new Error('CATALOG_UNAVAILABLE');
}
