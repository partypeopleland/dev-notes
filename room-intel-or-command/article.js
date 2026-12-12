const tabList = document.querySelector('.tabs');
const tabs = Array.from(tabList.querySelectorAll('[role="tab"]'));
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));

function selectTab(index) {
  tabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[position].hidden = !selected;
  });
}

tabs.forEach((tab, index) => {
  panels[index].setAttribute('role', 'tabpanel');
  panels[index].setAttribute('aria-labelledby', tab.id);
  panels[index].tabIndex = 0;

  tab.addEventListener('click', () => selectTab(index));
  tab.addEventListener('keydown', event => {
    let next;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    selectTab(next);
    tabs[next].focus();
  });
});

selectTab(0);
tabList.hidden = false;

const quiz = document.getElementById('quiz');
const verdict = document.getElementById('verdict');

quiz.addEventListener('change', () => {
  const answers = Array.from(new FormData(quiz).values());
  if (answers.length < 3) return;

  const commandVotes = answers.filter(answer => answer === 'command').length;
  verdict.textContent = commandVotes >= 2
    ? '這條訊息流偏向同一單位派工。執行者依預先授權的範圍接手，並核驗發訊者、收件對象及任務檔案。若這條訊息仍由接收方授權，就先交由接收方判斷。'
    : '這條訊息流偏向平行單位共享情資。由接收方依自己的規範決定如何處理，不可逆動作交由負責人親自確認。';
});
