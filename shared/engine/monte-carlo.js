/* ===================== MONTE CARLO =====================
   Seeded, correlated (through the portfolio volatility built from the asset-class correlation
   matrix in plan.js), annual lognormal paths. mcPaths() is pure: it reads only its job, so it runs
   the same on the page or inside a Web Worker. Ported from the CIO Workstation engine. */
function rng(seed){let t=seed>>>0;return()=>{t+=0x6D2B79F5;let x=Math.imul(t^t>>>15,1|t);x^=x+Math.imul(x^x>>>7,61|x);return((x^x>>>14)>>>0)/4294967296;};}
function normal(r){let u=0,v=0;while(!u)u=r();while(!v)v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
/* Pure: no page state, no DOM. onProgress(fraction) is called every `every` paths. */
function mcPaths(job, onProgress){
  /* drag[t]: the share of the balance lost that year to tax on the portfolio's own income (optional) */
  const {tot, er, vol, draws, paths, seed}=job, drag=job.drag||[], N=draws.length, every=job.every||250,
        r=rng(seed), drift=er-.5*vol*vol;
  const cols=Array.from({length:N+1},()=>new Float64Array(paths)), end=new Float64Array(paths);
  for(let i=0;i<paths;i++){
    let v=tot; cols[0][i]=v;
    for(let t=0;t<N;t++){
      v = Math.max(0, v*(1-(drag[t]||0))*Math.exp(drift+vol*normal(r)) - draws[t]);
      cols[t+1][i]=v;
    }
    end[i]=v;
    if(onProgress && (i+1)%every===0 && i+1<paths) onProgress((i+1)/paths);
  }
  /* Typed arrays sort numerically. Each column is sorted once, not once per percentile. */
  for(const c of cols) c.sort();
  end.sort();
  const q=(s,p)=>s[Math.min(s.length-1,Math.floor(p*(s.length-1)))];
  let ten=0, above=0, dead=0;
  for(let i=0;i<paths;i++){ const x=end[i]; if(x>=1e7) ten++; if(x>=tot) above++; if(x<=0) dead++; }
  return {
    band:Array.from(cols, col=>({p5:q(col,.05),p10:q(col,.10),p25:q(col,.25),p45:q(col,.45),med:q(col,.50),p55:q(col,.55),p75:q(col,.75),p90:q(col,.90),p95:q(col,.95)})),
    med:q(end,.50), p10:q(end,.10), p90:q(end,.90),
    ten:ten/paths, above:above/paths, dead:dead/paths};
}

/* Run on the page (the job is small: 2,000 paths x 60 years is about 120k steps). */
function runMC(opts){
  const J=mcJob(opts);
  return Object.assign({job:J, years:J.draws.length}, mcPaths(J));
}
/* Worker wrapper: same function, off the main thread. Falls back to the page. */
function mcAsync(job, onProgress){
  return new Promise((resolve, reject)=>{
    try{
      if(typeof Worker==="undefined" || typeof Blob==="undefined" || !URL.createObjectURL) return resolve(mcPaths(job, onProgress));
      const src=[rng, normal, mcPaths].map(f=>f.toString()).join("\n")+
        "\nself.onmessage=function(e){try{var r=mcPaths(e.data,function(p){self.postMessage({p:p});});self.postMessage({r:r});}catch(x){self.postMessage({err:String(x)});}};";
      const w=new Worker(URL.createObjectURL(new Blob([src],{type:"text/javascript"})));
      w.onmessage=e=>{ if(e.data.p!=null){ if(onProgress) onProgress(e.data.p); return; } w.terminate(); e.data.err?reject(new Error(e.data.err)):resolve(e.data.r); };
      w.onerror=()=>{ w.terminate(); resolve(mcPaths(job, onProgress)); };
      w.postMessage(job);
    }catch(e){ resolve(mcPaths(job, onProgress)); }
  });
}
/* Highest spending (today's dollars) that keeps the chance of running out at or below `fail`. */
function safeSpend(fail, over, paths){
  let lo=0, hi=Math.max(50000, (over&&over.spend)||S.spend)*3;
  for(let i=0;i<16;i++){
    const mid=(lo+hi)/2;
    const r=mcPaths(mcJob({over:Object.assign({}, over||{}, {spend:mid}), paths:paths||600}));
    if(r.dead<=fail) lo=mid; else hi=mid;
  }
  return Math.round(lo/1000)*1000;
}
