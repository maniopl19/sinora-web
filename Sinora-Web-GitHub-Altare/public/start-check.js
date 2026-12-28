/* Startup diagnostics are displayed locally, never transmitted by this script. */
(function () {
  var problem = '';
  function remember(message, source, line, column) {
    if (problem) return;
    var shortSource = String(source || '').split('?')[0].split('/').pop();
    problem = String(message || 'خطای نامشخص');
    if (shortSource) problem += ' | ' + shortSource;
    if (line) problem += ':' + line + (column ? ':' + column : '');
  }
  window.addEventListener('error', function (event) {
    var target = event.target || event.srcElement;
    if (target && target !== window && (target.src || target.href)) {
      remember('بارگذاری فایل ناموفق بود', target.src || target.href);
    } else {
      remember(event.message, event.filename, event.lineno, event.colno);
    }
  }, true);
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    remember('Promise: ' + (reason && reason.message ? reason.message : String(reason)));
  });
  window.setTimeout(function () {
    var loading = document.querySelector('.loading-screen');
    if (!loading) return;
    var p = loading.querySelector('p');
    if (!p) return;
    p.textContent = 'سایت در این مرورگر شروع نشد. لطفاً از اطلاعات زیر عکس بگیرید و ارسال کنید.';
    var detail = document.createElement('p');
    detail.setAttribute('dir', 'ltr');
    detail.style.cssText = 'direction:ltr;text-align:left;max-width:85vw;white-space:normal;word-break:break-word;font:16px sans-serif;color:#fff;background:#222;padding:16px;margin:12px auto;';
    detail.textContent = 'Diagnostic TV-2 | ' + (problem || 'No JavaScript error reported') + ' | fetch=' + typeof window.fetch + ' Promise=' + typeof window.Promise + ' URL=' + typeof window.URL + ' URLSearchParams=' + typeof window.URLSearchParams;
    loading.appendChild(detail);
  }, 12000);
}());
