const $ = (s, root=document) => root.querySelector(s);
const main = $('#main');
const legacyTV = /Tizen[ /]3\./i.test(navigator.userAgent);
if (legacyTV) document.documentElement.classList.add('legacy-tv');
const dialog = $('#player-dialog');
const video = $('#video');
const playerOpen = () => !!dialog.open || dialog.hasAttribute('open');
const state = { movies:[], series:[], genres:[], current:null, page:0, hasMore:false, routeId:0, pending:null, searchTimer:null, videoKey:null, lastSave:0 };
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key,JSON.stringify(value)); } catch { toast('ذخیره در این مرورگر ممکن نیست.'); } };
let favorites = load('sinora-web-favorites', []);
let history = load('sinora-web-history', []);
let known = load('sinora-web-catalog-cache', {});
if (!Array.isArray(favorites)) favorites=[];
if (!Array.isArray(history)) history=[];
if (!known || typeof known !== 'object' || Array.isArray(known)) known={};
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = raw => { try { const u = new URL(String(raw || '')); return ['https:','http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
const txt = x => typeof x === 'string' || typeof x === 'number' ? String(x) : '';
const typeOf = m => ['serie','series'].includes(txt(m?.type)) ? 'series' : 'movie';
const keyOf = m => `${typeOf(m)}:${txt(m.id)}`;
const field = (s, names) => String(s || '').split('\n').map(x => x.trim()).find(x => names.some(n => x.startsWith(n)) && /[:：]/.test(x))?.split(/[:：]/).slice(1).join(':').trim() || '';
const titleOf = m => field(m.description,['نام پارسی','نام فارسی','عنوان فارسی','عنوان پارسی']) || txt(m.title) || 'بدون عنوان';
const storyOf = m => field(m.description,['خلاصه','داستان فیلم','داستان سریال','Synopsis','درباره فیلم']) || String(m.description || '').split('\n').find(x=>x.trim() && !x.includes(':'))?.trim() || '';
const imgOf = (m,wide=false) => safeUrl((wide ? m.cover || m.image : m.image || m.cover));
const img = (url,alt='', cls='') => url ? `<img class="${cls}" ${legacyTV && cls!=='hero-art' ? `data-lazy-src="${esc(url)}"` : `src="${esc(url)}"`} alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">` : '';
let lazyTimer;
function loadNearbyImages(){
  if(!legacyTV)return;
  const imgs=document.querySelectorAll('img[data-lazy-src]');
  for(const el of imgs){const rect=el.getBoundingClientRect();if(rect.top < innerHeight+450 && rect.bottom > -250 && rect.left < innerWidth+250 && rect.right > -250){el.src=el.getAttribute('data-lazy-src');el.removeAttribute('data-lazy-src');}}
}
function scheduleImages(){clearTimeout(lazyTimer);lazyTimer=setTimeout(loadNearbyImages,120);}
if(legacyTV){window.addEventListener('scroll',scheduleImages);document.addEventListener('scroll',scheduleImages,true);window.addEventListener('resize',scheduleImages);if(window.MutationObserver)new MutationObserver(scheduleImages).observe(document.documentElement,{childList:true,subtree:true});}
document.addEventListener('error', e => {if(e.target && e.target.tagName==='IMG') e.target.style.visibility='hidden';}, true);
const validMedia = (m, hint='') => m && typeof m === 'object' && Number(m.id)>0 && txt(m.title).trim() ? {...m,type:txt(m.type)||hint} : null;
function remember(items, hint='') {
  const clean = items.map(x=>validMedia(x,hint)).filter(Boolean);
  for (const m of clean) known[keyOf(m)] = m;
  // Cache is a local convenience for links, not a database or a cross-device account.
  const keys=Object.keys(known); if (keys.length>180) for(const k of keys.slice(0,keys.length-180)) delete known[k];
  try { sessionStorage.setItem('sinora-web-catalog-cache',JSON.stringify(known)); } catch {}
  return clean;
}
try { const c=JSON.parse(sessionStorage.getItem('sinora-web-catalog-cache') || '{}'); if(c && typeof c==='object') known={...known,...c}; } catch {}
const favorite = m => favorites.some(x=>keyOf(x)===keyOf(m));
function toggleFavorite(key) {
  const m=known[key] || favorites.find(x=>keyOf(x)===key); if (!m) return;
  const exists=favorite(m); favorites=exists ? favorites.filter(x=>keyOf(x)!==key) : [m,...favorites];
  save('sinora-web-favorites',favorites); toast(exists?'از فهرست شما حذف شد':'به فهرست شما اضافه شد');
  for (const b of document.querySelectorAll('[data-fav]')) if(b.dataset.fav===key){b.classList.toggle('active',!exists);b.textContent=b.classList.contains('heart')?(exists?'♡':'♥'):(exists?'♡ فهرست من':'♥ ذخیره شده');b.setAttribute('aria-label',exists?'افزودن به علاقه‌مندی':'حذف از علاقه‌مندی');}
  if(location.hash==='#/favorites') renderFavorites();
}
let toastTimer; function toast(message, timeout=2600) { const el=$('#toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),timeout); }
async function api(endpoint, params={}, signal) {
  const q=new URLSearchParams(params); const response=await fetch(`/api/${endpoint}?${q}`,{signal});
  const data=await response.json().catch(()=>({})); if(!response.ok) throw new Error(data.error || 'دریافت اطلاعات ناموفق بود.'); return Array.isArray(data.items)?data.items:[];
}
const heading = (tag,title,sub='',link='') => `<div class="section-heading"><div><span class="eyebrow">${esc(tag)}</span><h2>${esc(title)}</h2>${sub?`<p>${esc(sub)}</p>`:''}</div>${link?`<a class="view-all" href="${esc(link)}">مشاهده همه ←</a>`:''}</div>`;
const stateBox=(title,sub='',retry=false)=>`<div class="state"><span class="eyebrow">SINORA</span><h2>${esc(title)}</h2><p>${esc(sub)}</p>${retry?'<p><button class="button small" data-retry>تلاش دوباره</button></p>':''}</div>`;
const skeleton=(n=6)=>`<div class="grid">${Array.from({length:n},()=>'<div class="skeleton"></div>').join('')}</div>`;
const detailHref = m => `#/title/${encodeURIComponent(typeOf(m))}/${encodeURIComponent(m.id)}`;
function poster(m) {
  const k=keyOf(m), title=titleOf(m), im=imgOf(m);
  return `<article class="poster" data-year="${esc(m.year || '')}" data-rating="${esc(m.imdb || '')}"><a class="poster-art" href="${detailHref(m)}" aria-label="مشاهده ${esc(title)}">${img(im,title)}</a><button class="heart ${favorite(m)?'active':''}" data-fav="${esc(k)}" aria-label="${favorite(m)?'حذف از علاقه‌مندی':'افزودن به علاقه‌مندی'}">${favorite(m)?'♥':'♡'}</button><div class="poster-info"><h3>${esc(title)}</h3><p>${esc(m.year || '')}${Number(m.imdb)>0?` &nbsp; · &nbsp; ★ ${esc(m.imdb)}`:''}</p></div></article>`;
}
function tile(m) { return `<a class="editorial-tile" href="${detailHref(m)}">${img(imgOf(m,true),titleOf(m))}<div class="tile-copy"><h3>${esc(titleOf(m))}</h3><p>${esc(m.year || '')}${Number(m.imdb)>0?` &nbsp; · &nbsp; IMDb ${esc(m.imdb)}`:''}</p></div></a>`; }
function hero(m, slides=[], active=0) {
  const title=m?titleOf(m):'فیلم و سریال برای هر سلیقه';
  const story=m?(storyOf(m)||'برای دیدن اطلاعات و منابع پخش، این اثر را باز کنید.'):'دنیای فیلم‌ها و سریال‌ها را در سینورا کشف کنید.';
  const backdrop=m?imgOf(m,true):'';
  const tags=m?`<div class="stream-hero-meta"><span>${typeOf(m)==='series'?'سریال':'فیلم سینمایی'}</span>${m.year?`<span>${esc(m.year)}</span>`:''}${Number(m.imdb)>0?`<span class="stream-rating">★ ${esc(m.imdb)} IMDb</span>`:''}</div>`:'';
  return `<section class="stream-hero" aria-label="اثر منتخب">${backdrop?`<img class="stream-hero-image" src="${esc(backdrop)}" alt="" referrerpolicy="no-referrer">`:''}<div class="stream-hero-shade"></div><div class="stream-hero-content"><span class="stream-kicker"><i></i> ${m?'منتخب از تازه‌های سینورا':'به سینورا خوش آمدید'}</span><h1>${esc(title)}</h1>${m&&title!==txt(m.title)?`<p class="stream-original">${esc(m.title)}</p>`:''}${tags}<p class="stream-summary">${esc(story)}</p><div class="stream-actions">${m?`<a class="stream-primary" href="${detailHref(m)}">▶ <span>اطلاعات و پخش</span></a><button class="stream-secondary" data-fav="${esc(keyOf(m))}">${favorite(m)?'♥ ذخیره شده':'＋ فهرست من'}</button>`:'<a class="stream-primary" href="#/movies">کشف فیلم‌ها</a><a class="stream-secondary" href="#/search">جست‌وجو</a>'}</div></div>${slides.length>1?`<div class="stream-dots" aria-label="انتخاب اثر شاخص">${slides.map((x,i)=>`<button class="stream-dot ${i===active?'active':''}" data-feature="${i}" aria-label="نمایش ${esc(titleOf(x))}" ${i===active?'aria-current="true"':''}></button>`).join('')}</div>`:''}</section>`;
}
function streamRow(key,title,items,href,subtitle='') {
  if(!items.length)return '';
  return `<section class="stream-row"><div class="stream-row-head"><div><h2>${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div><div class="stream-row-tools">${href?`<a href="${esc(href)}">مشاهده همه ←</a>`:''}<button class="row-arrow" data-row-move="${esc(key)}" data-direction="prev" aria-label="نمایش آثار قبلی">›</button><button class="row-arrow" data-row-move="${esc(key)}" data-direction="next" aria-label="نمایش آثار بعدی">‹</button></div></div><div class="stream-rail" id="rail-${esc(key)}">${items.map(poster).join('')}</div></section>`;
}

function setActive(name){document.querySelectorAll('[data-nav]').forEach(x=>{x.classList.toggle('active',x.dataset.nav===name);if(x.dataset.nav===name)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');});}
function setMain(html){main.innerHTML=html; window.scrollTo(0,0);}
function rememberHistory(m, seconds=0, duration=0, source=null) {
  if(!m) return; const entry={media:m,seconds:Number(seconds)||0,duration:Number(duration)||0,source:safeUrl(source)};
  history=[entry,...history.filter(x=>x.media && keyOf(x.media)!==keyOf(m))].slice(0,50);save('sinora-web-history',history);
}
async function home(id) {
  setActive('home');
  setMain(`<div id="stream-feature">${hero(null)}</div><div class="stream-home-content"><section class="stream-row"><div class="stream-row-head"><div><h2>تازه‌های فیلم</h2><p>در حال دریافت آثار</p></div></div>${skeleton(6)}</section></div>`);
  const results=await Promise.allSettled([api('movies'),api('series')]);if(id!==state.routeId)return;
  state.movies=results[0].status==='fulfilled'?remember(results[0].value,'movie'):[];
  state.series=results[1].status==='fulfilled'?remember(results[1].value,'serie'):[];
  const slides=(state.movies.length?state.movies:state.series).slice(0,4);
  const featured=slides[0];
  let parts='';
  const continueItems=history.filter(x=>x?.media && x.seconds>5 && (!x.duration || x.seconds < x.duration-15)).slice(0,12).map(x=>x.media);
  if(continueItems.length)parts+=streamRow('continue','ادامه تماشا',continueItems,'#/history','داستان‌هایی که هنوز تمام نشده‌اند');
  if(state.movies.length)parts+=streamRow('movies','تازه‌های فیلم',state.movies.slice(0,18),'#/movies','جدیدترین فیلم‌های دریافت‌شده از کاتالوگ');
  else if(results[0].status==='rejected')parts+=stateBox('دریافت فیلم‌ها ناموفق بود','اتصال به سرویس کاتالوگ برقرار نشد.',true);
  if(state.series.length)parts+=streamRow('series','تازه‌های سریال',state.series.slice(0,18),'#/series','سریال‌هایی برای قسمت بعد');
  else if(results[1].status==='rejected')parts+=stateBox('دریافت سریال‌ها ناموفق بود','اتصال به سرویس کاتالوگ برقرار نشد.',true);
  if(!state.movies.length && !state.series.length && results[0].status==='fulfilled' && results[1].status==='fulfilled')parts+=stateBox('هنوز اثری در کاتالوگ موجود نیست','کمی بعد دوباره تلاش کنید.',true);
  parts+=`<div class="stream-discover"><div><span>در سینورا بیشتر کشف کن</span><strong>یک داستان تازه منتظر توست</strong></div><a href="#/movies">فیلم‌ها</a><a href="#/series">سریال‌ها</a><a href="#/kids">کودک و انیمیشن</a><a href="#/countries">سینمای جهان</a></div><div id="stream-extra"></div>`;
  setMain(`<div id="stream-feature">${hero(featured,slides,0)}</div><div class="stream-home-content">${parts}</div>`);
  const featureBox=$('#stream-feature');
  featureBox.addEventListener('click',e=>{const dot=e.target.closest('[data-feature]');if(!dot)return;const index=Number(dot.dataset.feature);if(!slides[index])return;featureBox.innerHTML=hero(slides[index],slides,index);const focus=featureBox.querySelector(`[data-feature="${index}"]`);if(focus)focus.focus();});
  Promise.allSettled([api('movies',{sort:'imdb'}),api('movies',{genre:3})]).then(extra=>{
    if(id!==state.routeId)return;const el=$('#stream-extra');if(!el)return;
    const rated=extra[0].status==='fulfilled'?remember(extra[0].value,'movie'):[];
    const kids=extra[1].status==='fulfilled'?remember(extra[1].value,'movie').filter(childAgeAllowed):[];
    el.innerHTML=streamRow('rated','فیلم‌ها بر اساس امتیاز',rated.slice(0,18),'#/movies/imdb','مرتب‌شده بر اساس IMDb در کاتالوگ')+streamRow('kids','کودک و انیمیشن',kids.slice(0,18),'#/kids','براساس رده‌سنی اعلام‌شده؛ بررسی والدین توصیه می‌شود');
  });
}

function pageTop(tag,title,sub){return `<div class="page-top"><span class="eyebrow">${esc(tag)}</span><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>`;}
async function catalog(type,id,initialSort='created') {
  const isSeries=type==='series'; setActive(type); state.page=0;
  const title=isSeries?'دنیای سریال‌ها':'جهان سینما';
  setMain(`<div class="container catalog-edition ${isSeries?'catalog-series':'catalog-movies'}">${pageTop(isSeries?'THE SERIES COLLECTION':'THE CINEMA INDEX',title,'از میان آثار موجود، داستان بعدی خودتان را پیدا کنید.')}<div class="filters"><select class="select" id="genre" aria-label="ژانر"><option value="0">همه ژانرها</option></select><select class="select" id="sort" aria-label="مرتب‌سازی"><option value="created">تازه‌ترین</option><option value="year">سال ساخت</option><option value="imdb">امتیاز IMDb</option></select><select class="select" id="year-local" aria-label="سال ساخت"><option value="">همه سال‌ها</option><option value="2020">۲۰۲۰ و جدیدتر</option><option value="2010">۲۰۱۰ و جدیدتر</option><option value="2000">۲۰۰۰ و جدیدتر</option></select><select class="select" id="rating-local" aria-label="حداقل امتیاز"><option value="">همه امتیازها</option><option value="6">امتیاز ۶ به بالا</option><option value="7">امتیاز ۷ به بالا</option><option value="8">امتیاز ۸ به بالا</option></select></div><p class="muted filter-note">فیلتر سال و امتیاز روی آثار بارگذاری‌شده اعمال می‌شود.</p><div id="catalog-results">${skeleton()}</div></div>`);
  if(initialSort==='imdb') $('#sort').value='imdb';
  api('genres').then(g=>{if(id!==state.routeId)return;state.genres=g;const sel=$('#genre');if(sel) for(const x of g.filter(x=>Number(x.id)>0)){const o=document.createElement('option');o.value=x.id;o.textContent=txt(x.title);sel.append(o);}}).catch(()=>{});
  function applyLocalFilters(){const year=Number($('#year-local').value)||0, rating=Number($('#rating-local').value)||0;document.querySelectorAll('#results-grid .poster').forEach(el=>{const y=Number(el.getAttribute('data-year'))||0,r=Number(el.getAttribute('data-rating'))||0;el.style.display=((!year||y>=year)&&(!rating||r>=rating))?'':'none';});scheduleImages();}
  async function refresh(append=false){
    if(!append)state.page=0; const requested=state.page;
    const result=$('#catalog-results');if(!result)return;if(!append)result.innerHTML=skeleton();
    try {const list=remember(await api(type,{genre:$('#genre').value,sort:$('#sort').value,page:requested}),isSeries?'serie':'movie');if(id!==state.routeId)return;
      if(!append)result.innerHTML=list.length?'<div class="grid" id="results-grid"></div>':stateBox('اثری پیدا نشد','فیلتر دیگری را امتحان کنید.');
      const grid=$('#results-grid');if(grid)grid.insertAdjacentHTML('beforeend',list.map(poster).join(''));applyLocalFilters();
      $('#more')?.remove(); if(list.length){result.insertAdjacentHTML('beforeend','<div class="actions"><button class="button" id="more">نمایش موارد بیشتر</button></div>');$('#more').addEventListener('click',()=>{state.page++;refresh(true);});}
    } catch(e){if(id===state.routeId){if(append)state.page=Math.max(0,state.page-1);result.insertAdjacentHTML('beforeend',stateBox('اتصال برقرار نشد',e.message,true));}}
  }
  $('#genre').addEventListener('change',()=>refresh());$('#sort').addEventListener('change',()=>refresh());$('#year-local').addEventListener('change',applyLocalFilters);$('#rating-local').addEventListener('change',applyLocalFilters); await refresh();
}
// Animation/anime is not a child-safety classification. Show only records with
// an explicit low-age indication and reject conflicting restrictive labels.
function childAgeAllowed(m){
  const digits = x => String(x || '').replace(/[۰-۹٠-٩]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)>=0?'۰۱۲۳۴۵۶۷۸۹'.indexOf(c):'٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
  const ageText=digits(field(m.description,['رده سنی','ردهٔ سنی']));
  const ageMatch=ageText.match(/(?:^|[^0-9])(\d{1,2})(?:\+|\b)/);
  const age=ageMatch ? Number(ageMatch[1]) : null;
  const rating=digits(txt(m.classification)).trim().toUpperCase();
  if(age!==null && age>12)return false;
  if(/^(R|NC-17|TV-MA|TV-14|PG-13|M|MA15\+|18\+|16\+|15\+|14\+|13\+)$/.test(rating))return false;
  const numberRating=rating.match(/^(\d{1,2})\+?$/);if(numberRating && Number(numberRating[1])>12)return false;
  return age!==null || /^(G|TV-Y|TV-Y7|TV-Y7-FV|TV-G)$/.test(rating) || (!!numberRating && Number(numberRating[1])<=12);
}
async function kidsPage(routeId){
  setActive('kids');
  setMain(`<div class="kids-shell"><div class="container"><section class="kids-intro"><div class="kids-copy"><span class="eyebrow kids-kicker">SINORA • LITTLE STORIES</span><h1>دنیای کودک <span>و انیمیشن</span></h1><p>قصه‌های رنگی، ماجراهای تازه و لحظه‌هایی برای تماشای خانوادگی.</p><div class="kids-choices"><button class="kids-choice active" data-kids-type="movies">فیلم‌های انیمیشنی</button><button class="kids-choice" data-kids-type="series">سریال‌های انیمیشنی</button></div></div><div class="kids-emblem" aria-hidden="true"><span>✦</span><strong>قصه<br>شروع می‌شود</strong><small>THE LITTLE SCREEN</small></div></section><div class="kids-notice"><strong>راهنمای والدین</strong><span>این فهرست بر اساس رده‌سنی اعلام‌شده در کاتالوگ ساخته می‌شود؛ ممکن است اطلاعات ناقص یا نادرست باشند. پیش از تماشا محتوا را بررسی کنید. این بخش قفل کودک یا کنترل والدین نیست.</span></div><section class="kids-library"><div class="kids-library-head"><div><span class="eyebrow">A WORLD TO DISCOVER</span><h2 id="kids-title">فیلم‌های انیمیشنی</h2><p>فقط آثاری با رده‌سنی مشخص تا ۱۲ سال نمایش داده می‌شوند.</p></div><span class="kids-number">01 / 02</span></div><div id="kids-results">${skeleton(6)}</div></section></div></div>`);
  let kind='movies',page=0,seq=0;
  async function refresh(append){
    const current=++seq, requested=page, selected=kind, result=$('#kids-results');
    if(!append)result.innerHTML=skeleton(6);
    const oldButton=$('#kids-more');if(oldButton)oldButton.disabled=true;
    try{
      const raw=await api(selected,{genre:3,page:requested});if(routeId!==state.routeId || current!==seq)return;
      const list=remember(raw,selected==='series'?'serie':'movie').filter(childAgeAllowed);
      if(!append)result.innerHTML='<div class="grid" id="kids-grid"></div><p id="kids-empty" class="kids-empty" hidden>در صفحه‌های دریافت‌شده اثر دارای رده‌سنی مناسب پیدا نشد. صفحه بعد را بررسی کنید.</p><div class="actions kids-more-wrap"></div>';
      const grid=$('#kids-grid');if(grid && list.length)grid.insertAdjacentHTML('beforeend',list.map(poster).join(''));
      const empty=$('#kids-empty');if(empty)empty.hidden=!!(grid && grid.children.length);
      const wrap=$('.kids-more-wrap');if(wrap){wrap.innerHTML=raw.length?'<button class="button" id="kids-more">بررسی آثار بیشتر</button>':'';const button=$('#kids-more');if(button)button.addEventListener('click',()=>{page++;refresh(true);});}
    }catch(e){if(routeId!==state.routeId || current!==seq)return;if(append){page=Math.max(0,page-1);if(oldButton)oldButton.disabled=false;toast('دریافت آثار بیشتر ناموفق بود.');}else result.innerHTML=stateBox('دریافت انیمیشن‌ها ناموفق بود',e.message,true);}
  }
  document.querySelectorAll('[data-kids-type]').forEach(btn=>btn.addEventListener('click',()=>{kind=btn.dataset.kidsType;page=0;document.querySelectorAll('[data-kids-type]').forEach(b=>b.classList.toggle('active',b===btn));$('#kids-title').textContent=kind==='series'?'سریال‌های انیمیشنی':'فیلم‌های انیمیشنی';$('.kids-number').textContent=kind==='series'?'02 / 02':'01 / 02';refresh(false);}));
  await refresh(false);
}
async function searchPage(id){
  setActive('search'); setMain(`<div class="container">${pageTop('DISCOVER','دنبال چه داستانی هستید؟','نام فیلم یا سریال را وارد کنید؛ نتیجه‌ها از سرویس کاتالوگ دریافت می‌شوند.')}<form class="search-form" id="search-form"><input class="input" id="search-input" type="search" maxlength="120" autocomplete="off" placeholder="نام فیلم یا سریال..." aria-label="نام فیلم یا سریال"><button class="button primary">جست‌وجو</button></form><div class="filters"><select class="select" id="search-type" aria-label="نوع محتوا"><option value="all">همه آثار</option><option value="movie">فیلم</option><option value="series">سریال</option></select></div><div id="search-results">${stateBox('کاوش را شروع کنید','نام یک فیلم یا سریال را بنویسید.')}</div></div>`);
  let results=[],seq=0;
  const draw=()=>{const filter=$('#search-type').value, list=results.filter(m=>filter==='all'||typeOf(m)===filter);$('#search-results').innerHTML=list.length?`<p class="muted">${list.length.toLocaleString('fa-IR')} نتیجه در اطلاعات دریافت‌شده</p><div class="grid">${list.map(poster).join('')}</div>`:stateBox('نتیجه‌ای پیدا نشد','نام یا نوع محتوا را تغییر دهید.');};
  async function perform(){const q=$('#search-input').value.trim(); const current=++seq;if(state.pending)state.pending.abort();if(!q){results=[];$('#search-results').innerHTML=stateBox('کاوش را شروع کنید','نام یک فیلم یا سریال را بنویسید.');return;}state.pending=new AbortController();$('#search-results').innerHTML=skeleton(4);try{const arr=await api('search',{q},state.pending.signal);if(id!==state.routeId || current!==seq)return;results=remember(arr);draw();}catch(e){if(e.name!=='AbortError'&&id===state.routeId&&current===seq)$('#search-results').innerHTML=stateBox('جست‌وجو انجام نشد',e.message,true);}}
  $('#search-form').addEventListener('submit',e=>{e.preventDefault();clearTimeout(state.searchTimer);perform();});$('#search-input').addEventListener('input',()=>{clearTimeout(state.searchTimer);state.searchTimer=setTimeout(perform,450);});$('#search-type').addEventListener('change',draw);
}
function renderFavorites(){setActive('favorites');setMain(`<div class="container">${pageTop('YOUR COLLECTION','فهرست من','آثاری که برای تماشای بعدی نگه داشته‌اید؛ این فهرست فقط در همین مرورگر ذخیره می‌شود.')}${favorites.length?`<div class="grid">${favorites.filter(m=>m && m.id).map(poster).join('')}</div>`:stateBox('فهرست شما هنوز خالی است','با انتخاب قلب روی هر اثر، آن را اینجا نگه دارید.')}</div>`);}
function renderHistory(){setActive('history');const list=history.filter(x=>x?.media?.id);setMain(`<div class="container">${pageTop('YOUR TIMELINE','ادامه تماشا','موقعیت تماشا در همین مرورگر ذخیره می‌شود.')}<div class="actions">${list.length?'<button class="button small" data-clear-history>پاک کردن تاریخچه</button>':''}</div>${list.length?`<div class="grid">${list.map(x=>poster(x.media)).join('')}</div>`:stateBox('هنوز چیزی تماشا نکرده‌اید','وقتی پخش کنید، آثار اینجا ظاهر می‌شوند.')}</div>`);}
async function countriesPage(id){setActive('countries');setMain(`<div class="container">${pageTop('CINEMA ATLAS','سینما، فراتر از مرزها','یک کشور را انتخاب کنید و آثار موجود آن را ببینید.')}<div id="country-results">${skeleton()}</div></div>`);try{const list=await api('countries');if(id!==state.routeId)return;$('#country-results').innerHTML=list.length?`<div class="editorial-grid">${list.filter(c=>Number(c.id)>0).map(c=>`<a class="editorial-tile" href="#/country/${encodeURIComponent(c.id)}/${encodeURIComponent(txt(c.title))}">${img(safeUrl(c.image),txt(c.title))}<div class="tile-copy"><h3>${esc(c.title)}</h3></div></a>`).join('')}</div>`:stateBox('کشوری در دسترس نیست');}catch(e){if(id===state.routeId)$('#country-results').innerHTML=stateBox('دریافت کشورها ناموفق بود',e.message,true);}}
async function countryPage(country,name,id){setActive('countries');setMain(`<div class="container">${pageTop('CINEMA ATLAS',name || 'سینمای جهان','آثار دریافت‌شده برای این کشور')}<div id="country-list">${skeleton()}</div></div>`);try{const data=remember(await api('country',{id:country}));if(id!==state.routeId)return;$('#country-list').innerHTML=data.length?`<div class="grid">${data.map(poster).join('')}</div>`:stateBox('اثری پیدا نشد');}catch(e){if(id===state.routeId)$('#country-list').innerHTML=stateBox('دریافت آثار ناموفق بود',e.message,true);}}
function playableSources(sources){return Array.isArray(sources)?sources.filter(x=>x && safeUrl(x.url)):[];}
function sourceRows(sources,mediaKey,episode='') {const list=playableSources(sources);return list.length?list.map((s,i)=>{const insecure=location.protocol==='https:' && safeUrl(s.url).startsWith('http:');return `<div class="source-row ${insecure?'source-insecure':''}"><div><strong>${esc(s.quality || 'کیفیت خودکار')}</strong> <span>${esc(s.type || '')}</span>${insecure?'<p class="source-warning">منبع HTTP است؛ برای پخش در سایت امن به نسخه HTTPS نیاز است.</p>':''}</div><button class="button small purple" data-play-key="${esc(mediaKey)}" data-source-index="${i}" data-episode="${esc(episode)}">▶ پخش</button></div>`;}).join(''):stateBox('منبع پخش در دسترس نیست','برای این مورد منبع معتبری دریافت نشد.');}
async function details(kind,id,route){
  setActive(kind==='series'?'series':'movies');const key=`${kind}:${id}`,m=known[key] || favorites.find(x=>keyOf(x)===key) || history.find(x=>x.media && keyOf(x.media)===key)?.media;
  if(!m){setMain(`<div class="container">${stateBox('این اثر در حافظهٔ مرورگر نیست','از فهرست فیلم‌ها یا جست‌وجو دوباره آن را باز کنید.')}<a class="button" href="#/movies">بازگشت به فیلم‌ها</a></div>`);return;}
  state.current=m;known[key]=m;const title=titleOf(m),bg=imgOf(m,true); const bgHtml=bg?`<img class="hero-art" src="${esc(bg)}" alt="" referrerpolicy="no-referrer">`:'';
  setMain(`<section class="detail-hero">${bgHtml}<div class="detail-content"><div class="detail-copy"><span class="eyebrow">${kind==='series'?'SERIES':'FEATURE FILM'}</span><h1>${esc(title)}</h1>${title!==txt(m.title)?`<p class="hero-original">${esc(m.title)}</p>`:''}<div class="meta">${m.year?`<span>${esc(m.year)}</span>`:''}${m.duration?`<span>· ${esc(m.duration)}</span>`:''}${Number(m.imdb)>0?`<span class="rating">★ ${esc(m.imdb)} IMDb</span>`:''}</div><p class="hero-description">${esc(storyOf(m))}</p><div class="actions"><button type="button" data-scroll-sources class="button primary">▶ منابع پخش</button><button class="button ${favorite(m)?'active':''}" data-fav="${esc(key)}">${favorite(m)?'♥ ذخیره شده':'♡ فهرست من'}</button><a class="button" href="#/">بازگشت به خانه</a></div></div></div></section><div class="container detail-body"><section class="detail-section"><span class="eyebrow">ABOUT THE STORY</span><h2>دربارهٔ اثر</h2><p>${esc(storyOf(m) || 'توضیحی برای این اثر دریافت نشده است.')}</p></section><section id="sources" class="detail-section"><span class="eyebrow">WATCH</span><h2>${kind==='series'?'فصل‌ها و قسمت‌ها':'کیفیت‌های پخش'}</h2><div id="source-list">${kind==='series'?skeleton(2):sourceRows(m.sources,key)}</div></section></div>`);
  state.episodes={};
  if(kind==='series'){try{const seasons=await api('seasons',{id});if(route!==state.routeId)return;const html=seasons.map((s,si)=>{const eps=Array.isArray(s.episodes)?s.episodes.filter(Boolean):[];return `<div class="episode-row"><div><h3>${esc(s.title || `فصل ${si+1}`)}</h3>${eps.length?eps.map((e,ei)=>{const eid=`${si}-${ei}`;state.episodes[eid]=e;return `<div class="episode-row"><div><strong>${esc(e.title || `قسمت ${ei+1}`)}</strong><p>${esc(e.description || '')}</p>${sourceRows(e.sources,key,eid)}</div></div>`;}).join(''):'<p>قسمتی دریافت نشده است.</p>'}</div></div>`;}).join('');$('#source-list').innerHTML=html || stateBox('فصلی دریافت نشد');}catch(e){if(route===state.routeId)$('#source-list').innerHTML=stateBox('دریافت قسمت‌ها ناموفق بود',e.message,true);}}
}
function play(key,index,episode){
  const m=known[key] || favorites.find(x=>keyOf(x)===key);if(!m)return;
  const entity=episode ? state.episodes?.[episode] : m; const source=playableSources(entity?.sources)[index];const url=safeUrl(source?.url);if(!url){toast('منبع پخش معتبر نیست.');return;}
  if(location.protocol==='https:' && url.startsWith('http:')) {toast('لینک این ویدیو HTTP است؛ مرورگر در سایت HTTPS آن را مسدود می‌کند. به منبع امن HTTPS و فرمت سازگار نیاز است.',9000);return;}
  state.videoKey=key;$('#player-title').textContent=episode ? `${titleOf(m)} · ${txt(entity.title)}`:titleOf(m);
  $('#player-message').textContent='پخش به پشتیبانی مرورگر از فرمت و دسترسی به منبع بستگی دارد.';video.src=url;
  const previous=history.find(x=>x.media && keyOf(x.media)===key && x.source===url);video.onloadedmetadata=()=>{if(previous?.seconds>0 && previous.seconds<video.duration-5)video.currentTime=previous.seconds;};
  rememberHistory(m,0,0,url); if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  const attempt=video.play(); if(attempt && typeof attempt.catch==='function') attempt.catch(()=>{$('#player-message').textContent='برای شروع، دکمهٔ پخش را فشار دهید. اگر پخش نشد، ممکن است فرمت یا دسترسی منبع پشتیبانی نشود.';});
}
function closePlayer(){if(state.videoKey && state.current)rememberHistory(state.current,video.currentTime,video.duration,video.src);video.pause();video.removeAttribute('src');video.load();if(playerOpen()){if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open');}state.videoKey=null;}
$('#close-player').addEventListener('click',closePlayer);dialog.addEventListener('cancel',e=>{e.preventDefault();closePlayer();});video.addEventListener('error',()=>{$('#player-message').textContent='این ویدیو پخش نشد. فرمت منبع، دسترسی سرور یا پشتیبانی مرورگر را بررسی کنید.';});video.addEventListener('timeupdate',()=>{if(Date.now()-state.lastSave>10000 && state.videoKey && state.current){state.lastSave=Date.now();rememberHistory(state.current,video.currentTime,video.duration,video.src);}});
document.addEventListener('click',e=>{const railButton=e.target.closest('[data-row-move]');if(railButton){const rail=$('#rail-'+railButton.dataset.rowMove);if(rail)rail.scrollLeft+=(railButton.dataset.direction==='next'?-1:1)*Math.max(200,Math.floor(rail.clientWidth*.8));return;}if(e.target.closest('[data-scroll-sources]')){$('#sources')?.scrollIntoView();return;}const fav=e.target.closest('[data-fav]');if(fav){e.preventDefault();toggleFavorite(fav.dataset.fav);return;}const pl=e.target.closest('[data-play-key]');if(pl){play(pl.dataset.playKey,Number(pl.dataset.sourceIndex),pl.dataset.episode);return;}if(e.target.closest('[data-retry]')){route();return;}if(e.target.closest('[data-clear-history]') && confirm('تاریخچهٔ تماشای این مرورگر پاک شود؟')){history=[];save('sinora-web-history',history);renderHistory();}});
// Directional remote control navigation for standard TV browser arrow keys.
document.addEventListener('keydown',e=>{const key=({Left:'ArrowLeft',Right:'ArrowRight',Up:'ArrowUp',Down:'ArrowDown'})[e.key] || ({37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'})[e.keyCode] || e.key;if((e.keyCode===10009 || e.key==='BrowserBack' || e.key==='Escape') && playerOpen()){e.preventDefault();closePlayer();return;}if(key==='/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){e.preventDefault();location.hash='#/search';setTimeout(()=>$('#search-input')?.focus(),0);return;}if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key) || /INPUT|TEXTAREA|SELECT|VIDEO/.test(document.activeElement.tagName) || playerOpen())return;const items=[...document.querySelectorAll('a[href], button:not([disabled]),input,select')].filter(x=>x.getClientRects().length && x.offsetWidth>0 && !x.classList.contains('skip-link'));if(!items.length)return;const cur=document.activeElement;if(!items.includes(cur)){(document.querySelector('[data-nav].active') || items[0]).focus();e.preventDefault();return;}const r=cur.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;let best=null,score=Infinity;for(const el of items){if(el===cur)continue;const b=el.getBoundingClientRect(),dx=b.left+b.width/2-x,dy=b.top+b.height/2-y;const horizontal=key==='ArrowLeft'||key==='ArrowRight';if((key==='ArrowLeft'&&dx>=-2)||(key==='ArrowRight'&&dx<=2)||(key==='ArrowUp'&&dy>=-2)||(key==='ArrowDown'&&dy<=2))continue;const primary=horizontal?Math.abs(dx):Math.abs(dy),cross=horizontal?Math.abs(dy):Math.abs(dx),v=primary+cross*2.3;if(v<score){score=v;best=el;}}if(best){e.preventDefault();best.focus();const visible=best.getBoundingClientRect();if(visible.top<0||visible.bottom>window.innerHeight||visible.left<0||visible.right>window.innerWidth)best.scrollIntoView();}});
async function route(){const id=++state.routeId;if(state.pending)state.pending.abort();clearTimeout(state.searchTimer);if(playerOpen())closePlayer();const raw=(location.hash.slice(1)||'/').split('/').filter(Boolean).map(x=>{try{return decodeURIComponent(x);}catch{return '';}});const [name,a,b]=raw;try{if(!name)await home(id);else if(name==='movies'||name==='series')await catalog(name,id,a==='imdb'?'imdb':'created');else if(name==='kids')await kidsPage(id);else if(name==='search')await searchPage(id);else if(name==='favorites')renderFavorites();else if(name==='history')renderHistory();else if(name==='countries')await countriesPage(id);else if(name==='country' && /^\d+$/.test(a||''))await countryPage(a,b,id);else if(name==='title' && ['movie','series'].includes(a) && /^\d+$/.test(b||''))await details(a,b,id);else setMain(`<div class="container">${stateBox('صفحه پیدا نشد','از منوی بالا مسیر دیگری را انتخاب کنید.')}</div>`);}catch(e){if(id===state.routeId)setMain(`<div class="container">${stateBox('مشکلی رخ داد',e.message,true)}</div>`);}}
window.addEventListener('hashchange',route);route();
