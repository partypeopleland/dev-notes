// Shared chapter and diagram controls for every built article.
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

  const tabs = [...tabsBar.querySelectorAll('[role="tab"]')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute("aria-controls")));
  const navs = document.querySelectorAll(".dn-panel-nav");
  const toggle = document.querySelector(".page-toggle");
  let whole = new URLSearchParams(location.search).get("view") === "page";
  let selected = 0;

  const select = (index) => {
    selected = index;
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = !whole && i !== index;
      panels[i].setAttribute("role", whole ? "region" : "tabpanel");
      panels[i].tabIndex = whole ? -1 : 0;
    });
  };

  const visit = (index) => {
    select(index);
    history.replaceState(history.state, "", "#" + panels[index].id);
    tabs[index].focus({ preventScroll: true });
    tabs[index].scrollIntoView({ behavior: 'auto', block: "nearest", inline: "nearest" });
    scrollToChange(panels[index]);
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => visit(index));
    tab.addEventListener("keydown", event => {
      const next = {
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length,
        Home: 0, End: tabs.length - 1,
      }[event.key];
      if (typeof next !== "number") return;
      event.preventDefault();
      visit(next);
    });
  });
  navs.forEach(nav => {
    nav.querySelectorAll("[data-goto]").forEach(button => {
      button.addEventListener("click", () => {
        const target = document.getElementById(button.dataset.goto);
        const index = panels.indexOf(target);
        if (index >= 0) visit(index);
        else scrollToChange(target);
      });
    });
  });

  const showFragment = () => {
    const target = document.getElementById(location.hash.slice(1));
    const index = panels.indexOf(target?.closest("[data-dn-panel]"));
    if (index < 0) return;
    select(index);
    scrollToChange(target);
    if (target !== panels[index]) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };
  window.addEventListener("hashchange", showFragment);
  document.querySelectorAll('[data-dn-panel] a[href^="#"]').forEach(link => {
    link.addEventListener("click", () => {
      if (link.hash === location.hash) return showFragment();
      const panel = link.closest("[data-dn-panel]");
      if (!panel.contains(document.getElementById(location.hash.slice(1)))) {
        history.replaceState(history.state, "", "#" + panel.id);
      }
    });
  });

  const diagrams = stepsBars.map(bar => {
    const panel = bar.closest("[data-dn-panel]");
    const controls = [...bar.querySelectorAll("[data-dn-step]")];
    const copies = [...panel.querySelectorAll("[data-dn-copy]")];
    const figure = panel.querySelector("figure.panorama");
    let current = controls[0];
    // Expose labels alongside their text. Some diagrams only have route labels.
    if (copies.length) {
      for (const button of controls) {
        const copy = copies.find(item => item.dataset.dnCopy === button.dataset.dnStep);
        const heading = document.createElement("h3");
        heading.className = "dn-step-title";
        heading.textContent = button.innerText || button.textContent;
        copy.prepend(heading);
      }
    } else if (figure) {
      const labels = document.createElement("ol");
      labels.className = "dn-routes";
      for (const button of controls.slice(1)) {
        const item = document.createElement("li");
        item.textContent = button.textContent;
        labels.append(item);
      }
      figure.after(labels);
    }
    const render = () => {
      bar.hidden = whole;
      const key = whole ? null : current.dataset.dnStep;
      controls.forEach(button => button.setAttribute("aria-pressed", String(!whole && button === current)));
      copies.forEach(copy => { copy.hidden = !whole && copy.dataset.dnCopy !== key; });
      if (figure) figure.dataset.view = key || "all";
      const copy = copies.find(item => item.dataset.dnCopy === key);
      document.dispatchEvent(new CustomEvent("dn-step", { detail: { key, copy } }));
    };
    controls.forEach(control => control.addEventListener("click", () => {
      current = control;
      render();
      const change = [...panel.querySelectorAll("figure.panorama, .diagram-box, .flow-stage, .swap, .deployment-figure, svg")]
        .find(item => (bar.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          item.getClientRects().length);
      scrollToChange(change || bar.nextElementSibling);
    }));
    return render;
  });

  const dialog = document.querySelector(".diagram-dialog");
  const dialogBody = dialog?.querySelector(".dialog-diagram");
  document.querySelectorAll("[data-controls]").forEach(controls => {
    const button = controls.querySelector("[data-zoom]");
    const figure = button.closest("[data-dn-panel]").querySelector("figure.panorama");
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
  panels.forEach((panel, index) => {
    const title = document.createElement("h2");
    title.className = "dn-chapter-title";
    title.textContent = tabs[index].textContent;
    panel.prepend(title);
  });

  const applyMode = () => {
    document.body.classList.toggle("dn-page", whole);
    toggle.setAttribute("aria-pressed", String(whole));
    tabsBar.hidden = whole;
    navs.forEach(nav => { nav.hidden = whole; });
    select(selected);
    diagrams.forEach(render => render());
    for (const card of document.querySelectorAll(".tool-card")) {
      card.disabled = whole;
      document.getElementById(card.getAttribute("aria-controls")).hidden =
        !whole && card.getAttribute("aria-expanded") !== "true";
    }
    measureTabs();
  };
  toggle.addEventListener("click", () => {
    whole = !whole;
    applyMode();
    // Update the shareable URL in place, without navigation or a preference store.
    const url = new URL(location.href);
    if (whole) url.searchParams.set("view", "page");
    else url.searchParams.delete("view");
    history.replaceState(history.state, "", url);
  });
  applyMode();
  showFragment();
})();
