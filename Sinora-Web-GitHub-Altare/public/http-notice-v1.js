/* Show the HTTP playback option only on the HTTPS home page. ES5 for Tizen. */
(function () {
  'use strict';
  var notice = document.getElementById('http-playback-notice');
  if (!notice) return;
  var close = notice.querySelector('.http-notice-close');
  var address = notice.querySelector('#http-notice-address');
  var copy = notice.querySelector('.http-notice-copy-button');
  var status = notice.querySelector('.http-notice-copy-status');
  if (copy && address) copy.addEventListener('click', function () {
    var copied = false;
    address.focus();
    address.select();
    try { address.setSelectionRange(0, address.value.length); } catch (e) {}
    try { copied = document.execCommand('copy'); } catch (e) {}
    if (status) status.textContent = copied ? 'آدرس کپی شد؛ آن را در نوار آدرس مرورگر بچسبانید.' : 'آدرس انتخاب شد؛ آن را کپی و در نوار آدرس مرورگر بچسبانید.';
  });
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
