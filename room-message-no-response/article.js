// Diagram decoration only. Chapter TABs, scenario step buttons and the
// explanation copy blocks are owned by the shared template
// (assets/reading-layout.js); this script listens for its dn-step event
// and only re-lights the diagram nodes/edges/badges for that scenario.
(function(){
  "use strict";
  var diagram = document.getElementById('diagram');
  var svg = document.getElementById('edges');
  var labelSvg = document.getElementById('edge-labels');
  var NS = 'http://www.w3.org/2000/svg';

  /* anchors: [nodeId, side, fractionAlongSide] ; d=desktop, m=mobile */
  var EDGES = [
    { id:'aris-room', color:'#ffdf71', marker:'arr-amber', type:'Room 訊息', name:'dispatch',
      d:{ from:['aris','r',.5],  to:['room','l',.5],  label:{dx:0,dy:0,anchor:'middle'} },
      m:{ from:['aris','t',.5],  to:['room','t',.5],  label:{dx:0,dy:0,anchor:'middle'} } },
    { id:'poll', color:'#65eaff', marker:'arr-sky', type:'MCP long-poll', name:'room_poll 每60秒',
      d:{ from:['hook','l',.20], to:['room','r',.20], label:{dx:0,dy:0,anchor:'middle'} },
      m:{ from:['hook','t',.72], to:['room','b',.30], label:{dx:-10,dy:20,anchor:'end'} } },
    { id:'msg', color:'#65eaff', marker:'arr-sky', type:'訊息回傳', name:'payload → inbox',
      d:{ from:['room','r',.88], to:['hook','l',.88], label:{dx:0,dy:0,anchor:'middle'} },
      m:{ from:['room','b',.66], to:['hook','t',.90], label:{dx:-20,dy:-44,anchor:'end'} } },
    { id:'wake', color:'#c4a9ff', marker:'arr-violet', type:'wake', name:'wake + payload',
      d:{ from:['hook','b',.5],  to:['worker','t',.5], label:{dx:16,dy:0,anchor:'start'} },
      m:{ from:['hook','b',.5],  to:['worker','t',.5], label:{dx:16,dy:0,anchor:'start'} } },
    { id:'delivery', color:'#ff8bae', marker:'arr-blue', type:'delivery', name:'轉告主聊天室',
      d:{ from:['worker','r',.5], to:['main','l',.5], label:{dx:0,dy:0,anchor:'middle'} },
      m:{ from:['worker','b',.5], to:['main','t',.5], label:{dx:16,dy:0,anchor:'start'} } },
    { id:'runtime-ping', color:'#6ee7b7', marker:'arr-teal', type:'space_action', name:'silent · 每2分鐘',
      d:{ from:['runtime','r',.5], to:['ping','l',.5], label:{dx:0,dy:0,anchor:'middle'} },
      m:{ from:['runtime','b',.5], to:['ping','b',.5], label:{dx:0,dy:0,anchor:'middle'} } },
    { id:'ping-vm', color:'#6ee7b7', marker:'arr-teal', type:'副作用（保活）', name:'VM 保持活動',
      d:{ from:['ping','r',.5],  to:['vm','b',.82],  label:{dx:0,dy:0,anchor:'middle'} },
      m:{ from:['ping','t',.85], to:['vm','b',.90],  label:{dx:-12,dy:0,anchor:'end'} } }
  ];
  var WAKE_STATE = {
    'keepalive': { nodes:{runtime:'active', space:'active', ping:'active', vm:'active', hook:'active',
              aris:'dim', room:'dim', worker:'dim', main:'dim'}, edges:{'runtime-ping':'active', 'ping-vm':'active', 'poll':'bg',
              'aris-room':'dim', 'msg':'dim', 'wake':'dim', 'delivery':'dim'}, badges:['vm-alive'] },
    'wake': { nodes:{aris:'active', room:'active', hook:'active', worker:'active', main:'active', vm:'active',
              runtime:'bg', space:'bg', ping:'bg'}, edges:{'aris-room':'active', 'poll':'active', 'msg':'active', 'wake':'active', 'delivery':'active',
              'runtime-ping':'bg', 'ping-vm':'bg'}, badges:['vm-alive'] },
    'frozen': { nodes:{aris:'active', room:'active', vm:'frozen', hook:'frozen', worker:'dim', main:'dim',
              runtime:'dim', space:'dim', ping:'dim'}, edges:{'aris-room':'active', 'poll':'blocked', 'msg':'blocked',
              'runtime-ping':'dim', 'ping-vm':'blocked', 'wake':'dim', 'delivery':'dim'}, badges:['vm-frozen','space-dead'] },
    /* whole-page mode: every node/edge fully lit, no dim (art 2026-12-26) */
    'all': { nodes:{aris:'active', room:'active', vm:'active', hook:'active', worker:'active', main:'active',
              runtime:'active', space:'active', ping:'active'}, edges:{'aris-room':'active', 'poll':'active', 'msg':'active',
              'wake':'active', 'delivery':'active', 'runtime-ping':'active', 'ping-vm':'active'}, badges:['vm-alive'] }
  };

  /* build svg elements */
  var edgeEls = {};
  EDGES.forEach(function(e){
    /* two layers: solid base line (fixed colour, carries the arrowhead)
       + flowing overlay on top (original dash-flow effect retained) */
    var basePath = document.createElementNS(NS,'path');
    basePath.setAttribute('class','edge edge-base');
    basePath.setAttribute('stroke', e.color);
    basePath.setAttribute('marker-end','url(#'+e.marker+')');
    svg.appendChild(basePath);
    var path = document.createElementNS(NS,'path');
    path.setAttribute('class','edge');
    path.setAttribute('stroke', e.color);
    svg.appendChild(path);

    var label = document.createElementNS(NS,'text');
    label.setAttribute('class','edge-label');
    var t1 = document.createElementNS(NS,'tspan');
    t1.setAttribute('class','etype'); t1.setAttribute('fill', '#6ee7b7');
    t1.textContent = e.type;
    var t2 = document.createElementNS(NS,'tspan');
    t2.setAttribute('class','ename');
    t2.textContent = e.name;
    label.appendChild(t1); label.appendChild(t2);
    labelSvg.appendChild(label);

    var x = document.createElementNS(NS,'g');
    x.setAttribute('class','edge-x');
    var c = document.createElementNS(NS,'circle');
    c.setAttribute('r','12');
    var xt = document.createElementNS(NS,'text');
    xt.textContent = '✕';
    x.appendChild(c); x.appendChild(xt);
    labelSvg.appendChild(x);

    edgeEls[e.id] = { def:e, path:path, base:basePath, label:label, t1:t1, t2:t2, x:x };
  });

  function nodeEl(id){ return diagram.querySelector('[data-node="'+id+'"]'); }

  function anchorPoint(spec, dRect){
    var el = nodeEl(spec[0]);
    var r = el.getBoundingClientRect();
    var x = r.left - dRect.left, y = r.top - dRect.top;
    var side = spec[1], f = spec[2];
    if(side==='l') return { x:x,            y:y + r.height*f, nx:-1, ny:0 };
    if(side==='r') return { x:x + r.width,  y:y + r.height*f, nx: 1, ny:0 };
    if(side==='t') return { x:x + r.width*f, y:y,             nx:0, ny:-1 };
    return           { x:x + r.width*f, y:y + r.height,       nx:0, ny: 1 };
  }

  function layout(){
    var dRect = diagram.getBoundingClientRect();
    var mobile = window.innerWidth < 720;
    svg.setAttribute('viewBox','0 0 '+dRect.width+' '+dRect.height);
    labelSvg.setAttribute('viewBox','0 0 '+dRect.width+' '+dRect.height);
    EDGES.forEach(function(e){
      var cfg = mobile ? e.m : e.d;
      var a = anchorPoint(cfg.from, dRect);
      var b = anchorPoint(cfg.to, dRect);
      var dist = Math.hypot(b.x-a.x, b.y-a.y);
      var k = Math.max(34, dist*0.38);
      var c1 = { x:a.x + a.nx*k, y:a.y + a.ny*k };
      var c2 = { x:b.x + b.nx*k, y:b.y + b.ny*k };
      var els = edgeEls[e.id];
      var dAttr = 'M'+a.x+','+a.y+' C'+c1.x+','+c1.y+' '+c2.x+','+c2.y+' '+b.x+','+b.y;
      els.base.setAttribute('d', dAttr);
      els.path.setAttribute('d', dAttr);
      /* cubic midpoint */
      var mx = (a.x + 3*c1.x + 3*c2.x + b.x)/8;
      var my = (a.y + 3*c1.y + 3*c2.y + b.y)/8;
      var lx = mx + cfg.label.dx, ly = my + cfg.label.dy;
      els.label.setAttribute('text-anchor', cfg.label.anchor);
      els.t1.setAttribute('x', lx); els.t1.setAttribute('y', ly - 9);
      els.t2.setAttribute('x', lx); els.t2.setAttribute('y', ly + 15);
      els.x.setAttribute('transform','translate('+mx+','+my+')');
    });
  }
  function applyScenario(key){
    var sc = WAKE_STATE[key] || WAKE_STATE['keepalive'];
    Object.keys(sc.nodes).forEach(function(id){
      var el = nodeEl(id);
      el.classList.remove('is-dim','is-bg','is-frozen','is-active');
      var st = sc.nodes[id];
      if(st==='active') el.classList.add('is-active');
      else if(st==='dim') el.classList.add('is-dim');
      else if(st==='bg') el.classList.add('is-bg');
      else if(st==='frozen') el.classList.add('is-frozen');
    });
    EDGES.forEach(function(e){
      var els = edgeEls[e.id];
      var st = sc.edges[e.id];
      els.path.classList.remove('flow','flow-slow');
      if(st==='active'){ els.path.style.opacity='1'; els.path.classList.add('flow'); els.base.style.opacity='.55'; }
      else if(st==='bg'){ els.path.style.opacity='.45'; els.path.classList.add('flow-slow'); els.base.style.opacity='.28'; }
      else if(st==='blocked'){ els.path.style.opacity='0'; els.base.style.opacity='.55'; }
      else { els.path.style.opacity='0'; els.base.style.opacity='.10'; }
      els.path.setAttribute('stroke', e.color);
      els.base.setAttribute('stroke', st==='blocked' ? '#f87171' : e.color);
      els.base.setAttribute('marker-end','url(#'+(st==='blocked' ? 'arr-red' : e.marker)+')');
      els.base.setAttribute('stroke-dasharray', st==='blocked' ? '3 7' : '');
      els.label.style.opacity = st==='active' ? '1' : (st==='bg' ? '.55' : (st==='blocked' ? '.75' : '.14'));
      els.x.style.opacity = st==='blocked' ? '1' : '0';
    });
    document.querySelectorAll('[data-badge]').forEach(function(b){
      b.classList.toggle('show', sc.badges.indexOf(b.getAttribute('data-badge')) >= 0);
    });
  }

  document.addEventListener('dn-step', function(ev){
    var key = ev.detail && ev.detail.key;
    // key is st-keepalive / st-wake / st-frozen, or null in whole-page mode
    // (all copy blocks visible; diagram fully lit, no dim). Switching back
    // to interactive re-dispatches the current scenario key, restoring dim.
    applyScenario(!key || key==='st-full' ? 'all' : key.replace(/^st-/, ''));
    layout();
  });

  var resizeTimer = null;
  window.addEventListener('resize', function(){
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 60);
  });

  layout();
  /* default view is the all-lit panorama (first step button), and
     whole-page mode is all-lit too; scenarios dim only when picked. */
  applyScenario('all');
  /* fonts may shift node heights; relayout once loaded */
  if(document.fonts && document.fonts.ready){ document.fonts.ready.then(layout); }
  setTimeout(layout, 400);
})();
