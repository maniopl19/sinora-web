/* Keep an actionable message if an older browser cannot start the application. */
window.setTimeout(function () {
  var loading = document.querySelector('.loading-screen p');
  if (loading) loading.textContent = 'سایت در این مرورگر شروع نشد. صفحه را دوباره باز کنید یا مرورگر دیگری را امتحان کنید.';
}, 15000);
