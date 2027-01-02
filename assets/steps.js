(()=>{
const root=document.getElementById('loessscape-six'),get=id=>root.querySelector('#lo-'+id);
const stage=root.querySelector('.lo-stage'),svg=get('film'),art=get('frame-art'),clips=get('clips'),back=get('back');
const buttons=Array.from(root.querySelectorAll('.lo-steps button')),head=get('heading');
const ns='http://www.w3.org/2000/svg',xl='http://www.w3.org/1999/xlink';
const PI=Math.PI,sin=Math.sin,cos=Math.cos,abs=Math.abs,round=x=>Math.round(x*100)/100;
const mix=(a,b,p)=>a+(b-a)*p,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ramp=(x,a,b)=>clamp((x-a)/(b-a)),smooth=t=>t*t*(3-2*t),E=(x,a,b)=>smooth(ramp(x,a,b)),out=(x,a,b)=>1-(1-ramp(x,a,b))**3;
const blue='#21658e',gold='#b65d13',ink='#203541',sub='#49616c',sea='#317e79',violet='#674dcc',white='#ffffff',slate='#345b74';
const trans=(x,y,sx=1,sy=sx)=>'translate('+round(x)+' '+round(y)+') scale('+(+sx.toFixed(5))+' '+(+sy.toFixed(5))+')';
let unit=1,small=false,canvasH=332,extra=0,screenW=720;
let groups=[art],cutCounter=0,cap=[];
const put=(el,k,v)=>{const s=typeof v==='number'?String(round(v)):v;if(el.getAttribute(k)!==s)el.setAttribute(k,s)};
function node(kind,attrs,txt){
  const par=groups[groups.length-1],at=par.loN++;
  let el=par.children[at];
  if(!el||el.localName!==kind){
    const fresh=document.createElementNS(ns,kind);
    if(el)par.replaceChild(fresh,el);else par.appendChild(fresh);
    el=fresh;
  }
  const before=el.remember||{};
  for(const name in before)if(!(name in attrs))el.removeAttribute(name);
  for(const k in attrs){
    if(k==='ref'){if(before.ref!==attrs.ref)el.setAttributeNS(xl,'xlink:href','#lo-'+attrs.ref)}
    else if(before[k]!==attrs[k])put(el,k,attrs[k]);
  }
  if(txt!==undefined&&el.textContent!==txt)el.textContent=txt;
  el.remember=attrs;return el;
}
function begin(attrs){const el=node('g',attrs);el.loN=0;groups.push(el)}
function trim(el){while(el.children.length>el.loN)el.lastElementChild.remove()}
function end(){trim(groups.pop())}
function alpha(v,fn){if(v<=.001)return;begin({opacity:clamp(v)});fn();end()}
function clip(x,y,w,h){
  let i=cutCounter++,r=cap[i];if(!r){let cp=document.createElementNS(ns,'clipPath');cp.id='lo-ch'+i;r=document.createElementNS(ns,'rect');cp.appendChild(r);clips.appendChild(cp);cap[i]=r}
  put(r,'x',x);put(r,'y',y);put(r,'width',Math.max(0,w));put(r,'height',Math.max(0,h));
  begin({'clip-path':'url(#lo-ch'+i+')'});
}
const line=(x,y,a,b,c,w=1.6,o=1)=>node('line',{x1:x,y1:y,x2:a,y2:b,stroke:c,'stroke-width':w,'stroke-linecap':'round',opacity:o});
const dot=(x,y,r,c,op=1,stroke='none',sw=0)=>node('circle',{cx:x,cy:y,r:Math.max(r,0),fill:c,opacity:op,stroke,'stroke-width':sw});
const rect=(x,y,w,h,fill,stroke='none',sw=0,rad=0,o=1)=>node('rect',{x,y,width:Math.max(0,w),height:Math.max(0,h),fill,stroke,'stroke-width':sw,rx:rad,opacity:o});
const path=(d,c,w=1.5,o=1,attrs={})=>node('path',{d,stroke:c,'stroke-width':w,'stroke-linecap':'round','stroke-linejoin':'round',fill:'none',opacity:o,...attrs});
const use=(ref,transform='',attrs={})=>node('use',{ref,transform,...attrs});
function label(x,y,str,size=15,c=ink,weight=550,anchor='middle',attrs={}){
  const fs=Math.max(size,unit);
  return node('text',{x,y,'font-family':'-apple-system,BlinkMacSystemFont,Arial,sans-serif','font-weight':weight,'font-size':fs,'text-anchor':anchor,fill:c,...attrs},str);
}
function crop(n,a,b,w,h,x,y,u,v){
  clip(x,y,u,v);use('src'+n,trans(x-a*u/w,y-b*v/h,u/w,v/h));end();
}
const geom={a:[280,270],b:[120,166],al:[237,228],bp:[213,294],bt:[213,294]};
function shape(name,x,y,w,h){
  const [u,v]=geom[name];return trans(x-w/2,y-h/2,w/u,h/v);
}
function land(name,x,y,w,h,op=1){use(name,shape(name,x,y,w,h),{opacity:op})}
function outline(name,x,y,w,h,col,prog,op=.9,sw=1.5){
  const [u,v]=geom[name],total={a:1215,b:536,al:1040,bp:975,bt:975}[name],len=round(clamp(prog)*total);
  use('o'+name,shape(name,x,y,w,h),{fill:'none',stroke:col,'stroke-width':sw*u/w,'stroke-linejoin':'round',opacity:op,'stroke-dasharray':len+' 4000'});
}
function grid(name,x,y,w,h,n,p,colour='#ffffff',op=.9){
  if(p<=0)return;
  const [u,v]=geom[name],rows=Math.max(1,Math.round(h/w*n)),dx=u/n,dy=v/rows;
  begin({transform:shape(name,x,y,w,h),'clip-path':'url(#lo-m'+name+')',opacity:op});
  let d='';
  for(let i=1;i<Math.max(n,rows);i++){
    const f=E(p,i*.024,.67+i*.024);
    if(i<n)d+='M'+round(i*dx)+' 0V'+round(f*v);
    if(i<rows)d+='M0 '+round(i*dy)+'H'+round(u*E(p,.09+i*.024,.75+i*.024));
  }
  path(d,colour,1.25*u/w);end();
}
function pulse(x,y,r,p,color=blue){
  const q=clamp(p);
  dot(x,y,r*(1+.7*q),'none',.95*(1-q),color,2.2);
  dot(x,y,r,'none',1,white,3.4);dot(x,y,r,'none',1,color,1.9);
}
function aHead(x,y,dx,dy,c,s=6){
  const z=Math.atan2(dy,dx);
  path('M'+round(x-s*cos(z-.57))+' '+round(y-s*sin(z-.57))+'L'+round(x)+' '+round(y)+'L'+round(x-s*cos(z+.57))+' '+round(y-s*sin(z+.57)),c,2.5);
}
function trail(x,y,xe,ye,bow,c,k,dotPhase){
  if(k<.02)return;
  let q=clamp(k),px=t=>mix(x,xe,t),py=t=>mix(y,ye,t)+bow*4*t*(1-t);
  path('M'+x+' '+y+'Q'+round(mix(x,xe,q/2))+' '+round(y+q*((ye-y)/2+2*bow))+' '+round(px(q))+' '+round(py(q)),c,2.2,.8);
  aHead(px(q),py(q),xe-x,ye-y+4*bow*(1-2*q),c,8);
  let z=(dotPhase%1)*q;dot(px(z),py(z),3.4,c);
}
function names(x,y,name,col){label(x,y,name,18,col,650)}
function drawOne(t){
  const a=E(t,1,1.25),b=E(t,.96,1.25),intro=out(t,0,.40);
  const ax=mix(203,156,a),ay=mix(150,151,a),w=mix(277*(.94+.06*intro),260,a),h=w*270/280;
  land('a',ax,ay,w,h,.69+.31*intro);
  outline('a',ax,ay,w,h,blue,E(t,0,.57),.92*(1-E(t,.65,1)),1.9);
  alpha(1-b,()=>{
    const bx=544+120*b,by=150,bw=119*(.91+.09*out(t,.08,.5)),bh=bw*166/120;
    land('b',bx,by,bw,bh,.52+.48*E(t,.05,.42));outline('b',bx,by,bw,bh,gold,E(t,.08,.61),1-E(t,.69,1),2.2);
    names(bx,305,'Region B',gold);
  });
  alpha(1-b,()=>names(ax,305,'Region A',blue));
  alpha(E(t,.22,.39)*(1-E(t,.91,1.09)),()=>{
    trail(365,142,458,142,-12,blue,E(t,.23,.54),t*2.65);
    trail(458,166,365,166,12,gold,E(t,.45,.76),t*2.65+.42);
  });
}
function sampleRow(j,t,x,y){
  const levels=[[500,37,125,648,37,125,'0.475 m','1024 × 1024'],[533,194,61,681,194,61,'0.95 m','512 × 512'],[548,287,29,696,287,29,'1.9 m','256 × 256']];
  const [ix,iy,iw,lx,ly,lw,res,dim]=levels[j];
  const p=out(t,1.32+j*.117,1.57+j*.117),cx=mix(x,390,p),cy=mix(y,78+j*97,p);
  const s=12+67*p;
  alpha(p,()=>{
    crop(2,ix,iy,iw,iw,cx-s/2,cy-s/2,s,s);
    const tx=cx+105*p;crop(2,lx,ly,lw,lw,tx-s/2,cy-s/2,s,s);
    rect(cx-s/2,cy-s/2,s,s,'none',ink,.8,0,.36);
    rect(tx-s/2,cy-s/2,s,s,'none',ink,.8,0,.36);
    alpha(E(p,.48,1),()=>{label(618,75+j*97,res,17,ink,630);label(618,78+j*97+Math.max(unit+5,20),dim,14,sub,440)});
  });
}
function drawTwo(t){
  const arrive=E(t,1.04,1.32),depart=E(t,1.97,2.22),ax=mix(156,126,depart),w=mix(260,208,depart),h=w*270/280,ay=mix(151,154,depart);
  let right=ax-w/2+arrive*w;
  if(t>=1.25&&arrive<1)land('a',ax,ay,w,h);
  clip(ax-w/2-1,ay-h/2-2,arrive*w+1,h+4);
  land('al',ax,ay,w,h);end();
  if(arrive>0&&arrive<1){
    begin({transform:shape('al',ax,ay,w,h),'clip-path':'url(#lo-mal)'});
    rect(237*arrive-29,0,29,228,'url(#lo-sheen)');line(237*arrive-1.5,0,237*arrive-1.5,228,white,2.3);end();
  }
  const mesh=E(t,1.26,1.54),hide=1-E(t,1.95,2.08);
  grid('al',ax,ay,w,h,11,mesh,white,.94*(1-depart));
  const fx=ax+(6.5/11-.5)*w,fy=ay;
  alpha(E(t,1.32,1.45)*hide,()=>{
    const side=w/11;rect(fx-side/2,fy-h/22,side,h/11,'none',ink,5,1);rect(fx-side/2,fy-h/22,side,h/11,'none',white,2.4,1);
    line(fx,fy+14,fx,282,white,3);line(fx,fy+14,fx,282,ink,1.3);
    label(fx,310,'486.4 m tile',15,ink,560);
    const q=E(t,1.39,1.64);
    path('M'+round(fx+13)+' '+round(fy)+'C306 166 296 78 345 78',white,4,.84,{'stroke-dasharray':round(225*q)+' 450'});
    path('M'+round(fx+13)+' '+round(fy)+'C306 166 296 78 345 78',blue,1.8,1,{'stroke-dasharray':round(225*q)+' 450'});
  });
  alpha(E(t,1.22,1.44)*hide,()=>{
    label(390,27,'Image',15,ink,600);label(495,27,'Label',15,ink,600);
    for(let i=0;i<3;i++)sampleRow(i,t,fx,fy);
  });
}
function network(t){
  let pulseN=E(t,2.18,2.52);
  const seed=t*1.5;
  for(let i=3;i>=0;i--){
    const x=365+(i-1.5)*19,y=153;
    const wave=.5+.5*sin(t*16-i*1.15),a=E(t,2.04+.035*(3-i),2.24+.035*(3-i));
    alpha(a,()=>{
      begin({transform:'translate('+round(x)+' '+round(y+40*(1-a))+') skewY(-18)'});
      rect(-23,-42,46,84,'#f7faf9',slate,1.5,4);
      for(let j=0;j<4;j++)for(let k=0;k<2;k++){
        const value=.5+.5*sin(seed*9-.6*j-i*1.5+k*.43);
        rect(-16+18*k,-32+17*j,13,12,i===3?sea:blue,'none',0,1.5,.12+pulseN*(.2+.53*value+.12*wave));
      }
      end();
    });
  }
}
function drawThree(t){
  const v=E(t,2.08,2.29),zoom=E(t,2.99,3.25),x=591+38*(1-v)-66*zoom,y=153;
  const w=145+39*zoom,h=w*294/213;
  alpha(1-E(t,2.98,3.09),()=>{
    if(t>=2.22)land('al',126,154,208,208*270/280);
    alpha(v,()=>{
      names(126,295,'Train on A',blue);names(x,295,'Map B',gold);
      label(365,295,small?'Model':'Segmentation model',16,ink,600);
      alpha(E(t,2.13,2.29),()=>{
        trail(235,157,299,157,0,blue,E(t,2.12,2.35),t*4);
        if(t>2.46)trail(427,157,504,157,0,gold,E(t,2.46,2.65),t*4);
      });
    });
    network(t);
    for(let k=0;k<3;k++){
      const p=ramp(t,2.16+k*.071,2.43+k*.071),op=sin(PI*p);
      alpha(op,()=>{let xx=mix(196,334,p),yy=137-47*op;
        rect(xx-15,yy-15,30,30,white,white,2);crop(2,500,37,125,125,xx-16,yy-17,27,27);
        rect(xx-7,yy-7,27,27,white,white,2);crop(2,648,37,125,125,xx-6,yy-6,25,25);
      });
    }
  });
  alpha(v*(1-zoom),()=>{
    land('b',x,y,w,h);
    const infer=E(t,2.53,2.93);
    if(infer>0){
      clip(x-w/2-2,y-h/2-3,w+4,(h+6)*infer);
      land('bp',x,y,w,h);grid('bp',x,y,w,h,8,1,white,.86);end();
    }
  });
}
function comparison(t) {
  const arrive=E(t,3.04,3.23),leave=E(t,3.96,4.21),size=mix(60,249,out(t,3.04,3.23));
  const left=64+202*(1-arrive)-205*leave,right=407+107*(1-arrive)+205*leave,top=26+(249-size)*.5;
  const base=3.22,span=.56,s=ramp(t,base,base+span)*24,at=Math.floor(s);
  const tile=(x,k)=>use(k===324?'s4t':'s4w',trans(x,top,size/291));
  function move(v){const row=Math.floor(v/5),col=(row%2===0?v%5:4-v%5);return [col*size/6,row*size/6]}
  alpha(arrive*(1-leave),()=>{
    tile(left,324);tile(right,324);
    const a=move(at),b=move(Math.min(at+1,24)),wx=right+mix(a[0],b[0],s-at),wy=top+mix(a[1],b[1],s-at);
    const flicker=E(t,3.19,3.25)*(1-E(t,3.79,3.83));
    if(t>=base){
      const row=Math.floor(at/5),marg=wy-top;
      if(row>0){
        clip(right,top,size,(row+1)*size/6+.5);tile(right,3);end();
      }
      const l=row%2?wx:right,w=row%2?right+size-wx:wx-right+size/3;
      clip(l,top+row*size/6,w,Math.max(size/3,marg-row*size/6+size/3));tile(right,3);end();
    }
    rect(left,top,size,size,'none',ink,.8,1,.26);
    rect(right,top,size,size,'none',ink,.8,1,.26);
    alpha(flicker,()=>{
      rect(wx,wy,size/3,size/3,white,'none',0,0,.13);
      rect(wx,wy,size/3,size/3,'none',white,4,1);
      rect(wx,wy,size/3,size/3,'none',blue,2,1);
    });
    alpha(E(t,3.15,3.26)*(1-E(t,3.94,4.05)),()=>{
      trail(left+size+12,top+size/2,right-13,top+size/2,0,blue,1,t*1.7);
    });
    const ty=small?311:301;
    alpha(E(t,3.12,3.24)*(1-E(t,3.97,4.11)),()=>{
      label(left+size/2,ty,'Tile by tile',17,ink,630);
      label(right+size/2,ty,'Sliding window',17,ink,630);
    });
    const annotation=E(t,3.17,3.25)*(1-E(t,3.72,3.90));
    alpha(annotation,()=>{
      pulse(left+size*.67,top+size*.66,15,(t*2.6)%1,violet);
      pulse(left+size*.34,top+size*.33,15,(t*2.6+.4)%1,violet);
    });
  });
}
const inspect=get('focus'),divider=get('divider'),mapHits=[get('select-p'),get('select-t')];
const examples=[[124,260],[149,64],[101,148],[87,67]];
const bounds=get('obp').getAttribute('d').match(/[\d.]+/g).map(Number);
const lens={x:251,y:40,side:218,span:44},mapCX=[118,602],mapCY=149,mapHeight=262;
const mapScale=mapHeight/294,mapWidth=213*mapScale;
let focusAt=examples[0].slice(),fraction=.5,inspecting=null;
function insideMap(x,y){
  let inside=false;
  for(let i=0,j=bounds.length-2;i<bounds.length;j=i,i+=2){
    const ax=bounds[i],ay=bounds[i+1],bx=bounds[j],by=bounds[j+1];
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}
function focusPoint(x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y))return false;
  x=clamp(x,0,213);y=clamp(y,0,294);
  if(!insideMap(x,y)){
    let nx=0,ny=0,d=Infinity;
    for(let i=0,j=bounds.length-2;i<bounds.length;j=i,i+=2){
      const ax=bounds[i],ay=bounds[i+1],vx=bounds[j]-ax,vy=bounds[j+1]-ay;
      const a=clamp(((x-ax)*vx+(y-ay)*vy)/(vx*vx+vy*vy||1));
      const xx=ax+a*vx,yy=ay+a*vy,dist=(xx-x)**2+(yy-y)**2;
      if(dist<d){d=dist;nx=xx;ny=yy}
    }
    x=nx;y=ny;
  }
  focusAt=[clamp(x,lens.span/2,213-lens.span/2),clamp(y,lens.span/2,294-lens.span/2)];return true;
}
function fitFocus(){
  function place(el,x,y,w,h){
    el.style.left=x/720*100+'%';el.style.top=(y+extra)/canvasH*100+'%';
    el.style.width=w/720*100+'%';el.style.height=h/canvasH*100+'%';
  }
  mapHits.forEach((el,i)=>place(el,mapCX[i]-mapWidth/2,mapCY-mapHeight/2,mapWidth,mapHeight));
  place(divider,lens.x,lens.y,lens.side,lens.side+21);
}
function assemble(t,x,y,w,h){
  const dw=w/8,dh=h/11;
  const start=E(t,4.11,4.207),seated=E(t,4.41,4.536);
  const guide=1-E(t,4.34,4.48);
  if(guide>0)use('obp',shape('bp',x,y,w,h),{fill:'#dee6e4',stroke:slate,'stroke-width':1.3,'stroke-dasharray':'4 4',opacity:.56*guide});
  if(seated>0)land('bp',x,y,w,h,seated);
  if(seated<1){
    for(let j=0;j<11;j++)for(let i=0;i<8;i++){
      const a=i-3.5,b=j-5,u=x+a*dw,v=y+b*dh;
      const order=(abs(a)*.68+abs(b)+j*.19)/9.28;
      const p=E(t,4.187+.176*order,4.341+.176*order);
      const s=.78+.22*p,g=1-p;
      const tx=u+a*dw*1.05*g,ty=v+b*dh*.088*g;
      begin({transform:trans(tx-s*u,ty-s*v,s)});
      clip(u-dw/2,v-dh/2,dw+.06,dh+.06);
      land('bp',x,y,w,h,.77+start*.23);end();end();
    }
  }
  if(t>4.34&&t<4.57){
    const opacity=E(t,4.34,4.45)*(1-E(t,4.50,4.57));
    grid('bp',x,y,w,h,8,1,white,.72*opacity);
  }
}
function selectFrame(i,progress){
  const col=i?gold:blue,side=lens.span*mapScale;
  const cx=mapCX[i]+(focusAt[0]-106.5)*mapScale,cy=mapCY+(focusAt[1]-147)*mapScale;
  const x=cx-side/2,y=cy-side/2,ax=i?x:x+side;
  const bx=i?lens.x+lens.side:lens.x,by=clamp(cy,68,230);
  const d='M'+round(ax)+' '+round(cy)+' L'+round(bx)+' '+round(by);
  path(d,white,4,.95);path(d,col,1.65);
  rect(x,y,side,side,'none',white,5,1);rect(x,y,side,side,'none',col,2.5,1);
  dot(ax,cy,3.4,col,1,white,1.5);
}
function compareDetail(t){
  const {x,y,side,span}=lens;
  const phase=E(t,4.74,4.834)-E(t,4.834,4.933);
  const p=clamp(fraction-.28*(1-E(t,4.74,4.834))+.26*phase);
  const seam=x+p*side,scale=side/span;
  const m=trans(360-focusAt[0]*scale,mapCY-focusAt[1]*scale,scale);
  const reveal=E(t,4.674,4.758);
  alpha(reveal,()=>{
    selectFrame(0,reveal);selectFrame(1,reveal);
    begin({transform:trans(360*.12*(1-reveal),149*.12*(1-reveal),.88+.12*reveal)});
    rect(x-5,y-4,side+10,side+12,'#243e4f','none',0,4,.1);
    rect(x-4,y-4,side+8,side+8,white,'none',0,3);
    rect(x,y,side,side,'#eaf0ef');
    clip(x,y,p*side,side);use('bp',m);end();
    clip(seam,y,side*(1-p),side);use('bt',m);end();
    path('M'+round(seam)+' '+y+'H'+x+'V'+(y+side)+'H'+round(seam),blue,2.5);
    path('M'+round(seam)+' '+y+'H'+(x+side)+'V'+(y+side)+'H'+round(seam),gold,2.5);
    line(seam,y-2,seam,y+side,ink,5,.6);line(seam,y-2,seam,y+side,white,2.4);
    const r=small?21:16,hy=y+side;
    dot(seam,hy+1.7,r+1,ink,.15);dot(seam,hy,r,white,1,ink,1.8);
    for(const sign of [-1,1]){
      const dir=sign*r;
      path('M'+round(seam+.21*dir)+' '+round(hy-.29*r)+' L'+round(seam+.5*dir)+' '+hy+' L'+round(seam+.21*dir)+' '+round(hy+.29*r),ink,2.4);
    }
    end();
    label(360,small?315:308,'Same location',16,sub,530);
  });
  const pc=Math.round(p*100);
  if(divider.value!==String(pc))divider.value=String(pc);
  put(divider,'aria-valuetext',pc+'% prediction, '+(100-pc)+'% human labels');
}
function restore(t){
  const appear=E(t,4.108,4.207),split=E(t,4.49,4.674),leave=E(t,5,5.19);
  const x=360-(360-mapCX[0])*split+32*leave;
  const y=mapCY+2*leave,h=mapHeight+2*leave,w=h*213/294;
  const ty=small?315:308;
  alpha(appear,()=>{
    alpha(E(t,4.56,4.648)*(1-leave),()=>{
      const bx=360+(mapCX[1]-360)*split+80*leave;
      land('bt',bx,y,w,h);
      alpha(1-E(t,5,5.09),()=>label(bx,ty,'Human labels',18,gold,650));
    });
    if(t<4.57)assemble(t,x,y,w,h);
    else land('bp',x,y,w,h);
    alpha(1-E(t,4.387,4.51),()=>label(360,ty,'Predicted tiles',17,slate,620));
    alpha(E(t,4.51,4.61)*(1-E(t,5,5.09)),()=>label(x,ty,'Prediction',18,blue,650));
    if(t>4.674&&t<5.09)alpha(1-E(t,5,5.09),()=>compareDetail(t));
  });
}
function judge(t){
  const arrive=E(t,5.04,5.23),finish=E(t,5.72,5.93);
  const ys=[87,178,269],refY=[23,114,205],pos=[[206,66],[216,114],[158,268]];
  const labels=['Layout','Patches','Pixels'];
  alpha(arrive,()=>{
    label(small?391:398,30,'Prediction',15,ink,590);
    label(518,30,small?'Label':'Human labels',15,ink,590);
    for(let k=0;k<3;k++){
      const j=2-k,delta=t-(5.105+j*.147),open=E(delta,0,.105),s=out(delta,.025,.195),cy=ys[k],px=pos[k][0],py=pos[k][1];
      const a=round(px+16),q=round(py),c=round(cy);
      alpha(open,()=>{
        pulse(px,py,12,clamp(delta/.23),slate);
        const d='M'+a+' '+q+'C'+(a+55)+' '+q+' 298 '+c+' 349 '+c;
        path(d,white,4,.95,{'stroke-dasharray':round(s*195)+' 245'});
        path(d,slate,1.7,.96,{'stroke-dasharray':round(s*195)+' 245'});
        const xx=mix(px,398,s),yy=mix(py,cy,s),side=13+63*s;
        crop(6,259,refY[k]+1,76,76,xx-side/2,yy-side/2,side,side);
        crop(6,345,refY[k]+1,76,76,xx-side/2+120*s,yy-side/2,side,side);
        rect(xx-side/2,yy-side/2,side,side,'none',ink,.8,0,.30);
        rect(xx-side/2+120*s,yy-side/2,side,side,'none',ink,.8,0,.30);
        alpha(s,()=>label(576,cy+5,labels[k],17,slate,640,'start'));
      });
    }
    label(150,312,'Region B',16,ink,600);
  });
  routing(finish);
}
function routing(p){
  back.style.opacity=p;
  const width=back.clientWidth||screenW,from=width*11/12,n2=width*3/12,n3=width*5/12;
  const paths=back.children;
  if(!paths.length)for(let j=0;j<3;j++){const e=document.createElementNS(ns,'path');e.setAttribute('fill','none');e.setAttribute('stroke','currentColor');e.setAttribute('stroke-width','1.45');back.appendChild(e)}
  const p1='M'+from+' 2 V10 Q'+from+' 16 '+(from-6)+' 16 H'+(n2+5)+' Q'+n2+' 16 '+n2+' 11 V4';
  put(paths[0],'d',p1);put(paths[0],'stroke-dasharray','4 3');
  put(paths[1],'d','M'+n3+' 16 V4');
  put(paths[2],'d',[n2,n3].map(x=>'M'+(x-4)+' 8L'+x+' 3L'+(x+4)+' 8').join(' '));
  buttons[1].classList.toggle('lo-revisit',p>.32);buttons[2].classList.toggle('lo-revisit',p>.32);
}
const titles=[
 'Two complete regions, imaged in the same period',
 'Hand-labelled at three resolution levels, then cut into tiles',
 'Train in one region and apply the model to the other',
 'Overlapping windows reduce the seams marked in purple',
 'Reassemble the predicted tiles to map the whole of Region B',
 'Whole-Map Quality (WMQ) · Pixels, patches and layout'
];
const finalTitle='Errors in the whole map inform labelling and training';
const compareTitle='Compare the prediction with the human labels for Region B';
const descriptions=[
 'The two regions exchange training and test roles.',
 'The same ground at 0.475, 0.95 and 1.9 metres. The tile grid is schematic.',
 'The model is trained on Region A and applied to Region B.',
 'Purple marks seam pairs. An overlapping window scans across the tile boundaries.',
 'The two maps share a selection. The enlarged detail shows the prediction on the left and the human labels on the right.',
 'Three sites link to the pixel, patch and layout comparisons. Errors inform labelling and training.'
];
let stepTime=0,isPlaying=false,lastT=0,vis=true,loaded=false,drag=null,request=0,hold=0,only=-1,later=0,lastIdx=-1,lastTitle='';
const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
const stoppedFrame=[.82,1.89,2.95,3.91,4.948,5.70];
function render(t){
  t=clamp(t,0,6);stepTime=t;
  const idx=Math.min(5,Math.floor(t));
  cutCounter=0;groups=[art];art.loN=0;
  if(t<1.25)drawOne(t);
  if(t>=1&&t<2.22)drawTwo(t);
  if(t>=2&&t<3.25)drawThree(t);
  if(t>=2.99&&t<4.25)comparison(t);
  if(t>=4)restore(t);
  if(t>=5)judge(t);else if(lastIdx===5||lastIdx===-1)routing(0);
  trim(art);
  const title=t>=5.83?finalTitle:idx===4&&t>=4.54?compareTitle:titles[idx];
  inspect.hidden=t<4.758||t>=5;
  if(lastTitle!==title){lastTitle=title;head.textContent=title;svg.setAttribute('aria-label',title+'. '+descriptions[idx])}
  if(lastIdx!==idx){
    buttons.forEach((b,i)=>{if(i===idx)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')});
    lastIdx=idx;
  }
}
function sizing(){
  screenW=svg.getBoundingClientRect().width||690;small=screenW<478;
  unit=clamp(11*720/screenW,12,28);
  canvasH=small?368:332;extra=(canvasH-332)/2;
  put(svg,'viewBox','0 0 720 '+canvasH);
  put(art,'transform','translate(0 '+extra+')');
  fitFocus();
  put(get('brackets'),'d','M29 13H13V29M691 13H707V29M13 '+(canvasH-29)+'V'+(canvasH-13)+'H29M707 '+(canvasH-29)+'V'+(canvasH-13)+'H691');
  if(loaded)render(stepTime);
}
function schedule(){
  if(request||!loaded||!vis||!isPlaying||document.hidden||drag)return;
  request=window.requestAnimationFrame(tick);
}
function tick(stamp){
  request=0;
  if(!isPlaying||!vis||document.hidden||drag){lastT=0;return}
  if(lastT===0)lastT=stamp;
  let dt=stamp-lastT;
  if(dt>=1000/46){
    lastT=stamp;
    dt=Math.min(110,dt);
    const end=only<0||only===5?6:stoppedFrame[only];   // all six steps in turn, or only the chosen one
    if(stepTime<end){hold=0;render(Math.min(end,stepTime+dt/5500))}
    else if((hold+=dt)>=(only===4?6000:3500)){hold=0;fraction=.5;render(first(only))}
  }
  schedule();
}
function first(i){return i<1?0:i===4?4.198:i+.07}
function start(){
  only=Number(root.dataset.step??-1);isPlaying=!reduce.matches;jump(only);
}
window.loessSteps=i=>{if(i===only)return;only=i;isPlaying=!reduce.matches;jump(i)};
function choose(i){
  only=clamp(i,0,5);isPlaying=!reduce.matches;jump(only);
  root.dispatchEvent(new CustomEvent('choosestep',{detail:only+1}));
}
function toggle(){
  isPlaying=!isPlaying;clearTimeout(later);if(stepTime>=6)hold=3500;
  lastT=0;render(stepTime);schedule();
}
function jump(i){
  clearTimeout(later);hold=0;fraction=.5;lastT=0;
  render(isPlaying?first(i):stoppedFrame[Math.max(i,0)]);schedule();
}
buttons.forEach((b,i)=>b.addEventListener('click',()=>choose(i)));
root.addEventListener('keydown',e=>{
  if(e.target===divider||mapHits.includes(e.target)||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();choose(lastIdx+(e.key==='ArrowLeft'?-1:1));
    if(buttons.includes(e.target))buttons[lastIdx].focus();
  }
});
svg.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary)return;
  drag={id:e.pointerId,x:e.clientX,start:stepTime,was:isPlaying,change:false};svg.setPointerCapture(e.pointerId);
});
svg.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  let dx=e.clientX-drag.x;
  if(abs(dx)>4)drag.change=true;
  if(drag.change){isPlaying=false;const x=drag.start+dx/screenW*2;render(only<0?x:clamp(x,only,only===5?6:stoppedFrame[only]))}
});
function finishDrag(e){
  if(!drag||e.pointerId!==drag.id)return;
  const tapped=!drag.change&&e.type==='pointerup';if(drag.change)isPlaying=drag.was;drag=null;lastT=0;
  if(tapped)toggle();else schedule()
}
svg.addEventListener('pointerup',finishDrag);
svg.addEventListener('pointercancel',finishDrag);
svg.addEventListener('lostpointercapture',finishDrag);
function inspectPause(){
  clearTimeout(later);if(!reduce.matches)later=setTimeout(()=>{isPlaying=true;hold=0;lastT=0;schedule()},8000);
  isPlaying=false;lastT=0;render(stoppedFrame[4]);
}
function pointAt(e,i){
  const box=svg.getBoundingClientRect();
  const x=(e.clientX-box.left)*720/box.width,y=(e.clientY-box.top)*720/box.width-extra;
  if(i===2)fraction=clamp((x-lens.x)/lens.side);
  else focusPoint((x-mapCX[i])/mapScale+106.5,(y-mapCY)/mapScale+147);
  inspectPause();
}
[...mapHits,divider].forEach((el,i)=>{
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||inspecting!==null)return;
    e.preventDefault();inspecting=e.pointerId;el.setPointerCapture(e.pointerId);pointAt(e,i);
  });
  el.addEventListener('pointermove',e=>{if(inspecting===e.pointerId)pointAt(e,i)});
  function done(e){
    if(inspecting!==e.pointerId)return;
    inspecting=null;
  }
  for(const kind of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(kind,done);
  if(i===2)return;
  el.addEventListener('click',e=>{
    if(e.detail!==0)return;
    const k=examples.findIndex(p=>p[0]===focusAt[0]&&p[1]===focusAt[1]);
    focusAt=examples[(k+1)%examples.length].slice();inspectPause();
  });
  el.addEventListener('keydown',e=>{
    const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!d||e.metaKey||e.ctrlKey||e.altKey)return;
    e.preventDefault();const v=e.shiftKey?12:3;
    focusPoint(focusAt[0]+v*d[0],focusAt[1]+v*d[1]);inspectPause();
  });
});
divider.addEventListener('input',()=>{fraction=clamp(Number(divider.value)/100);inspectPause()});
document.addEventListener('visibilitychange',()=>{lastT=0;schedule()});
if('IntersectionObserver' in window){
  vis=false;
  new IntersectionObserver(entries=>{vis=entries[0].isIntersecting;lastT=0;schedule()},{threshold:0.14}).observe(svg);
}
if('ResizeObserver' in window)new ResizeObserver(()=>{if(abs(svg.getBoundingClientRect().width-screenW)>.3)sizing()}).observe(svg);
else window.addEventListener('resize',sizing);
if(reduce.addEventListener)reduce.addEventListener('change',e=>{if(e.matches){isPlaying=false;render(stoppedFrame[lastIdx]);lastT=0}});
sizing();loaded=true;start();get('pending').hidden=true;
})();
