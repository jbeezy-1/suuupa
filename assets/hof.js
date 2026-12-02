// Hall of Fame: league history from the nightly Sleeper pull, highlighted for the viewer's team.
import { loadJSON, resolveTeam, teamSelect, wireTeamSelect, showError } from "./team.js";

let RAW;
try { RAW = await loadJSON("league.json"); } catch (e) { showError(e); throw e; }
const ME = resolveTeam(RAW.meta);
if (ME !== null) render();

function render(){
const DATA={meta:{...RAW.meta,me:ME},...RAW.hof};
const M=DATA.meta,P=DATA.P,G=DATA.G,TX=DATA.TX,D=DATA.D;
document.getElementById("switch").innerHTML=teamSelect(M,ME);
wireTeamSelect(document.getElementById("switch"));
document.querySelectorAll("a[data-keep-team]").forEach(a=>{const u=new URL(a.href,location.href);u.searchParams.set("team",ME);a.href=u.pathname.split("/").pop()+u.search});
const RIDS=Object.keys(M.teams).map(Number);
const ABBR=M.abbr;
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const TN=r=>esc(M.teams[r][0]),UN=r=>esc(M.teams[r][1]);
const f1=n=>n.toFixed(1),f2=n=>n.toFixed(2);
const ord=n=>{const s=["th","st","nd","rd"],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])};
const pn=id=>P[id]?esc(P[id][0]):"Player "+esc(id);
const pchip=id=>P[id]?`<span class="chip pos-${P[id][1]}">${P[id][1]}</span>`:"";
const day=ts=>new Date(ts).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"America/Chicago"});
const WEEKS=[...new Set(G.map(g=>g[0]))].sort((a,b)=>a-b);

// ---------- team season stats ----------
const S={};RIDS.forEach(r=>S[r]={r,w:0,l:0,t:0,pf:0,pa:0,res:[],scores:[],apW:0,apL:0,hi:-1,lo:1e9,hiW:0,loW:0});
G.forEach(([w,a,ap,b,bp])=>{[[a,ap,b,bp],[b,bp,a,ap]].forEach(([x,xp,y,yp])=>{const s=S[x];s.pf+=xp;s.pa+=yp;
  const R=xp>yp?"W":xp<yp?"L":"T";s[R.toLowerCase()]++;s.res.push({w,opp:y,me:xp,them:yp,R});s.scores.push(xp);
  if(xp>s.hi){s.hi=xp;s.hiW=w}if(xp<s.lo){s.lo=xp;s.loW=w}})});
WEEKS.forEach(w=>{const gs=G.filter(g=>g[0]===w).flatMap(g=>[[g[1],g[2]],[g[3],g[4]]]);
  gs.forEach(([r,p])=>gs.forEach(([o,q])=>{if(o!==r){if(p>q)S[r].apW++;else if(p<q)S[r].apL++}}))});
Object.values(S).forEach(s=>{s.res.sort((a,b)=>a.w-b.w);s.n=s.res.length;s.avg=s.n?s.pf/s.n:0;
  s.exp=s.apW/Math.max(1,s.apW+s.apL)*s.n;s.luck=s.w-s.exp;
  let cur=0,cw=0,bw=0,bl=0,cl=0;s.res.forEach(x=>{if(x.R==="W"){cw++;cl=0}else{cl++;cw=0}bw=Math.max(bw,cw);bl=Math.max(bl,cl)});
  s.bestW=bw;s.bestL=bl;const last=s.res[s.res.length-1];cur=0;for(let i=s.res.length-1;i>=0&&s.res[i].R===last?.R;i--)cur++;s.streak=last?last.R+cur:"–"});
const standings=Object.values(S).sort((a,b)=>b.w-a.w||b.pf-a.pf);
const seed={};standings.forEach((s,i)=>seed[s.r]=i+1);

// ---------- transaction stats ----------
const OK=TX.filter(t=>t.ok);
const TS={};RIDS.forEach(r=>TS[r]={trades:0,waivers:0,fa:0,adds:0,drops:0,faab:0,maxBid:0,maxBidP:null,failed:0});
OK.forEach(t=>{if(t.t==="trade")t.r.forEach(r=>TS[r].trades++);else{const r=t.r[0];const s=TS[r];
  if(t.t==="waiver"){s.waivers++;s.faab+=t.bid||0;if((t.bid||0)>s.maxBid){s.maxBid=t.bid;s.maxBidP=t.a[0]?.[0]}}
  else if(t.a.length)s.fa++;s.adds+=t.a.length;s.drops+=t.d.length}});
TX.filter(t=>!t.ok&&t.t==="waiver").forEach(t=>TS[t.r[0]].failed++);
const moves=r=>TS[r].waivers+TS[r].fa+TS[r].drops+TS[r].trades;

// banner
$("#est").textContent=M.founded;
$("#bmeta").innerHTML=`<span>Season <b>${M.seasons[M.seasons.length-1].year}</b>, through week <b>${WEEKS[WEEKS.length-1]||0}</b></span><span><b>${OK.filter(t=>t.t==="trade").length}</b> trades</span><span><b>${G.length}</b> games played</span><span>Commissioner <b>${UN(M.commish)}</b></span>`;

