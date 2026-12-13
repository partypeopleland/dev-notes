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
  const links = player.querySelector('.audio-links');
  const status = player.querySelector('.audio-status');
  const rates = [1, 1.25, 1.5];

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
    play.setAttribute('aria-label', playing ? '暫停聽重點' : '播放聽重點');
  }

  function showPlaybackError() {
    status.textContent = '暫時無法播放音檔。';
    links.hidden = false;
    updatePlayButton();
  }

  play.addEventListener('click', async () => {
    if (!audio.paused && !audio.ended) {
      audio.pause();
      return;
    }
    status.textContent = '';
    try {
      await audio.play();
      links.hidden = true;
    } catch (error) {
      if (error.name !== 'AbortError') showPlaybackError();
    }
  });

  for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, updatePlayButton);
  for (const event of ['durationchange', 'timeupdate', 'seeked']) audio.addEventListener(event, updateTimeline);
  audio.addEventListener('error', showPlaybackError);
  seek.addEventListener('input', () => {
    audio.currentTime = seek.valueAsNumber;
    updateTimeline();
  });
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
  });

  updateTimeline();
  player.querySelector('.audio-controls').hidden = false;
  links.hidden = true;
  toggle.hidden = false;
  if (audio.error) showPlaybackError();
})();
