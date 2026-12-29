(function () {
  var problem = '', stage = {polyfills:'waiting',core:'waiting'}, probes = {polyfills:'not-started',core:'not-started'};
  function note(message,source,line) {if(!problem){problem=String(message||'unknown');if(source)problem+=' '+String(source).split('?')[0].split('/').pop();if(line)problem+=':'+line;}}
  window.addEventListener('error',function(e){var t=e.target||e.srcElement;if(t && t!==window && (t.src||t.href)) note('resource failed',t.src||t.href);else note(e.message,e.filename,e.lineno);},true);
  window.addEventListener('unhandledrejection',function(e){note('promise: '+String(e.reason && e.reason.message || e.reason));});
  function watch(id,el){el.addEventListener('load',function(){stage[id]='loaded';});el.addEventListener('error',function(){stage[id]='failed';});}
  var scripts=document.getElementsByTagName('script'),i;
  for(i=0;i<scripts.length;i++){if(scripts[i].src.indexOf('/polyfills-tv7.js')!==-1)watch('polyfills',scripts[i]);if(scripts[i].src.indexOf('/app-core-tv17.js')!==-1)watch('core',scripts[i]);}
  function showFallback(){
    var loading=document.querySelector('.loading-screen');if(!loading)return;
    var p=loading.querySelector('p');if(p)p.textContent='بارگذاری بیش از حد طول کشیده است. کمی صبر کنید یا نسخه قبلی را باز کنید.';
    if(!document.getElementById('tv5-fallback')){var a=document.createElement('a');a.id='tv5-fallback';a.href='/tv5.html';a.textContent='باز کردن نسخه قبلی سایت';a.style.cssText='display:inline-block;margin:20px auto;padding:14px 20px;background:#e8c982;color:#221a17;border-radius:8px;font-size:18px;';loading.appendChild(a);}
  }
  function probe(id,path){try{var req=new XMLHttpRequest();req.open('GET',path,true);probes[id]='loading';req.onprogress=function(e){probes[id]='loading '+(e.loaded||0)+' bytes';};req.onreadystatechange=function(){if(req.readyState===4)probes[id]='HTTP '+req.status;};req.onerror=function(){probes[id]='network-error';};req.send();}catch(e){probes[id]='exception '+(e.message||String(e));}}
  window.setTimeout(function(){if(!document.querySelector('.loading-screen'))return;showFallback();probe('polyfills','/polyfills-tv7.js');probe('core','/app-core-tv17.js');},15000);
  window.setTimeout(function(){
    var loading=document.querySelector('.loading-screen');if(!loading)return;showFallback();
    var detail=document.getElementById('tv7-diagnostics');if(!detail){detail=document.createElement('p');detail.id='tv7-diagnostics';detail.setAttribute('dir','ltr');detail.style.cssText='direction:ltr;text-align:left;max-width:88vw;word-break:break-word;font:16px sans-serif;color:#fff;background:#222;padding:16px;margin:12px auto;';loading.appendChild(detail);}
    detail.textContent='Diagnostic TV-9 | poly='+stage.polyfills+' start='+(window.__sinoraPolyfillsStarted?'yes':'no')+' end='+(window.__sinoraPolyfillsFinished?'yes':'no')+' probe='+probes.polyfills+' | core='+stage.core+' start='+(window.__sinoraCoreStarted?'yes':'no')+' end='+(window.__sinoraCoreFinished?'yes':'no')+' probe='+probes.core+' | error='+(problem||'none');
  },40000);
}());
