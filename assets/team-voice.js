(() => {
  for (const button of document.querySelectorAll('[data-team-voice]')) {
    const name = button.dataset.name || '';
    let audio = null;

    function update() {
      const playing = Boolean(audio && !audio.paused && !audio.ended);
      button.classList.toggle('is-playing', playing);
      button.setAttribute('aria-pressed', String(playing));
      button.setAttribute('aria-label', playing ? `暫停 ${name} 的招呼語音` : `播放 ${name} 的招呼語音`);
    }

    button.addEventListener('click', async () => {
      if (!audio) {
        audio = new Audio(button.dataset.src);
        audio.preload = 'none';
        for (const event of ['play', 'pause', 'ended', 'error']) {
          audio.addEventListener(event, update);
        }
      }
      if (!audio.paused && !audio.ended) {
        audio.pause();
        return;
      }
      if (audio.ended) audio.currentTime = 0;
      try {
        await audio.play();
      } catch {
        update();
      }
    });
  }
})();
