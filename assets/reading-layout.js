// Bottom scenario buttons (duplicated by build.py at the end of each TAB
// panel) forward clicks to the original controls above the panorama, and
// keep aria-pressed in sync between the top and bottom copies.
document.querySelectorAll("[data-bottom-scenario] button").forEach((button) => {
  const attr = button.hasAttribute("data-view") ? "data-view" : "data-scen";
  const value = button.getAttribute(attr);
  const panel = button.closest(".room-panel, .panel, .tab-panel") || document;
  const originals = [...panel.querySelectorAll(`button[${attr}]`)]
    .filter((candidate) => !candidate.closest("[data-bottom-scenario]"));
  const sync = () => {
    panel.querySelectorAll(`button[${attr}]`).forEach((candidate) => {
      candidate.setAttribute("aria-pressed", String(candidate.getAttribute(attr) === value));
    });
  };
  button.addEventListener("click", () => {
    const original = originals.find((candidate) => candidate.getAttribute(attr) === value);
    if (original) original.click();
    sync();
  });
  originals.forEach((original) => original.addEventListener("click", () => {
    if (original.getAttribute(attr) !== value) {
      button.setAttribute("aria-pressed", "false");
    }
  }));
});
