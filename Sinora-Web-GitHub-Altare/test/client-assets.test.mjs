import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import vm from 'node:vm';

const text = name => readFile(new URL('../public/'+name, import.meta.url),'utf8');

test('every local startup script and stylesheet exists', async () => {
  const html=await text('index.html');
  const paths=[...html.matchAll(/(?:src|href)="\/([^" ]*?\.(?:js|css))(?:\?[^\"]*)?"/g)].map(x=>x[1]);
  assert.ok(paths.length>=5);
  for(const path of paths) assert.ok((await stat(new URL('../public/'+path,import.meta.url))).isFile(),path);
});

test('published CSS contains the current source sheets in order', async () => {
  const sheets=['styles-compat.css','tv-layout.css','sinora-refresh.css','player-stage-v1.css','sinora-edition-v1.css','sinora-atelier-v1.css','sinora-screen-v1.css'];
  const expected=(await Promise.all(sheets.map(text))).join('');
  assert.equal(await text('sinora-tv13.css'),expected);
});

test('kids filter rejects missing, adult and conflicting age metadata', async () => {
  const app=await text('app.js');
  const txt=app.match(/const txt = .*?;\n/)[0];
  const field=app.match(/const field = .*?;\n/)[0];
  const start=app.indexOf('function childAgeAllowed(m){');
  const end=app.indexOf('\nasync function kidsPage(',start);
  assert.ok(start>=0 && end>start);
  const accepts=vm.runInNewContext(txt+field+app.slice(start,end)+'\nchildAgeAllowed');
  assert.equal(accepts({description:'رده سنی: ۱۲',classification:'PG'}),true);
  assert.equal(accepts({description:'رده سنی: ۱۶',classification:'TV-Y7'}),false);
  assert.equal(accepts({description:'رده سنی: 7',classification:'TV-14'}),false);
  assert.equal(accepts({description:'',classification:'Not Rated'}),false);
  assert.equal(accepts({description:'',classification:'G'}),true);
});

test('source grouping prefers 720 and never labels trailers as features', async () => {
  const app=await text('app.js');
  const start=app.indexOf('function playableSources('),end=app.indexOf('\nasync function details(',start);
  assert.ok(start>=0 && end>start);
  const txt=app.match(/const txt = .*?;\n/)[0];
  const funcs=app.slice(start,end);
  const rows=vm.runInNewContext(txt+funcs+'\nsourceRows',{location:{protocol:'https:'},safeUrl:x=>x,esc:x=>String(x),stateBox:()=>''});
  const sources=[{quality:'480 زیرنویس',url:'https://x/480.mp4'},{quality:'720 زیرنویس',url:'https://x/720.mp4'},{quality:'1080 زیرنویس',url:'https://x/1080.mp4'},{quality:'720 دوبله',url:'https://x/dub.mp4'},{quality:'تیزر',url:'https://x/trailer.mp4'}];
  let html=rows(sources,'movie:1');
  assert.match(html,/زیرنویس/);assert.match(html,/دوبله/);assert.doesNotMatch(html,/تیزر/);
  assert.match(html,/data-source-index="1"/);assert.match(html,/data-source-index="3"/);
  html=rows([{quality:'720 زیرنویس',url:'http://x/720.mp4'},{quality:'480 زیرنویس',url:'https://x/480.mp4'}],'movie:1');
  assert.match(html,/data-source-index="1"/);
});

test('version categories use positive metadata, exclude negative labels, and support series', async () => {
  const app=await text('app.js');
  const txt=app.match(/const txt = .*?;\n/)[0];
  const start=app.indexOf('function versionMatches('),end=app.indexOf('\nasync function versionsPage(',start);
  const cat=app.match(/function sourceCategory\(s\)\{[^\n]+\}/)[0];
  assert.ok(start>=0 && end>start);
  const matches=vm.runInNewContext(txt+cat+'\n'+app.slice(start,end)+'\nversionMatches');
  assert.equal(matches({sources:[{quality:'720 دوبله'}]},'dub'),true);
  assert.equal(matches({sources:[{quality:'720 زیرنویس'}]},'sub'),true);
  assert.equal(matches({type:'serie',description:'زیرنویس چسبیده پارسی'},'sub'),true);
  assert.equal(matches({description:'بدون دوبله'},'dub'),false);
  assert.equal(matches({description:'زیرنویس ندارد'},'sub'),false);
  assert.equal(matches({description:'نامشخص'},'dub'),false);
});

test('player accepts Persian and English time input and validates fields', async () => {
  const js=await text('player-enhancements-v2.js');
  const start=js.indexOf('  function parseTime(text) {'),end=js.indexOf('\n  function jump()',start);
  assert.ok(start>=0 && end>start);
  const parse=vm.runInNewContext(js.slice(start,end)+'\nparseTime');
  assert.equal(parse('۱۷:۰۰'),1020);assert.equal(parse('1:17:00'),4620);
  assert.equal(parse('17'),1020);assert.equal(parse('0:03'),3);
  assert.equal(parse('1:80'),-1);assert.equal(parse('abc'),-1);assert.equal(parse(''),-1);
});

test('device detection and safe external player links', async () => {
  const app=await text('app.js');
  const start=app.indexOf('function playbackDevice('),end=app.indexOf('\nfunction showExternalPlayers(',start);
  assert.ok(start>=0&&end>start);
  const get=vm.runInNewContext(app.slice(start,end)+'\n({playbackDevice,externalPlayerOptions})',{URL});
  assert.equal(get.playbackDevice('Mozilla/5.0 (SMART-TV; Linux; Tizen 3.0) SamsungBrowser/2.0'), 'tv');
  assert.equal(get.playbackDevice('Mozilla/5.0 (Linux; Android 12; Android TV)'), 'tv');
  assert.equal(get.playbackDevice('Mozilla/5.0 (Linux; Android 12; Mobile)'), 'android');
  assert.equal(get.playbackDevice('Mozilla/5.0 (iPhone; CPU iPhone OS)'), 'ios');
  assert.equal(get.playbackDevice('Mozilla/5.0 (Windows NT 10.0)'), 'windows');
  const android=get.externalPlayerOptions('http://example.com/a%20b.mp4','android');
  assert.match(android[0].href,/^intent:\/\/example\.com\/a%20b\.mp4#Intent;scheme=http;package=org\.videolan\.vlc/);
  const win=get.externalPlayerOptions('http://example.com/a.mp4','windows')[0];
  assert.equal(win.download,'sinora.m3u');assert.match(decodeURIComponent(win.href),/http:\/\/example\.com\/a\.mp4/);
  assert.equal(get.externalPlayerOptions('http://a:b@example.com/a.mp4','android').length,0);
  assert.equal(get.externalPlayerOptions('javascript:alert(1)','android').length,0);
});
