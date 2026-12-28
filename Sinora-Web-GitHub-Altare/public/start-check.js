/* Diagnostic information stays on the device. */
(function () {
  var problem = '';
  var scriptStatus = 'waiting';
  var probeStatus = 'not started';
  var probeBytes = 0;
  var probe = new XMLHttpRequest();
  try {
    probe.open('GET', '/app-compat-small.js?tv=4', true);
    probe.onprogress = function(e) { probeBytes = e.loaded || 0; };
    probe.onreadystatechange = function() { if (probe.readyState === 4) probeStatus = 'http ' + probe.status; };
    probe.onerror = function() { probeStatus = 'network error'; };
    probeStatus = 'loading';
    probe.send();
  } catch(e) { probeStatus = 'exception ' + (e.message || String(e)); }
  function remember(message, source, line, column) {
    if (problem) return;
    var shortSource = String(source || '').split('?')[0].split('/').pop();
    problem = String(message || 'unknown error');
    if (shortSource) problem += ' | ' + shortSource;
    if (line) problem += ':' + line + (column ? ':' + column : '');
  }
  window.addEventListener('error', function (event) {
    var target = event.target || event.srcElement;
    if (target && target !== window && (target.src || target.href)) {
      remember('Resource failed', target.src || target.href);
    } else {
      remember(event.message, event.filename, event.lineno, event.colno);
    }
  }, true);
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    remember('Promise: ' + (reason && reason.message ? reason.message : String(reason)));
  });
  var scripts = document.getElementsByTagName('script');
  var i;
  for (i = 0; i < scripts.length; i++) {
    if (scripts[i].src && scripts[i].src.indexOf('/app-compat-small.js') !== -1) {
      scripts[i].addEventListener('load', function () { scriptStatus = 'loaded'; });
      scripts[i].addEventListener('error', function () { scriptStatus = 'failed'; });
    }
  }
  window.setTimeout(function () {
    var loading = document.querySelector('.loading-screen');
    if (!loading) return;
    var p = loading.querySelector('p');
    if (!p) return;
    p.textContent = 'سایت در این مرورگر شروع نشد. لطفاً از اطلاعات زیر عکس بگیرید و ارسال کنید.';
    var detail = document.createElement('p');
    detail.setAttribute('dir', 'ltr');
    detail.style.cssText = 'direction:ltr;text-align:left;max-width:88vw;white-space:normal;word-break:break-word;font:16px sans-serif;color:#fff;background:#222;padding:16px;margin:12px auto;';
    detail.textContent = 'Diagnostic TV-4 | probe=' + probeStatus + ' bytes=' + probeBytes + ' | script=' + scriptStatus + ' | start=' + (window.__sinoraBundleStarted ? 'yes' : 'no') + ' | end=' + (window.__sinoraBundleFinished ? 'yes' : 'no') + ' | error=' + (problem || 'none') + ' | fetch=' + typeof window.fetch + ' | Promise=' + typeof window.Promise + ' | URL=' + typeof window.URL + ' | URLSearchParams=' + typeof window.URLSearchParams + ' | browser=' + navigator.userAgent;
    loading.appendChild(detail);
  }, 20000);
}());
