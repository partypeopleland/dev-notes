const tabList = document.querySelector("[data-tabs]");
const tabs = [...tabList.querySelectorAll("button")];
const panels = tabs.map(tab => document.getElementById(tab.getAttribute("aria-controls")));

function activateTab(index) {
  tabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[position].hidden = !selected;
  });
}

function selectTab(index) {
  activateTab(index);
  history.replaceState(null, "", "#" + panels[index].id);
}

tabList.setAttribute("role", "tablist");
tabs.forEach((tab, index) => {
  tab.setAttribute("role", "tab");
  panels[index].setAttribute("role", "tabpanel");
  panels[index].setAttribute("aria-labelledby", tab.id);
  panels[index].tabIndex = 0;
  tab.addEventListener("click", () => selectTab(index));
});

tabList.addEventListener("keydown", event => {
  const index = tabs.indexOf(event.target);
  const positions = {
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    ArrowRight: (index + 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  };
  const next = positions[event.key];
  if (typeof next !== "number") return;
  event.preventDefault();
  selectTab(next);
  tabs[next].focus();
});

function showFragment() {
  const target = document.getElementById(location.hash.slice(1));
  if (!target) return;
  const index = panels.indexOf(target.closest(".room-panel"));
  if (index === -1) return;
  activateTab(index);
  target.scrollIntoView();
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  if (target === panels[index]) target.tabIndex = 0;
}

activateTab(0);
tabList.hidden = false;
window.addEventListener("hashchange", showFragment);
document.querySelectorAll(".room-panel a[href^='#']").forEach(link => {
  link.addEventListener("click", () => {
    if (link.hash === location.hash) {
      showFragment();
      return;
    }
    const panel = link.closest(".room-panel");
    const currentTarget = document.getElementById(location.hash.slice(1));
    if (!panel.contains(currentTarget)) history.replaceState(null, "", "#" + panel.id);
  });
});
showFragment();

const panorama = document.querySelector(".panorama");
const scenarioButtons = [...panorama.querySelectorAll("button[data-view]")];
scenarioButtons.forEach(button => {
  button.addEventListener("click", () => {
    panorama.dataset.view = button.dataset.view;
    scenarioButtons.forEach(option => {
      option.setAttribute("aria-pressed", String(option === button));
    });
  });
});

const dialog = document.querySelector(".diagram-dialog");
const dialogBody = dialog.querySelector(".dialog-diagram");
document.querySelectorAll("[data-controls]").forEach(controls => {
  const button = controls.querySelector("[data-zoom]");
  const figure = button.closest("figure");
  button.addEventListener("click", () => {
    const placeholder = document.createTextNode("");
    figure.before(placeholder);
    const scroller = figure.querySelector(".panorama-scroll");
    const scrollLeft = scroller?.scrollLeft;
    dialogBody.append(figure);
    button.hidden = true;
    dialog.addEventListener("close", () => {
      placeholder.replaceWith(figure);
      button.hidden = false;
      button.focus({ preventScroll: true });
      if (scroller) scroller.scrollLeft = scrollLeft;
    }, { once: true });
    dialog.showModal();
    if (scroller) scroller.scrollLeft = scrollLeft;
  });
  controls.hidden = false;
});

const quiz = document.querySelector(".room-quiz");
const result = quiz.querySelector(".quiz-result");
const steps = [...document.querySelectorAll("[data-step]")];
quiz.hidden = false;
quiz.addEventListener("focusin", event => {
  const field = event.target.closest("[data-question]");
  steps.forEach(step => step.toggleAttribute("data-current", step.dataset.step === field?.dataset.question));
});
quiz.addEventListener("change", () => {
  result.textContent = "";
});
quiz.addEventListener("submit", event => {
  event.preventDefault();
  const answers = new FormData(quiz);
  if (answers.get("trigger") === "inform") {
    result.textContent = "按情資處理。把內容交給接收方理解或轉交。後續如需動作，再依適用的規則確認。";
  } else if (answers.get("authority") === "pending") {
    result.textContent = "先暫停派工。查明下令者、工作範圍與必要確認，再決定能否啟動。";
  } else if (answers.get("relation") === "peer") {
    result.textContent = "交給接收方判斷。若接收方已有接受這類觸發的規則，就按雙方約定執行。";
  } else {
    result.textContent = "可按團隊規格派工。由接收端用已確認的授權和任務範圍啟動工作。";
  }
});
quiz.addEventListener("reset", () => {
  result.textContent = "";
});
