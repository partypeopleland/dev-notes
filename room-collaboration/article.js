// The shared layout selects the visible explanation. Only decorate the map here.
const stage = document.getElementById("scenario-view");
document.addEventListener("dn-step", ({ detail: { key, copy } }) => {
  stage.dataset.view = key || "all";
  stage.hidden = key === "deployment";
  const nodes = copy?.dataset.nodes?.split(" ") || [];
  const edges = copy?.dataset.edges?.split(" ") || [];
  stage.querySelectorAll("[data-node]").forEach(node => {
    const index = nodes.indexOf(node.dataset.node);
    node.classList.toggle("on", index >= 0);
    node.classList.toggle("dim", !!key && index < 0);
    node.querySelector(".badge-num").textContent = index >= 0 ? index + 1 : "";
  });
  stage.querySelectorAll("[data-edge]").forEach(edge => {
    const on = edges.includes(edge.dataset.edge);
    edge.classList.toggle("on", on);
    edge.classList.toggle("dim", !!key && !on);
    const marker = 'url(#arrow' + (on ? 'On' : 'Dim') + '-' + edge.dataset.map + ')';
    const path = edge.querySelector("path");
    path?.setAttribute("marker-end", marker);
    if (edge.dataset.both) path.setAttribute("marker-start", marker);
  });
  stage.querySelectorAll("[data-anno]").forEach(anno => {
    anno.classList.toggle("show", !key || anno.dataset.anno === key);
  });
});

var toolCards=document.querySelectorAll('.tool-card');
toolCards.forEach(function(card){
  card.addEventListener('click',function(){
    var opening=card.getAttribute('aria-expanded')==='false';
    toolCards.forEach(function(item){
      var expanded=opening && item===card;
      item.setAttribute('aria-expanded',String(expanded));
      document.getElementById(item.getAttribute('aria-controls')).hidden=!expanded;
    });
  });
});
