// Consistent experience (art, 2026-12-22): layer-1 chapter TABs and
// layer-2 panorama step buttons are sticky (theme.css .dn-tabs/.dn-steps,
// classes added by build.py; no bottom duplicate copy). Clicking a sticky
// control scrolls the view to where the change happens. Prev/next panel
// nav (prism design, generated site-wide by build.py) works across the
// three tab mechanisms articles use.
(() => {
  const tabsBar = document.querySelector(".dn-tabs");
  const stepsBars = [...document.querySelectorAll(".dn-steps")];

  // Layer 2 sticks directly under layer 1: publish the measured TAB bar
  // height so the offset stays exact when labels wrap or fonts load.
  const measureTabs = () => {
    if (!tabsBar || tabsBar.hidden) return;
    document.documentElement.style.setProperty(
      "--dn-tabs-h", `${tabsBar.getBoundingClientRect().height}px`);
  };
  measureTabs();
  window.addEventListener("resize", measureTabs);
  if (document.fonts?.ready) document.fonts.ready.then(measureTabs);
  if (tabsBar && "ResizeObserver" in window) new ResizeObserver(measureTabs).observe(tabsBar);

  const stickyOffset = () =>
    (tabsBar && !tabsBar.hidden ? tabsBar.getBoundingClientRect().height : 0) +
    (stepsBars.find((bar) => bar.offsetParent !== null)?.getBoundingClientRect().height || 0);

  // Scroll so the changed area sits right below the sticky bars.
  const scrollToChange = (target) => {
    if (!target) return;
    requestAnimationFrame(() => {
      const top = target.getBoundingClientRect().top + window.scrollY - stickyOffset() - 8;
      window.scrollTo({ top: Math.max(top, 0), behavior: "auto" });
    });
  };

  const panelForTabControl = (control) => {
    const panelId = control.getAttribute("aria-controls") ||
      (control.dataset.tab ? `tab-${control.dataset.tab}` : null) ||
      (control.htmlFor?.startsWith("tab-") ? control.htmlFor.slice(4) : null);
    return panelId ? document.getElementById(panelId) : null;
  };

  // CSS-only articles (radio + label) get their selected state mirrored
  // onto the labels so the template styles apply uniformly.
  const mirrorLabels = () => {
    document.querySelectorAll(".dn-tabs label[for], .dn-steps label[for]").forEach((label) => {
      const input = document.getElementById(label.htmlFor);
      if (!input) return;
      const attr = label.closest(".dn-tabs") ? "aria-selected" : "aria-pressed";
      label.setAttribute(attr, String(input.checked));
    });
  };
  mirrorLabels();
  document.querySelectorAll('input[type="radio"]').forEach((input) =>
    input.addEventListener("change", mirrorLabels));

  // Layer 1: after the article's own tab switch, show the new chapter top.
  tabsBar?.querySelectorAll("button, label").forEach((control) => {
    control.addEventListener("click", () => {
      mirrorLabels();
      control.scrollIntoView({ behavior: 'auto', block: "nearest", inline: "nearest" });
      scrollToChange(panelForTabControl(control));
    });
  });

  // Layer 2: show the diagram / points the step switch just changed.
  stepsBars.forEach((bar) => {
    bar.querySelectorAll("button, label").forEach((control) => {
      if (control.hasAttribute("data-zoom")) return;
      control.addEventListener("click", () => {
        mirrorLabels();
        const panel = bar.closest(".room-panel, .panel, .tab-panel") || document;
        const change = [...panel.querySelectorAll(
          "figure.panorama, .diagram-box, .flow-stage, .swap, .points")]
          .find((candidate) =>
            (bar.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING) &&
            candidate.getClientRects().length) ||
          bar.nextElementSibling;
        scrollToChange(change);
      });
    });
  });

  // Prev/next: drive whichever tab mechanism the article uses.
  const tabControls = tabsBar ? [...tabsBar.querySelectorAll("button, label")] : [];
  document.querySelectorAll(".dn-panel-nav").forEach((nav) => { nav.hidden = false; });
  document.querySelectorAll(".dn-panel-nav [data-goto]").forEach((button) => {
    button.addEventListener("click", () => {
      const targetId = button.getAttribute("data-goto");
      const control = tabControls.find((candidate) =>
        panelForTabControl(candidate)?.id === targetId);
      if (control) {
        control.click(); // tab switch + scroll handled above
      } else {
        scrollToChange(document.getElementById(targetId));
      }
    });
  });
})();