// ---------- trophy room ----------
function plaque(s){
  if(s.status==="live"){const lead=standings[0],pts=[...standings].sort((a,b)=>b.pf-a.pf)[0];
    return `<div class="plaque"><div class="yr">${s.year}</div><span class="live">In progress</span>
      <div class="lbl">Leading the regular season</div><div class="who">${TN(lead.r)}</div><div class="sub">${lead.w}-${lead.l} · ${f1(lead.pf)} points</div>
      <div class="lbl" style="margin-top:4px">Points leader</div><div class="who">${TN(pts.r)}</div><div class="sub">${f1(pts.pf)} points</div></div>`}
  if(s.champion)return `<div class="plaque"><div class="yr">${s.year}</div><div class="lbl">Champion</div><div class="who">${TN(s.champion)}</div><div class="sub">${UN(s.champion)}</div>
    ${s.runnerUp?`<div class="lbl" style="margin-top:4px">Runner-up</div><div class="sub">${TN(s.runnerUp)}</div>`:""}
    ${s.regTitle?`<div class="lbl" style="margin-top:4px">Regular-season title</div><div class="sub">${TN(s.regTitle)}</div>`:""}</div>`;
  return "";
}
function renderTrophy(){
  if(!G.length){$("#trophy").innerHTML=`<div><h2>Wall of champions</h2><p class="note">No games are final yet this season. The trophy room fills in after week 1.</p></div>`;return}
  const last=M.seasons[M.seasons.length-1].year,future=[1,2,3].map(i=>last+i);
  const hiG=G.flatMap(g=>[[g[0],g[1],g[2],g[3]],[g[0],g[3],g[4],g[1]]]).sort((a,b)=>b[2]-a[2]);
  const crowns=WEEKS.map(w=>hiG.filter(x=>x[0]===w)[0]);
  const crownCt={};crowns.forEach(c=>crownCt[c[1]]=(crownCt[c[1]]||0)+1);
  const apBest=[...standings].sort((a,b)=>b.apW-a.apW)[0],unl=[...standings].sort((a,b)=>a.luck-b.luck)[0],lucky=[...standings].sort((a,b)=>b.luck-a.luck)[0];
  const busy=[...RIDS].sort((a,b)=>moves(b)-moves(a))[0],trader=[...RIDS].sort((a,b)=>TS[b].trades-TS[a].trades)[0];
  const bigBid=OK.filter(t=>t.t==="waiver").sort((a,b)=>(b.bid||0)-(a.bid||0))[0];
  const firstTrade=[...OK].filter(t=>t.t==="trade").sort((a,b)=>a.ts-b.ts)[0];
  const firstPlayerTrade=[...OK].filter(t=>t.t==="trade"&&t.a.length).sort((a,b)=>a.ts-b.ts)[0];
  const award=(k,v,t,d)=>`<div class="award"><div class="k">${k}</div><div class="v">${v}</div><div class="t">${t}</div><div class="d">${d}</div></div>`;
  $("#trophy").innerHTML=`
  <div><h2>Wall of champions</h2><p class="note">One plaque per season. ${last} is the league's first, so the wall starts here; future plaques fill in when each title game is final.</p></div>
  <div class="wall">${M.seasons.map(plaque).join("")}${future.map(y=>`<div class="plaque empty"><div class="yr">${y}</div><div class="lbl">Champion</div><div class="sub">Not yet played</div></div>`).join("")}</div>
  <div><h2>${last} season awards, so far</h2><p class="note">Provisional through week ${WEEKS[WEEKS.length-1]}. These lock in when the regular season ends in week ${M.playoffStart-1}.</p></div>
  <div class="awards">
    ${award("Best record",`${standings[0].w}-${standings[0].l}`,TN(standings[0].r),`${f1(standings[0].pf)} points for`)}
    ${award("Points title",f1([...standings].sort((a,b)=>b.pf-a.pf)[0].pf),TN([...standings].sort((a,b)=>b.pf-a.pf)[0].r),"Most points scored")}
    ${award("Highest week",f2(hiG[0][2]),TN(hiG[0][1]),`Week ${hiG[0][0]} vs ${TN(hiG[0][3])}`)}
    ${award("Best all-play",`${apBest.apW}-${apBest.apL}`,TN(apBest.r),"Record if you played everyone every week")}
    ${award("Luckiest",`${lucky.luck>0?"+":""}${f1(lucky.luck)}`,TN(lucky.r),"Wins above what the all-play record expects")}
    ${award("Unluckiest",f1(unl.luck),TN(unl.r),"Wins below what the all-play record expects")}
    ${award("Trade king",TS[trader].trades,TN(trader),"Most completed trades")}
    ${award("Busiest front office",moves(busy),TN(busy),"Trades, claims, adds and cuts")}
    ${bigBid?award("Biggest FAAB splash","$"+bigBid.bid,TN(bigBid.r[0]),`${pn(bigBid.a[0][0])}, week ${bigBid.w}`):""}
  </div>
  <div class="two">
    <div><h2>Weekly crowns</h2><p class="note">Top score of each week.</p>
      <div class="tbl"><table><thead><tr><th>Wk</th><th>Team</th><th class="n">Score</th></tr></thead><tbody>
      ${crowns.map(c=>`<tr class="${c[1]===M.me?"me":""}"><td class="rk">${c[0]}</td><td>${TN(c[1])}</td><td class="n">${f2(c[2])}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">${Object.entries(crownCt).sort((a,b)=>b[1]-a[1]).map(([r,n])=>`${TN(r)} ×${n}`).join(" · ")}</p></div>
    <div><h2>League firsts</h2><p class="note">The inaugural season's milestones.</p>
      <div class="tbl"><table><tbody>
      ${D.length?`<tr><td>First overall pick</td><td>${pn(D[0][4])}, ${TN(D[0][3])}</td></tr>`:""}
      ${M.draft?`<tr><td>Draft day</td><td>${esc(M.draft.date)}</td></tr>`:""}
      ${firstTrade?`<tr><td>First trade</td><td>${day(firstTrade.ts)}: ${firstTrade.r.map(TN).join(" / ")}</td></tr>`:""}
      ${firstPlayerTrade&&firstPlayerTrade!==firstTrade?`<tr><td>First player trade</td><td>${day(firstPlayerTrade.ts)}: ${firstPlayerTrade.r.map(TN).join(" / ")}</td></tr>`:""}
      <tr><td>First 150-point week</td><td>${(()=>{const x=[...G.flatMap(g=>[[g[0],g[1],g[2]],[g[0],g[3],g[4]]])].filter(x=>x[2]>=150).sort((a,b)=>a[0]-b[0]||b[2]-a[2])[0];return x?`${TN(x[1])}, week ${x[0]} (${f2(x[2])})`:"Not yet"})()}</td></tr>
      <tr><td>First 3-team trade</td><td>${(()=>{const x=[...OK].filter(t=>t.t==="trade"&&t.r.length>2).sort((a,b)=>a.ts-b.ts)[0];return x?`${day(x.ts)}: ${x.r.map(r=>ABBR[r]).join(", ")}`:"Not yet"})()}</td></tr>
      </tbody></table></div></div>
  </div>
  <div><h2>${last} standings</h2></div>
  <div class="tbl"><table><thead><tr><th>#</th><th>Team</th><th class="n">W-L</th><th class="n">PF</th><th class="n">PA</th><th class="n">All-play</th><th class="n">Streak</th></tr></thead><tbody>
  ${standings.map((s,i)=>`<tr class="${s.r===M.me?"me":""}" ${i===M.playoffTeams?'style="border-top:2px dashed var(--muted)"':""}><td class="rk">${i+1}</td><td>${TN(s.r)}</td><td class="n">${s.w}-${s.l}${s.t?"-"+s.t:""}</td><td class="n">${f1(s.pf)}</td><td class="n">${f1(s.pa)}</td><td class="n">${s.apW}-${s.apL}</td><td class="n">${s.streak}</td></tr>`).join("")}
  </tbody></table></div>
  <p class="note">Top ${M.playoffTeams} make the playoffs (dashed line). Playoffs start week ${M.playoffStart}.</p>`;
}

// ---------- record book ----------
function renderRecords(){
  if(!G.length){$("#records").innerHTML=`<p class="note">No final games yet.</p>`;return}
  const scores=G.flatMap(([w,a,ap,b,bp])=>[{w,r:a,p:ap,o:b,op:bp},{w,r:b,p:bp,o:a,op:ap}]);
  const games=G.map(([w,a,ap,b,bp])=>{const win=ap>=bp?[a,ap,b,bp]:[b,bp,a,ap];return{w,wr:win[0],wp:win[1],lr:win[2],lp:win[3],m:win[1]-win[3],tot:ap+bp}});
  const top=(arr,f,asc)=>[...arr].sort((x,y)=>asc?f(x)-f(y):f(y)-f(x))[0];
  const hi=top(scores,x=>x.p),lo=top(scores,x=>x.p,1),blow=top(games,g=>g.m),close=top(games,g=>g.m,1),hl=top(games.filter(g=>g.m>0),g=>g.lp),lw=top(games.filter(g=>g.m>0),g=>g.wp,1),tot=top(games,g=>g.tot);
  const pts=top(standings,s=>s.pf),avg=top(standings,s=>s.avg),stW=top(standings,s=>s.bestW),stL=top(standings,s=>s.bestL),pg=DATA.PG[0]||[0,RIDS[0],"",0];
  const rec=(k,t,v,d)=>`<div class="rec"><div class="k">${k}</div><div class="t">${t}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;
  $("#records").innerHTML=`
  <div><h2>Single game</h2><p class="note">All-time league records. Through week ${WEEKS[WEEKS.length-1]} of ${M.founded}, the first season.</p></div>
  <div class="recs">
    ${rec("Highest score",TN(hi.r),f2(hi.p),`Week ${hi.w} vs ${TN(hi.o)}`)}
    ${rec("Lowest score",TN(lo.r),f2(lo.p),`Week ${lo.w} vs ${TN(lo.o)}`)}
    ${rec("Biggest blowout",`${TN(blow.wr)} over ${TN(blow.lr)}`,f2(blow.m),`Week ${blow.w}, ${f2(blow.wp)} to ${f2(blow.lp)}`)}
    ${rec("Closest game",`${TN(close.wr)} ${close.m?"over":"tied"} ${TN(close.lr)}`,f2(close.m),`Week ${close.w}, ${f2(close.wp)} to ${f2(close.lp)}${close.m?"":" (a tie)"}`)}
    ${rec("Highest score in a loss",TN(hl.lr),f2(hl.lp),`Week ${hl.w}, lost to ${TN(hl.wr)} (${f2(hl.wp)})`)}
    ${rec("Lowest score in a win",TN(lw.wr),f2(lw.wp),`Week ${lw.w}, beat ${TN(lw.lr)} (${f2(lw.lp)})`)}
    ${rec("Most combined points",`${ABBR[tot.wr]} vs ${ABBR[tot.lr]}`,f2(tot.tot),`Week ${tot.w}, ${f2(tot.wp)} to ${f2(tot.lp)}`)}
    ${rec("Best player game",`${pn(pg[2])} ${pchip(pg[2])}`,f2(pg[3]),`Week ${pg[0]}, started by ${TN(pg[1])}`)}
  </div>
  <div><h2>Season</h2><p class="note">Single-season marks. ${M.founded} is still in progress, so these can still move.</p></div>
  <div class="recs">
    ${rec("Most points",TN(pts.r),f1(pts.pf),`${pts.n} games, ${M.founded}`)}
    ${rec("Best average",TN(avg.r),f1(avg.avg),`Points per game, ${M.founded}`)}
    ${rec("Longest win streak",TN(stW.r),stW.bestW,`Games, ${M.founded}`)}
    ${rec("Longest losing streak",TN(stL.r),stL.bestL,`Games, ${M.founded}`)}
  </div>
  <div class="two">
    <div><h3>Top 10 team scores</h3><div class="tbl"><table><thead><tr><th>#</th><th>Team</th><th>Wk</th><th class="n">Pts</th><th></th></tr></thead><tbody>
    ${[...scores].sort((a,b)=>b.p-a.p).slice(0,10).map((x,i)=>`<tr class="${x.r===M.me?"me":""}"><td class="rk">${i+1}</td><td>${TN(x.r)}</td><td class="rk">${x.w}</td><td class="n">${f2(x.p)}</td><td>${x.p>x.op?'<span class="W">W</span>':'<span class="L">L</span>'}</td></tr>`).join("")}</tbody></table></div></div>
    <div><h3>Top 10 player games</h3><div class="tbl"><table><thead><tr><th>#</th><th>Player</th><th>For</th><th>Wk</th><th class="n">Pts</th></tr></thead><tbody>
    ${DATA.PG.slice(0,10).map((x,i)=>`<tr class="${x[1]===M.me?"me":""}"><td class="rk">${i+1}</td><td>${pchip(x[2])} ${pn(x[2])}</td><td>${ABBR[x[1]]}</td><td class="rk">${x[0]}</td><td class="n">${f2(x[3])}</td></tr>`).join("")}</tbody></table></div>
    <p class="note">Counts only points scored in someone's starting lineup.</p></div>
  </div>
  <div><h3>Bottom 5 team scores</h3></div>
  <div class="tbl"><table><thead><tr><th>#</th><th>Team</th><th>Wk</th><th class="n">Pts</th><th>Opponent</th><th></th></tr></thead><tbody>
  ${[...scores].sort((a,b)=>a.p-b.p).slice(0,5).map((x,i)=>`<tr class="${x.r===M.me?"me":""}"><td class="rk">${i+1}</td><td>${TN(x.r)}</td><td class="rk">${x.w}</td><td class="n">${f2(x.p)}</td><td>${TN(x.o)}</td><td>${x.p>x.op?'<span class="W">W</span>':'<span class="L">L</span>'}</td></tr>`).join("")}</tbody></table></div>`;
}

