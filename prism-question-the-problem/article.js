document.addEventListener("dn-step", ({ detail: { key } }) => {
  document.querySelectorAll(".df-node,.df-edge").forEach(part => {
    part.classList.toggle("df-dim", !!key && key !== "all" && !part.dataset.s.split(" ").includes(key));
  });
});
