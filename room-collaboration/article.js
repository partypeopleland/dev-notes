
var tabs=document.querySelectorAll('.tab-btn');
tabs.forEach(function(b){b.addEventListener('click',function(){
  tabs.forEach(function(x){x.setAttribute('aria-selected','false')});
  b.setAttribute('aria-selected','true');
  document.querySelectorAll('.tab-panel').forEach(function(p){p.classList.remove('active')});
  document.getElementById('tab-'+b.dataset.tab).classList.add('active');
});});

/* 情境式全貌圖：節點是實體、固定不動；流程走在邊上，切換情境只改變高亮的連線 */
var MAP_NODES={
  coord:{t:'協調者',s:'Coordinator · 主工作階段',type:'agent',tag:'AGENT'},
  task:{t:'任務文件',s:'task.md · 任務目錄',type:'doc',tag:'文件'},
  room:{t:'Room 頻道',s:'openab-sb · Switchboard',type:'sys',tag:'系統'},
  inner:{t:'內層 Poller',s:'sbcli poll · 持續收件',type:'prog',tag:'程式'},
  outer:{t:'外層 Watcher',s:'每 60 秒巡檢',type:'prog',tag:'排程'},
  pty:{t:'CLI 執行環境',s:'Pod 內 · 執行指令',type:'sys',tag:'系統'},
  agent:{t:'執行者 Agent',s:'Coding CLI · 新工作階段',type:'agent',tag:'AGENT'},
  result:{t:'結果文件',s:'result.md · 同一目錄',type:'doc',tag:'文件'}
};
var MAP_NODE_ORDER=['coord','task','room','inner','outer','pty','agent','result'];
var MAP_LAYOUTS={
  desktop:{vb:'0 0 980 560',w:184,h:88,pos:{
    coord:[118,128],task:[372,128],room:[626,128],inner:[880,128],
    result:[118,392],agent:[372,392],pty:[626,392],outer:[880,392]}},
  mobile:{vb:'0 0 400 730',w:152,h:74,pos:{
    coord:[96,108],task:[300,108],inner:[96,268],room:[300,268],
    outer:[96,428],pty:[300,428],result:[96,588],agent:[300,588]}}
};
/* 每條邊：上方標途徑種類（type），下方標具體名稱（name）；d=路徑，lx/ly=標籤中心，a=標籤對齊 */
var MAP_EDGES=[
 {id:'write',type:'寫文件',name:'task.md',
  desktop:{d:'M212,128 H274',lx:243,ly:128},
  mobile:{d:'M174,108 H218',lx:196,ly:108}},
 {id:'send',type:'MCP 發出派工',name:'to + 檔案路徑',
  desktop:{d:'M118,82 C118,28 626,28 626,74',lx:372,ly:36},
  mobile:{d:'M96,69 C96,28 300,28 300,61',lx:198,ly:34}},
 {id:'poll',type:'sbcli',name:'poll',
  desktop:{d:'M782,128 H720',lx:751,ly:128},
  mobile:{d:'M180,268 H222',lx:201,ly:268}},
 {id:'inbox',type:'檔案交接',name:'收件匣 + 水位線',both:true,
  desktop:{d:'M880,174 V338',lx:862,ly:260,a:'end'},
  mobile:{d:'M96,307 V381',lx:96,ly:344}},
 {id:'check',type:'巡檢確認',name:'比對 to',
  desktop:{d:'M786,392 H724',lx:755,ly:392},
  mobile:{d:'M174,428 H218',lx:196,ly:428}},
 {id:'cli',type:'CLI 非互動',name:'開新工作階段',
  desktop:{d:'M532,392 H470',lx:501,ly:392},
  mobile:{d:'M300,467 V541',lx:286,ly:504,a:'end'}},
 {id:'read',type:'讀文件',name:'task.md',
  desktop:{d:'M372,346 V182',lx:388,ly:260,a:'start'},
  mobile:{d:'M376,570 C394,570 394,108 382,108',lx:394,ly:348,a:'end'}},
 {id:'result',type:'寫文件',name:'result.md',
  desktop:{d:'M278,392 H216',lx:247,ly:392},
  mobile:{d:'M222,588 H180',lx:201,ly:588}},
 {id:'report',type:'發訊息 · sbcli / MCP',name:'DONE + 結果路徑',
  desktop:{d:'M432,346 C500,298 562,238 602,180',lx:548,ly:248},
  mobile:{d:'M252,549 C212,524 198,478 198,408 C198,348 226,318 258,312',lx:198,ly:478}},
 {id:'read-report',type:'Muse 用 MCP 讀回報',name:'room_fetch / room_poll',
  desktop:{d:'M165,176 V200 Q165,215 180,215 H352 Q372,196 392,215 H545 Q560,215 560,200 V172',lx:260,ly:215},
  mobile:{d:'M110,149 V173 Q110,188 125,188 H260 Q275,188 275,203 V231',lx:180,ly:188}},
 {id:'verify',type:'讀文件',name:'result.md',
  desktop:{d:'M118,182 V338',lx:134,ly:260,a:'start'},
  mobile:{d:'M16,108 C2,108 2,588 16,588',lx:12,ly:348,a:'start'}},
 {id:'wait',type:'sbcli',name:'poll 待機',
  desktop:{d:'M848,82 C848,42 912,42 912,74',lx:880,ly:50},
  mobile:{d:'M70,229 C70,198 122,198 122,221',lx:96,ly:194}},
 {id:'patrol',type:'排程',name:'每 60 秒巡檢',
  desktop:{d:'M848,438 C848,478 912,478 912,446',lx:880,ly:492},
  mobile:{d:'M70,467 C70,498 122,498 122,475',lx:96,ly:514}}
];
var MAP_ANNOS=[
 {id:'dm',text:'to ≠ 我 → 跳過，不喚醒 ✕',desktop:[755,474,212],mobile:[196,486,196]},
 {id:'idle',text:'無新訊息 → 不喚醒任何 Agent',desktop:[490,520,248],mobile:[200,684,228]}
];
function buildMap(elId,key){
  var L=MAP_LAYOUTS[key];
  var s='<svg class="map-svg" viewBox="'+L.vb+'" role="img" aria-label="Room 協作全貌圖：協調者、任務文件、Room 頻道、內層 Poller、外層 Watcher、CLI 執行環境、執行者 Agent 與結果文件之間的連線">';
  s+='<defs>'
    +'<marker id="arrowDim-'+key+'" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#9aa3b8"></path></marker>'
    +'<marker id="arrowOn-'+key+'" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--accent)"></path></marker>'
    +'</defs>';
  MAP_EDGES.forEach(function(e){
    var g=e[key];
    s+='<g class="edge" data-edge="'+e.id+'" data-map="'+key+'"'+(e.both?' data-both="1"':'')+'>'
      +'<path d="'+g.d+'" marker-end="url(#arrowDim-'+key+')"'+(e.both?' marker-start="url(#arrowDim-'+key+')"':'')+'></path>'
      +'</g>';
  });
  MAP_NODE_ORDER.forEach(function(id){
    var n=MAP_NODES[id],p=L.pos[id],x=p[0]-L.w/2,y=p[1]-L.h/2;
    s+='<g class="gnode type-'+n.type+'" data-node="'+id+'">'
      +'<rect x="'+x+'" y="'+y+'" width="'+L.w+'" height="'+L.h+'" rx="16"></rect>'
      +'<text class="ntag" x="'+p[0]+'" y="'+(p[1]-L.h/2+20)+'">'+n.tag+'</text>'
      +'<text class="nt" x="'+p[0]+'" y="'+(p[1]+4)+'">'+n.t+'</text>'
      +'<text class="ns" x="'+p[0]+'" y="'+(p[1]+L.h/2-12)+'">'+n.s+'</text>'
      +'<g class="badge"><circle cx="'+(x+L.w-4)+'" cy="'+(y+4)+'" r="13"></circle>'
      +'<text class="badge-num" x="'+(x+L.w-4)+'" y="'+(y+9)+'"></text></g>'
      +'</g>';
  });
  MAP_EDGES.forEach(function(e){
    var g=e[key];
    var anchor=g.a?(' style="text-anchor:'+g.a+'"'):'';
    s+='<g class="edge" data-edge="'+e.id+'" data-map="'+key+'">'
      +'<text class="etype" x="'+g.lx+'" y="'+(g.ly-8)+'"'+anchor+'>'+e.type+'</text>'
      +'<text class="ename" x="'+g.lx+'" y="'+(g.ly+18)+'"'+anchor+'>'+e.name+'</text>'
      +'</g>';
  });
  MAP_ANNOS.forEach(function(a){
    var p=a[key];
    s+='<g class="anno" data-anno="'+a.id+'"><rect x="'+(p[0]-p[2]/2)+'" y="'+(p[1]-17)+'" width="'+p[2]+'" height="34" rx="17"></rect>'
      +'<text x="'+p[0]+'" y="'+(p[1]+5)+'">'+a.text+'</text></g>';
  });
  s+='</svg>';
  document.getElementById(elId).innerHTML=s;
}
buildMap('mapDesktop','desktop');
buildMap('mapMobile','mobile');

