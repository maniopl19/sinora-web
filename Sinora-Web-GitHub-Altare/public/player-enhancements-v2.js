/* Optional native-media controls. ES5 for older television browsers. */
(function () {
  'use strict';
  var dialog = document.getElementById('player-dialog');
  var video = document.getElementById('video');
  if (!dialog || !video) return;
  function el(id) { return document.getElementById(id); }
  var toggle = el('player-toggle'), seek = el('player-seek'), back = el('player-back'), forward = el('player-forward');
  var current = el('player-current'), duration = el('player-duration'), msg = el('player-message');
  var mute = el('player-mute'), speed = el('player-speed'), subtitleButton = el('player-subtitles'), subtitleInput = el('player-subtitle-file');
  var fullscreen = el('player-fullscreen'), subtitleUrl = null, subtitleTrack = null, focusBefore = null, previousOpen = false;
  var jumpTime=el('player-jump-time'), jumpGo=el('player-jump-go'), seekTimer=null, slowTimer=null;
  var dragging = false, legacyTV = /Tizen[ /]3\./i.test(navigator.userAgent);
  function open() { return !!dialog.open || dialog.hasAttribute('open'); }
  function setMessage(text) { msg.textContent = text; }
  function formatTime(value) {
    if (!isFinite(value) || value < 0) return '--:--';
    var n = Math.floor(value), h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
    function pad(x) { return x < 10 ? '0' + x : String(x); }
    return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }
  function usableDuration() { return isFinite(video.duration) && video.duration > 0; }
  function syncTime() {
    current.textContent = formatTime(video.currentTime || 0);
    duration.textContent = usableDuration() ? formatTime(video.duration) : '--:--';
    seek.disabled = !usableDuration();
    back.disabled = !usableDuration(); forward.disabled = !usableDuration();
    if (!dragging) seek.value = usableDuration() ? Math.floor(1000 * video.currentTime / video.duration) : 0;
  }
  function syncPlay() {
    var paused = video.paused;
    toggle.innerHTML = paused ? '▶ <span>پخش</span>' : 'Ⅱ <span>توقف</span>';
    toggle.setAttribute('aria-label', paused ? 'پخش' : 'توقف موقت');
  }
  function syncMute() { mute.textContent = video.muted ? 'بی‌صدا' : 'صدا'; mute.setAttribute('aria-label', video.muted ? 'روشن کردن صدا' : 'بی‌صدا کردن'); }
  function safePlay() {
    try {
      var result = video.play();
      if (result && typeof result.catch === 'function') result.catch(function () { setMessage('برای شروع، دکمه پخش را انتخاب کنید. اگر ویدیو شروع نشد ممکن است فرمت یا منبع پشتیبانی نشود.'); });
    } catch (e) { setMessage('شروع پخش در این مرورگر ممکن نشد.'); }
  }
  toggle.addEventListener('click', function () { if (video.paused) safePlay(); else video.pause(); });
  function doSeek(target) {
    if (!usableDuration()) { setMessage('پس از دریافت زمان ویدیو می‌توانید جابه‌جا شوید.'); return false; }
    try {
      target=Math.max(0,Math.min(video.duration-0.1,target));
      video.currentTime=target;
      setMessage('در حال رفتن به '+formatTime(target)+'…');
      window.clearTimeout(slowTimer);
      slowTimer=window.setTimeout(function(){if(open() && video.seeking)setMessage('دریافت این بخش طول کشیده است؛ سرعت شبکه و قابلیت جابه‌جایی منبع را بررسی کنید.');},8000);
      return true;
    } catch (e) { setMessage('این منبع اجازه جابه‌جایی زمان را نمی‌دهد.'); return false; }
  }
  function move(seconds) { window.clearTimeout(seekTimer); dragging=false;doSeek(video.currentTime + seconds); }
  back.addEventListener('click', function () { move(-10); });
  forward.addEventListener('click', function () { move(10); });
  function selectedTime(){return video.duration * Number(seek.value) / 1000;}
  seek.addEventListener('input', function () {
    dragging=true;if(!usableDuration())return;current.textContent=formatTime(selectedTime());window.clearTimeout(seekTimer);
    seekTimer=window.setTimeout(function(){doSeek(selectedTime());dragging=false;},120);
  });
  seek.addEventListener('change', function () {window.clearTimeout(seekTimer);if(usableDuration())doSeek(selectedTime());dragging=false;syncTime();});
  function parseTime(text) {
    text=String(text||'').replace(/[۰-۹٠-٩]/g,function(c){var a='۰۱۲۳۴۵۶۷۸۹'.indexOf(c);return String(a>=0?a:'٠١٢٣٤٥٦٧٨٩'.indexOf(c));}).replace(/^\s+|\s+$/g,'');
    if(!/^\d{1,4}(:\d{1,2}){0,2}$/.test(text))return -1;
    var p=text.split(':'),total=0,i;for(i=0;i<p.length;i++){if(i>0 && Number(p[i])>59)return -1;total=total*60+Number(p[i]);}
    return p.length===1?total*60:total;
  }
  function jump(){var value=parseTime(jumpTime.value);if(value<0){setMessage('زمان را مثل 17:00 یا 1:17:00 وارد کنید.');return;}if(!usableDuration()){setMessage('ابتدا صبر کنید زمان ویدیو دریافت شود.');return;}if(value>=video.duration){setMessage('این زمان از طول ویدیو بیشتر است.');return;}window.clearTimeout(seekTimer);dragging=false;doSeek(value);}
  jumpGo.addEventListener('click',jump);jumpTime.addEventListener('keydown',function(e){if(e.key==='Enter'||e.keyCode===13){e.preventDefault();jump();}});
  mute.addEventListener('click', function () { try { video.muted = !video.muted; syncMute(); } catch (e) { setMessage('کنترل صدا در این دستگاه در دسترس نیست؛ از کنترل تلویزیون استفاده کنید.'); } });
  speed.addEventListener('change', function () {
    try { video.playbackRate = Number(speed.value); if (Math.abs(video.playbackRate - Number(speed.value)) > 0.01) throw new Error('unsupported'); setMessage('سرعت پخش تغییر کرد.'); }
    catch (e) { speed.value = String(video.playbackRate || 1); setMessage('تغییر سرعت در این مرورگر پشتیبانی نمی‌شود.'); }
  });
  fullscreen.addEventListener('click', function () {
    try {
      var request = dialog.requestFullscreen || dialog.webkitRequestFullscreen || dialog.webkitRequestFullScreen || dialog.msRequestFullscreen;
      if (request) { var result = request.call(dialog); if (result && typeof result.catch === 'function') result.catch(function () { setMessage('تمام‌صفحه در این مرورگر در دسترس نیست.'); }); }
      else if (typeof video.webkitEnterFullscreen === 'function') video.webkitEnterFullscreen();
      else setMessage('تمام‌صفحه در این مرورگر در دسترس نیست؛ از کنترل‌های خود ویدیو استفاده کنید.');
    } catch (e) { setMessage('تمام‌صفحه در این مرورگر در دسترس نیست.'); }
  });
  function clearSubtitle() {
    if (subtitleTrack && subtitleTrack.parentNode) subtitleTrack.parentNode.removeChild(subtitleTrack);
    subtitleTrack = null;
    if (subtitleUrl && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(subtitleUrl);
    subtitleUrl = null;
    subtitleInput.value = '';
  }
  subtitleButton.addEventListener('click', function () { try { subtitleInput.click(); } catch (e) { setMessage('انتخاب فایل زیرنویس در این دستگاه در دسترس نیست.'); } });
  subtitleInput.addEventListener('change', function () {
    var file = subtitleInput.files && subtitleInput.files[0];
    if (!file) return;
    if (!/\.vtt$/i.test(file.name || '') || !window.URL || !URL.createObjectURL) { setMessage('فقط فایل WebVTT با پسوند vtt پذیرفته می‌شود؛ پشتیبانی به مرورگر بستگی دارد.'); return; }
    clearSubtitle();
    try {
      subtitleUrl = URL.createObjectURL(file); subtitleTrack = document.createElement('track'); subtitleTrack.kind = 'subtitles'; subtitleTrack.label = 'زیرنویس انتخابی'; subtitleTrack.srclang = 'fa'; subtitleTrack.src = subtitleUrl;
      subtitleTrack.onload = function () { try { subtitleTrack.track.mode = 'showing'; setMessage('زیرنویس انتخاب شد. در صورت نیاز آن را در کنترل ویدیو فعال کنید.'); } catch (e) { setMessage('این مرورگر زیرنویس انتخابی را پشتیبانی نمی‌کند.'); } };
      subtitleTrack.onerror = function () { setMessage('زیرنویس بارگذاری نشد. فایل VTT و پشتیبانی مرورگر را بررسی کنید.'); };
      video.appendChild(subtitleTrack); if (subtitleTrack.track) subtitleTrack.track.mode = 'showing';
    } catch (e) { clearSubtitle(); setMessage('انتخاب زیرنویس در این مرورگر پشتیبانی نمی‌شود.'); }
  });
  video.addEventListener('loadedmetadata', syncTime); video.addEventListener('durationchange', syncTime); video.addEventListener('timeupdate', syncTime);
  video.addEventListener('play', syncPlay); video.addEventListener('pause', syncPlay); video.addEventListener('volumechange', syncMute);
  video.addEventListener('seeking', function () { if(open())setMessage('در حال دریافت بخش انتخاب‌شده…'); });
  video.addEventListener('seeked', function () { window.clearTimeout(slowTimer);syncTime();if(open())setMessage(video.paused?'به زمان انتخاب‌شده رفت؛ پخش متوقف است.':'بخش انتخاب‌شده آماده شد.'); });
  video.addEventListener('playing', function () { window.clearTimeout(slowTimer);setMessage('در حال پخش'); });
  video.addEventListener('waiting', function () { if (open()) setMessage('در حال دریافت ویدیو…'); });
  video.addEventListener('ended', function () { syncPlay(); setMessage('پخش به پایان رسید.'); });
  function changedOpen() {
    var now = open();
    if (now && !previousOpen) { if (!focusBefore && document.activeElement && !dialog.contains(document.activeElement)) focusBefore = document.activeElement; syncTime(); syncPlay(); syncMute(); speed.value = String(video.playbackRate || 1); if (legacyTV) window.setTimeout(function () { if (open()) toggle.focus(); }, 30); }
    if (!now && previousOpen) { window.clearTimeout(seekTimer);window.clearTimeout(slowTimer);dragging=false;jumpTime.value='';clearSubtitle(); if (focusBefore && typeof focusBefore.focus === 'function' && document.documentElement.contains(focusBefore)) focusBefore.focus(); focusBefore = null; }
    previousOpen = now;
  }
  document.addEventListener('click', function(e) { var target=e.target; while(target && target!==document && !(target.getAttribute && target.getAttribute('data-play-key'))) target=target.parentNode; if(target && target!==document) focusBefore=target; }, true);
  if (window.MutationObserver) new MutationObserver(changedOpen).observe(dialog, {attributes:true,attributeFilter:['open']});
  /* Directional navigation inside the open player, without stealing range/select/video keys. */
  document.addEventListener('keydown', function (event) {
    if (!open()) return;
    var key = ({Left:'ArrowLeft',Right:'ArrowRight',Up:'ArrowUp',Down:'ArrowDown'})[event.key] || ({37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'})[event.keyCode] || event.key;
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(key) < 0) return;
    var active = document.activeElement, tag = active && active.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'VIDEO') return;
    var nodes = dialog.querySelectorAll('button:not([disabled]), select:not([disabled]), input[type=range]:not([disabled]), video');
    if (!active || !dialog.contains(active) || !active.getBoundingClientRect) { toggle.focus(); event.preventDefault(); return; }
    var r=active.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2, best=null, score=Infinity, i;
    for(i=0;i<nodes.length;i++){var n=nodes[i];if(n===active || !n.getClientRects().length || !n.offsetWidth)continue;var b=n.getBoundingClientRect(),dx=b.left+b.width/2-x,dy=b.top+b.height/2-y,horizontal=key==='ArrowLeft'||key==='ArrowRight';if((key==='ArrowLeft'&&dx>=-2)||(key==='ArrowRight'&&dx<=2)||(key==='ArrowUp'&&dy>=-2)||(key==='ArrowDown'&&dy<=2))continue;var val=(horizontal?Math.abs(dx):Math.abs(dy))+2.3*(horizontal?Math.abs(dy):Math.abs(dx));if(val<score){score=val;best=n;}}
    if(best){event.preventDefault();best.focus();var rect=best.getBoundingClientRect();if(rect.top<0||rect.bottom>window.innerHeight)best.scrollIntoView();}
  }, true);
  syncTime(); syncPlay(); syncMute();
}());
