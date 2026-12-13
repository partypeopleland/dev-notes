(() => {
  const player = document.querySelector('.article-audio');
  const audio = player.querySelector('audio');
  const play = player.querySelector('.audio-play');
  const seek = player.querySelector('input');
  const current = player.querySelector('.audio-current');
  const total = player.querySelector('.audio-total');
  const speed = player.querySelector('.audio-speed');
  const toggle = player.querySelector('.audio-transcript-toggle');
  const transcript = player.querySelector('.audio-transcript');
  const transcriptCopy = player.querySelector('.audio-transcript-copy');
  const greeting = player.querySelector('.audio-greeting');
  const subtitle = player.querySelector('.audio-subtitle');
  const cues = [...transcriptCopy.querySelectorAll('button')].map((button) => ({
    button, start: Number(button.dataset.start), end: Number(button.dataset.end),
  }));
  const links = player.querySelector('.audio-links');
  const status = player.querySelector('.audio-status');
  const rates = [1, 1.25, 1.5];
  let captionsStarted = false;
  let activeCue = null;

  function timeLabel(seconds) {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  function updateTimeline() {
    seek.disabled = !Number.isFinite(audio.duration) || audio.duration <= 0;
    if (!seek.disabled) {
      seek.max = audio.duration;
      total.textContent = timeLabel(audio.duration);
    }
    seek.value = audio.currentTime;
    seek.style.setProperty('--played', `${100 * seek.valueAsNumber / Number(seek.max)}%`);
    current.textContent = timeLabel(audio.currentTime);
    seek.setAttribute('aria-valuetext', `${current.textContent} / ${total.textContent}`);
  }

  function updatePlayButton() {
    const playing = !audio.paused && !audio.ended;
    player.classList.toggle('is-playing', playing);
    play.setAttribute('aria-label', playing ? '暫停朗讀' : '播放朗讀');
  }

  function revealActiveCue() {
    if (!activeCue || transcript.inert) return;
    const cue = activeCue.button.getBoundingClientRect();
    const viewport = transcriptCopy.getBoundingClientRect();
    if (cue.top < viewport.top || cue.bottom > viewport.bottom) {
      transcriptCopy.scrollTop += cue.top - viewport.top - (viewport.height - cue.height) / 2;
    }
  }

  function updateCaption() {
    // Media time can round to the nearest microsecond after seeking to a cue boundary.
    const time = audio.currentTime + 0.000001;
    const next = captionsStarted && !audio.ended
      ? cues.find(({ end }) => time < end) ?? cues.at(-1) ?? null
      : null;
    if (next === activeCue) return;
    activeCue?.button.removeAttribute('aria-current');
    activeCue = next;
    activeCue?.button.setAttribute('aria-current', 'true');
    greeting.hidden = Boolean(activeCue);
    subtitle.hidden = !activeCue;
    subtitle.textContent = activeCue?.button.textContent ?? '';
    revealActiveCue();
  }

  function seekTo(time) {
    audio.currentTime = time;
    captionsStarted = true;
    updateTimeline();
    updateCaption();
  }

  function showPlaybackError() {
    status.textContent = '暫時無法播放音檔。';
    links.hidden = false;
    updatePlayButton();
  }

  async function startPlayback() {
    status.textContent = '';
    try {
      await audio.play();
      links.hidden = true;
    } catch (error) {
      if (error.name !== 'AbortError') showPlaybackError();
    }
  }

  play.addEventListener('click', () => {
    if (!audio.paused && !audio.ended) audio.pause();
    else startPlayback();
  });
  for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, updatePlayButton);
  for (const event of ['durationchange', 'timeupdate', 'seeked']) audio.addEventListener(event, updateTimeline);
  for (const event of ['play', 'seeking', 'seeked']) {
    audio.addEventListener(event, () => {
      captionsStarted = true;
      updateCaption();
    });
  }
  audio.addEventListener('timeupdate', updateCaption);
  audio.addEventListener('ended', () => {
    captionsStarted = false;
    updateCaption();
  });
  audio.addEventListener('error', showPlaybackError);
  seek.addEventListener('input', () => seekTo(seek.valueAsNumber));
  for (const { button, start } of cues) {
    button.addEventListener('click', () => {
      if (seek.disabled) return;
      const replay = audio.ended;
      seekTo(start);
      if (replay) startPlayback();
    });
  }
  speed.addEventListener('click', () => {
    audio.playbackRate = rates[(rates.indexOf(audio.playbackRate) + 1) % rates.length];
  });
  audio.addEventListener('ratechange', () => {
    const label = `${audio.playbackRate}×`;
    speed.textContent = label;
    speed.setAttribute('aria-label', `播放速度 ${label}`);
  });
  toggle.addEventListener('click', () => {
    const open = transcript.inert;
    toggle.setAttribute('aria-expanded', open);
    transcript.inert = !open;
    if (open) revealActiveCue();
  });

  updateTimeline();
  player.querySelector('.audio-controls').hidden = false;
  links.hidden = true;
  if (audio.error) showPlaybackError();
})();
