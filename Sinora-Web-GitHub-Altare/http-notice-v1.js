/* Show the HTTP playback option only on the HTTPS home page. ES5 for Tizen. */
(function () {
  'use strict';
  var notice = document.getElementById('http-playback-notice');
  if (!notice) return;
  var close = notice.querySelector('.http-notice-close');
  var dismissed = false;
  try { dismissed = sessionStorage.getItem('sinora-http-notice-dismissed') === '1'; } catch (e) {}
  function update() {
    var hash = window.location.hash;
    var home = !hash || hash === '#' || hash === '#/';
    notice.hidden = !(window.location.protocol === 'https:' && home && !dismissed);
  }
  if (close) close.addEventListener('click', function () {
    dismissed = true;
    try { sessionStorage.setItem('sinora-http-notice-dismissed', '1'); } catch (e) {}
    update();
  });
  window.addEventListener('hashchange', update);
  update();
}());
