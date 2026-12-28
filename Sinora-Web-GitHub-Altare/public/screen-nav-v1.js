/* Small-screen navigation, ES5 for legacy browsers. */
(function () {
  var button=document.getElementById('menu-toggle'), nav=document.getElementById('primary-nav');
  if(!button || !nav)return;
  var header=button.parentNode;
  function setOpen(on){if(on)header.classList.add('menu-open');else header.classList.remove('menu-open');button.setAttribute('aria-expanded',on?'true':'false');button.setAttribute('aria-label',on?'بستن منو':'باز کردن منو');}
  button.addEventListener('click',function(){setOpen(!header.classList.contains('menu-open'));});
  nav.addEventListener('click',function(e){var t=e.target;while(t && t!==nav && t.tagName!=='A')t=t.parentNode;if(t && t.tagName==='A')setOpen(false);});
  document.addEventListener('keydown',function(e){if((e.key==='Escape'||e.keyCode===27)&&header.classList.contains('menu-open')){setOpen(false);button.focus();}});
  window.addEventListener('hashchange',function(){setOpen(false);});
}());
