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
  target.scrollIntoView({ behavior: 'auto' });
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
const scenarioButtons = [...document.querySelectorAll(".dn-steps button[data-view]")];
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
  const figure = button.closest(".room-panel").querySelector("figure.panorama");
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