var SCEN={
 dispatch:{nodes:['coord','task','room'],edges:['write','send'],
  arrow:'協調者先寫 task.md，再透過 MCP 在 Room 點名',
  steps:[
   ['協調者先寫文件，不先喊人','建立一個專屬任務目錄，寫好 task.md：背景、要做的事、驗收方式，一次講清楚。'],
   ['目錄命名帶齊四個資訊','時間、發起人、收件人、任務簡稱——依時間排序，幾乎不會撞名。'],
   ['最後才在 Room 發一則短訊息','內容只有兩樣：to（給誰）與檔案路徑。頻道保持乾淨，細節留在文件。']],
  title:'解說 · 情境 1：派工的順序是「先文件，後訊息」',
  body:'圖上亮起兩條邊：協調者經「寫文件」產生任務文件，再經「透過 MCP 發訊息」把 to + 檔案路徑送進 Room。文件先就緒，訊息只是「去看文件」的通知——執行者醒來的第一秒，就有完整的任務可以讀，不需要來回追問。'},
 wake:{nodes:['room','inner','outer','pty','agent','task'],edges:['poll','inbox','check','cli','read'],
  arrow:'內層以 sbcli 主動讀 Room，外層巡檢後啟動 CLI，新的工作階段再讀文件',
  steps:[
   ['內層 Poller 立刻收到','sbcli 長輪詢讓訊息一進 Room 就落地到收件匣，並推進已讀水位線。'],
   ['外層 Watcher 下一輪確認','巡檢時比對 to 欄位，點名給自己的任務才交給執行程式，巡檢約每 60 秒一輪。'],
   ['在執行環境啟動 CLI','透過 Codex 或 Antigravity CLI 開啟新的非互動工作階段。啟動形式與權限設定見 TAB ③。'],
   ['新工作階段讀文件開工','執行者經「讀文件」從 task.md 取得全部上下文，開始執行——不需要任何人與它對話。']],
  title:'解說 · 情境 2：喚醒 = 開一個新工作階段處理一份文件',
  body:'內層一有新訊息就寫入收件匣。外層定時巡檢並選出該處理的任務，接著開啟新的工作階段，由 Agent 從文件取得任務背景。'},
 report:{nodes:['agent','result','room','coord'],edges:['result','report','read-report','verify'],
  arrow:'執行者寫 result.md 後在 Room 留下回報，協調者透過 MCP 主動讀取，再驗收結果文件',
  steps:[
   ['新工作階段把成果寫回同一目錄','result.md 與 task.md 放在一起：做了什麼、結果如何、產出在哪，一目了然。'],
   ['執行者經 Room 發一則短訊息','用 sbcli / MCP 送出「DONE + 結果路徑」，收件人寫明 to: 協調者——只給結論與位置，不貼長文。'],
   ['協調者透過 MCP 主動讀回報','協調者向 Room 查詢訊息，找到以自己為收件人的回報後，依訊息中的路徑找到結果文件。'],
   ['協調者讀 result.md 驗收','依通知裡的路徑去讀結果文件，確認品質與完整性後，決定下一件任務派給誰，開啟下一輪（回到情境 1）。']],
  title:'解說 · 情境 3：協調者主動查回報，再讀結果',
  body:'執行者先寫好 result.md，再到 Room 發出定向回報。協調者透過 MCP 主動讀取這則回報，接著從共享目錄讀結果文件並驗收。'},
 dm:{nodes:['room','inner','outer'],edges:['poll','inbox'],
  arrow:'內層主動向 Room 讀取，外層比對 to，符合才喚醒',
  steps:[
   ['成員共讀訊息，定向任務由收件人處理','Room 所有成員都看得到同一份訊息流，外層 watcher 依收件人過濾定向任務。'],
   ['不是給我的 → 跳過','外層 Watcher 比對 to 欄位，不符就直接忽略：不喚醒、不消耗任何資源（圖上 CLI 那條邊不會亮）。'],
   ['是給我的 → 才喚醒','過濾邏輯只有一行判斷，這也是訊息格式要極簡的原因。']],
  title:'解說 · 情境 4：定向點名由接收端過濾',
  body:'定向只影響哪個 watcher 處理這則訊息。Room 成員都能讀到訊息內容，任務細節留在有適當存取權限的文件。'},
 idle:{nodes:['inner','outer'],edges:['wait','inbox','patrol'],
  arrow:'內層 Poller 長輪詢待機 ──▶ 外層 Watcher 巡檢 ──▶ 無新訊息，不喚醒任何人',
  steps:[
   ['內層持續掛著，但幾乎不耗資源','長輪詢是「等伺服器有消息才回應」，沒有訊息時就是安靜等待。'],
   ['外層巡檢：沒有給我的訊息','掃一眼收件匣、確認內層還活著，沒有新任務就直接結束這一輪。'],
   ['AI 本人完全不醒來','沒有任何一位 Agent 被喚醒，不消耗對話額度——這正是分內外兩層的意義。']],
  title:'解說 · 情境 5：安靜，是一種設計',
  body:'大多數時間，系統裡什麼事都沒有。一套好的協作機制，必須在「沒事時夠便宜」，才敢讓它全天候開著待命。內外兩層的分工，就是為了讓待機成本趨近於零。'}
};
function renderScen(key){
  var s=SCEN[key];
  document.querySelectorAll('.gnode').forEach(function(el){
    var idx=s.nodes.indexOf(el.dataset.node);
    el.classList.toggle('on',idx>=0);
    el.classList.toggle('dim',idx<0);
    el.querySelector('.badge-num').textContent=idx>=0?(idx+1):'';
  });
  document.querySelectorAll('.edge').forEach(function(el){
    var on=s.edges.indexOf(el.dataset.edge)>=0;
    el.classList.toggle('on',on);
    el.classList.toggle('dim',!on);
    var marker='url(#arrow'+(on?'On':'Dim')+'-'+el.dataset.map+')';
    var path=el.querySelector('path');
    if(path){
      path.setAttribute('marker-end',marker);
      if(el.dataset.both)path.setAttribute('marker-start',marker);
    }
  });
  document.querySelectorAll('.anno').forEach(function(el){
    el.classList.toggle('show',el.dataset.anno===key);
  });
  document.getElementById('flowArrow').textContent=s.arrow;
  var sh='';
  s.steps.forEach(function(st,i){sh+='<li><span class="n">'+(i+1)+'</span><div><b>'+st[0]+'</b><span>'+st[1]+'</span></div></li>';});
  document.getElementById('flowSteps').innerHTML=sh;
  document.getElementById('explainTitle').textContent=s.title;
  document.getElementById('explainBody').textContent=s.body;
}
document.querySelectorAll('.scen-btn').forEach(function(b){b.addEventListener('click',function(){
  document.querySelectorAll('.scen-btn').forEach(function(x){x.setAttribute('aria-pressed','false')});
  b.setAttribute('aria-pressed','true');
  var key=b.dataset.scen;
  var showDeployment=key==='deployment';
  document.getElementById('scenario-view').hidden=showDeployment;
  document.getElementById('deployment-view').hidden=!showDeployment;
  if(!showDeployment)renderScen(key);
});});
renderScen('dispatch');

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