// ---------- head to head ----------
const H={mode:"h2h",a:M.me,b:null};
function h2hRec(a,b){let w=0,l=0,t=0;const games=[];G.forEach(([wk,x,xp,y,yp])=>{if(x===a&&y===b||x===b&&y===a){const ap=x===a?xp:yp,bp=x===a?yp:xp;games.push({wk,ap,bp});ap>bp?w++:ap<bp?l++:t++}});return{w,l,t,games}}
function shadowRec(a,b){let w=0,l=0;const by={};G.forEach(([wk,x,xp,y,yp])=>{(by[wk]??={})[x]=xp;by[wk][y]=yp});Object.values(by).forEach(s=>{if(s[a]!=null&&s[b]!=null){s[a]>s[b]?w++:s[a]<s[b]?l++:0}});return{w,l}}
function renderH2H(){
  if(H.b===null){H.b=(S[M.me].res[0]||{}).opp||RIDS.find(r=>r!==M.me)}
  const order=standings.map(s=>s.r);
  const cell=(a,b)=>{if(a===b)return `<td class="self"></td>`;
    if(H.mode==="h2h"){const r=h2hRec(a,b);if(!r.games.length)return `<td class="c" data-a="${a}" data-b="${b}" style="color:var(--muted)">·</td>`;
      const bg=r.w>r.l?"var(--win-soft)":r.w<r.l?"var(--loss-soft)":"var(--sunk)";return `<td class="c" data-a="${a}" data-b="${b}" style="background:${bg}">${r.w}-${r.l}</td>`}
    const r=shadowRec(a,b),p=r.w/Math.max(1,r.w+r.l),al=Math.abs(p-.5)*2;
    const bg=p>.5?`color-mix(in srgb,var(--win-soft) ${Math.round(40+al*60)}%,transparent)`:p<.5?`color-mix(in srgb,var(--loss-soft) ${Math.round(40+al*60)}%,transparent)`:"var(--sunk)";
    return `<td class="c" data-a="${a}" data-b="${b}" style="background:${bg}">${r.w}-${r.l}</td>`};
  const R=h2hRec(H.a,H.b),Sh=shadowRec(H.a,H.b);
  const opt=(cur,id)=>`<select id="${id}" aria-label="Team">${RIDS.map(r=>`<option value="${r}" ${r===cur?"selected":""}>${TN(r)}</option>`).join("")}</select>`;
  const avgA=R.games.length?R.games.reduce((s,g)=>s+g.ap,0)/R.games.length:0,avgB=R.games.length?R.games.reduce((s,g)=>s+g.bp,0)/R.games.length:0;
  $("#h2h").innerHTML=`
  <div><h2>Rivalry lookup</h2><p class="note">Pick any two teams. "Same-week record" compares their scores every week both played, even when they didn't face each other, so it shows who's really been better.</p></div>
  <div class="two"><div>${opt(H.a,"ha")}</div><div>${opt(H.b,"hb")}</div></div>
  ${H.a===H.b?`<p class="note">Choose two different teams.</p>`:`
  <div class="vs"><div class="side"><div class="nm">${TN(H.a)}</div><div class="big num">${R.w}</div></div><div class="mid">ALL-TIME</div><div class="side b"><div class="nm">${TN(H.b)}</div><div class="big num">${R.l}</div></div></div>
  <div class="stats">
    <div class="stat"><div class="v">${R.games.length}</div><div class="k">Meetings</div></div>
    <div class="stat"><div class="v">${Sh.w}-${Sh.l}</div><div class="k">Same-week record (${ABBR[H.a]} first)</div></div>
    <div class="stat"><div class="v">${R.games.length?f1(avgA):"–"}</div><div class="k">${ABBR[H.a]} avg in meetings</div></div>
    <div class="stat"><div class="v">${R.games.length?f1(avgB):"–"}</div><div class="k">${ABBR[H.b]} avg in meetings</div></div>
  </div>
  ${R.games.length?`<div class="tbl"><table><thead><tr><th>Season</th><th>Wk</th><th>Winner</th><th class="n">${ABBR[H.a]}</th><th class="n">${ABBR[H.b]}</th><th class="n">Margin</th></tr></thead><tbody>
    ${R.games.map(g=>`<tr><td class="rk">${M.founded}</td><td class="rk">${g.wk}</td><td>${g.ap>g.bp?TN(H.a):TN(H.b)}</td><td class="n ${g.ap>g.bp?"W":""}">${f2(g.ap)}</td><td class="n ${g.bp>g.ap?"W":""}">${f2(g.bp)}</td><td class="n">${f2(Math.abs(g.ap-g.bp))}</td></tr>`).join("")}</tbody></table></div>`
   :`<p class="note">These two haven't played yet.</p>`}`}
  <div><h2>League matrix</h2><p class="note">Row team's record against the column team. Tap a cell to load that rivalry above.</p></div>
  <div class="seg" role="group" aria-label="Matrix mode"><button data-hm="h2h" aria-pressed="${H.mode==="h2h"}">Actual games</button><button data-hm="shadow" aria-pressed="${H.mode==="shadow"}">Same-week scores</button></div>
  <div class="tbl"><table class="mx"><thead><tr><th class="row">Team</th>${order.map(r=>`<th>${ABBR[r]}</th>`).join("")}</tr></thead><tbody>
  ${order.map(a=>`<tr><td class="row">${ABBR[a]} <span style="color:var(--muted);font-weight:400">${S[a].w}-${S[a].l}</span></td>${order.map(b=>cell(a,b)).join("")}</tr>`).join("")}
  </tbody></table></div>
  <p class="note">${Object.entries(ABBR).map(([r,a])=>`${a} = ${TN(r)}`).join(" · ")}</p>`;
}
$("#h2h").addEventListener("change",e=>{if(e.target.id==="ha")H.a=+e.target.value;if(e.target.id==="hb")H.b=+e.target.value;renderH2H()});
$("#h2h").addEventListener("click",e=>{const m=e.target.closest("[data-hm]");if(m){H.mode=m.dataset.hm;renderH2H();return}
  const c=e.target.closest("td[data-a]");if(c){H.a=+c.dataset.a;H.b=+c.dataset.b;renderH2H();$("#ha").scrollIntoView({behavior:"smooth",block:"center"})}});

