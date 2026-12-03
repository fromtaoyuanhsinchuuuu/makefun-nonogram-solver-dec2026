import {mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

// Each DP state (p,j) is the boundary before cell p and block j.
// An edge either skips a blank or consumes a block and its required separator.
function solve(w,h,clues,budget,seed,mode) {
  const N=w*h,L=w+h;
  const rows=new Uint16Array(N), cols=new Uint16Array(N);
  for(let p=0;p<N;p++){rows[p]=(p/w)|0;cols[p]=h+p%w;}
  const lines=clues.map((c,l)=>{
    const n=l<h?w:h, m=c.length, s=m+1;
    const cells=Uint16Array.from({length:n},(_,i)=>l<h?l*w+i:i*w+l-h);
    const peer=Uint16Array.from(cells,p=>l<h?cols[p]:rows[p]);
    const end=new Int16Array(n*s).fill(-1);
    for(let p=0;p<n;p++)for(let j=0;j<m;j++)if(p+c[j]<=n)end[p*s+j]=p+c[j];
    return {n,m,s,cells,peer,end, cache:new Map()};
  });
  const B=new Float64Array(5200),F=new Float64Array(5200), cnt=new Float64Array(80);
  const diff=new Int16Array(81), blanks=new Uint8Array(81), valid=new Int16Array(5200);
  const g0=new Int8Array(N).fill(-1), all=lines.map((_,i)=>i);
  const abort=Symbol(); let work=0;
  function scan(l,g,q,inq,prob,weight){
    const {n,m,s,cells,peer,end,cache}=lines[l];
    let key='';
    for(let p=0;p<n;p+=16){
      let b=0;
      for(let i=p;i<Math.min(p+16,n);i++)b=(b<<2)|(g[cells[i]]+1);
      key+=String.fromCharCode(b&65535,b>>>16);
    }
    let result=cache.get(key);
    work+=n/2;
    if(work>budget)throw abort;
    if(result===undefined){
      work+=(n+1)*s;
      const lim=(n+1)*s;
      blanks[0]=0;
      for(let p=0;p<n;p++)blanks[p+1]=blanks[p]+(g[cells[p]]===0);
      B.fill(0,n*s,lim);B[n*s+m]=1;
      for(let p=n-1;p>=0;p--){
        const k=p*s, skip=g[cells[p]]!==1;
        for(let j=0;j<s;j++){
          const a=k+j,e=end[a];
          const t=e>=0&&blanks[e]===blanks[p]&&(e===n||g[cells[e]]!==1)? (e+(e<n))*s+j+1:-1;
          valid[a]=t;
          B[a]=(skip?B[a+s]:0)+(t>=0?B[t]:0);
        }
      }
      if(!B[0]){cache.set(key,null);return false;}
      F.fill(0,0,lim);F[0]=1;cnt.fill(0,0,n);diff.fill(0,0,n+1);
      for(let p=0;p<n;p++){
        const k=p*s,skip=g[cells[p]]!==1;
        for(let j=0;j<s;j++){
          const a=k+j,f=F[a];if(!f)continue;
          if(skip&&B[a+s]){F[a+s]+=f;cnt[p]+=f*B[a+s];}
          const t=valid[a];
          if(t>=0&&B[t]){
            F[t]+=f;
            const e=end[a];
            diff[p]++;diff[e]--;
            if(e<n)cnt[e]+=f*B[t];
          }
        }
      }
      result=new Uint8Array(n+1);
      result[n]=Math.min(255,1+Math.floor(Math.log2(B[0])*4));
      for(let p=0,d=0;p<n;p++){
        d+=diff[p];
        result[p]=!cnt[p]?255:!d?0:Math.max(1,Math.min(254,Math.round(255*(1-cnt[p]/B[0]))));
      }
      if(cache.size>=600)cache.clear();
      cache.set(key,result);
    }
    if(result===null)return false;
    weight[l]=result[n];
    for(let p=0;p<n;p++){
      const i=cells[p],v=result[p];
      prob[l<h?i:N+i]=v;
      if(g[i]===-1&&(v===0||v===255)){
        g[i]=v===255?1:0;const k=peer[p];
        if(!inq[k]){inq[k]=1;q.push(k);}
      }
    }
    return true;
  }
  function prop(g,dirty,probs,weights){
    const q=dirty.slice(),seen=new Uint8Array(L);
    for(const l of q)seen[l]=1;
    for(let i=0;i<q.length;i++){
      const l=q[i];seen[l]=0;
      if(!scan(l,g,q,seen,probs,weights))return false;
    }
    return true;
  }
  function branch(g,probs,weights,p,v){
    const b=g.slice(),q=probs.slice(),t=weights.slice();b[p]=v;
    return prop(b,[rows[p],cols[p]],q,t)?[b,q,t]:null;
  }
  function dfs(g,probs,weights,depth){
    for(;;){
      const limit=mode===0?1:depth<3?55:depth<12?24:depth<30?10:4;
      const picks=[];
      for(let p=0;p<N;p++)if(g[p]===-1){
        const a=probs[p]/255,b=probs[N+p]/255;
        const one=a*b,zero=(1-a)*(1-b);
        const confidence=Math.max(one,zero)/(one+zero+0.000001);
        const wiggle=((Math.imul(p+seed+1,0x9e3779b9)>>>17)&1023)/1024;
        const cost=weights[rows[p]]+weights[cols[p]];
        const rank=mode===0?(Math.max(one,zero)+.15)/(one+zero+.03):
          (1-Math.abs(a+b-1)) + .65*Math.abs(a-b) - .0040*cost + .17*wiggle;
        if(picks.length<limit||rank>picks[limit-1][0]){
          let i=picks.length;while(i>0&&rank>picks[i-1][0])i--;
          picks.splice(i,0,[rank,p,one>=zero?1:0]);if(picks.length>limit)picks.pop();
        }
      }
      if(!picks.length)return g;
      let best=null,bestScore=-1,forced=false;
      for(const [,p,v] of picks){
        const a=branch(g,probs,weights,p,v);
        if(mode===0) {
          const first=a&&dfs(...a,depth+1);if(first)return first;
          const b=branch(g,probs,weights,p,1-v);return b&&dfs(...b,depth+1);
        }
        const b=branch(g,probs,weights,p,1-v);
        if(!a&&!b)return null;
        if(!a||!b){[g,probs,weights]=a||b;forced=true;break;}
        let da=0,db=0;const common=[];
        for(let i=0;i<N;i++)if(g[i]===-1){
          da+=a[0][i]!==-1;db+=b[0][i]!==-1;
          if(a[0][i]!==-1&&a[0][i]===b[0][i])common.push(i);
        }
        if(common.length){
          const dirty=new Set();
          for(const i of common){g[i]=a[0][i];dirty.add(rows[i]);dirty.add(cols[i]);}
          if(!prop(g,[...dirty],probs,weights))return null;
          forced=true;break;
        }
        const value=Math.min(da,db)*2+Math.max(da,db);
        if(value>bestScore){bestScore=value;best=da>=db?[a,b]:[b,a];}
      }
      if(forced)continue;
      return dfs(...best[0],depth+1)||dfs(...best[1],depth+1);
    }
  }
  const probs=new Uint8Array(2*N),weights=new Uint8Array(L);
  try{return prop(g0,all,probs,weights)?dfs(g0,probs,weights,0):null;}
  catch(e){if(e!==abort)throw e;return null;}
}

function solveOriginal(w,h,clues) {
  const lines=clues.map((c,l)=>{
    const n=l<h?w:h, m=c.length, stride=m+1, cells=Array.from({length:n},(_,p)=>l<h?l*w+p:p*w+l-h);
    return {c,n,m,stride,cells, F:new Float64Array((n+2)*stride), B:new Float64Array((n+2)*stride), diff:new Int16Array(n+1), chance:new Float32Array(n)};
  });
  const cross=(l,i)=>l<h?h+i:i;
  let work=0;
  const limit=24_000_000;
  const cap=Symbol();
  function scan(l,g,q,inQ) {
    const {c,n,m,stride:s,cells,F,B,diff,chance}=lines[l];
    if((work+=(n+1)*s)>limit)throw cap;
    F.fill(0);B.fill(0);diff.fill(0);
    const empty=new Int16Array(n+1);
    for(let i=0;i<n;i++)empty[i+1]=empty[i]+(g[cells[i]]===0);
    const block=(p,j)=>{
      if(j===m)return -1;
      const e=p+c[j];
      return e<=n&&empty[e]===empty[p]&&(e===n||g[cells[e]]!==1)?e+(e<n):-1;
    };
    B[n*s+m]=1;
    for(let p=n-1;p>=0;p--)for(let j=m;j>=0;j--){
      const end=block(p,j);
      B[p*s+j]=(g[cells[p]]!==1? B[(p+1)*s+j]:0)+(end>=0?B[end*s+j+1]:0);
    }
    const total=B[0];
    if(!total)return false;
    F[0]=1;
    const allow0=new Uint8Array(n);
    const count0=new Float64Array(n);
    for(let p=0;p<n;p++)for(let j=0;j<=m;j++){
      const f=F[p*s+j]; if(!f)continue;
      if(g[cells[p]]!==1&&B[(p+1)*s+j]){
        F[(p+1)*s+j]+=f;allow0[p]=1;count0[p]+=f*B[(p+1)*s+j];
      }
      const end=block(p,j);
      if(end>=0&&B[end*s+j+1]){
        F[end*s+j+1]+=f;diff[p]++;diff[p+c[j]]--;
        if(p+c[j]<n){allow0[p+c[j]]=1;count0[p+c[j]]+=f*B[end*s+j+1];}
      }
    }
    for(let p=0,filled=0;p<n;p++){
      filled+=diff[p];chance[p]=count0[p]/total;
      if(g[cells[p]]!==-1)continue;
      if(!allow0[p]||!filled){
        g[cells[p]]=filled?1:0;
        const k=cross(l,p);if(!inQ[k]){inQ[k]=1;q.push(k);}
      }
    }
    return true;
  }
  function dfs(g,changed){
    const q=changed.slice();const inQ=new Uint8Array(w+h);
    for(const l of q)inQ[l]=1;
    for(let i=0;i<q.length;i++){const l=q[i];inQ[l]=0;if(!scan(l,g,q,inQ))return null;}
    let best=-1,rank=-1,v=0;
    for(let p=0;p<g.length;p++)if(g[p]===-1){
      const x=p%w,y=(p/w)|0,a=lines[y].chance[x],b=lines[h+x].chance[y];
      const z=a*b,o=(1-a)*(1-b),s=(Math.max(z,o)+.15)/(z+o+.03);
      if(s>rank){rank=s;best=p;v=o>z?1:0;}
    }
    if(best<0)return g;
    const next=[(best/w)|0,h+best%w];
    const copy=g.slice();copy[best]=v;
    const result=dfs(copy,next);
    if(result)return result;
    g[best]=1-v;return dfs(g,next);
  }
  try{return dfs(new Int8Array(w*h).fill(-1),lines.map((_,i)=>i));}
  catch(e){if(e!==cap)throw e;return null;}
}

const input=process.env.MAKEFUN_INPUT_DIR??'/input',output=process.env.MAKEFUN_OUTPUT_DIR??'/output';
for(const id of readdirSync(input).sort()){
  const lines=readFileSync(join(input,id,'puzzle.txt'),'utf8').trim().split(/\r?\n/);
  const [w,h]=lines.shift().trim().split(/\s+/).map(Number);
  const clues=lines.map(l=>l.trim().split(/\s+/).map(Number).filter(Boolean));
  const big=Math.max(h,w)>55,med=Math.max(h,w)>35;
  const board=solve(w,h,clues,med?10_000_000:3_000_000,0,0)
   ||solve(w,h,clues,95_000_000,77,1)
   ||solve(w,h,clues,big?50_000_000:85_000_000,1597,1)
   ||solveOriginal(w,h,clues);
  const out=Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>board?.[y*w+x]===1?'#':'.').join('')).join('\n')+'\n';
  mkdirSync(join(output,id),{recursive:true});writeFileSync(join(output,id,'solution.txt'),out);
}
