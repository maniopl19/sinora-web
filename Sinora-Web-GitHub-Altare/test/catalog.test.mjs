import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogPath, fetchCatalog } from '../catalog.mjs';

test('existing catalog paths are encoded and validated', () => {
  assert.equal(catalogPath('/api/movies',new URLSearchParams('genre=4&sort=imdb&page=2'),'key'),'movie/by/filtres/4/imdb/2/key/');
  assert.equal(catalogPath('/api/search',new URLSearchParams('q=a%2Fb+c'),'key'),'search/a%2Fb%20c/key/');
  assert.throws(()=>catalogPath('/api/country',new URLSearchParams('id=../x'),'key'));
  assert.throws(()=>catalogPath('/api/movies',new URLSearchParams('sort=../../etc'),'key'));
  assert.equal(catalogPath('/api/anything',new URLSearchParams(),'key'),null);
});
test('parses search payload and retries configured mirrors', async () => {
  let calls=0;
  const fetcher=async ()=>{calls++;if(calls===1)throw Error('unavailable');return new Response(JSON.stringify({posters:[null,{id:4,title:'Film'}]}),{status:200});};
  const items=await fetchCatalog('/api/search',new URLSearchParams('q=film'),{roots:['https://a.test','https://b.test'],key:'x',fetcher});
  assert.equal(calls,2);assert.deepEqual(items,[{id:4,title:'Film'}]);
});
test('unavailable or invalid upstream does not fabricate content', async () => {
  const fetcher=async()=>new Response('{}',{status:200});
  await assert.rejects(fetchCatalog('/api/movies',new URLSearchParams(),{roots:['https://a.test'],key:'x',fetcher}),/CATALOG_UNAVAILABLE/);
});