// ---------- managers ----------
function renderMgrs(){
  const firstPick=r=>D.filter(d=>d[3]===r).sort((a,b)=>a[0]-b[0])[0];
  $("#mgrs").innerHTML=`<div><h2>Managers</h2><p class="note">Career numbers for each franchise, ordered by current standing. Everything is career-to-date, which for now means the ${M.founded} season.</p></div>
  <div class="mgrs">${standings.map(s=>{const t=TS[s.r],fp=firstPick(s.r);return `<article class="mgr ${s.r===M.me?"me":""}">
    <header><div class="seed">${seed[s.r]}</div><div><div class="tn">${TN(s.r)}</div><div class="un">${UN(s.r)}${s.r===M.commish?" · commissioner":""}</div></div><div class="rec2">${s.w}-${s.l}</div></header>
    <div class="kv">
      <div><span>Points for</span><span>${f1(s.pf)}</span></div><div><span>Points against</span><span>${f1(s.pa)}</span></div>
      <div><span>Avg score</span><span>${f1(s.avg)}</span></div><div><span>All-play</span><span>${s.apW}-${s.apL}</span></div>
      <div><span>Best week</span><span>${s.hi>=0?f1(s.hi):"–"}</span></div><div><span>Worst week</span><span>${s.lo<1e9?f1(s.lo):"–"}</span></div>
      <div><span>Trades</span><span>${t.trades}</span></div><div><span>Waiver wins</span><span>${t.waivers}</span></div>
      <div><span>FA pickups</span><span>${t.fa}</span></div><div><span>FAAB spent</span><span>$${t.faab}</span></div>
      <div><span>Titles</span><span>${M.seasons.filter(x=>x.champion===s.r).length}</span></div><div><span>Playoff trips</span><span>0</span></div>
    </div>
    <div class="form"><span style="margin-right:4px">Form</span>${s.res.map(x=>`<i class="${x.R}" title="Week ${x.w} vs ${TN(x.opp)}: ${f2(x.me)}-${f2(x.them)}">${x.R}</i>`).join("")}</div>
    ${fp?`<div class="form" style="justify-content:space-between"><span>Startup 1st pick</span><span style="color:var(--ink)">${pchip(fp[4])} ${pn(fp[4])} <span class="num" style="color:var(--muted)">#${fp[0]}</span></span></div>`:""}
    </article>`}).join("")}</div>
  <div><h2>Front office leaderboard</h2></div>
  <div class="tbl"><table><thead><tr><th>Team</th><th class="n">Trades</th><th class="n">Waiver wins</th><th class="n">Failed claims</th><th class="n">FA adds</th><th class="n">Players added</th><th class="n">FAAB spent</th><th>Biggest bid</th></tr></thead><tbody>
  ${[...RIDS].sort((a,b)=>moves(b)-moves(a)).map(r=>{const t=TS[r];return `<tr class="${r===M.me?"me":""}"><td>${TN(r)}</td><td class="n">${t.trades}</td><td class="n">${t.waivers}</td><td class="n">${t.failed}</td><td class="n">${t.fa}</td><td class="n">${t.adds}</td><td class="n">$${t.faab}</td><td>${t.maxBid?`$${t.maxBid} · ${pn(t.maxBidP)}`:"–"}</td></tr>`}).join("")}
  </tbody></table></div>
  <p class="note">"Players added" includes players received in trades. Playoff trips and titles start counting after the ${M.founded} playoffs.</p>`;
}

