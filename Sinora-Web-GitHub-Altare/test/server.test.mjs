import test from 'node:test';
import assert from 'node:assert/strict';
import { server } from '../server.mjs';
import { once } from 'node:events';

test('static site and API validation', async () => {
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  try {
    const page=await fetch(base);assert.equal(page.status,200);assert.match(await page.text(),/سینورا/);
    assert.equal((await fetch(`${base}/api/health`)).status,200);
    assert.equal((await fetch(`${base}/api/genres`,{method:'POST'})).status,405);
    assert.equal((await fetch(`${base}/api/country?id=abc`)).status,400);
    assert.equal((await fetch(`${base}/server.mjs`)).status,404);
  } finally {server.close();}
});
