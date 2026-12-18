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
  const positions = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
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
  if (index === -1) { target.scrollIntoView({ behavior: 'auto', block: "start" }); return; }
  activateTab(index);
}
document.querySelectorAll(".panel-nav").forEach(nav => { nav.hidden = false; });
document.querySelectorAll("[data-goto]").forEach(button => {
  button.addEventListener("click", () => {
    const targetId = button.getAttribute("data-goto");
    const index = panels.findIndex(panel => panel.id === targetId);
    if (index !== -1) {
      selectTab(index);
      tabList.scrollIntoView({ behavior: 'auto', block: "start" });
      tabs[index].focus({ preventScroll: true });
    } else {
      const ending = document.getElementById(targetId);
      ending.scrollIntoView({ behavior: 'auto', block: "start" });
      ending.focus({ preventScroll: true });
    }
  });
});
activateTab(0);
tabList.hidden = false;
window.addEventListener("hashchange", showFragment);
showFragment();
const dfBtns=[...document.querySelectorAll(".df-btn")];
const dfParts=[...document.querySelectorAll(".df-node,.df-edge")];
dfBtns.forEach(btn=>btn.addEventListener("click",()=>{
  const view=btn.dataset.view;
  dfBtns.forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));
  dfParts.forEach(el=>el.classList.toggle("df-dim",view!=="all"&&!el.dataset.s.split(" ").includes(view)));
}));
