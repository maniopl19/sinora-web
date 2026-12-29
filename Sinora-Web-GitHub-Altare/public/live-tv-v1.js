/* Live TV is isolated from the film player; syntax remains ES5 for older TVs. */
(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var grid=$('channel-grid'),search=$('channel-search'),status=$('channel-status'),more=$('show-more'),watch=$('watch'),video=$('live-video'),message=$('play-status'),external=$('external-live');
var all=[],filtered=[],visible=18,step=18,current=null,hls=null,dash=null,sequence=0,hlsLoading=false,hlsWait=[],dashLoading=false,dashWait=[],timer=null;
var ua=navigator.userAgent||'',tv=/Tizen|SMART-TV|SmartTV|Web0S|WebOS|NetCast|HbbTV|\bTV\b/i.test(ua),android=/Android/i.test(ua),ios=/iPhone|iPad|iPod/i.test(ua);
if(tv)document.documentElement.className+=' live-tv-device';
function setText(el,text){el.textContent=text;}
function safeUrl(raw){try{var a=document.createElement('a');a.href=raw;if(a.protocol!=='http:'&&a.protocol!=='https:')return '';return a.href;}catch(e){return '';}}
function reset(){sequence++;if(hls){hls.destroy();hls=null;}if(dash){try{dash.reset();}catch(e){}dash=null;}try{video.pause();video.removeAttribute('src');video.load();}catch(e){}}
function deviceLink(url){if(tv)return '';if(android)return 'intent://'+url.replace(/^https?:\/\//i,'').replace(/#/g,'%23').replace(/;/g,'%3B')+'#Intent;scheme='+url.split(':')[0]+';package=org.videolan.vlc;type=video/*;end';if(ios)return 'vlc-x-callback://x-callback-url/stream?url='+encodeURIComponent(url);return 'data:audio/x-mpegurl;charset=utf-8,'+encodeURIComponent('#EXTM3U\n'+url+'\n');}
function loadHls(fn){if(window.Hls){fn(true);return;}hlsWait.push(fn);if(hlsLoading)return;hlsLoading=true;var s=document.createElement('script');s.src='/hls-1.6.15.min.js';s.onload=function(){var q=hlsWait.slice();hlsWait=[];hlsLoading=false;for(var i=0;i<q.length;i++)q[i](!!window.Hls);};s.onerror=function(){var q=hlsWait.slice();hlsWait=[];hlsLoading=false;for(var i=0;i<q.length;i++)q[i](false);};document.head.appendChild(s);}
function loadDash(fn){if(window.dashjs){fn(true);return;}dashWait.push(fn);if(dashLoading)return;dashLoading=true;var s=document.createElement('script');s.src='/dash-4.7.4.min.js';s.onload=function(){var q=dashWait.slice();dashWait=[];dashLoading=false;for(var i=0;i<q.length;i++)q[i](!!window.dashjs);};s.onerror=function(){var q=dashWait.slice();dashWait=[];dashLoading=false;for(var i=0;i<q.length;i++)q[i](false);};document.head.appendChild(s);}
function start(item){
  reset();var token=sequence,url=safeUrl(item.url);if(!url){setText(message,'آدرس پخش معتبر نیست.');return;} current=item;
  watch.hidden=false;setText($('watch-title'),item.name);setText(message,'در حال اتصال به شبکه...');
  var link=deviceLink(url);external.hidden=!link;if(link){external.href=link;if(!android&&!ios)external.setAttribute('download','sinora-live.m3u');else external.removeAttribute('download');}
  if(location.protocol==='https:'&&url.indexOf('http:')===0){setText(message,'این شبکه از HTTP استفاده می‌کند و ممکن است در نسخه HTTPS سایت مسدود شود. نسخه HTTP سایت یا VLC را امتحان کنید.');}
  if(/\.mpd(?:[?#]|$)/i.test(url)){
    loadDash(function(loaded){if(token!==sequence)return;if(!loaded||!window.MediaSource){setText(message,'پخش DASH در این مرورگر پشتیبانی نمی‌شود.');return;}
      try{dash=window.dashjs.MediaPlayer().create();dash.on(window.dashjs.MediaPlayer.events.ERROR,function(){if(token===sequence)setText(message,'پخش شبکه برقرار نشد. ممکن است منبع یا فرمت ویدیو در این دستگاه پشتیبانی نشود.');});dash.initialize(video,url,true);}catch(e){setText(message,'پخش این شبکه در این دستگاه ممکن نشد.');}
    });return;
  }
  if(!/\.m3u8(?:[?#]|$)/i.test(url)){video.src=url;try{var p=video.play();if(p&&p.catch)p.catch(function(){});}catch(e){}return;}
  if(video.canPlayType('application/vnd.apple.mpegurl')||video.canPlayType('application/x-mpegURL')){video.src=url;try{var nativePlay=video.play();if(nativePlay&&nativePlay.catch)nativePlay.catch(function(){});}catch(e){}return;}
  loadHls(function(loaded){if(token!==sequence)return;if(!loaded||!window.Hls||!window.Hls.isSupported()){setText(message,'پخش HLS در این مرورگر پشتیبانی نشد. اگر در دسترس است VLC را امتحان کنید.');return;}
    try{hls=new window.Hls({enableWorker:!tv,lowLatencyMode:false});hls.loadSource(url);hls.attachMedia(video);hls.on(window.Hls.Events.ERROR,function(event,data){if(token!==sequence||!data.fatal)return;setText(message,'پخش شبکه برقرار نشد. ممکن است منبع قطع باشد یا اجازهٔ پخش در مرورگر را ندهد.');if(hls){hls.destroy();hls=null;}});var p=video.play();if(p&&p.catch)p.catch(function(){});}catch(e){setText(message,'پخش این شبکه در این دستگاه ممکن نشد.');}
  });
}
function draw(){grid.textContent='';var count=Math.min(visible,filtered.length);for(var i=0;i<count;i++){(function(item){var button=document.createElement('button');button.type='button';button.className='channel-card';var badge=document.createElement('span');badge.className='channel-badge';setText(badge,'LIVE');var symbol=document.createElement('span');symbol.className='channel-symbol';symbol.setAttribute('aria-hidden','true');setText(symbol,'▶');var title=document.createElement('strong');setText(title,item.name);var category=document.createElement('small');setText(category,item.group&&item.group!=='Undefined'?item.group:'شبکه فارسی');button.appendChild(badge);button.appendChild(symbol);button.appendChild(title);button.appendChild(category);button.addEventListener('click',function(){start(item);watch.scrollIntoView();});grid.appendChild(button);})(filtered[i]);}more.hidden=visible>=filtered.length;setText(status,filtered.length?'نمایش '+count+' از '+filtered.length+' شبکه':'شبکه‌ای با این نام پیدا نشد.');}
function filter(){var q=search.value.toLowerCase().replace(/^\s+|\s+$/g,'');filtered=all.filter(function(x){return (x.name+' '+(x.group||'')).toLowerCase().indexOf(q)!==-1;});visible=step;draw();}
search.addEventListener('input',function(){clearTimeout(timer);timer=setTimeout(filter,160);});more.addEventListener('click',function(){visible+=step;draw();});$('close-live').addEventListener('click',function(){reset();watch.hidden=true;current=null;$('channels').scrollIntoView();});$('retry-live').addEventListener('click',function(){if(current)start(current);});
if(tv)document.addEventListener('keydown',function(e){
  var dir=e.keyCode;if(dir!==37&&dir!==38&&dir!==39&&dir!==40)return;
  var active=document.activeElement,tag=active&&active.tagName;if(!active||tag==='INPUT'||tag==='VIDEO'||tag==='SELECT')return;
  var nodes=document.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),video[controls]'),r=active.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,best=null,score=Infinity;
  for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n===active||!n.getClientRects().length||!n.offsetWidth)continue;var b=n.getBoundingClientRect(),dx=b.left+b.width/2-x,dy=b.top+b.height/2-y,horizontal=dir===37||dir===39;if((dir===37&&dx>=-2)||(dir===39&&dx<=2)||(dir===38&&dy>=-2)||(dir===40&&dy<=2))continue;var val=(horizontal?Math.abs(dx):Math.abs(dy))+2.3*(horizontal?Math.abs(dy):Math.abs(dx));if(val<score){score=val;best=n;}}
  if(best){best.focus();if(best.getBoundingClientRect().bottom>innerHeight||best.getBoundingClientRect().top<0)best.scrollIntoView();e.preventDefault();}
});
video.addEventListener('playing',function(){setText(message,'در حال پخش زنده');});video.addEventListener('error',function(){if(!watch.hidden)setText(message,'پخش شبکه برقرار نشد. ممکن است منبع قطع باشد یا این مرورگر از آن پشتیبانی نکند.');});
var xhr=new XMLHttpRequest();xhr.open('GET','/api/live-tv',true);xhr.timeout=18000;xhr.onload=function(){try{var data=JSON.parse(xhr.responseText);if(xhr.status!==200||!data.items||!data.items.length)throw Error();all=data.items;filter();}catch(e){setText(status,'دریافت فهرست شبکه‌ها ناموفق بود. صفحه را دوباره بارگذاری کنید.');}};xhr.onerror=xhr.ontimeout=function(){setText(status,'اتصال به فهرست شبکه‌ها برقرار نشد. صفحه را دوباره بارگذاری کنید.');};xhr.send();
}());
