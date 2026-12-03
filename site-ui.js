(() => {
  const toggle = document.querySelector('.menu-toggle');
  const navigation = document.querySelector('.nav-glass');
  const videos = [...document.querySelectorAll('.scene-video')];
  const playRequests = new WeakMap();
  const motionToggle = document.querySelector('.motion-toggle');
  const motionLabel = motionToggle.querySelector('span');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fadeDuration = 1000;
  let manuallyPaused = false;
  let playbackBlocked = false;
  let videoFailed = false;
  let activeVideo = videos[0];
  let crossfade = null;
  let videoFrame = 0;

  function closeMenu() {
    navigation.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Открыть меню');
  }

  toggle.addEventListener('click', () => {
    const isOpen = toggle.getAttribute('aria-expanded') !== 'true';
    navigation.classList.toggle('is-open', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Закрыть меню' : 'Открыть меню');
  });

  document.querySelectorAll('[data-home-target]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      closeMenu();
      show('home-screen');
      document.getElementById(link.dataset.homeTarget).scrollIntoView({
        behavior: reducedMotion.matches || manuallyPaused ? 'instant' : 'smooth',
        block: 'start'
      });
    });
  });

  document.getElementById('brand-home').addEventListener('click', closeMenu);
  document.addEventListener('click', event => {
    if (!event.target.closest('.topbar')) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      toggle.focus();
    }
  });
  window.matchMedia('(min-width: 901px)').addEventListener('change', closeMenu);

  function motionAllowed() {
    return !manuallyPaused && !reducedMotion.matches && !document.hidden && !videoFailed;
  }

  function updateMotion() {
    const paused = !motionAllowed() || playbackBlocked;
    const changed = document.body.classList.contains('motion-paused') !== paused;
    document.body.classList.toggle('motion-paused', paused);
    motionToggle.disabled = reducedMotion.matches;
    motionToggle.setAttribute('aria-pressed', String(paused));
    motionToggle.setAttribute('aria-label', paused ? 'Включить анимацию' : 'Приостановить анимацию');
    motionLabel.textContent = reducedMotion.matches ? 'Движение отключено' : paused ? 'Включить анимацию' : 'Пауза анимации';
    if (changed) document.dispatchEvent(new Event('motionchange'));
  }

  function pauseVideos() {
    cancelAnimationFrame(videoFrame);
    videoFrame = 0;
    if (crossfade && crossfade.started !== null) {
      crossfade.elapsed = Math.min(fadeDuration, performance.now() - crossfade.started);
      crossfade.started = null;
    }
    videos.forEach(video => {
      playRequests.delete(video);
      video.pause();
    });
  }

  function playLayer(video) {
    const request = {};
    playRequests.set(video, request);
    video.play().catch(() => {
      if (playRequests.get(video) !== request || !motionAllowed() || (video !== activeVideo && video !== crossfade?.incoming)) return;
      playbackBlocked = true;
      pauseVideos();
      updateMotion();
    });
  }

  function startCrossfade() {
    const incoming = videos.find(video => video !== activeVideo);
    if (incoming.readyState < 2) return;
    incoming.currentTime = 0;
    incoming.style.zIndex = '2';
    incoming.style.opacity = '0';
    activeVideo.style.zIndex = '1';
    const transition = { incoming, outgoing: activeVideo, ready: false, started: null, elapsed: 0 };
    crossfade = transition;
    if (incoming.requestVideoFrameCallback) {
      incoming.requestVideoFrameCallback(() => {
        if (crossfade === transition) transition.ready = true;
      });
    }
    playLayer(incoming);
  }

  function finishCrossfade() {
    const { incoming, outgoing } = crossfade;
    outgoing.pause();
    outgoing.classList.remove('is-active');
    outgoing.style.opacity = '0';
    outgoing.style.zIndex = '0';
    outgoing.currentTime = 0;
    incoming.classList.add('is-active');
    incoming.style.opacity = '1';
    incoming.style.zIndex = '1';
    activeVideo = incoming;
    crossfade = null;
  }

  function animateVideo(now) {
    videoFrame = 0;
    if (!motionAllowed() || playbackBlocked) return;
    if (!crossfade && Number.isFinite(activeVideo.duration) && activeVideo.duration > 2 && activeVideo.currentTime >= activeVideo.duration - 1.2) {
      startCrossfade();
    }
    if (crossfade) {
      const incoming = crossfade.incoming;
      if (!incoming.requestVideoFrameCallback && incoming.readyState >= 2 && !incoming.seeking && incoming.currentTime > 0) crossfade.ready = true;
      if (crossfade.ready && incoming.readyState >= 2 && !incoming.seeking) {
        if (crossfade.started === null) crossfade.started = now - crossfade.elapsed;
        const fraction = Math.min(1, (now - crossfade.started) / fadeDuration);
        // Keep the outgoing frame opaque so the blend never flashes the dark fallback.
        incoming.style.opacity = String(fraction * fraction * (3 - 2 * fraction));
        if (fraction === 1) finishCrossfade();
      } else if (crossfade.started !== null) {
        crossfade.elapsed = Math.min(fadeDuration, now - crossfade.started);
        crossfade.started = null;
      }
    }
    videoFrame = requestAnimationFrame(animateVideo);
  }

  function playVideos() {
    if (!motionAllowed()) return;
    playbackBlocked = false;
    if (!activeVideo.ended) playLayer(activeVideo);
    if (crossfade) playLayer(crossfade.incoming);
    if (!videoFrame) videoFrame = requestAnimationFrame(animateVideo);
    updateMotion();
  }

  function failVideo() {
    videoFailed = true;
    pauseVideos();
    videos.forEach(video => { video.style.opacity = '0'; });
    motionToggle.hidden = true;
    updateMotion();
  }

  motionToggle.addEventListener('click', () => {
    manuallyPaused = !(manuallyPaused || playbackBlocked);
    if (manuallyPaused) pauseVideos();
    else playVideos();
    updateMotion();
  });
  videos.forEach(video => {
    video.addEventListener('error', failVideo);
    video.querySelector('source').addEventListener('error', failVideo);
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) pauseVideos();
    else playVideos();
    updateMotion();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseVideos();
    else playVideos();
    updateMotion();
  });
  if (videos.some(video => video.error)) failVideo();
  else playVideos();
  updateMotion();
})();
