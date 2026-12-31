// The Rule Helper's scene, copied from the design mock as it was (not linted, by the owner's choice).
window.gameRoomScenes=window.gameRoomScenes||{};
window.gameRoomScenes.dcc=(PICS)=>{
const STILL=matchMedia('(prefers-reduced-motion:reduce)').matches;
const el=(h)=>{const t=document.createElement('template');t.innerHTML=h.trim();return t.content.firstElementChild},Q=(s,r=document)=>r.querySelector(s),QA=(s,r=document)=>[...r.querySelectorAll(s)];
const I=(p,s=16,w=2)=>`<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const TICK='M3.5 8.5l3 3 6-7',DOWN='M4 6l4 4 4-4',L_='M10 3L5 8l5 5',R_='M6 3l5 5-5 5';
const RIG={"juicer": {"tail": {"x": -20.2, "y": -22.4, "w": 130, "h": 128}, "uarmb": {"x": -25.1, "y": -15.0, "w": 54, "h": 84}, "farmb": {"x": -77.4, "y": -10.1, "w": 90, "h": 105}, "thighb": {"x": -47.5, "y": -11.9, "w": 62, "h": 89}, "shinb": {"x": -43.1, "y": -11.9, "w": 71, "h": 104}, "thighf": {"x": -19.4, "y": -11.0, "w": 53, "h": 92}, "shinf": {"x": -16.3, "y": -11.9, "w": 59, "h": 116}, "body": {"x": -62.0, "y": -209.4, "w": 138, "h": 226}, "head": {"x": -84.5, "y": -64.2, "w": 96, "h": 74}, "uarmf": {"x": -19.8, "y": -25.1, "w": 60, "h": 85}, "farmf": {"x": -56.3, "y": -11.4, "w": 110, "h": 111}}, "ralph": {"body": {"x": -72.4, "y": -255.3, "w": 162, "h": 257, "px": 163.20000000000002, "py": 262.48}, "armb": {"x": -44.2, "y": -120.7, "w": 67, "h": 150, "px": 91.80000000000001, "py": 190.4}, "armf": {"x": -11.9, "y": -30.6, "w": 104, "h": 60, "px": 231.20000000000002, "py": 210.8}, "thigh": {"x": -30.6, "y": -7.5, "w": 62, "h": 59, "px": 85.34, "py": 7.48}, "shin": {"x": -56.6, "y": -7.5, "w": 80, "h": 59, "px": 56.61000000000001, "py": 7.48}}, "vespa": {"body": {"x": -94.0, "y": -93.6, "w": 155, "h": 194, "px": 216.0, "py": 108.0}, "arm1": {"x": -80.3, "y": -9.4, "w": 89, "h": 50, "px": 169.2, "py": 30.599999999999998}, "arm2": {"x": -79.9, "y": -10.1, "w": 85, "h": 78, "px": 169.2, "py": 109.8}, "leg1": {"x": -74.2, "y": -6.5, "w": 83, "h": 60, "px": 199.79999999999998, "py": 120.6}, "leg2": {"x": -37.1, "y": -16.9, "w": 48, "h": 107, "px": 210.6, "py": 138.6}, "wing": {"x": -1.1, "y": -35.3, "w": 103, "h": 113, "px": 253.79999999999998, "py": 88.2}}, "heather": {"body": {"x": -82.4, "y": -215.3, "w": 175, "h": 240, "px": 118.8, "py": 252.0}, "arml": {"x": -61.2, "y": -32.0, "w": 81, "h": 144, "px": 61.199999999999996, "py": 115.19999999999999}, "armr": {"x": -16.2, "y": -37.4, "w": 134, "h": 147, "px": 176.4, "py": 122.39999999999999}, "legl": {"x": -32.0, "y": -7.2, "w": 59, "h": 77, "px": 73.8, "py": 257.4}, "legr": {"x": -28.4, "y": -10.8, "w": 66, "h": 106, "px": 171.0, "py": 257.4}}, "swine": {"body": {"x": -139.2, "y": -138.7, "w": 279, "h": 273, "px": 156.0, "py": 156.0}}},SKINS={juicer:{"w": 780, "h": 721, "l": [["tail", 539, 634, 304, 292, 0, 406, 188, 181], ["ub", 195, 232, 166, 230, 329, 406, 102, 142], ["fb", 140, 369, 138, 210, 518, 406, 85, 130], ["wb", 21, 484, 234, 185, 204, 591, 145, 114], ["legb", 150, 575, 248, 467, 545, 0, 153, 289], ["legf", 442, 576, 246, 524, 245, 0, 152, 324], ["legs", 442, 576, 226, 498, 401, 0, 140, 308], ["torso", 237, 85, 390, 649, 0, 0, 241, 402], ["uf", 503, 186, 215, 240, 192, 406, 133, 148], ["ff", 627, 355, 129, 230, 435, 406, 79, 142], ["wf", 518, 492, 323, 211, 0, 591, 200, 130]]},back:{"w": 780, "h": 697, "l": [["armb", 520, 234, 240, 482, 477, 0, 148, 298], ["legb", 309, 610, 240, 451, 234, 417, 148, 279], ["legf", 177, 624, 240, 451, 386, 417, 148, 279], ["torso", 220, 89, 418, 667, 0, 0, 259, 413], ["tail", 460, 542, 372, 452, 0, 417, 230, 280], ["armf", 45, 237, 340, 524, 263, 0, 210, 324]]}};
let V={status:[]};const status=n=>V.status[n-1]||'';
/* Jointed characters: SVG groups turned at their joints on every frame. No library. */
const TAU=Math.PI*2,sin=Math.sin,cos=Math.cos,cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=k=>{k=cl(k);return k*k*(3-2*k)},back=k=>{k=cl(k)-1;return 1+k*k*(2.7*k+1.7)};
const J=(n,x,y,inner)=>`<g data-j="${n}" data-x="${x}" data-y="${y}" transform="translate(${x} ${y})">${inner}</g>`;
function rigOf(g){const m={};for(const e of g.querySelectorAll('[data-j]'))m[e.dataset.j]={e,x:+e.dataset.x,y:+e.dataset.y};return(n,a=0,dx=0,dy=0,sx=1,sy=sx)=>{const j=m[n];j&&j.e.setAttribute('transform',`translate(${(j.x+dx).toFixed(2)} ${(j.y+dy).toFixed(2)}) rotate(${a.toFixed(2)})${sx!==1||sy!==1?` scale(${sx.toFixed(3)} ${sy.toFixed(3)})`:''}`)}}
/* walking: each leg swings at the hip and folds at the knee as it comes forward */
const stride=(r,ph,amp,knee,names=['lf','lb'],kn=['kf','kb'],dir=1)=>names.forEach((n,i)=>{const p=ph+i*Math.PI;r(n,-dir*amp*sin(p));r(kn[i],dir*knee*Math.max(0,cos(p)))});
/* one clock for every scene: runs only while its picture is on screen */
function clock(host,fn){let raf=0,on=false,seen=true,last=0;const f=n=>{raf=0;if(!on||!seen)return;fn(Math.min(.05,(n-last)/1000));last=n;raf=requestAnimationFrame(f)},wake=()=>{if(on&&seen&&!raf&&!STILL){last=performance.now();raf=requestAnimationFrame(f)}};new IntersectionObserver(e=>{seen=e.at(-1).isIntersecting;wake()}).observe(host);return{start(){on=true;wake()},stop(){on=false}}}

/* Juicer in one piece: Jess's picture as a mesh that bends at the joints, so there are no seams. Bones move the mesh; the feet are
   placed on the floor first and the legs reach for them, so a planted foot never slides. Coordinates are the picture's own. */
const SKIN=(()=>{
 const G=1062, CYC=1.46, DUTY=.61, STEP=90;             /* floor line, seconds a cycle, share of it a foot is down, half a stride */
 const SPEED=2*STEP/(DUTY*CYC);                        /* picture units a second: what the planted foot covers */
 const rot=(x,y,c,s)=>[x*c-y*s,x*s+y*c],mix=(a,b,k)=>a+(b-a)*k,smooth=(a,b,x)=>{x=cl((x-a)/(b-a));return x*x*(3-2*x)};
 /* a bone is where a segment was (a to b) and where it is now (A to B): turn it, stretch only along its length */
 const bone=(a,b,A,B)=>{const ux=b[0]-a[0],uy=b[1]-a[1],l=Math.hypot(ux,uy),vx=B[0]-A[0],vy=B[1]-A[1],m=Math.hypot(vx,vy),ex=ux/l,ey=uy/l,fx=vx/m,fy=vy/m,k=m/l;return p=>{const dx=p[0]-a[0],dy=p[1]-a[1],u=(dx*ex+dy*ey)*k,v=-dx*ey+dy*ex;return[A[0]+u*fx-v*fy,A[1]+u*fy+v*fx]}};
 const turn=(o,deg,O=o)=>{const c=cos(deg*Math.PI/180),s=sin(deg*Math.PI/180);return p=>{const r=rot(p[0]-o[0],p[1]-o[1],c,s);return[O[0]+r[0],O[1]+r[1]]}};
 const along=(p,a,b)=>((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/Math.hypot(b[0]-a[0],b[1]-a[1]);
 const L={legb:{hip:[354,612],knee:[285,785],ankle:[297,962],toe:[215,1012],n:.42},legf:{hip:[492,614],knee:[562,798],ankle:[612,985],toe:[618,1060]},legs:{hip:[492,614],knee:[562,798],ankle:[609,986],toe:[522,1052]}};
 const A={armf:{sh:[566,262],el:[690,412],wr:[694,596]},armb:{sh:[318,300],el:[232,425],wr:[182,590]}};
 const TAIL=[[590,690],[660,735],[740,760],[800,800],[822,850],[800,915]];
 /* a foot over one cycle: where along the stride, how high, how far it rolls. The heel lands first, the sole comes down, the heel peels
    up, and the foot swings through low with the toe trailing */
 const HEEL=-.42,foot=u=>{u=((u%1)+1)%1;if(u<DUTY){const k=u/DUTY;return{x:mix(-1,1,k),y:0,roll:HEEL*(1-smooth(0,.14,k))+smooth(.56,1,k)*.9,down:1,k}}
  const k=(u-DUTY)/(1-DUTY),e=k*k*(3-2*k);return{x:mix(1,-1,mix(k,e,.7)),y:Math.pow(sin(Math.PI*Math.pow(k,.72)),1.3),roll:mix(.9,HEEL,smooth(.02,.92,k)),down:0,k}};
 /* o: w cycles walked, rate 0 standing to 1 walking, ahead(d) the path d units on (picture units), t for breath, cf and cb the curls 0 to 1 */
 function pose(o){
  const {w,t,rate=1,cf=0,cb=0,side=true,ahead=d=>[-d,0]}=o,still=1-rate,pump=Math.max(cf,cb),breath=sin(t*TAU/3.1),fb=foot(w),ff=foot(w+.5),T2=TAU*w;
  /* weight: over the planted foot, lowest just after each landing, highest as the legs pass */
  const land=u=>{u=((u%1)+1)%1;return rate*Math.exp(-u*17)*sin(Math.min(1,u*9)*Math.PI*.9+.25)};
  /* the hips ride low, sink just after each landing, rise as the legs pass, and lean over whichever foot is down; the free side drops */
  const bob=9*rate+11*rate*cos(2*T2-.2*TAU)+4*(land(w)+land(w+.5)),sway=-13*rate*sin(T2-.3),tilt=3.2*rate*sin(T2-.3);
  const O=[430,585],P=turn(O,tilt,[O[0]+sway-6,O[1]+bob]);            /* pelvis */
  const chestA=-4.6*rate*sin(T2-.5)-1.2-1.8*rate+1.6*(cf-cb)+.5*breath*still,W=[425,500],W1=P(W),C0=turn(W,chestA,W1),br=1+(.006+.013*still)*breath+.008*pump,shr=-(3+6*still)*breath-7*pump;const C=p=>{const q=C0(p);const hi=cl((500-p[1])/220);return[W1[0]+(q[0]-W1[0])*br,W1[1]+(q[1]-W1[1])*(1+(br-1)*.8)+shr*hi]};
  const N=[445,235],N1=C(N),HD=turn(N,1.6*sin(T2-1.1)+1.1*sin(2*T2-1.3)*rate-.5+still*(2.4*sin(t*.9)+1.2*sin(t*.37))-3.5*cf+4*cb,[N1[0]-3+4*sin(2*T2-.9),N1[1]-bob*.3]);   /* the head stays level, a beat behind */
  const leg=(l,f,front)=>{const H=P(l.hip),nx=front?l.hip[0]+44:l.hip[0]-34,A2=ahead(-f.x*STEP),dx=nx+A2[0]-l.ankle[0],dy=A2[1]-f.y*(front?44:40);
   const r=f.roll*(front?8:20),TO=[l.toe[0]+dx,l.toe[1]+dy],F=turn(l.toe,r>0?r:0,TO);let an=F(l.ankle);let FT=F;if(f.roll<0){FT=turn(l.ankle,front?f.roll*10:-f.roll*20,an)}
   if(front&&f.roll>0){const lift=f.roll*15;an=[an[0],an[1]-lift*.7];const F0=F;FT=p=>{const q=F0(p),k=cl((l.toe[1]-p[1])/75);return[q[0],q[1]-lift*.7*k]}}
   /* knee: carried with the line from hip to ankle, pushed forward as the leg shortens */
   const hx=l.ankle[0]-l.hip[0],hy=l.ankle[1]-l.hip[1],d0=Math.hypot(hx,hy),vx=an[0]-H[0],vy=an[1]-H[1],d1=Math.hypot(vx,vy),k=d1/d0,c=(hx*vx+hy*vy)/(d0*d1),s=(hx*vy-hy*vx)/(d0*d1),q=rot(l.knee[0]-l.hip[0],l.knee[1]-l.hip[1],c,s),fold=Math.max(0,1-k);
   const K=[H[0]+q[0]*k-fold*(front?230:300),H[1]+q[1]*k-fold*(front?20:60)];
   const T=bone(l.hip,l.knee,H,K),S=bone(l.knee,l.ankle,K,an);
   return p=>{const kn=along(p,l.hip,l.knee)-Math.hypot(l.knee[0]-l.hip[0],l.knee[1]-l.hip[1]),wk=smooth(-46,46,kn*.5+along(p,l.knee,l.ankle)*.5),sl=Math.hypot(l.ankle[0]-l.knee[0],l.ankle[1]-l.knee[1]),wa=smooth(-34,26,along(p,l.knee,l.ankle)-sl);const a=T(p),b=S(p),z=FT(p);const x=mix(a[0],b[0],wk),y=mix(a[1],b[1],wk);return[mix(x,z[0],wa),mix(y,z[1],wa)]}};
  const arm=(a,ph,front,c)=>{const s1=C(a.sh),sw=(.12+.88*rate)*(1-.6*c),up=(front?10:12)*sw*sin(T2+ph)+chestA*-.5,el=(front?7:9)*sw*(sin(T2+ph-.7)+.35)-(front?1:2),wr=-5*sw*sin(T2+ph-1.3),drop=7*(land(w-.05)+land(w+.45));
   const U=turn(a.sh,up,s1),E=U(a.el),Fo=turn(a.el,up+el,E),R=Fo(a.wr),Wr=turn(a.wr,(up+el)*.35+wr,[R[0],R[1]+drop]),l1=Math.hypot(a.el[0]-a.sh[0],a.el[1]-a.sh[1]),l2=Math.hypot(a.wr[0]-a.el[0],a.wr[1]-a.el[1]);
   /* a curl turns the forearm at the elbow, out toward you (so it looks shorter halfway) and up; the fist keeps its bar level */
   const q=c,R0=Fo(a.wr),bx=a.wr[0]-a.el[0],by=a.wr[1]-a.el[1],turnA=(front?166:150)*q+(up+el)*(1-q),len=1-(front?.36:.3)*sin(q*Math.PI)-.06*q,ca=cos(turnA*Math.PI/180),sa=sin(turnA*Math.PI/180),l=Math.hypot(bx,by),ex=bx/l,ey=by/l;
   const Fc=p=>{const u=((p[0]-a.el[0])*ex+(p[1]-a.el[1])*ey),v=-(p[0]-a.el[0])*ey+(p[1]-a.el[1])*ex,uu=u>0?u*len:u,X=uu*ex-v*ey,Y=uu*ey+v*ex;return[E[0]+X*ca-Y*sa,E[1]+X*sa+Y*ca]};
   const tip0=Fc(a.wr),tip=[tip0[0],tip0[1]+drop*(1-q)],big=1+.07*sin(q*Math.PI)+.03*q,Wt=turn(a.wr,((up+el)*.35+wr)*(1-q)+(front?9:-8)*q,tip),Wc=p=>{const z=Wt(p);return[tip[0]+(z[0]-tip[0])*big,tip[1]+(z[1]-tip[1])*big]};
   const id=front?'f':'b';return{['u'+id]:p=>{const m=along(p,a.sh,a.el),w0=smooth(-20,62,m),c0=C(p),u=U(p);return[mix(c0[0],u[0],w0),mix(c0[1],u[1],w0)]},['f'+id]:Fc,['w'+id]:Wc}};
  const chain=[];{let a=tilt*.8,o=P(TAIL[0]);for(let i=0;i<5;i++){a+=(i?6.5:4)*sin(T2-.7-i*.62);chain.push(turn(TAIL[i],a,o));o=chain[i](TAIL[i+1])}}
  const tail=p=>{let x=0,y=0,z=0;for(let i=0;i<5;i++){const a=TAIL[i],b=TAIL[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=cl(along(p,a,b),0,l),cx=a[0]+(b[0]-a[0])*u/l,cy=a[1]+(b[1]-a[1])*u/l,d=(p[0]-cx)**2+(p[1]-cy)**2,k=1/(d*d+4e4),q=chain[i](p);x+=q[0]*k;y+=q[1]*k;z+=k}return[x/z,y/z]};
  const torso=p=>{const a=P(p),c=C(p),h=HD(p),wc=1-smooth(415,575,p[1]),wh=1-smooth(-55,75,(p[1]-225)*.8+(p[0]-430)*.62);const x=mix(a[0],c[0],wc),y=mix(a[1],c[1],wc);return[mix(x,h[0],wh),mix(y,h[1],wh)]};
  const lb=leg(L.legb,fb,false),lf=leg(side?L.legs:L.legf,ff,true);
  return{f:{tail,/* each arm goes with the other side's leg */...arm(A.armb,-Math.PI*.5-.15,false,cb),legb:lb,[side?'legs':'legf']:lf,torso,...arm(A.armf,Math.PI*.5-.15,true,cf)},swing:!ff.down,feet:[[lb([255,1004]),fb.y,104,40],[lf([side?566:616,side?1046:1050]),ff.y,side?104:84,44]],body:O[0]+sway}}
 /* from behind, for walking away: Jess's back picture. He faces away to the left, his left side nearest. Both legs are the near one's paint, the far one set over and darker. */
 const LB={legf:{hip:[352,640],knee:[308,842],ankle:[322,985],toe:[212,1046]},legb:{hip:[484,626],knee:[440,828],ankle:[454,971],toe:[344,1032]}};
 const AB={armf:{sh:[300,300],el:[262,470],wr:[168,630]},armb:{sh:[605,290],el:[670,450],wr:[640,612]}};
 const TB=[[500,590],[556,700],[650,765],[750,800],[806,870],[775,985]];
 function back(o){const{w,t,rate=1,ahead=d=>[-d,0]}=o,still=1-rate,breath=sin(t*TAU/3.1),fb=foot(w),ff=foot(w+.5),T2=TAU*w,shrug=o.cf||0;
  const land=u=>{u=((u%1)+1)%1;return rate*Math.exp(-u*17)*sin(Math.min(1,u*9)*Math.PI*.9+.25)},bob=9*rate+11*rate*cos(2*T2-.2*TAU)+4*(land(w)+land(w+.5)),sway=14*rate*sin(T2-.3),tilt=-3.2*rate*sin(T2-.3);
  const O=[425,600],P=turn(O,tilt,[O[0]+sway,O[1]+bob]),W=[430,515],W1=P(W),C0=turn(W,4.4*rate*sin(T2-.5)-1.5*rate,W1),br=1+(.006+.012*still)*breath,shr=-(3+6*still)*breath-26*shrug,C=p=>{const q=C0(p),hi=cl((515-p[1])/220);return[W1[0]+(q[0]-W1[0])*br,W1[1]+(q[1]-W1[1])+shr*hi]};
  const N=[425,215],N1=C(N),HD=turn(N,1.5*sin(T2-1.1)+still*(3*sin(t*.9)+1.4*sin(t*.37)),[N1[0]+3*sin(2*T2-.9),N1[1]-bob*.3]);
  const leg=(l,f,near)=>{const H=P(l.hip),A2=ahead(-f.x*STEP),dx=l.hip[0]-22+A2[0]-l.ankle[0],dy=A2[1]-f.y*38,r=f.roll*17,TO=[l.toe[0]+dx,l.toe[1]+dy],F=turn(l.toe,r>0?r:0,TO),an=F(l.ankle),FT=f.roll<0?turn(l.ankle,-f.roll*16,an):F;
   const hx=l.ankle[0]-l.hip[0],hy=l.ankle[1]-l.hip[1],d0=Math.hypot(hx,hy),vx=an[0]-H[0],vy=an[1]-H[1],d1=Math.hypot(vx,vy),k=d1/d0,c=(hx*vx+hy*vy)/(d0*d1),s=(hx*vy-hy*vx)/(d0*d1),q=rot(l.knee[0]-l.hip[0],l.knee[1]-l.hip[1],c,s),fold=Math.max(0,1-k),K=[H[0]+q[0]*k-fold*170,H[1]+q[1]*k-fold*40],T=bone(l.hip,l.knee,H,K),S=bone(l.knee,l.ankle,K,an),lt=Math.hypot(l.knee[0]-l.hip[0],l.knee[1]-l.hip[1]),sl=Math.hypot(l.ankle[0]-l.knee[0],l.ankle[1]-l.knee[1]);
   return p=>{const m=along(p,l.knee,l.ankle),wk=smooth(-46,46,(along(p,l.hip,l.knee)-lt)*.5+m*.5),wa=smooth(-34,26,m-sl),a=T(p),b=S(p),z=FT(p);return[mix(mix(a[0],b[0],wk),z[0],wa),mix(mix(a[1],b[1],wk),z[1],wa)]}};
  const arm=(a,ph,near)=>{const up=(near?11:9)*sin(T2+ph)*(.12+.88*rate),el=(near?8:6)*(sin(T2+ph-.7)+.3)*rate+(near?2:-2)*shrug,wr=-5*sin(T2+ph-1.3)*rate,U=turn(a.sh,up,C(a.sh)),E=U(a.el),Fo=turn(a.el,up+el,E),R=Fo(a.wr),Wr=turn(a.wr,(up+el)*.4+wr,[R[0],R[1]+6*(land(w-.05)+land(w+.45))]),lu=Math.hypot(a.el[0]-a.sh[0],a.el[1]-a.sh[1]),lf=Math.hypot(a.wr[0]-a.el[0],a.wr[1]-a.el[1]);
   return p=>{const m=along(p,a.sh,a.el),n=along(p,a.el,a.wr),w0=smooth(-30,60,m),w1=smooth(-40,40,(m-lu)*.5+n*.5),w2=smooth(-50,-12,n-lf),c=C(p),u=U(p),f=Fo(p),z=Wr(p),x=mix(mix(mix(c[0],u[0],w0),f[0],w1),z[0],w2),y=mix(mix(mix(c[1],u[1],w0),f[1],w1),z[1],w2);return[x,y]}};
  const chain=[];{let a=tilt*.8,o=P(TB[0]);for(let i=0;i<5;i++){a+=((i?6:3.500)*sin(T2-.7-i*.62))*(.3+.7*rate)+still*1.6*sin(t*1.3-i*.7);chain.push(turn(TB[i],a,o));o=chain[i](TB[i+1])}}
  const tail=p=>{let x=0,y=0,z=0;for(let i=0;i<5;i++){const a=TB[i],b=TB[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=cl(along(p,a,b),0,l),cx=a[0]+(b[0]-a[0])*u/l,cy=a[1]+(b[1]-a[1])*u/l,d=(p[0]-cx)**2+(p[1]-cy)**2,k=1/(d*d+4e4),q=chain[i](p);x+=q[0]*k;y+=q[1]*k;z+=k}return[x/z,y/z]};
  const torso=p=>{const a=P(p),c=C(p),h=HD(p),wc=1-smooth(430,590,p[1]),wh=1-smooth(-60,70,(p[1]-205)*.8+(p[0]-400)*.62),x=mix(a[0],c[0],wc),y=mix(a[1],c[1],wc);return[mix(x,h[0],wh),mix(y,h[1],wh)]};
  const lb=leg(LB.legb,fb),lf=leg(LB.legf,ff);return{f:{armb:arm(AB.armb,-Math.PI*.5-.15),legb:lb,legf:lf,torso,tail,armf:arm(AB.armf,Math.PI*.5-.15,1)},swing:!ff.down,feet:[[lb([412,1036]),fb.y,100,38],[lf([280,1050]),ff.y,104,38]],body:O[0]+sway}}
 const VS='attribute vec2 p,u;varying vec2 v,s;uniform vec2 r;void main(){v=u;s=p;gl_Position=vec4(p/r*2.-1.,0,1)*vec4(1,-1,1,1);}',FS=`precision mediump float;varying vec2 v,s;uniform sampler2D t,k;uniform float m;uniform vec4 b;uniform vec3 on;uniform vec4 c;
 void main(){vec4 z=texture2D(k,(s-b.xy)/b.zw);float see=1.-max(max(z.r*on.r,z.g*on.g),z.b*on.b);if(m>.5){float d=length(v);gl_FragColor=vec4(0,0,0,(m-1.)*.95*smoothstep(1.,.3,d)*see);}else{vec4 q=texture2D(t,v);gl_FragColor=vec4(mix(q.rgb*c.rgb,vec3(.045,.035,.03)*q.a,c.a),q.a)*see;}}`;
 function make(cv,data,src,mask,how=pose){const gl=cv.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true});if(!gl)return null;
  const sh=(k,s)=>{const o=gl.createShader(k);gl.shaderSource(o,s);gl.compileShader(o);return o},pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.bindAttribLocation(pr,0,'p');gl.bindAttribLocation(pr,1,'u');gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))return null;gl.useProgram(pr);
  const ur=gl.getUniformLocation(pr,'r'),um=gl.getUniformLocation(pr,'m'),ul=n=>gl.getUniformLocation(pr,n),ubx=ul('b'),uon=ul('on'),uc=ul('c'),ib=gl.createBuffer(),pb=gl.createBuffer(),ub=gl.createBuffer(),rest=[],uv=[],idx=[],parts=[];
  for(const [n,x,y,w,h,ax,ay,aw,ah] of data.l){const nx=Math.ceil(w/13),ny=Math.ceil(h/13),b=rest.length,i0=idx.length;for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){rest.push([x+w*i/nx,y+h*j/ny]);uv.push((ax+aw*i/nx)/data.w,(ay+ah*j/ny)/data.h)}for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=b+j*(nx+1)+i;idx.push(a,a+1,a+nx+1,a+1,a+nx+2,a+nx+1)}parts.push({n,b,e:rest.length,i0,c:idx.length-i0})}
  const sb=rest.length;for(let k=0;k<3;k++){rest.push([0,0],[0,0],[0,0],[0,0]);uv.push(-1,-1,1,-1,-1,1,1,1);const a=sb+k*4;idx.push(a,a+1,a+2,a+1,a+3,a+2)}
  const pos=new Float32Array(rest.length*2);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,ub);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(uv),gl.STATIC_DRAW);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,pb);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.uniform1i(ul('t'),0);gl.uniform1i(ul('k'),1);{gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());if(mask)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mask);else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));for(const [q,z] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,q,z);gl.activeTexture(gl.TEXTURE0)}gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);let ok=false,tx=null;const im=new Image();im.onload=()=>{gl.bindTexture(gl.TEXTURE_2D,tx=gl.createTexture());gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);ok=true;api.again?.()};im.src=src;
  const clear=()=>{gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT)};
  const api={clear,draw(W,H,cx,gy,k,dir,o){const d=Math.min(3,devicePixelRatio||1);if(cv.width!==Math.round(W*d)||cv.height!==Math.round(H*d)){cv.width=Math.round(W*d);cv.height=Math.round(H*d)}gl.viewport(0,0,cv.width,cv.height);clear();api.again=()=>api.draw(W,H,cx,gy,k,dir,o);if(!ok)return;
    const S=how(o),box=o.box||[0,0,W,H],on=o.on||[0,0,0],tint=o.tint||[.93,.93,.93,0];gl.uniform4f(ubx,...box);gl.uniform3f(uon,...on);gl.uniform4f(uc,...tint);gl.bindTexture(gl.TEXTURE_2D,tx);api.swing=S.swing;const X=x=>cx-dir*(x-430)*k,Y=y=>gy+(y-G)*k;for(const q of parts){const f=S.f[q.n];if(!f)continue;for(let i=q.b;i<q.e;i++){const o=f(rest[i]);pos[i*2]=X(o[0]);pos[i*2+1]=Y(o[1])}}
    const sd=(j,x,y,rx,ry)=>{for(let c=0;c<4;c++){pos[(sb+j*4+c)*2]=X(x+(c&1?rx:-rx));pos[(sb+j*4+c)*2+1]=Y(y+(c&2?ry:-ry))}};/* each foot's shadow sits on the floor right under it, wherever the step has put it */S.feet.forEach(([f,up,r,lift],j)=>sd(j,f[0],f[1]+up*lift+13,r*1.3*(1-.25*up),42));sd(2,S.body,(S.feet[0][0][1]+S.feet[0][1]*S.feet[0][3]+S.feet[1][0][1]+S.feet[1][1]*S.feet[1][3])/2,290,56);
    gl.uniform2f(ur,W,H);gl.bufferData(gl.ARRAY_BUFFER,pos,gl.DYNAMIC_DRAW);const sh0=idx.length-18;[[2,.5],[0,1-.65*S.feet[0][1]],[1,1-.65*S.feet[1][1]]].forEach(([j,m])=>{gl.uniform1f(um,1+m);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,(sh0+j*6)*2)});gl.uniform1f(um,0);for(const q of parts)if(S.f[q.n])gl.drawElements(gl.TRIANGLES,q.c,gl.UNSIGNED_SHORT,q.i0*2)}};return api}
 return{make,back,SPEED,CYC,DIST:SPEED*CYC,STEP,pose,G}})();

/* Where Juicer goes on Floor 1. The mat's own perspective: a point on the floor's picture says how big he is there. He walks behind the
   pillars and rubble nearer than him, never over the stairs' gap, and down the stairs one tread at a time. */
const WALK=(()=>{
 const HZ=.335,EYE=794,D=SKIN.DIST,F=.42,WPH=768/715;              /* horizon, eye height in picture units, distance a cycle, focal length, the picture's shape */
 const world=([x,y])=>{const k=(y-HZ)/EYE;return[(x-HZ)*WPH/k,F/k]},shown=([X,Z])=>{const k=F/Z;return{x:HZ+X*k/WPH,y:HZ+EYE*k,k}};
 const TREAD=[[.655,.634],[.735,.637],[.775,.692],[.785,.752],[.797,.822],[.81,.897],[.825,.98],[.84,1.07],[.86,1.17],[.88,1.28],[.9,1.4]];
 const smoothPath=P=>{for(let n=0;n<3;n++){const Q=[P[0]];for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1],m=(p,q,k)=>[p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k];if(i)Q.push(m(a,b,.25));if(i<P.length-2)Q.push(m(a,b,.75))}Q.push(P.at(-1));P=Q}return P};
 function route({pts,stairs,...o}){const P=smoothPath(pts.map(world)),S=[0];for(let i=1;i<P.length;i++)S.push(S[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
  const end=S.at(-1);let steps=null,len=end;if(stairs){let n=Math.ceil((end-SKIN.STEP)/(D/2)),at=n*D/2+SKIN.STEP;const k0=(TREAD[0][1]-HZ)/EYE;steps=TREAD.map(([x,y],i)=>({d:at+i*D/2-(i?0:at-end),x,y,k:k0*(1+Math.max(0,y-.637)*1.1)}));len=steps.at(-1).d}
  const at=d=>{if(steps&&d>end){let i=1;while(i<steps.length-1&&steps[i].d<d)i++;const a=steps[i-1],b=steps[i],q=(d-a.d)/(b.d-a.d);return{x:a.x+(b.x-a.x)*q,y:a.y+(b.y-a.y)*q,k:a.k+(b.k-a.k)*q}}
   let i=1;while(i<P.length-1&&S[i]<d)i++;const q=(d-S[i-1])/(S[i]-S[i-1]||1);return shown([P[i-1][0]+(P[i][0]-P[i-1][0])*q,Math.max(200,P[i-1][1]+(P[i][1]-P[i-1][1])*q)])};
  /* he can only stop with both feet down, so a stop moves to the nearest such moment */
  const near=f=>{let b=0,m=9;const q=world(f);for(let i=0;i<=200;i++){const p=at(end*i/200),z=world([p.x,p.y]),e=Math.hypot(z[0]-q[0],z[1]-q[1])/1000;if(e<m){m=e;b=end*i/200}}return(Math.round(b/D-.06)+.06)*D};
  return{...o,at,len,stop:o.stop?near(o.stop):0}}
 /* the same path walked the other way, seen from behind; a tread still falls under each step */
 const away=r=>{const len=r.len+SKIN.STEP;return{...r,back:1,dir:-r.dir,len,at:d=>r.at(Math.min(r.len,Math.max(0,len-d))),stop:0,stairs:0}};
 const R=[
  {dir:-1,pts:[[.64,.468],[.44,.468],[.33,.52],[.33,.66],[.32,.74],[.1,.86],[-.32,1.0]],stop:[.33,.7],set:['f','b','f','b','both']},
  {dir:1,pts:[[.02,.468],[.16,.468],[.27,.52],[.3,.6],[.42,.634],[.56,.634],[.655,.634]],stop:[.37,.63],set:['f','f','b','b'],stairs:1},
  {dir:-1,pts:[[.68,.468],[.4,.468],[.2,.468],[-.05,.468]],walkCurl:1},
  {dir:1,pts:[[-.3,.76],[.05,.74],[.3,.69],[.42,.64],[.56,.634],[.655,.634]],stop:[.22,.72],set:['both','f','b'],stairs:1}].map(route);
 const UP=away(route({dir:1,pts:[[.33,.42],[.34,.46],[.37,.54],[.46,.615],[.56,.634],[.655,.634]],stairs:1}));UP.fade=1;R.splice(1,0,UP);
 R.splice(3,0,{...route({dir:1,pts:[[-.32,1],[.02,.86],[.2,.72],[.29,.58],[.32,.46],[.33,.42]],stop:[.12,.78],set:[]}),back:1,fade:1});
 const SWINE=[{dir:-1,pts:[[.32,.41],[.36,.46],[.33,.56],[.26,.7],[.02,.86],[-.45,1.02]]},{dir:1,pts:[[-.35,.74],[.08,.66],[.3,.56],[.33,.46],[.33,.41]]}].map(route);
 /* what stands in front, by how near it is: green the pillars, the wall and the pile with the wheel, blue the rubble by the stairs */
 const mask=()=>{const c=document.createElement('canvas');c.width=768;c.height=715;const g=c.getContext('2d');g.globalCompositeOperation='lighter';g.filter='blur(.8px)';const f=(col,...L)=>{g.fillStyle=col;for(const p of L){g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.fill()}};
  f('#0f0',[[449,60],[768,60],[768,372],[438,372],[438,322],[449,300]],[[40,120],[75,120],[75,300],[80,320],[80,372],[-20,372],[-20,120]],[[332,372],[352,350],[392,335],[430,322],[440,330],[470,352],[482,378],[470,404],[430,410],[398,392],[352,392]],[[82,328],[118,328],[150,340],[150,350],[84,366]]);
  f('#00f',[[482,372],[520,362],[600,356],[655,362],[690,400],[688,452],[600,456],[500,446],[494,420]]);return c};
 return{R,SWINE,mask,HZ,D}})();

/* The dungeon's bosses, cut from the card photos into parts (rig.json) and joined up again. Art faces left. */
const BOSS=(()=>{const P=(c,n,extra='')=>{const p=RIG[c][n];return`<image href="${PICS[`img/p-${c}-${n}.webp`]}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"${extra}/>`};
 const dark='style="filter:brightness(.62)"';
 return{
 /* Jess's own picture of Juicer: one bending mesh (skin.js) */
 juicer:{name:'Juicer',floor:1,skin:1,h:.8,html:()=>`<image href="${PICS['img/skin-juicer.webp']}" width="0" height="0"/>`,pose(){}},
 swine:{name:'Ball of Swine',roll:1,floor:1,h:.56,speed:.12,html:()=>J('all',0,-132,J('roll',0,0,P('swine','body'))),
  pose(r,t){const b=Math.abs(sin(t*3.4));r('all',0,0,-14*b,1+.03*(1-b),1-.045*(1-b));r('roll',-t*78)}},
 ralph:{name:'Ralph',floor:2,h:.5,speed:.13,html:()=>J('all',0,-104,J('lb',34,-10,`<g ${dark}>${P('ralph','thigh')}${J('kb',0,48,P('ralph','shin'))}</g>`)+J('armb',-70,-72,P('ralph','armb'))+J('body',0,0,P('ralph','body'))+J('lf',-14,-10,P('ralph','thigh')+J('kf',0,48,P('ralph','shin')))+J('armf',68,-52,P('ralph','armf'))),
  pose(r,t){const w=t*7,hop=Math.max(0,sin(w));r('all',-4+9*sin(w+.9),0,-34*hop,1-.04*hop,1+.05*hop);r('lf',30*sin(w+.5)-8);r('kf',-26+26*sin(w+1.8));r('lb',30*sin(w+.1)-8);r('kb',-26+26*sin(w+1.4));r('body',2.5*sin(t*19),0,0,1,1+.035*sin(t*13));r('armb',20*sin(t*11));r('armf',18*sin(t*12+1))}},
 vespa:{name:'Brindled Vespa',floor:2,h:.56,air:.2,speed:.1,html:()=>J('all',0,-90,J('wing2',34,-22,`<g style="opacity:.55">${P('vespa','wing')}</g>`)+J('leg2',-5,31,P('vespa','leg2'))+J('body',0,0,P('vespa','body'))+J('arm1',-47,-77,P('vespa','arm1'))+J('arm2',-47,2,P('vespa','arm2'))+J('leg1',-16,13,P('vespa','leg1'))+J('wing',38,-20,P('vespa','wing'))),
  pose(r,t){r('all',5*sin(t*1.9),0,-16*sin(t*2.3)-6*sin(t*5.1));r('wing',-22+34*sin(t*46),0,0,1,.8+.25*sin(t*46));r('wing2',-40+34*sin(t*46+2));r('arm1',14*sin(t*4.4));r('arm2',16*sin(t*3.7+1));r('leg1',15*sin(t*4.1+2));r('leg2',14*sin(t*3.3+3));r('body',1.5*sin(t*2.6))}},
 heather:{name:'Heather',floor:3,h:.6,speed:.07,html:()=>J('all',0,-96,J('lb',52,4,`<g ${dark}>${P('heather','legr')}</g>`)+J('lf',-44,4,P('heather','legl'))+J('armb',56,-128,P('heather','armr'))+J('body',0,0,P('heather','body'))+J('armf',-56,-134,P('heather','arml'))),
  pose(r,t){const w=t*3.1;r('all',4*sin(w),0,-7*Math.abs(sin(w)));r('lf',22*sin(w),0,-6*Math.max(0,cos(w)));r('lb',-22*sin(w),0,-6*Math.max(0,-cos(w)));r('armf',-6-18*sin(w));r('armb',-8+18*sin(w+.4));r('body',2*sin(w+.8),0,0,1,1+.012*sin(t*6))}}}})();
/* sends each floor's bosses across in turn. On Floor 1 they follow the floor's own perspective (walk.js) */
function parade(host){const s=el('<svg class="parade" aria-hidden="true"></svg>');const cv=document.createElement('canvas');cv.className='parade';cv.setAttribute('aria-hidden','true');const bcv=cv.cloneNode();host.append(s,cv,bcv);const sk=SKIN.make(cv,SKINS.juicer,PICS['img/skin-juicer.webp'],WALK.mask()),bk=sk&&SKIN.make(bcv,SKINS.back,PICS['img/skin-juicer-back.webp'],WALK.mask(),SKIN.back);const wipe=()=>{s.innerHTML='';sk?.clear();bk?.clear()},list=()=>Object.keys(BOSS).filter(k=>BOSS[k].floor===floor&&(sk||!BOSS[k].skin));let W=1,H=1,cur=null,r=null,g,sh,x=0,dir=-1,t=0,wait=.5,floor=0,turn=0;
 let way=null,d=0,rate=1,go=1,act=null,lift=null,side=true,trip={},w0=0;
 const next=()=>{const L=list();if(!L.length)return;const k=L[turn++%L.length];cur=BOSS[k];sk?.clear();bk?.clear();s.innerHTML=`<ellipse fill="#000" opacity=".45"/><g>${cur.html()}</g>`;sh=s.firstChild;g=s.lastChild;r=rigOf(g);dir=turn%2?-1:1;x=dir<0?1.22:-.22;t=0;const W2=cur.skin?WALK.R:cur.roll?WALK.SWINE:null;way=W2&&W2[(trip[k]=(trip[k]??-1)+1)%W2.length];if(way){dir=way.dir;d=0;rate=go=1;act=lift=null;w0=0;side=true}};
 const pic=()=>{const h=Math.max(W*715/768,H+8),w=h*768/715;/* the scene drifts in and out a little, and he with it */const x=(W-w)/2,y=-Math.min(h-H,Math.max(0,h*.44-H/2)),z=STILL?1:1/(1-.012-.012*sin(tick*.35));return[x+w*.34*(1-z),y+h*.33*(1-z),w*z,h*z]};let tick=0;
 /* a curl: up, a squeeze at the top, a slower way down */
 const CURL=1.75,curl=q=>q<=0||q>=CURL?0:q<.55?ease(q/.55):q<.85?1:1-ease((q-.85)/.9);
 const place=()=>{if(way){const b=pic(),p=way.at(d),k=p.k*b[3],cx=b[0]+p.x*b[2],gy=b[1]+p.y*b[3],far=cl((.68-p.y)/.24)*.5;
   if(cur.skin){let cf=0,cb=0;if(act)for(const [n,at] of act.set){const c=curl(t-at);if(n!=='b')cf=Math.max(cf,c);if(n!=='f')cb=Math.max(cb,c)}if(lift){const c=curl(t-lift.at);if(lift.f)cf=c;else cb=c}
    const v=way.at(d+60),flat=Math.abs(v.x-p.x)*b[2]>1.15*Math.abs(v.y-p.y)*b[3];if(flat!==side&&sk.swing)side=flat;
    sh.setAttribute('rx',0);const q0=way.back?bk:sk;bcv.style.opacity=way.fade?cl((way.len-d)/420):1;q0.draw(W,H,cx,gy,k,dir,{w:d/SKIN.DIST,t,rate,cf,cb,side,box:b,on:[0,p.y<.56?1:0,p.y<.6?1:0],tint:[.96,.92,.86,far],ahead:q=>{const z=way.at(d+q);return[-dir*(z.x-p.x)*b[2]/k,(z.y-p.y)*b[3]/k]}});return}
   const z=k*2.6,hop=Math.abs(sin(d/210));r('all',0,0,-16*hop,1+.03*(1-hop),1-.045*(1-hop));r('roll',-d/350*57.3);s.style.filter=`brightness(${(1-far*1.1).toFixed(2)})`;g.setAttribute('transform',`translate(${cx} ${gy}) scale(${-dir*z} ${z})`);sh.setAttribute('cx',cx);sh.setAttribute('cy',gy);sh.setAttribute('rx',z*100);sh.setAttribute('ry',z*16);return}
  s.style.filter='';const k=H*cur.h/250,px=x*W,gy=H*.93,ay=(cur.air||0)*H;cur.pose(r,t);g.setAttribute('transform',`translate(${px} ${gy-ay}) scale(${-dir*k} ${k})`);sh.setAttribute('cx',px);sh.setAttribute('cy',gy);sh.setAttribute('rx',k*(cur.air?46:84));sh.setAttribute('ry',k*11)};
 const done=()=>{cur=way=null;wipe();wait=1.1};
 const walk=dt=>{if(!cur.skin){d+=dt*330;if(d>way.len)done();return}
  if(act){rate=0;if(t>act.end){act=null;go=.12;way.left=1}return}
  const togo=way.stop&&!way.left?way.stop-d:1e9;go=Math.min(1,go+dt*1.8);rate=Math.min(go,Math.max(.1,Math.sqrt(cl(togo/95))));const step=rate*SKIN.SPEED*(way.stairs&&d>way.len-1100?.85:1)*dt;
  if(step>=togo){d=way.stop;rate=0;let at=t+1.9;const set=way.set.map(n=>{const o=[n,at];at+=CURL+.15;return o});act={set,end:at+1.5};lift=null;return}
  d+=step;const near=togo<520||togo<1e8&&d<200;if(!lift&&!near&&t-w0>2.2)lift={at:t,f:(w0=t,way.f=!way.f)};if(lift&&t-lift.at>CURL){lift=null;w0=t}
  if(d>way.len){way.left=0;done()}};
 return{size(){W=host.clientWidth;H=host.clientHeight;s.setAttribute('viewBox',`0 0 ${W} ${H}`)},
  floor(n){if(n===floor)return;floor=n;turn=0;cur=way=null;for(const q of WALK.R)q.left=0;wipe();wait=.35;if(STILL&&W>1){next();if(way){d=way.stop;rate=0}x=.36;t=.4;place()}},
  shift(y){s.style.transform=cv.style.transform=bcv.style.transform=`translateY(${y}px)`},
  clock(c){tick=c},now:()=>cur?.name,peek(k,at,route=0,cf){const B=BOSS[k];floor=B.floor;trip[k]=route-1;turn=list().indexOf(k);next();if(way&&cur.skin){d=at;rate=1;if(cf){act={set:[[cf,-.6]],end:9};rate=0}t=.1;place();return way}t=at;d=at;place()},
  tick(dt){if(!cur){wait-=dt;if(wait<0)next();if(!cur)return}t+=dt;if(way)walk(dt);else{x+=dir*cur.speed*dt*1.9;if(x<-.3||x>1.3){done();return}}if(cur)place()}}}

/* The dungeon: your three floor mats as one shaft, moving in WebGL. Without WebGL or with reduced motion it is the still art. */
const SH={AR:[715/768,597/768,762/768],REST:[.44,.47,.42],GAP:44};
const FRAG=`precision highp float;varying vec2 v;uniform sampler2D T;uniform float t,f,dim,ar,px,mv;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float fb(vec2 p){return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15;}
float bl(vec2 p,vec2 c,vec2 r){vec2 d=(p-c)/r;return exp(-dot(d,d));}
float dots(vec2 p,float s,vec2 vel,float r,float den){vec2 q=p*s+vel*t;vec2 i=floor(q);float k=h(i);if(k>den)return 0.;vec2 c=.25+.5*vec2(h(i+3.1),h(i+7.7));c.x+=.18*sin(t*(1.+k*9.)+k*40.);float d=length(fract(q)-c);return smoothstep(r*(.5+k/den*.5),0.,d)*(.55+.45*sin(t*(3.+k*20.)+k*60.));}
vec3 torch(vec3 c,vec2 p,vec2 o,float r,float s){float fl=.55+.45*n(vec2(t*6.+s*13.,s))+.25*sin(t*11.+s*5.);float g=bl(p,o,vec2(r,r*1.25));return c*(1.+g*(fl-.55)*1.5)+vec3(1.,.5,.12)*g*g*fl*.32;}
void main(){vec2 p=v;
 if(f<.5){ /* stone between floors */
  vec2 q=vec2(v.x*9.,v.y*1.1);float b=fb(q*2.+px);vec2 br=vec2(v.x*5.+step(.5,fract(v.y))*.5,v.y*2.);float e=min(min(fract(br.x),1.-fract(br.x))*2.6,min(fract(br.y),1.-fract(br.y)));
  vec3 c=mix(vec3(.05,.045,.05),vec3(.2,.17,.16),b)*smoothstep(0.,.14,e+b*.05);c*=.55+.45*smoothstep(0.,.35,v.y)*smoothstep(1.,.65,v.y);gl_FragColor=vec4(c,1.);return;}
 vec2 w=vec2(0.);
 if(f<1.5){float z=.012+.012*sin(t*.35);p=mix(p,vec2(.34,.33),z);
  w.x+=.0035*sin(t*9.+p.y*70.)*(bl(p,vec2(.883,.2),vec2(.03,.07))+bl(p,vec2(.081,.25),vec2(.02,.05))+bl(p,vec2(.597,.25),vec2(.02,.05)));}
 else if(f<2.5){float q=fract(t/7.),sk=exp(-q*7.)*.0045;p+=sk*vec2(sin(t*53.),cos(t*47.));p=mix(p,vec2(.55,.5),.014);
  float s=sin(t*1.15),s2=sin(t*1.15-.9);
  w+=vec2(.030*s,.010*s2)*bl(p,vec2(.68,.17),vec2(.2,.19));
  w+=vec2(.010*s2,.004*s)*bl(p,vec2(.57,.45),vec2(.16,.2));
  w+=vec2(-.024*sin(t*1.7),.012*cos(t*1.7))*bl(p,vec2(.3,.22),vec2(.09,.15));
  w+=vec2(.012*sin(t*1.4+1.),.020*sin(t*1.4))*bl(p,vec2(.13,.72),vec2(.17,.2));
  w+=vec2(.010*sin(t*2.+2.),.010*sin(t*1.6+2.))*bl(p,vec2(.21,.5),vec2(.09,.13));
  w+=vec2(-.022*sin(t*1.3+2.),0.)*bl(p,vec2(.1,.2),vec2(.07,.14));
  w+=vec2(.010*sin(t*2.3),.012*cos(t*1.9))*bl(p,vec2(.88,.42),vec2(.1,.12));}
 else{p=mix(p,vec2(.4,.5),.012);float sky=smoothstep(.17,.02,p.y);w.x+=sky*.05*(p.x>.5?sin(t*.6):p.x>.2?sin(t*.5+2.)*.8:sin(t*.55+4.))*smoothstep(.0,.1,abs(p.x-.5))*(1.-bl(p,vec2(.12,.08),vec2(.05,.1)))*(1.-bl(p,vec2(.57,.08),vec2(.05,.1)));
  float tent=smoothstep(.16,.24,p.y)*smoothstep(.62,.5,p.y);w.x+=tent*.0028*sin(p.x*26.+t*2.1);w.y+=tent*.0018*sin(p.x*19.-t*1.7);
  float sm=smoothstep(.44,.56,p.y)*smoothstep(.74,.6,p.y)*(1.-bl(p,vec2(.34,.52),vec2(.09,.09)));w+=sm*.014*vec2(fb(p*7.+vec2(t*.25,0.))-.5,fb(p*7.+vec2(4.,t*.25))-.5);}
 vec3 c=texture2D(T,clamp(p-w,.004,.996)).rgb;vec2 a=vec2(p.x,p.y*ar);
 if(f<1.5){c*=.9;c=torch(c,p,vec2(.883,.22),.15,1.);c=torch(c,p,vec2(.081,.27),.11,2.);c=torch(c,p,vec2(.597,.27),.11,3.);c=torch(c,p,vec2(.183,.29),.06,4.);c=torch(c,p,vec2(.49,.286),.06,5.);c=torch(c,p,vec2(.239,.3),.04,6.);c=torch(c,p,vec2(.437,.306),.04,7.);
  c+=vec3(1.,.55,.15)*(dots(a,9.,vec2(.15,.55),.07,.3)+dots(a+3.,15.,vec2(-.1,.8),.09,.22)*.7)*smoothstep(1.,.5,p.y);}
 else if(f<2.5){float d=fb(a*4.+vec2(-t*.35,t*.05));c=mix(c,vec3(.93,.72,.5),d*d*.32*smoothstep(.25,.9,p.y));
  float r=dots(a,8.,vec2(.5,-1.1),.13,.16)*smoothstep(.62,.2,p.y);c=mix(c,vec3(.34,.2,.13),min(1.,r*1.6));c+=vec3(1.,.8,.55)*dots(a+5.,17.,vec2(-1.3,-.25),.08,.2)*.35;}
 else{float fl=.6+.4*n(vec2(t*5.,1.));c=torch(c,p,vec2(.34,.53),.13,9.);float s=fb(a*5.+vec2(t*.22,-t*.1));c=mix(c,vec3(.62,.72,.8),s*s*.75*smoothstep(.47,.6,p.y)*smoothstep(.86,.62,p.y)*(1.-.8*bl(p,vec2(.34,.54),vec2(.1,.08))));
  c+=vec3(.7,.8,1.)*pow(max(0.,1.-abs(p.x-(.655+.05*sin(t*.6)*(1.-p.y*5.)+(.2-p.y)*.25))*22.),2.)*smoothstep(.2,.0,p.y)*.18;
  c+=vec3(1.,.6,.25)*dots(a,11.,vec2(.3,.5),.07,.22)*.8;}
 float g=dot(c,vec3(.3,.59,.11));c=mix(c,vec3(g)*vec3(.55,.62,.8),dim*.62)*(1.-dim*.38);
 c*=smoothstep(0.,.035,v.y)*smoothstep(1.,.965,v.y);c*=1.-mv*.25*abs(v.y-.5);
 gl_FragColor=vec4(c,1.);}`;
function shaft(host,label){host.innerHTML=`<canvas aria-hidden="true"></canvas><div class="still" aria-hidden="true">${[1,2,3].map(n=>`<img src="${PICS[`img/s${n}.webp`]}" alt="">`).join('')}</div><div class="lift" tabindex="0" role="group" aria-label="Floors. Swipe or use the arrow keys">${[1,2,3].map(()=>'<i></i>').join('')}</div><div class="cap2"><b></b><span></span></div><div class="rail" role="group" aria-label="Floor">${[1,2,3].map(n=>`<button type="button" class="t44" data-f="${n}"><span>${n}</span><i class="ok" hidden>${I(TICK,10,2.6)}</i></button>`).join('')}</div><div class="done" hidden>${I(TICK,34,2)}<b></b></div>`;
 const par=parade(Q('.still',host).parentNode);Q('.still',host).after(Q('.parade',host));const cv=Q('canvas',host),lift=Q('.lift',host),imgs=QA('.still img',host),gl=!STILL&&cv.getContext('webgl',{alpha:false,antialias:false});let W=0,H=0,dim=[0,0,0],dimTo=[0,0,0],raf=0,on=false,seen=true,last=0,vel=0,prev=0,clock=Math.random()*20,tex=[],U={},tw=0,at=1,user=()=>{};
 if(gl){const mk=(k,s)=>{const o=gl.createShader(k);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));return o},P=gl.createProgram();gl.attachShader(P,mk(gl.VERTEX_SHADER,'attribute vec2 a;varying vec2 v;uniform vec4 r;void main(){v=a;vec2 q=r.xy+a*r.zw;gl_Position=vec4(q.x*2.-1.,1.-q.y*2.,0.,1.);}'));gl.attachShader(P,mk(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(P);gl.useProgram(P);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);const a=gl.getAttribLocation(P,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);for(const u of ['r','t','f','dim','ar','px','mv'])U[u]=gl.getUniformLocation(P,u);
  imgs.forEach((im,i)=>{const up=()=>{const x=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,x);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);tex[i]=x;if(tex.filter(Boolean).length===3){host.classList.add('gl');paint(0)}};im.decode().then(up)})}
 /* every floor's place in the shaft, in px */
 const lay=()=>{let y=0;return SH.AR.map((ar,i)=>{const h=Math.max(W*ar,H+8),w=h/ar,o={y,h,w,rest:y+Math.min(h-H,Math.max(0,h*SH.REST[i]-H/2))};y+=h+SH.GAP;return o})};
 const cam=L=>{const s=Math.max(0,Math.min(2,lift.scrollTop/H)),i=Math.min(1,Math.floor(s)),k=s-i;return L[i].rest+(L[i+1].rest-L[i].rest)*k};
 const size=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||w===W&&h===H)return;W=w;H=h;const d=Math.min(2,devicePixelRatio||1);par.size();cv.width=W*d;cv.height=H*d;gl&&gl.viewport(0,0,cv.width,cv.height)};
 const paint=dt=>{if(!H)return;const L=lay(),c=cam(L);par.shift(L[at-1].rest-c);clock+=dt;par.clock(clock);if(!STILL&&dt)par.tick(dt);vel+=((Math.abs(c-prev)/Math.max(dt,.008)/900)-vel)*.2;prev=c;dim=dim.map((x,i)=>x+(dimTo[i]-x)*Math.min(1,dt*3));
  if(!host.classList.contains('gl')){imgs.forEach((im,i)=>{im.style.cssText=`width:${L[i].w}px;height:${L[i].h}px;left:${(W-L[i].w)/2}px;top:${L[i].y-c}px;filter:${dimTo[i]?'grayscale(.6) brightness(.6)':'none'}`});return}
  gl.uniform1f(U.t,clock);gl.uniform1f(U.mv,Math.min(1,vel));const q=(x,y,w,h)=>gl.uniform4f(U.r,x/W,y/H,w/W,h/H);
  L.forEach((l,i)=>{const y=l.y-c;if(y<H&&y+l.h>0){gl.bindTexture(gl.TEXTURE_2D,tex[i]);gl.uniform1f(U.f,i+1);gl.uniform1f(U.dim,dim[i]);gl.uniform1f(U.ar,SH.AR[i]);q((W-l.w)/2,y,l.w,l.h);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
   const g=y+l.h;if(i<2&&g<H&&g+SH.GAP>0){gl.uniform1f(U.f,0);gl.uniform1f(U.px,i*9);q(0,g-1,W,SH.GAP+2);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}})};
 const loop=now=>{raf=0;if(!on||!seen)return;paint(Math.min(.05,(now-last)/1000));last=now;raf=requestAnimationFrame(loop)},wake=()=>{if(on&&seen&&!raf&&!STILL){last=performance.now();raf=requestAnimationFrame(loop)}};
 new IntersectionObserver(e=>{seen=e.at(-1).isIntersecting;wake()}).observe(host);
 const go=(n,ms=720)=>{cancelAnimationFrame(tw);tw=0;const a=lift.scrollTop,b=(n-1)*H;at=n;if(STILL||!ms||Math.abs(a-b)<1){lift.scrollTop=b;paint(0);return}lift.classList.add('drive');const t0=performance.now(),step=now=>{const k=Math.min(1,(now-t0)/ms),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;lift.scrollTop=a+(b-a)*e;if(!gl)paint(0);if(k<1)tw=requestAnimationFrame(step);else{tw=0;lift.classList.remove('drive')}};tw=requestAnimationFrame(step)};
 let to;lift.addEventListener('scroll',()=>{if(!gl)paint(0);if(tw||!on)return;clearTimeout(to);to=setTimeout(()=>{const n=1+Math.round(lift.scrollTop/H);if(!tw&&n!==at){at=n;user(n)}},90)},{passive:true});
 lift.addEventListener('keydown',e=>{const d={ArrowUp:-1,ArrowDown:1,ArrowLeft:-1,ArrowRight:1}[e.key];if(d){e.preventDefault();const n=at+d;if(n>0&&n<4)user(n)}});
 return{go,open(n){on=true;size();par.floor(n);go(n,0);dim=[...dimTo];paint(0);wake()},stop(){on=false},par,onpick(f){user=f},
  draw(v,slow){Q('.cap2 b',host).textContent='Floor '+v.floor;Q('.cap2 span',host).textContent=status(v.floor)||(v.floor<3?'Bosses':'Quests');dimTo=[1,2,3].map(n=>v.camp&&n>v.nx?1:0);for(const b of QA('.rail button',host)){const n=+b.dataset.f,s=status(n);b.setAttribute('aria-pressed',n===v.floor);b.setAttribute('aria-label',`Floor ${n}${s?', '+s.toLowerCase():''}`);Q('.ok',b).hidden=s!=='Cleared'}if(on)par.floor(v.floor);if(on&&at!==v.floor)go(v.floor,slow?1900:720);else if(!gl)paint(0)},
  stamp(txt){const d=Q('.done',host);Q('b',d).textContent=txt;d.hidden=false;d.style.animation='none';void d.offsetWidth;d.style.animation='';setTimeout(()=>{d.hidden=true},1250)}}}

return{carl:PICS['img/carl.webp'],donut:PICS['img/donut.webp'],make:host=>{const s=shaft(host),draw=s.draw;s.draw=v=>{V=v;draw(v)};return s}}};