// ---------- transactions ----------
const X={type:"all",team:0,failed:false};
const pickLbl=p=>`<span class="pk">${p[0]} Rd ${p[1]}</span> <span style="color:var(--muted);font-size:12.5px">(${ABBR[p[2]]}'s pick)</span>`;
function txHTML(t){
  const when=`<div class="when"><span class="ty ${t.t}">${t.t==="free_agent"?"Free agent":t.t}${t.ok?"":" · failed"}</span><span>${day(t.ts)}</span></div>`;
  if(t.t==="trade"){
    const side=r=>{const items=[...t.a.filter(x=>x[1]===r).map(x=>`<li>${pchip(x[0])} ${pn(x[0])}</li>`),...t.pk.filter(p=>p[4]===r).map(p=>`<li>${pickLbl(p)}</li>`),...t.fb.filter(f=>f[1]===r).map(f=>`<li><span class="pk">$${f[2]} FAAB</span></li>`)];
      return `<div><div class="rcv">${TN(r)} gets</div><ul>${items.join("")||"<li style='color:var(--muted)'>Nothing</li>"}</ul></div>`};
    return `<div class="tx">${when}<div class="body"><div class="trade-sides">${t.r.map(side).join("")}</div></div></div>`}
  const r=t.r[0];
  return `<div class="tx ${t.ok?"":"fail"}">${when}<div class="body"><div class="team">${TN(r)}</div>
    ${t.a.map(x=>`<div class="mv"><span class="plus">+</span> ${pchip(x[0])} ${pn(x[0])}${t.t==="waiver"&&t.bid!=null?`<span class="bid">$${t.bid}</span>`:""}</div>`).join("")}
    ${t.d.map(x=>`<div class="mv"><span class="minus">−</span> ${pchip(x[0])} ${pn(x[0])}</div>`).join("")}</div></div>`;
}
function renderMoves(){
  const list=TX.filter(t=>(X.failed||t.ok)&&(X.type==="all"||t.t===X.type)&&(!X.team||t.r.includes(X.team)));
  const weeks=[...new Set(list.map(t=>t.w))].sort((a,b)=>b-a);
  const trades=OK.filter(t=>t.t==="trade");
  const playersTraded=trades.reduce((s,t)=>s+t.a.length,0),picksTraded=trades.reduce((s,t)=>s+t.pk.length,0);
  $("#moves").innerHTML=`
  <div><h2>Transaction ledger</h2><p class="note">Every completed move since the league opened, newest first. Sleeper files preseason moves under week 1.</p></div>
  <div class="stats">
    <div class="stat"><div class="v">${trades.length}</div><div class="k">Trades</div></div>
    <div class="stat"><div class="v">${playersTraded}</div><div class="k">Players traded</div></div>
    <div class="stat"><div class="v">${picksTraded}</div><div class="k">Draft picks traded</div></div>
    <div class="stat"><div class="v">${OK.filter(t=>t.t==="waiver").length}</div><div class="k">Waiver claims won</div></div>
    <div class="stat"><div class="v">$${RIDS.reduce((s,r)=>s+TS[r].faab,0)}</div><div class="k">FAAB spent</div></div>
  </div>
  <div class="ctrls">
    <div class="seg" role="group" aria-label="Type">${[["all","All"],["trade","Trades"],["waiver","Waivers"],["free_agent","Free agents"]].map(([k,l])=>`<button data-xt="${k}" aria-pressed="${X.type===k}">${l}</button>`).join("")}</div>
    <select id="xteam" aria-label="Team"><option value="0">All teams</option>${RIDS.map(r=>`<option value="${r}" ${r===X.team?"selected":""}>${TN(r)}</option>`).join("")}</select>
    <label class="ck"><input type="checkbox" id="xfail" ${X.failed?"checked":""}> Show failed claims</label>
  </div>
  <div class="ledger">${weeks.map(w=>`<div class="wkh">Week ${w}${w===1?" &amp; preseason":""}</div>${list.filter(t=>t.w===w).map(txHTML).join("")}`).join("")||'<p class="note">No moves match these filters.</p>'}</div>`;
}
$("#moves").addEventListener("click",e=>{const b=e.target.closest("[data-xt]");if(b){X.type=b.dataset.xt;renderMoves()}});
$("#moves").addEventListener("change",e=>{if(e.target.id==="xteam")X.team=+e.target.value;if(e.target.id==="xfail")X.failed=e.target.checked;renderMoves()});

// ---------- draft ----------
const DR={team:0};
function renderDraft(){
  if(!D.length||!M.draft){$("#draft").innerHTML=`<p class="note">No completed draft yet.</p>`;return}
  const slotOwner={};D.filter(d=>d[1]===1).forEach(d=>slotOwner[d[2]]=d[3]);
  const rounds=[...new Set(D.map(d=>d[1]))].sort((a,b)=>a-b);
  const SP=DATA.SP;
  const cell=d=>{if(!d)return `<td><div class="cell" style="background:var(--sunk)"><span class="pm">not loaded</span></div></td>`;
    const via=d[3]!==slotOwner[d[2]],dim=DR.team&&d[3]!==DR.team;
    return `<td><div class="cell ${d[6]} ${via?"via":""} ${dim?"dim":""}" title="${esc(d[5])}, pick ${d[0]} by ${M.teams[d[3]][0]}"><span class="pn">${esc(d[5])}</span><span class="pm">${d[1]}.${String(d[2]).padStart(2,"0")} · ${d[6]}${via?" · "+ABBR[d[3]]:""}</span></div></td>`};
  const all=Array.from({length:M.draft.rounds},(_,i)=>i+1);
  const steals=D.filter(d=>d[1]>=6).map(d=>({d,p:SP[d[4]]||0})).sort((a,b)=>b.p-a.p).slice(0,10);
  const cls=RIDS.map(r=>{const ps=D.filter(d=>d[3]===r);return{r,n:ps.length,pts:ps.reduce((s,d)=>s+(SP[d[4]]||0),0),
    pos:["QB","RB","WR","TE"].map(p=>ps.filter(d=>d[6]===p).length)}}).sort((a,b)=>b.pts-a.pts);
  const firstQB=D.filter(d=>d[6]==="QB").length,byRound=rounds.slice(0,6).map(rd=>["QB","RB","WR","TE"].map(p=>D.filter(d=>d[1]===rd&&d[6]===p).length));
  $("#draft").innerHTML=`
  <div><h2>${M.draft.season} startup draft</h2><p class="note">${esc(M.draft.type)}, ${M.draft.rounds} rounds, held ${esc(M.draft.date)}. Brass outlines mark picks made by a team other than the slot's owner. ${esc(M.draft.note||"")}</p></div>
  <div class="ctrls"><select id="dteam" aria-label="Highlight team"><option value="0">Highlight a team…</option>${RIDS.map(r=>`<option value="${r}" ${r===DR.team?"selected":""}>${TN(r)}</option>`).join("")}</select>
    <div class="legend"><span class="chip pos-QB">QB</span><span class="chip pos-RB">RB</span><span class="chip pos-WR">WR</span><span class="chip pos-TE">TE</span></div></div>
  <div class="tbl"><table class="board"><thead><tr><th class="r" style="position:sticky;left:0;background:var(--sunk);z-index:2">Rd</th>${Array.from({length:12},(_,i)=>i+1).map(s=>`<th>${s}<br>${ABBR[slotOwner[s]]}</th>`).join("")}</tr></thead><tbody>
  ${all.map(rd=>{const cols=Array.from({length:12},(_,i)=>i+1);const row=cols.map(s=>D.find(d=>d[1]===rd&&d[2]===s));return `<tr><td class="r">${rd}</td>${row.map(cell).join("")}</tr>`}).join("")}
  </tbody></table></div>
  <div class="two">
    <div><h3>Best picks from round 6 on</h3><div class="tbl"><table><thead><tr><th>Pick</th><th>Player</th><th>By</th><th class="n">Pts</th></tr></thead><tbody>
    ${steals.map(x=>`<tr class="${x.d[3]===M.me?"me":""}"><td class="rk">${x.d[1]}.${String(x.d[2]).padStart(2,"0")}</td><td>${pchip(x.d[4])} ${esc(x.d[5])}</td><td>${ABBR[x.d[3]]}</td><td class="n">${f1(x.p)}</td></tr>`).join("")}</tbody></table></div>
    <p class="note">Points the player has scored in any team's starting lineup this season, wherever he's ended up.</p></div>
    <div><h3>Draft classes</h3><div class="tbl"><table><thead><tr><th>Team</th><th class="n">QB</th><th class="n">RB</th><th class="n">WR</th><th class="n">TE</th><th class="n">Pts</th></tr></thead><tbody>
    ${cls.map(c=>`<tr class="${c.r===M.me?"me":""}"><td>${ABBR[c.r]}</td>${c.pos.map(n=>`<td class="n">${n}</td>`).join("")}<td class="n">${f1(c.pts)}</td></tr>`).join("")}</tbody></table></div>
    <p class="note">Rounds 1–${rounds[rounds.length-1]}. Pts is starter points scored by the whole class so far.</p></div>
  </div>
  <div><h3>Position runs, rounds 1–6</h3></div>
  <div class="tbl"><table><thead><tr><th>Round</th><th class="n">QB</th><th class="n">RB</th><th class="n">WR</th><th class="n">TE</th></tr></thead><tbody>
  ${byRound.map((r,i)=>`<tr><td class="rk">${i+1}</td>${r.map(n=>`<td class="n">${n}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
  <div><h2>Rookie drafts</h2><p class="note">The first rookie draft is in ${M.founded+1}. Each one gets its own board here once it's done.</p></div>`;
}
$("#draft").addEventListener("change",e=>{if(e.target.id==="dteam"){DR.team=+e.target.value;renderDraft()}});


// ---------- report cards ----------
const GR=DATA.GR,RC={view:"trades",team:0,sel:null};
const fmt=n=>Math.round(n).toLocaleString("en-US");
const gradeOf=p=>p>=15?"A":p>=5?"B":p>-5?"C":p>-15?"D":"F";
const badge=g=>`<span class="gr gr-${g}">${g}</span>`;
const sgn=n=>(n>0?"+":n<0?"−":"")+fmt(Math.abs(n));
const assetLi=a=>{
  const val=`<span class="av">${a.u?"&lt;350":a.k==="faab"?"–":fmt(a.v)}</span>`;
  if(a.k==="player")return `<li>${pchip(a.pid)} <span class="an">${esc(a.l)}</span>${a.pts?` <span class="ap">${f1(a.pts)} pts since</span>`:""}${val}</li>`;
  return `<li><span class="pk">${esc(a.l)}</span>${a.k==="pick"&&a.pid?pchip(a.pid):""}${a.k==="pick"?` <span class="ap">${ABBR[a.o]}'s pick</span>`:""}${val}</li>`;
};
function tradeCard(t){
  const top=[...t.sides].sort((a,b)=>b.net-a.net)[0];
  const verdict=Math.abs(top.pct)<5?"Even trade on today's values":`${TN(top.r)} won: the other side would need to add a player worth ${fmt(top.net)}`;
  const odd=t.sides.flatMap(s=>s.got.filter(a=>a.by&&a.by!==s.r).map(a=>`Sleeper's draft log shows ${TN(a.by)} making the ${esc(a.l.replace(/ \(.*/,""))} pick, so this part may have been reversed.`));
  return `<article class="tc ${t.sides.some(s=>s.r===M.me)?"mine":""}">
    <header><span>${day(t.ts)} · week ${t.w}</span><b>${verdict}</b></header>
    <div class="tsides">${t.sides.map(s=>`<div class="tside">
      <div class="th">${badge(gradeOf(s.pct))}<span class="tt">${TN(s.r)}</span></div>
      <div class="rcv">Received</div><ul>${s.got.map(assetLi).join("")||"<li class='ap'>Nothing</li>"}</ul>
      <div class="tsum" title="KTC trade score in ${fmt(s.inAdj)}, out ${fmt(s.outAdj)} (${s.pct>0?"+":""}${f1(s.pct)}%)"><span>In ${fmt(s.inRaw)}</span><span>Out ${fmt(s.outRaw)}</span><b class="${s.net>0?"W":s.net<0?"L":""}">${sgn(s.net)}</b></div>
    </div>`).join("")}</div>
    ${odd.length?`<p class="note" style="padding:0 12px 10px">${odd.join(" ")}</p>`:""}
  </article>`;
}
function renderTradesRC(){
  const T={};RIDS.forEach(r=>T[r]={r,n:0,in:0,out:0,net:0,w:0,l:0});
  GR.TR.forEach(t=>t.sides.forEach(s=>{const x=T[s.r];x.n++;x.in+=s.inRaw;x.out+=s.outRaw;x.net+=s.net;if(s.pct>=5)x.w++;else if(s.pct<=-5)x.l++}));
  const rows=Object.values(T).filter(x=>x.n).sort((a,b)=>b.net-a.net);
  const list=GR.TR.filter(t=>!RC.team||t.sides.some(s=>s.r===RC.team)).slice().reverse();
  return `
  <div><h2>Trade report cards</h2><p class="note">Every trade, re-graded on current KTC superflex values. They're judged the way KTC's trade calculator judges them: every asset gets a hidden "raw adjustment" that grows much faster than its value (a 5,000 player counts about a quarter as much as a 9,999 player), so a star beats a pile of depth. The side with the bigger total wins, and Net is the value of the one extra player the other side would have to add to even it, which is what KTC shows as "add a player worth ___". Grades use the gap between the two totals: A won by 15%+, B by 5–15%, C within 5%, D lost by 5–15%, F lost by more. In and Out are plain KTC values. Picks that haven't been used are valued at today's KTC pick prices (2027 by projected slot); 2026 picks are valued as the player taken with them.</p></div>
  <div class="tbl"><table><thead><tr><th>Team</th><th class="n">Trades</th><th class="n">Won</th><th class="n">Lost</th><th class="n">Value in</th><th class="n">Value out</th><th class="n">Net</th></tr></thead><tbody>
  ${rows.map(x=>`<tr class="${x.r===M.me?"me":""}"><td>${TN(x.r)}</td><td class="n">${x.n}</td><td class="n">${x.w}</td><td class="n">${x.l}</td><td class="n">${fmt(x.in)}</td><td class="n">${fmt(x.out)}</td><td class="n ${x.net>0?"W":x.net<0?"L":""}">${sgn(x.net)}</td></tr>`).join("")}
  </tbody></table></div>
  <div class="ctrls"><select id="rcteam" aria-label="Show trades for">${[`<option value="0">All teams' trades</option>`,...RIDS.map(r=>`<option value="${r}" ${r===RC.team?"selected":""}>${TN(r)}</option>`)].join("")}</select><span class="note">${list.length} trade${list.length===1?"":"s"}, newest first</span></div>
  <div class="tcs">${list.map(tradeCard).join("")||'<p class="note">No trades for this team yet.</p>'}</div>
  <p class="note">"Pts since" is what a player has scored in the new team's starting lineup since the trade. Values move with the market, so these grades will change as players rise and fall. KTC as of ${esc(GR.ktcAsOf)}. The scoring formula is <a href="https://www.javelinfantasyfootball.com/2022/09/30/how-the-ktc-adjustment/" target="_blank" rel="noopener">Javelin Fantasy Football's reverse-engineering of KTC's calculator</a> (Sept 2022); KTC may have tuned it since.</p>`;
}
// ---- draft ----
function draftRows(){return D.map((d,i)=>{const [v,u,exp,vr]=GR.DV[i];return{i,d,v,u,exp,vr,diff:v-exp,pos:d[6]}})}
function draftChart(R){
  const W=720,H=330,m={l:52,r:14,t:14,b:38},n=D.length;
  const X=i=>m.l+(i)/(n-1)*(W-m.l-m.r),Y=v=>H-m.b-v/10000*(H-m.t-m.b);
  let g="";
  [0,2500,5000,7500,10000].forEach(v=>g+=`<line class="gl" x1="${m.l}" x2="${W-m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l-6}" y="${Y(v)+4}" text-anchor="end">${v?v/1000+"k":"0"}</text>`);
  for(let rd=1;rd<=Math.ceil(n/12);rd+=2){const i=(rd-1)*12;g+=`<text x="${X(i)}" y="${H-m.b+16}" text-anchor="middle">Rd ${rd}</text>`}
  g+=`<text x="${(W+m.l)/2}" y="${H-4}" text-anchor="middle">Draft pick →</text>`;
  g+=`<polyline class="expl" points="${R.map(r=>`${X(r.i).toFixed(1)},${Y(r.exp).toFixed(1)}`).join(" ")}"/>`;
  const on=r=>!RC.team||r.d[3]===RC.team;
  [...R].sort((a,b)=>on(a)-on(b)).forEach(r=>{const cx=X(r.i).toFixed(1),cy=Y(r.v).toFixed(1),hi=RC.sel===r.i;
    g+=`<g class="pt ${on(r)?"":"off"}" data-pick="${r.i}" data-tip="#${r.d[0]} ${esc(r.d[5])} (${r.pos}, ${ABBR[r.d[3]]}) · ${fmt(r.v)} vs ${fmt(r.exp)} around him"><circle cx="${cx}" cy="${cy}" r="9" fill="transparent"/><circle class="dt m-${r.pos} ${hi?"sel":""}" cx="${cx}" cy="${cy}" r="${hi?6:4}"/></g>`});
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Current KTC value of every startup pick by draft position, with the typical value around each pick">${g}</svg>`;
}
function pickDetail(R){
  if(RC.sel===null)return "";
  const r=R[RC.sel],lo=Math.max(0,r.i-3),hi=Math.min(R.length-1,r.i+3);
  return `<div class="pdet"><div class="pdh"><div><div class="rcv">Pick ${r.d[1]}.${String(r.d[2]).padStart(2,"0")} · #${r.d[0]} · ${TN(r.d[3])}</div>
    <div class="pdn">${pchip(r.d[4])} ${esc(r.d[5])}</div></div>
    <div class="pdv"><b class="${r.diff>0?"W":r.diff<0?"L":""}">${sgn(r.diff)}</b><span>vs players taken around him</span></div></div>
    <p class="note" style="padding:0 12px">Worth ${r.u?"under 350 (unranked on KTC)":fmt(r.v)} today. The 12 players taken within 6 picks of him are worth ${fmt(r.exp)} at the median. Ranked by today's values he'd go <b>#${r.vr}</b> in this draft (taken #${r.d[0]}).</p>
    <div class="tbl" style="border:0;border-top:1px solid var(--line);border-radius:0"><table><thead><tr><th>#</th><th>Player</th><th>By</th><th class="n">Value now</th></tr></thead><tbody>
    ${R.slice(lo,hi+1).map(x=>`<tr class="${x.i===r.i?"me":""}" data-pick="${x.i}" style="cursor:pointer"><td class="rk">${x.d[0]}</td><td>${pchip(x.d[4])} ${esc(x.d[5])}</td><td>${ABBR[x.d[3]]}</td><td class="n">${x.u?"&lt;350":fmt(x.v)}</td></tr>`).join("")}
    </tbody></table></div></div>`;
}
function renderDraftRC(){
  const R=draftRows();
  if(RC.sel===null)RC.sel=(R.filter(r=>r.d[3]===M.me).sort((a,b)=>b.diff-a.diff)[0]||R[0]).i;
  const byT=RIDS.map(t=>{const p=R.filter(r=>r.d[3]===t);return{t,n:p.length,v:p.reduce((s,r)=>s+r.v,0),exp:p.reduce((s,r)=>s+r.exp,0),
    diff:p.reduce((s,r)=>s+r.diff,0),best:[...p].sort((a,b)=>b.diff-a.diff)[0],worst:[...p].sort((a,b)=>a.diff-b.diff)[0]}}).sort((a,b)=>b.diff-a.diff);
  const G=["A","A","B","B","B","C","C","D","D","D","F","F"];
  const sorted=[...R].filter(r=>!RC.team||r.d[3]===RC.team).sort((a,b)=>b.diff-a.diff);
  const row=r=>`<tr class="${r.d[3]===M.me?"me":""}" data-pick="${r.i}" style="cursor:pointer"><td class="rk">${r.d[1]}.${String(r.d[2]).padStart(2,"0")}</td><td>${pchip(r.d[4])} ${esc(r.d[5])}</td><td>${ABBR[r.d[3]]}</td><td class="n">${r.u?"&lt;350":fmt(r.v)}</td><td class="n">${fmt(r.exp)}</td><td class="n ${r.diff>0?"W":"L"}">${sgn(r.diff)}</td><td class="n">#${r.vr}</td></tr>`;
  const head=`<thead><tr><th>Pick</th><th>Player</th><th>By</th><th class="n">Now</th><th class="n">Around him</th><th class="n">+/−</th><th class="n">Goes today</th></tr></thead>`;
  return `
  <div><h2>Startup draft report card</h2><p class="note">Each pick is judged against the players taken around it: its current KTC value minus the median value of the 12 players drafted within 6 picks of it. That way an early pick isn't credited just for being early, and a late pick that turned into a starter stands out. "Goes today" is where the player would be taken if this draft were redone on today's values. Tap a dot or a row to see the picks around it.</p></div>
  <div class="ctrls"><select id="rcteam" aria-label="Highlight team">${[`<option value="0">All teams</option>`,...RIDS.map(r=>`<option value="${r}" ${r===RC.team?"selected":""}>${TN(r)}</option>`)].join("")}</select>
    <div class="legend"><span><i class="lg m-QB"></i>QB</span><span><i class="lg m-RB"></i>RB</span><span><i class="lg m-WR"></i>WR</span><span><i class="lg m-TE"></i>TE</span><span><i class="lgl"></i>Typical value around the pick</span></div></div>
  <div class="chartbox">${draftChart(R)}</div>
  ${pickDetail(R)}
  <div><h3>Team draft grades</h3></div>
  <div class="tbl"><table><thead><tr><th></th><th>Team</th><th class="n">Class value</th><th class="n">Expected</th><th class="n">+/−</th><th>Best pick</th><th>Worst pick</th></tr></thead><tbody>
  ${byT.map((x,i)=>`<tr class="${x.t===M.me?"me":""}"><td>${badge(G[i])}</td><td>${TN(x.t)}</td><td class="n">${fmt(x.v)}</td><td class="n">${fmt(x.exp)}</td><td class="n ${x.diff>0?"W":"L"}">${sgn(x.diff)}</td><td data-pick="${x.best.i}" style="cursor:pointer">${esc(x.best.d[5])} <span class="ap">${sgn(x.best.diff)}</span></td><td data-pick="${x.worst.i}" style="cursor:pointer">${esc(x.worst.d[5])} <span class="ap">${sgn(x.worst.diff)}</span></td></tr>`).join("")}
  </tbody></table></div>
  <p class="note">Grades are on a curve: the top two classes get an A and the bottom two an F. Rounds 1–${D[D.length-1][1]} only; ${esc(M.draft.note||"")}</p>
  <div class="two">
    <div><h3>${RC.team?"This team's best picks":"Biggest steals"}</h3><div class="tbl"><table>${head}<tbody>${sorted.slice(0,10).map(row).join("")}</tbody></table></div></div>
    <div><h3>${RC.team?"This team's worst picks":"Biggest reaches"}</h3><div class="tbl"><table>${head}<tbody>${sorted.slice(-10).reverse().map(row).join("")}</tbody></table></div></div>
  </div>
  <p class="note">KTC values as of ${esc(GR.ktcAsOf)}; players not ranked by KTC count as 300. Values measure dynasty worth today, not points scored.</p>`;
}
function renderRC(){
  $("#grades").innerHTML=`<div class="seg" role="group" aria-label="Report card"><button data-rcv="trades" aria-pressed="${RC.view==="trades"}">Trades</button><button data-rcv="draft" aria-pressed="${RC.view==="draft"}">Startup draft</button></div>${RC.view==="trades"?renderTradesRC():renderDraftRC()}`;
}
$("#grades").addEventListener("click",e=>{const v=e.target.closest("[data-rcv]");if(v){RC.view=v.dataset.rcv;renderRC();return}
  const p=e.target.closest("[data-pick]");if(p){RC.sel=+p.dataset.pick;const y=scrollY;renderRC();scrollTo(0,y);const pd=document.querySelector(".pdet");if(pd&&e.target.closest("table"))pd.scrollIntoView({behavior:"smooth",block:"nearest"})}});
$("#grades").addEventListener("change",e=>{if(e.target.id==="rcteam"){RC.team=+e.target.value;if(RC.view==="draft"&&RC.team){const b=draftRows().filter(r=>r.d[3]===RC.team).sort((a,b)=>b.diff-a.diff)[0];if(b)RC.sel=b.i}renderRC()}});
const tip=document.createElement("div");tip.className="tip";tip.hidden=true;document.body.appendChild(tip);
document.addEventListener("pointerover",e=>{const t=e.target.closest("[data-tip]");if(!t){tip.hidden=true;return}tip.textContent=t.dataset.tip;tip.hidden=false});
document.addEventListener("pointermove",e=>{if(!tip.hidden){tip.style.left=Math.min(e.clientX+12,innerWidth-250)+"px";tip.style.top=(e.clientY+14)+"px"}});

// ---------- tabs ----------
$("#foot").innerHTML=`Data from Sleeper (league ${esc(M.leagueId)}) and KeepTradeCut superflex values (${esc(GR.ktcAsOf||"–")}). Updated nightly at 11:59 PM CT; last pull ${esc(M.stamp)}. Only final weeks count toward records.`;
renderTrophy();renderRecords();renderH2H();renderMgrs();renderMoves();renderDraft();renderRC();
const tabs=[...document.querySelectorAll("nav button")];
function show(id){tabs.forEach(b=>b.setAttribute("aria-selected",b.dataset.tab===id));
  tabs.forEach(b=>$("#"+b.dataset.tab).hidden=b.dataset.tab!==id);try{localStorage.setItem("hof-tab",id)}catch(e){}}
tabs.forEach(b=>b.addEventListener("click",()=>show(b.dataset.tab)));
try{const h=location.hash.slice(1),t=h&&$("#"+h)?h:localStorage.getItem("hof-tab");if(t&&tabs.some(b=>b.dataset.tab===t))show(t)}catch(e){}
}
