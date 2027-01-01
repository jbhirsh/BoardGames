// The Rule Helper's dungeon, copied from the design mock as it was (not linted, by the owner's choice).
// Three floors in one picture: mobs cross them from hole to hole, Carl and Donut walk to the floor picked,
// Juicer paces Floor 1, and a floor won clears of mobs and lights gold. It draws what `draw` is told and
// keeps no record of its own.
window.gameRoomScenes=window.gameRoomScenes||{};
window.gameRoomScenes.dcc=(got)=>{
// a picture the database lacks draws nothing, and asks the network for nothing
const PICS=new Proxy(got,{get:(all,key)=>all[key]??''});
const SKINS={juicer:{"w": 780, "h": 721, "l": [["tail", 539, 634, 304, 292, 0, 406, 188, 181], ["ub", 195, 232, 166, 230, 329, 406, 102, 142], ["fb", 140, 369, 138, 210, 518, 406, 85, 130], ["wb", 21, 484, 234, 185, 204, 591, 145, 114], ["legb", 150, 575, 248, 467, 545, 0, 153, 289], ["legf", 442, 576, 246, 524, 245, 0, 152, 324], ["legs", 442, 576, 226, 498, 401, 0, 140, 308], ["torso", 237, 85, 390, 649, 0, 0, 241, 402], ["uf", 503, 186, 215, 240, 192, 406, 133, 148], ["ff", 627, 355, 129, 230, 435, 406, 79, 142], ["wf", 518, 492, 323, 211, 0, 591, 200, 130]]}};
const TAU=Math.PI*2,sin=Math.sin,cos=Math.cos,cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=k=>{k=cl(k);return k*k*(3-2*k)},back=k=>{k=cl(k)-1;return 1+k*k*(2.7*k+1.7)};
const J=(n,x,y,inner)=>`<g data-j="${n}" data-x="${x}" data-y="${y}" transform="translate(${x} ${y})">${inner}</g>`;
function rigOf(g){const m={};for(const e of g.querySelectorAll('[data-j]'))m[e.dataset.j]={e,x:+e.dataset.x,y:+e.dataset.y};return(n,a=0,dx=0,dy=0,sx=1,sy=sx)=>{const j=m[n];j&&j.e.setAttribute('transform',`translate(${(j.x+dx).toFixed(2)} ${(j.y+dy).toFixed(2)}) rotate(${a.toFixed(2)})${sx!==1||sy!==1?` scale(${sx.toFixed(3)} ${sy.toFixed(3)})`:''}`)}}

const SKIN=(()=>{
 const G=1062, CYC=1.46, DUTY=.61, STEP=90;
 const SPEED=2*STEP/(DUTY*CYC);
 const rot=(x,y,c,s)=>[x*c-y*s,x*s+y*c],mix=(a,b,k)=>a+(b-a)*k,smooth=(a,b,x)=>{x=cl((x-a)/(b-a));return x*x*(3-2*x)};

 const bone=(a,b,A,B)=>{const ux=b[0]-a[0],uy=b[1]-a[1],l=Math.hypot(ux,uy),vx=B[0]-A[0],vy=B[1]-A[1],m=Math.hypot(vx,vy),ex=ux/l,ey=uy/l,fx=vx/m,fy=vy/m,k=m/l;return p=>{const dx=p[0]-a[0],dy=p[1]-a[1],u=(dx*ex+dy*ey)*k,v=-dx*ey+dy*ex;return[A[0]+u*fx-v*fy,A[1]+u*fy+v*fx]}};
 const turn=(o,deg,O=o)=>{const c=cos(deg*Math.PI/180),s=sin(deg*Math.PI/180);return p=>{const r=rot(p[0]-o[0],p[1]-o[1],c,s);return[O[0]+r[0],O[1]+r[1]]}};
 const along=(p,a,b)=>((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/Math.hypot(b[0]-a[0],b[1]-a[1]);
 const L={legb:{hip:[354,612],knee:[285,785],ankle:[297,962],toe:[215,1012],n:.42},legf:{hip:[492,614],knee:[562,798],ankle:[612,985],toe:[618,1060]},legs:{hip:[492,614],knee:[562,798],ankle:[609,986],toe:[522,1052]}};
 const A={armf:{sh:[566,262],el:[690,412],wr:[694,596]},armb:{sh:[318,300],el:[232,425],wr:[182,590]}};
 const TAIL=[[590,690],[660,735],[740,760],[800,800],[822,850],[800,915]];

 const HEEL=-.42,foot=u=>{u=((u%1)+1)%1;if(u<DUTY){const k=u/DUTY;return{x:mix(-1,1,k),y:0,roll:HEEL*(1-smooth(0,.14,k))+smooth(.56,1,k)*.9,down:1,k}}
  const k=(u-DUTY)/(1-DUTY),e=k*k*(3-2*k);return{x:mix(1,-1,mix(k,e,.7)),y:Math.pow(sin(Math.PI*Math.pow(k,.72)),1.3),roll:mix(.9,HEEL,smooth(.02,.92,k)),down:0,k}};

 function pose(o){
  const {w,t,rate=1,cf=0,cb=0,side=true,ahead=d=>[-d,0],duck=0}=o,still=1-rate,pump=Math.max(cf,cb),breath=sin(t*TAU/3.1),fb=foot(w),ff=foot(w+.5),T2=TAU*w;

  const land=u=>{u=((u%1)+1)%1;return rate*Math.exp(-u*17)*sin(Math.min(1,u*9)*Math.PI*.9+.25)};

  const bob=9*rate+11*rate*cos(2*T2-.2*TAU)+4*(land(w)+land(w+.5)),sway=-13*rate*sin(T2-.3),tilt=3.2*rate*sin(T2-.3);
  const O=[430,585],P=turn(O,tilt,[O[0]+sway-6-30*duck,O[1]+bob+150*duck]);
  const chestA=-14*duck-4.6*rate*sin(T2-.5)-1.2-1.8*rate+1.6*(cf-cb)+.5*breath*still,W=[425,500],W1=P(W),C0=turn(W,chestA,W1),br=1+(.006+.013*still)*breath+.008*pump,shr=-(3+6*still)*breath-7*pump;const C=p=>{const q=C0(p);const hi=cl((500-p[1])/220);return[W1[0]+(q[0]-W1[0])*br,W1[1]+(q[1]-W1[1])*(1+(br-1)*.8)+shr*hi]};
  const N=[445,235],N1=C(N),HD=turn(N,1.6*sin(T2-1.1)+1.1*sin(2*T2-1.3)*rate-.5+still*(2.4*sin(t*.9)+1.2*sin(t*.37))-3.5*cf+4*cb,[N1[0]-3+4*sin(2*T2-.9),N1[1]-bob*.3]);
  const leg=(l,f,front)=>{const H=P(l.hip),nx=front?l.hip[0]+44:l.hip[0]-34,A2=ahead(-f.x*STEP),dx=nx+A2[0]-l.ankle[0],dy=A2[1]-f.y*(front?44:40);
   const r=f.roll*(front?8:20),TO=[l.toe[0]+dx,l.toe[1]+dy],F=turn(l.toe,r>0?r:0,TO);let an=F(l.ankle);let FT=F;if(f.roll<0){FT=turn(l.ankle,front?f.roll*10:-f.roll*20,an)}
   if(front&&f.roll>0){const lift=f.roll*15;an=[an[0],an[1]-lift*.7];const F0=F;FT=p=>{const q=F0(p),k=cl((l.toe[1]-p[1])/75);return[q[0],q[1]-lift*.7*k]}}

   const hx=l.ankle[0]-l.hip[0],hy=l.ankle[1]-l.hip[1],d0=Math.hypot(hx,hy),vx=an[0]-H[0],vy=an[1]-H[1],d1=Math.hypot(vx,vy),k=d1/d0,c=(hx*vx+hy*vy)/(d0*d1),s=(hx*vy-hy*vx)/(d0*d1),q=rot(l.knee[0]-l.hip[0],l.knee[1]-l.hip[1],c,s),fold=Math.max(0,1-k);
   const K=[H[0]+q[0]*k-fold*(front?230:300),H[1]+q[1]*k-fold*(front?20:60)];
   const T=bone(l.hip,l.knee,H,K),S=bone(l.knee,l.ankle,K,an);
   return p=>{const kn=along(p,l.hip,l.knee)-Math.hypot(l.knee[0]-l.hip[0],l.knee[1]-l.hip[1]),wk=smooth(-46,46,kn*.5+along(p,l.knee,l.ankle)*.5),sl=Math.hypot(l.ankle[0]-l.knee[0],l.ankle[1]-l.knee[1]),wa=smooth(-34,26,along(p,l.knee,l.ankle)-sl);const a=T(p),b=S(p),z=FT(p);const x=mix(a[0],b[0],wk),y=mix(a[1],b[1],wk);return[mix(x,z[0],wa),mix(y,z[1],wa)]}};
  const arm=(a,ph,front,c)=>{const s1=C(a.sh),sw=(.12+.88*rate)*(1-.6*c),up=(front?10:12)*sw*sin(T2+ph)+chestA*-.5,el=(front?7:9)*sw*(sin(T2+ph-.7)+.35)-(front?1:2),wr=-5*sw*sin(T2+ph-1.3),drop=7*(land(w-.05)+land(w+.45));
   const U=turn(a.sh,up,s1),E=U(a.el),Fo=turn(a.el,up+el,E),R=Fo(a.wr),Wr=turn(a.wr,(up+el)*.35+wr,[R[0],R[1]+drop]),l1=Math.hypot(a.el[0]-a.sh[0],a.el[1]-a.sh[1]),l2=Math.hypot(a.wr[0]-a.el[0],a.wr[1]-a.el[1]);

   const q=c,R0=Fo(a.wr),bx=a.wr[0]-a.el[0],by=a.wr[1]-a.el[1],turnA=(front?166:150)*q+(up+el)*(1-q),len=1-(front?.36:.3)*sin(q*Math.PI)-.06*q,ca=cos(turnA*Math.PI/180),sa=sin(turnA*Math.PI/180),l=Math.hypot(bx,by),ex=bx/l,ey=by/l;
   const Fc=p=>{const u=((p[0]-a.el[0])*ex+(p[1]-a.el[1])*ey),v=-(p[0]-a.el[0])*ey+(p[1]-a.el[1])*ex,uu=u>0?u*len:u,X=uu*ex-v*ey,Y=uu*ey+v*ex;return[E[0]+X*ca-Y*sa,E[1]+X*sa+Y*ca]};
   const tip0=Fc(a.wr),tip=[tip0[0],tip0[1]+drop*(1-q)],big=1+.07*sin(q*Math.PI)+.03*q,Wt=turn(a.wr,((up+el)*.35+wr)*(1-q)+(front?9:-8)*q,tip),Wc=p=>{const z=Wt(p);return[tip[0]+(z[0]-tip[0])*big,tip[1]+(z[1]-tip[1])*big]};
   const id=front?'f':'b';return{['u'+id]:p=>{const m=along(p,a.sh,a.el),w0=smooth(-20,62,m),c0=C(p),u=U(p);return[mix(c0[0],u[0],w0),mix(c0[1],u[1],w0)]},['f'+id]:Fc,['w'+id]:Wc}};
  const chain=[];{let a=tilt*.8,o=P(TAIL[0]);for(let i=0;i<5;i++){a+=(i?6.5:4)*sin(T2-.7-i*.62);chain.push(turn(TAIL[i],a,o));o=chain[i](TAIL[i+1])}}
  const tail=p=>{let x=0,y=0,z=0;for(let i=0;i<5;i++){const a=TAIL[i],b=TAIL[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=cl(along(p,a,b),0,l),cx=a[0]+(b[0]-a[0])*u/l,cy=a[1]+(b[1]-a[1])*u/l,d=(p[0]-cx)**2+(p[1]-cy)**2,k=1/(d*d+4e4),q=chain[i](p);x+=q[0]*k;y+=q[1]*k;z+=k}return[x/z,y/z]};
  const torso=p=>{const a=P(p),c=C(p),h=HD(p),wc=1-smooth(415,575,p[1]),wh=1-smooth(-55,75,(p[1]-225)*.8+(p[0]-430)*.62);const x=mix(a[0],c[0],wc),y=mix(a[1],c[1],wc);return[mix(x,h[0],wh),mix(y,h[1],wh)]};
  const lb=leg(L.legb,fb,false),lf=leg(side?L.legs:L.legf,ff,true);
  return{f:{tail,...arm(A.armb,-Math.PI*.5-.15,false,cb),legb:lb,[side?'legs':'legf']:lf,torso,...arm(A.armf,Math.PI*.5-.15,true,cf)},swing:!ff.down,feet:[[lb([255,1004]),fb.y,104,40],[lf([side?566:616,side?1046:1050]),ff.y,side?104:84,44]],body:O[0]+sway}}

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
    const sd=(j,x,y,rx,ry)=>{for(let c=0;c<4;c++){pos[(sb+j*4+c)*2]=X(x+(c&1?rx:-rx));pos[(sb+j*4+c)*2+1]=Y(y+(c&2?ry:-ry))}};S.feet.forEach(([f,up,r,lift],j)=>sd(j,f[0],f[1]+up*lift+13,r*1.3*(1-.25*up),42));sd(2,S.body,(S.feet[0][0][1]+S.feet[0][1]*S.feet[0][3]+S.feet[1][0][1]+S.feet[1][1]*S.feet[1][3])/2,290,56);
    gl.uniform2f(ur,W,H);gl.bufferData(gl.ARRAY_BUFFER,pos,gl.DYNAMIC_DRAW);const sh0=idx.length-18;[[2,.5],[0,1-.65*S.feet[0][1]],[1,1-.65*S.feet[1][1]]].forEach(([j,m])=>{gl.uniform1f(um,1+m);gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,(sh0+j*6)*2)});gl.uniform1f(um,0);for(const q of parts)if(S.f[q.n])gl.drawElements(gl.TRIANGLES,q.c,gl.UNSIGNED_SHORT,q.i0*2)}};return api}
 return{make,back,SPEED,CYC,DIST:SPEED*CYC,STEP,pose,G}})();


/* where each cut-out sits on its sheet */
const PARTS={"c-head":[175,1,86.8,124.8],"c-bandana":[142,72,130,117],"c-uarm":[72,135,90,157],"c-uarm2":[250,160,73.1,146.3],"c-torso":[115,86,178,345],"c-farm":[68,232,110,184],"c-farm2":[270,245,97.8,174.8],"c-cape":[3,92,326.7,473.0],"c-thigh":[117,335,85,177],"c-thigh2":[222,325,78.8,166.2],"c-shin":[104,435,84,253],"c-shin2":[215,435,110,232],"d-tail":[0,-1,165,261],"d-head":[274,108,185,204],"d-crown":[327,87,98.6,61.2],"d-body":[91,127,340.3,256.4],"d-front":[239,251,104,211],"d-front2":[312,300,80,149],"d-back":[63,219,214.0,233.0],"d-back2":[23,216,214.0,233.0]};
const ART={"goblin":{"ground":594,"mid":160,"parts":[["m-goblin-uarm2",205,190,65,137],["m-goblin-knife",265,170,131,227],["m-goblin-farm2",245,285,129,160],["m-goblin-leg2",155,318,143.6,254.1],["m-goblin-leg",50,306,95.1,284.2],["m-goblin-torso",61,106,173.5,339.3],["m-goblin-head",89,-1,218,199],["m-goblin-uarm",25,132,133.6,138.4],["m-goblin-farm",8,258,93,206]]},"goat":{"ground":580,"mid":210,"parts":[["m-goat-tail",10,136,99,118],["m-goat-back2",68,262,109.2,265.1],["m-goat-front2",315,298,81.3,260.7],["m-goat-body",33,165,369.6,250.6],["m-goat-back",14,250,125.7,323.4],["m-goat-front",226,250,106.8,326.3],["m-goat-head",228,1,256,305]]},"dingo":{"ground":431,"mid":250,"parts":[["m-dingo-tail",2,190,152.1,125.6],["m-dingo-back2",175,188,172,233],["m-dingo-front2",352,217,104.9,214.6],["m-dingo-body",112,88,347.7,214.7],["m-dingo-back",76,180,123.5,251.9],["m-dingo-front",297,188,96.0,246.0],["m-dingo-head",355,-1,187,206],["m-dingo-collar",336,108,95.4,90.0],["m-dingo-bandana",310,86,154.2,198.8]]},"llama":{"ground":624,"mid":190,"parts":[["m-llama-tail",2,226,101.7,94.5],["m-llama-back2",62,284,99.8,312.6],["m-llama-front2",266,352,71,251],["m-llama-front",214,318,87.1,303.9],["m-llama-body",-16,106,405.0,502.2],["m-llama-back",2,292,107.1,335.6],["m-llama-head",232,38,187,165]]},"scatterer":{"ground":569,"mid":270,"parts":[["m-scatterer-far1",229,238,124.4,218.5],["m-scatterer-far2",231,245,114.5,220.2],["m-scatterer-tail",-3,315,127,84],["m-scatterer-body",43,88,352,305],["m-scatterer-leg1",1,298,182,265],["m-scatterer-leg2",207,291,90.2,279.3],["m-scatterer-leg3",255,298,149.9,239.1],["m-scatterer-arm2",262,200,151,241],["m-scatterer-knife",385,322,108,129],["m-scatterer-arm",325,184,166.6,195.0],["m-scatterer-head",327,-1,234,224]]},"grub":{"ground":592,"mid":240,"parts":[["m-grub-tail",16,72,110.2,216.6],["m-grub-front2",318,318,78.8,252.0],["m-grub-mid2",150,350,116.3,237.1],["m-grub-back",16,268,104.8,314.3],["m-grub-mid",232,362,114.2,230.7],["m-grub-front",290,296,93.1,296.9],["m-grub-body",23,95,397.8,472.5],["m-grub-head",286,3,176.4,171.5]]},"lion":{"ground":470,"mid":270,"parts":[["m-lion-tail",3,150,169.3,236.2],["m-lion-back2",188,250,86.4,213.1],["m-lion-front2",372,256,91.5,221.5],["m-lion-body",111,98,355.3,236.2],["m-lion-back",52,196,115.8,273.2],["m-lion-front",292,190,103,284],["m-lion-head",298,0,243,276]]},"swine":{"ground":508,"mid":285,"parts":[["m-swine-leg",150,300,91,259],["m-swine-leg2",355,296,114,255],["m-swine-ball",0,0,569,508],["m-swine-head",334,48,233.4,219.6],["m-swine-head2",299,253,223.3,210.1]]},"heather":{"ground":588,"mid":260,"parts":[["m-heather-uarm2",96,222,118.8,113.0],["m-heather-farm2",56,264,106.8,195.0],["m-heather-leg2",214,372,115.6,211.7],["m-heather-leg",350,322,113,268],["m-heather-body",98,62,335.7,291.1],["m-heather-tutu",222,160,296,276],["m-heather-ruff",51,41,214,230],["m-heather-head",4,6,178.5,213.4],["m-heather-head2",-6,-4,178.5,223.1],["m-heather-uarm",184,172,123.9,133.3],["m-heather-farm",146,268,102,201]]},"heatherf":{"ground":656,"mid":245,"parts":[["m-heatherf-whole",0,0,490,656],["m-heatherf-roar",118,8,173.8,259.6]]},"vespa":{"ground":549,"mid":285,"parts":[["m-vespa-farwing",211,1,148.9,218.3],["m-vespa-abdomen",269,236,294.9,250.3],["m-vespa-leg1",57,350,156,151],["m-vespa-leg4",264,310,308,226],["m-vespa-leg3",249,312,135.2,233.2],["m-vespa-leg2",24,298,215,242],["m-vespa-thorax",142,174,192.1,200.9],["m-vespa-head",-1,212,194,163],["m-vespa-wing2",288,162,214.6,81.3],["m-vespa-wing",268,12,298.9,205.8]]},"ralph":{"ground":430,"mid":290,"parts":[["m-ralph-arm2",68,142,116,174],["m-ralph-leg2",132,196,124,218],["m-ralph-body",94,113,485.4,339.1],["m-ralph-leg",248,262,144,170],["m-ralph-arm",108,168,97,154],["m-ralph-head",0,0,215,189],["m-ralph-head2",-14,-8,229,208]]}};
function make(host){
const STILL=matchMedia('(prefers-reduced-motion:reduce)').matches;
host.innerHTML='<svg data-el="world" viewBox="0 0 864 1152" aria-hidden="true"></svg><canvas data-el="juicer" aria-hidden="true"></canvas><svg data-el="top" viewBox="0 0 864 1152" aria-hidden="true"></svg>';
const $=id=>host.querySelector('[data-el="'+id+'"]');
const NS='http://www.w3.org/2000/svg';
const el=(tag,attrs={},parent)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent?.append(e);return e};
const mix=(a,b,k)=>a+(b-a)*k;
/* where things stand in the drawing, in its own 864 x 1152 pixels */
const FLOOR={1:{top:0,bot:398,feet:352,stair:[765,348],up:[790,262]},
             2:{top:398,bot:778,feet:722,stair:[758,728],up:[790,632]},
             3:{top:778,bot:1152,feet:1046,stair:[768,1042],up:[796,958]}};
const SPOT={carl:540,donut:626};

const S={mode:'campaign',floor:1,cleared:0,who:{carl:true,donut:true}};
const won=n=>S.mode==='campaign'&&n<=S.cleared;
const next=()=>Math.min(3,S.cleared+1);

/* ---------- the drawing: closed floors, the beaten art and gold light over each won floor ---------- */
const world=$('world'),defs=el('defs',{},world);
el('image',{href:PICS['img/closed.webp'],width:864,height:1152},world);
const grad=(id,stops,attrs)=>{const g=el('radialGradient',{id:'delve-'+id,...attrs},defs);for(const [o,c,a] of stops)el('stop',{offset:o,'stop-color':c,'stop-opacity':a},g)};
grad('gold',[[0,'#ffe29a',1],[.45,'#ffbe45',.55],[1,'#ffbe45',0]],{});
grad('puff',[[0,'#f2ead8',.95],[.6,'#cfc3ab',.7],[1,'#cfc3ab',0]],{});
const beat={},gold={},motes={};
for(const n of [1,2,3]){const f=FLOOR[n];
  const clip=el('clipPath',{id:'delve-band'+n},defs);el('rect',{x:0,y:f.top,width:864,height:f.bot-f.top},clip);
  beat[n]=el('g',{class:'fade','clip-path':`url(#delve-band${n})`,opacity:0},world);el('image',{href:PICS['img/beaten.webp'],width:864,height:1152},beat[n]);
  gold[n]=el('g',{class:'fade','clip-path':`url(#delve-band${n})`,opacity:0},world);
  el('rect',{x:0,y:f.top,width:864,height:f.bot-f.top,fill:'#ffb52e',opacity:.3,style:'mix-blend-mode:soft-light'},gold[n]);
  el('ellipse',{cx:690,cy:f.feet-90,rx:330,ry:240,fill:'url(#delve-gold)',opacity:.75,style:'mix-blend-mode:screen'},gold[n]);
  el('ellipse',{cx:360,cy:f.feet,rx:360,ry:80,fill:'url(#delve-gold)',opacity:.5,style:'mix-blend-mode:screen'},gold[n]);
  motes[n]=Array.from({length:16},(_,i)=>({e:el('circle',{r:2+i%3,fill:'#ffe9a8'},gold[n]),x:70+(i*211)%720,p:(i*.37)%1,v:.08+.02*(i%4)}));
}

/* ---------- Floor 1's two gates (painted over windows), which lift to let things through ---------- */
const GATES={gate:{cx:86,d:'M65 205A21 21 0 0 1 107 205V319L65 333Z',lifted:1},gate2:{cx:531,d:'M510 208A21 21 0 0 1 552 208V317L510 305Z',lifted:0}};
Object.entries(GATES).forEach(([name,g],i)=>{const c=el('clipPath',{id:'delve-in-'+name},defs);el('path',{d:g.d},c);
  g.bars=el('image',{href:PICS['img/gate'+i+'.webp'],x:g.cx-26,y:170,width:52,height:170},el('g',{'clip-path':`url(#delve-in-${name})`},world))});
/* left of each floor's edge is inside the wall or the rock, so whatever is there is hidden.
   out1r also hides what is beyond the right gate's jamb, for a trip that uses it */
const EDGE={1:65,2:45,3:52};
const clipBox=(id,n,left,right)=>el('rect',{x:left,y:FLOOR[n].top,width:right-left,height:FLOOR[n].bot-FLOOR[n].top},el('clipPath',{id:'delve-'+id},defs));
for(const n of [1,2,3])clipBox('out'+n,n,EDGE[n],864);
clipBox('out1r',1,EDGE[1],552);
/* what shows of something in Floor 2's doorway: the opening between the rock and the post, below the lintel */
el('path',{d:'M62 778L52 665L43 600L50 560L66 536H123V398H864V778Z'},el('clipPath',{id:'delve-door2'},defs));

/* ---------- the creatures ---------- */
const mobLayer=el('g',{},world);
const MOBS=[];

/* ---------- Floor 1's mobs, paper puppets: all face right, toward the crawlers, so none has to turn ---------- */
const front=el('g',{},$('top'));
/* where each joint is inside its own picture, as fractions of its width and height */
const PIV={leg:[.5,.12],leg2:[.5,.12],front:[.5,.14],front2:[.5,.14],back:[.5,.16],back2:[.5,.16],head:[.35,.82],
           uarm:[.72,.18],farm:[.55,.1],uarm2:[.3,.12],farm2:[.2,.12],
           mid:[.3,.14],mid2:[.3,.14],arm:[.12,.12],arm2:[.15,.1],leg1:[.8,.08],leg3:[.2,.08],far1:[.2,.1],far2:[.2,.1]};
const TAILS={goat:[.8,.75],dingo:[.9,.12],llama:[.85,.6],grub:[.75,.85],lion:[.9,.12],scatterer:[.8,.4]};
function puppetMob(name,at){
  const D=ART[name],g=el('g',{},at.front?front:mobLayer),shadow=el('ellipse',{fill:'#000',opacity:.4},g),body=el('g',{},g),J2={},part={};
  for(const [full,x,y,w,h] of D.parts){const key=full.slice(name.length+3);part[key]={full,x,y,w,h}}
  const joint2=(key,parent,keys=[key])=>{const p=part[key],pv=key==='tail'?TAILS[name]:PIV[key]||[.5,.5],px=p.x+p.w*pv[0],py=p.y+p.h*pv[1],j=el('g',{},parent);
    J2[key]=(a,dx=0,dy=0)=>j.setAttribute('transform',`translate(${dx.toFixed(2)} ${dy.toFixed(2)}) rotate(${a.toFixed(2)} ${px} ${py})`);for(const k of keys)art(part[k].full,j,[part[k].x,part[k].y,part[k].w,part[k].h]);return j};
  if(name==='goblin'){const u2=joint2('uarm2',body);const f2=el('g',{},u2);{const p=part.farm2,px=p.x+p.w*.2,py=p.y+p.h*.12;J2.farm2=a=>f2.setAttribute('transform',`rotate(${a} ${px} ${py})`);art(part.knife.full,f2,[part.knife.x,part.knife.y,part.knife.w,part.knife.h]);art(p.full,f2,[p.x,p.y,p.w,p.h])}
    joint2('leg2',body);joint2('leg',body);const chest=el('g',{},body);art(part.torso.full,chest,[part.torso.x,part.torso.y,part.torso.w,part.torso.h]);joint2('head',chest);const u=joint2('uarm',chest);joint2('farm',u);J2.chest=dy=>chest.setAttribute('transform',`translate(0 ${dy.toFixed(2)})`)}
  else if(name==='scatterer'){for(const key of ['far1','far2','tail'])joint2(key,body);const chest=el('g',{},body);art(part.body.full,chest,[part.body.x,part.body.y,part.body.w,part.body.h]);J2.body=dy=>chest.setAttribute('transform',`translate(0 ${dy.toFixed(2)})`);
    for(const key of ['leg1','leg2','leg3','arm2'])joint2(key,body);
    /* the bone knife rides in the claw of the front arm */
    const ar=joint2('arm',body);art(part.knife.full,ar,[part.knife.x,part.knife.y,part.knife.w,part.knife.h]);ar.append(ar.firstChild);joint2('head',body)}
  else{for(const [full] of D.parts){const key=full.slice(name.length+3);if(key==='body'){const b=el('g',{},body);art(full,b,[part.body.x,part.body.y,part.body.w,part.body.h]);J2.body=dy=>b.setAttribute('transform',`translate(0 ${dy.toFixed(2)})`)}
      else if(key==='head')joint2('head',body,['head','collar','bandana'].filter(k=>part[k]));else if(key!=='collar'&&key!=='bandana')joint2(key,body)}}
  return{name,floor:at.floor||1,g,shadow,body,J:J2,D,at,x:at.x,y:at.y,alpha:1,spit:name==='llama'?el('circle',{r:5,fill:'#cfe8b0',opacity:0},front):null};
}
const art=(name,parent,at)=>{const [x,y,w,h]=at||PARTS[name];return el('image',{href:PICS['img/'+name+'.webp'],x,y,width:w,height:h},parent)};
/* each moves as before; where it stands, how big it is there and what it is doing come from its trip */
function posePuppet(m,q,t){
  const walk=q.walk,a=q.a,hit=a?sin(cl((a-.45)/.35)*Math.PI):0,wind=a?sin(cl(a/.5)*Math.PI/2)*(1-cl((a-.45)/.2)):0;
  const ph=t*9,s=sin(ph)*walk,b=sin(t*2.4+m.at.off),J=m.J;
  const x=q.x+(m.name==='goat'?hit*26:m.name==='dingo'?hit*18:0)*q.k*q.dir,y=q.y;
  if(m.name==='scatterer'){const skit=sin(t*19)*walk;J.leg1(-13*skit);J.leg2(13*skit);J.leg3(-13*skit);J.far1(11*skit);J.far2(-11*skit);J.tail(7*sin(t*5));J.body(1.5*b+hit*8);
    J.arm(-44*wind+20*hit+3*b);J.arm2(a?14*sin(t*22):4*sin(t*3.3));J.head(5*sin(t*2.7)+3*sin(t*11)*(sin(t*.9)>.4))}
  else if(m.name==='goblin'){J.leg(-18*s);J.leg2(18*s);J.chest(1.8*b+hit*6);J.head(3*sin(t*1.7)+(a>.7?5*sin(t*30):0));
    J.uarm(10*s+3*b);J.farm(-8*wind);J.uarm2(-10*s-62*wind+22*hit);J.farm2(-30*wind+18*hit)}
  else if(m.name==='grub'){J.front(-16*s);J.back(16*s);J.front2(16*s);J.back2&&J.back2(-16*s);J.mid(-22*sin(ph+1.6)*walk);J.mid2(-22*sin(ph+3.2)*walk);J.body(2*b*(1-walk));
    J.head(4*sin(t*2)-14*wind+17*hit+(a>.55?3*sin(t*36):0),hit*14,wind*-10);J.tail(9*sin(t*2.2)+(a?14*wind:0))}
  else if(m.name==='lion'){J.front(-15*s-(a&&a>.45?24*hit:0));J.back(15*s);J.back2(-15*s);J.front2(15*s);J.body(1.8*b*(1-walk)+wind*8);
    const roar=a>.45&&a<.85?sin(t*40)*2.5:0;J.head(2*sin(t*1.4)+10*wind-13*hit+roar,hit*12,wind*10);J.tail(10*sin(t*1.9)+(a?16*wind:0))}
  else{const amp=m.name==='goat'?17:19,paw=m.name==='goat'&&a&&a<.45?-28*Math.max(0,sin(a*28)):0;
    J.front(-amp*s+paw);J.back2(-amp*s);J.back(amp*s);J.front2(amp*s);J.body(1.6*b*(1-walk)+(m.name==='dingo'?wind*9:0));
    if(m.name==='goat')J.head(30*(a?cl((a-.3)/.2)*(1-cl((a-.8)/.2)):0)+2.5*b,0,(a?8:0));
    if(m.name==='dingo')J.head(2*b+6*wind-13*hit+(a>.5?3*sin(t*34):0),wind*-4+hit*8,wind*9);
    if(m.name==='llama'){J.head(2.5*sin(t*1.3)-16*wind+13*hit,0,b)
      const f=a?cl((a-.62)/.3):0;m.spit.setAttribute('opacity',f>0&&f<1?m.alpha:0);m.spit.setAttribute('cx',x+q.dir*(40+95*f));m.spit.setAttribute('cy',y-102-30*sin(f*Math.PI)+70*f*f)}
    J.tail(m.name==='dingo'?5*sin(t*2)+(a?12:0):11*sin(t*3.1+m.at.off)*(.4+.6*(sin(t*.7)>.3)))}
  const k=m.at.scale*q.k;m.x=x;m.y=y;
  m.body.setAttribute('transform',`translate(${x.toFixed(1)} ${(y-Math.abs(s)*3).toFixed(1)}) scale(${k*q.dir} ${k}) translate(${-m.D.mid} ${-m.D.ground})`);
  m.shadow.setAttribute('cx',x);m.shadow.setAttribute('cy',y);m.shadow.setAttribute('rx',k*m.D.mid*.78);m.shadow.setAttribute('ry',9*q.k);
}
/* the Ball of Swine rolls out, stops to squeal, then rolls on */
const SW={k:.215,r:58};
function swineMob(){
  const D=ART.swine,g=el('g',{},front),shadow=el('ellipse',{fill:'#000',opacity:.4},g),body=el('g',{},g),P={};
  for(const [full,x,y,w,h] of D.parts){const j=el('g',{},body);art(full,j,[x,y,w,h]);P[full.slice(8)]={j,x,y,w,h}}
  const nod=(key,a,px,py)=>{const p=P[key];p.j.setAttribute('transform',`rotate(${a.toFixed(2)} ${p.x+p.w*px} ${p.y+p.h*py})`)};
  let turned=0,was=null;
  return{name:'swine',floor:1,g,alpha:1,out:0,x:0,y:0,pose(m,q,t){
    const still=q.a?sin(q.a*Math.PI):0,r=SW.r*q.k,hop=Math.abs(sin(t*9))*9*still*q.k;
    if(was!==null&&Math.abs(q.x-was)<30)turned+=(q.x-was)/r*57.3;was=q.x;m.x=q.x;m.y=q.y;
    nod('head',-14*still*(1+sin(t*13))/2,.25,.7);nod('head2',11*still*(1+sin(t*13+2))/2,.25,.7);nod('leg',34*sin(t*15)*still,.5,.1);nod('leg2',34*sin(t*15+2.4)*still,.5,.1);
    body.setAttribute('transform',`translate(${q.x.toFixed(1)} ${(q.y-r-hop).toFixed(1)}) rotate(${turned.toFixed(1)}) scale(${(SW.k*q.k).toFixed(4)}) translate(-285 -254)`);
    shadow.setAttribute('cx',q.x);shadow.setAttribute('cy',q.y);shadow.setAttribute('rx',r*.9);shadow.setAttribute('ry',10*q.k)}};
}
/* Heather skates out of the tent at you, rears up and roars, then turns side-on and skates away into the dark */
function heatherMob(){
  const D=ART.heather,g=el('g',{},front),shadow=el('ellipse',{fill:'#000',opacity:.4},g),body=el('g',{},g),J2={},P={};
  for(const [full,x,y,w,h] of D.parts){const key=full.slice(10),j=el('g',{},body);P[key]=art(full,j,[x,y,w,h]);
    const pv={uarm2:[.7,.15],farm2:[.6,.12],leg2:[.5,.1],leg:[.45,.12],head:[.75,.75],head2:[.75,.75],uarm:[.75,.2],farm:[.65,.12],tutu:[.5,.5],ruff:[.5,.5],body:[.6,.7]}[key],px=x+w*pv[0],py=y+h*pv[1];
    J2[key]=(a,dy=0)=>j.setAttribute('transform',`translate(0 ${dy.toFixed(2)}) rotate(${a.toFixed(2)} ${px} ${py})`)}
  const F=ART.heatherf,fg=el('g',{},g),fp={};for(const [full,x,y,w,h] of F.parts)fp[full.slice(11)]=art(full,fg,[x,y,w,h]);
  return{name:'heather',floor:3,g,alpha:1,out:0,x:0,y:0,pose(m,q,t){
    /* head on when it comes out of the dark at the back, and to roar; side-on for the rest */
    const facing=q.phase==='act'||(q.phase!=='out'&&!q.side),roar=q.a?sin(q.a*Math.PI):0,b=sin(t*2.2),x=q.x,y=q.y;
    m.x=x;m.y=y;body.style.display=facing?'none':'';fg.style.display=facing?'':'none';
    shadow.setAttribute('cx',x);shadow.setAttribute('cy',y);shadow.setAttribute('rx',66*q.k);shadow.setAttribute('ry',11*q.k);
    if(facing){const w=sin(t*6)*q.walk,k=.262*q.k;fp.roar.style.display=roar>.25?'':'none';
      fg.setAttribute('transform',`translate(${(x+9*w).toFixed(1)} ${(y-Math.abs(w)*3).toFixed(1)}) rotate(${(3.5*w+(roar?sin(t*34)*1.2*roar:0)).toFixed(2)}) scale(${(k*(1+.05*roar)).toFixed(4)} ${(k*(1+.07*roar+.008*b)).toFixed(4)}) translate(${-F.mid} ${-F.ground})`);return}
    const stride=sin(t*6.5);P.head.style.display='';P.head2.style.display='none';
    J2.leg(14*stride,-Math.max(0,stride)*16);J2.leg2(-14*stride,-Math.max(0,-stride)*16);J2.body(2*stride);J2.tutu(5*sin(t*8));J2.ruff(2*b);J2.head(2*stride);J2.head2(0);
    J2.uarm(-9*stride);J2.farm(-9*stride);J2.uarm2(9*stride);J2.farm2(9*stride);
    const k=.27*q.k;body.setAttribute('transform',`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(-k*q.dir).toFixed(4)} ${k.toFixed(4)}) translate(${-D.mid} ${-D.ground})`)}};
}
/* the Vespa hovers on buzzing wings, then swoops and jabs with its sting */
function vespaMob(){
  const D=ART.vespa,g=el('g',{},front),shadow=el('ellipse',{fill:'#000',opacity:.35},g),body=el('g',{},g),J2={};
  const PV={farwing:[.08,.93],wing:[.05,.93],wing2:[.06,.85],abdomen:[.1,.3],head:[.85,.35],thorax:[.5,.5],leg1:[.85,.1],leg2:[.75,.1],leg3:[.15,.08],leg4:[.08,.1]};
  for(const [full,x,y,w,h] of D.parts){const key=full.slice(8),j=el('g',{},body),px=x+w*PV[key][0],py=y+h*PV[key][1];art(full,j,[x,y,w,h]);if(key.includes('wing'))j.setAttribute('opacity',.88);
    J2[key]=(a,sy=1)=>j.setAttribute('transform',`translate(${px} ${py}) rotate(${a.toFixed(2)}) scale(1 ${sy.toFixed(3)}) translate(${-px} ${-py})`)}
  return{name:'vespa',floor:2,g,alpha:1,out:0,x:0,y:0,pose(m,q,t){
    const jab=q.a>.3&&q.a<.9?sin((q.a-.3)/.6*Math.PI):0,beat=sin(t*44),k=.27*q.k;
    const x=q.x+46*jab*q.k*q.dir,y=q.y-(142-16*sin(t*2.3)-5*sin(t*5.1)-62*jab)*q.k;
    J2.wing(-16+24*beat,.82+.18*Math.abs(beat));J2.wing2(8*sin(t*44+1));J2.farwing(-14+22*sin(t*44+2),.85);
    J2.abdomen(-4*sin(t*3)+34*jab);J2.head(4*sin(t*2.7)-10*jab);J2.thorax(0);J2.leg1(9*sin(t*4)-22*jab);J2.leg2(9*sin(t*4+1)-22*jab);J2.leg3(8*sin(t*3.4+2)+10*jab);J2.leg4(8*sin(t*3.4+3)+14*jab);
    m.x=q.x;m.y=q.y;body.setAttribute('transform',`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(-k*q.dir).toFixed(4)} ${k.toFixed(4)}) rotate(${(-7*jab).toFixed(1)}) translate(-285 -300)`);
    shadow.setAttribute('cx',q.x);shadow.setAttribute('cy',q.y);shadow.setAttribute('rx',(48+10*jab)*q.k);shadow.setAttribute('ry',8*q.k)}};
}
/* Ralph hops out, goes frenzied, then hops on his way */
function ralphMob(){
  const D=ART.ralph,g=el('g',{},front),shadow=el('ellipse',{fill:'#000',opacity:.4},g),body=el('g',{},g),J2={},P={};
  const PV={arm2:[.62,.2],leg2:[.6,.2],body:[.45,.6],leg:[.62,.24],arm:[.6,.2],head:[.82,.72],head2:[.82,.72]};
  for(const [full,x,y,w,h] of D.parts){const key=full.slice(8),j=el('g',{},body),px=x+w*PV[key][0],py=y+h*PV[key][1];P[key]=art(full,j,[x,y,w,h]);
    J2[key]=(a,dx=0,dy=0)=>j.setAttribute('transform',`translate(${dx.toFixed(2)} ${dy.toFixed(2)}) rotate(${a.toFixed(2)} ${px} ${py})`)}
  return{name:'ralph',floor:2,g,alpha:1,out:0,x:0,y:0,pose(m,q,t){
    const hop=q.walk?Math.abs(sin(t*6.5)):0,mad=q.a?cl(q.a*5)*cl((1-q.a)*5):0,b=sin(t*2.6),k=.29*q.k,kick=hop;
    P.head.style.display=mad>.4?'none':'';P.head2.style.display=mad>.4?'':'none';
    J2.leg(-30*kick);J2.leg2(-26*kick);J2.arm(34*kick+mad*(16+24*sin(t*23)));J2.arm2(30*kick+mad*(16+24*sin(t*23+2.6)));J2.body(0,0,1.6*b*(1-hop));
    const head=mad*4*sin(t*37)-7*kick,thrust=-16*mad;J2.head(head,thrust,1.4*b);J2.head2(head+6*mad,thrust,1.4*b);
    m.x=q.x;m.y=q.y;body.setAttribute('transform',`translate(${(q.x+mad*2.5*sin(t*41)).toFixed(1)} ${(q.y-30*hop*q.k).toFixed(1)}) scale(${(-k*q.dir).toFixed(4)} ${k.toFixed(4)}) rotate(${(9*kick).toFixed(1)}) translate(${-D.mid} ${-D.ground})`);
    shadow.setAttribute('cx',q.x);shadow.setAttribute('cy',q.y);shadow.setAttribute('rx',((72-18*hop)*q.k).toFixed(1));shadow.setAttribute('ry',11*q.k)}};
}
const puppet=(name,floor,scale,off=0)=>puppetMob(name,{scale,floor,off,front:true});
const M={llama:puppet('llama',1,.185,1.5),goat:puppet('goat',1,.17,6),swine:swineMob(),scatterer:puppet('scatterer',1,.15,3),goblin:puppet('goblin',1,.2),dingo:puppet('dingo',1,.2,4),
         ralph:ralphMob(),vespa:vespaMob(),grub:puppet('grub',2,.235,2),lion:puppet('lion',3,.25,5),heather:heatherMob()};
/* the rulebook deals these on every floor: the Goblin and Chilly Goat from the crawlers' own decks, the Danger Dingo with the extras */
for(const n of [2,3])Object.assign(M,{['goblin'+n]:puppet('goblin',n,.2,n),['goat'+n]:puppet('goat',n,.17,6+n),['dingo'+n]:puppet('dingo',n,.2,4+n)});
MOBS.push(...Object.values(M));
for(const m of MOBS){m.out=0;m.g.style.clipPath=`url(#delve-out${m.floor})`}

/* ---------- the trips: out of one hole, a stop to do their thing, into another, picked at random.
   The stop always lies between the two, so a mob faces one way the whole trip and never walks backwards ---------- */
/* k: how big things are at that depth. A side hole hides things behind its edge, a far one fades them into the dark */
const HOLE={
  gate:{x:-45,y:332,k:.8,side:true,door:'gate'},arch:{x:266,y:262,k:.36},gate2:{x:612,y:316,k:.76,side:true,door:'gate2'},
  door:{x:-60,y:662,k:.7,side:true,via:{x:196,y:668,k:.76},clip:'door2'},tunnel:{x:352,y:606,k:.42},ledge:{x:222,y:620,k:.46},scaffold:{x:522,y:624,k:.46},
  rocks:{x:-55,y:1038,k:.85,side:true},tent:{x:320,y:1000,k:.55},wagon:{x:466,y:992,k:.5}};
const TRIP={lead:.7,in:3.4,act:2.6,out:3.3};
const LENGTH=TRIP.lead+TRIP.in+TRIP.act+TRIP.out;
/* a floor's lanes take turns through its queue, so it never shows more mobs than it has lanes */
const FLOORS={1:{queue:['llama','goat','swine','scatterer','goblin','dingo'],holes:['gate','arch','gate2'],stops:[{x:178,y:368},{x:310,y:364},{x:392,y:370}],next:0},
              2:{queue:['ralph','goblin2','grub','goat2','vespa','dingo2'],holes:['door','tunnel','scaffold'],stops:[{x:250,y:734},{x:330,y:694},{x:415,y:736}],next:0},
              3:{queue:['lion','goblin3','heather','goat3','dingo3'],holes:['rocks','tent','wagon'],stops:[{x:200,y:1052},{x:265,y:1048},{x:425,y:1054}],next:0}};
/* every way there is to cross a floor without turning round */
function routes(floor,name){
  const F=FLOORS[floor],list=[],flies=name==='vespa';
  const holes=flies?['ledge','tunnel','scaffold']:F.holes,stops=flies?F.stops.filter(s=>s.x>=300):F.stops;
  for(const a of holes)for(const b of holes)for(const stop of stops){
    const A=HOLE[a],B=HOLE[b],one=stop.x-A.x,two=B.x-stop.x;
    if(a===b||Math.abs(one)<40||Math.abs(two)<40||one*two<0)continue;
    list.push({a,b,stop,dir:one>0?1:-1});
  }
  return list;
}
const pickOne=list=>list[Math.floor(Math.random()*list.length)];
/* feet in the same spot look like one walking through the other. Passing in front or behind, farther apart in depth than
   this, reads fine, and the hornet is in the air */
const HALF={llama:55,goat:55,swine:55,scatterer:50,goblin:45,dingo:60,ralph:80,grub:75,lion:75,heather:70,juicer:70},DEPTH=22,STEP_AHEAD=.25;
const touch=(a,an,b,bn)=>Math.abs(a.x-b.x)<(HALF[an]+HALF[bn])*.85&&Math.abs(a.y-b.y)<DEPTH;
const real=name=>name.replace(/\d$/,'');
const solid=q=>q&&q.shown>.3;
/* Juicer as he will be over the next trip's length, in steps */
function juicerAhead(J){const sim={...J},out=[];for(let s=0;s<=LENGTH;s+=STEP_AHEAD){out.push(sim.state==='rest'||sim.alpha<=.3?null:{x:sim.x,y:sim.y,k:tall(sim.y)/196});stepJuicer(STEP_AHEAD,sim)}return out}
/* how many steps of this way would have its feet in someone else's */
function crowding(l,way){
  if(real(l.who)==='vespa')return 0;
  const others=LANES.filter(o=>o!==l&&o.floor===l.floor&&o.way&&real(o.who)!=='vespa'),ju=l.floor===1&&!won(1)?juicerAhead(JU):null;
  let n=0,i=0;
  for(let s=0;s<=LENGTH;s+=STEP_AHEAD,i++){const q=stage(way,l.who,s);if(!solid(q))continue;
    if(ju&&ju[i]&&touch(q,real(l.who),ju[i],'juicer'))n++;
    for(const o of others){if(o.u+s>=LENGTH)continue;const r=stage(o.way,o.who,o.u+s);if(solid(r)&&touch(q,real(l.who),r,real(o.who)))n++}}
  return n;
}
/* a new way for this lane: not the last one, not into the other lane's stop, not through a hole Juicer is using */
function route(l){
  let list=routes(l.floor,l.who);
  const other=LANES.find(o=>o!==l&&o.floor===l.floor&&o.way),busy=l.floor===1&&!won(1)?JU.state==='come'?[JU.from]:JU.state==='leave'?[JU.door]:[]:[];
  const prefer=list.filter(r=>!busy.includes(r.a)&&!busy.includes(r.b)&&r.a!==l.prev&&!(other&&(Math.abs(r.stop.x-other.way.stop.x)<150||r.a===other.way.a)));
  const open=prefer.length?prefer:list.filter(r=>!busy.includes(r.a)&&!busy.includes(r.b)),scored=open.map(r=>[r,crowding(l,r)]),least=Math.min(...scored.map(s=>s[1]));
  /* after a long wait, the least crowded way will do */
  return least>0&&l.held<20?null:pickOne(scored.filter(s=>s[1]===least).map(s=>s[0]))??null;
}
const LANES=[{floor:1,u:2,still:0,held:9},{floor:2,u:5.2,still:0,held:9},{floor:2,u:.2,still:-160,held:9},{floor:3,u:3.6,still:0,held:9}];
/* where a trip has got to after u seconds */
function stage(way,name,u){
  const A=HOLE[way.a],B=HOLE[way.b],there={...way.stop,k:1},t1=TRIP.lead,t2=t1+TRIP.in,t3=t2+TRIP.act;
  const between=(p,r,f)=>({x:mix(p.x,r.x,f),y:mix(p.y,r.y,f),k:mix(p.k,r.k,f)});
  /* a hole with a corner to turn: by way of it, at one pace over both legs */
  const along=(p,r,f,via)=>{if(!via)return between(p,r,f);const one=Math.hypot(via.x-p.x,via.y-p.y),two=Math.hypot(r.x-via.x,r.y-via.y),d=f*(one+two);return d<one?between(p,via,d/one):between(via,r,(d-one)/two)};
  const base={dir:way.dir,side:!!A.side,walk:0,a:0,door:null};
  if(u<t1)return{...base,...between(A,there,0),phase:'lead',shown:0,door:A.door};
  if(u<t2){const f=(u-t1)/TRIP.in;return{...base,...along(A,there,f,A.via),walk:1,phase:'in',shown:A.side?1:cl(f/.3),door:f<.75?A.door:null}}
  if(u<t3)return{...base,...there,a:Math.max(.001,(u-t2)/TRIP.act),phase:'act',shown:1};
  const f=cl((u-t3)/TRIP.out);return{...base,...along(there,B,f,B.via),walk:1,phase:'out',shown:B.side?1:1-cl((f-.6)/.4),door:f>.25?B.door:null};
}
/* Juicer shares the arch and the gates with the others, so he waits while one of them is using his */
const inUse=name=>{const l=LANES[0],w=l.way;if(won(1)||!w)return false;return(w.a===name&&l.u<TRIP.lead+TRIP.in*.6)||(w.b===name&&l.u>TRIP.lead+TRIP.in*.5&&l.u<LENGTH)};
/* the next in the queue sets off once it has a clear way; the other lane's pick is passed over */
function send1(l){const F=FLOORS[l.floor],taken=LANES.filter(o=>o!==l&&o.floor===l.floor&&o.way).map(o=>o.who);
  let i=0;while(taken.includes(F.queue[(F.next+i)%F.queue.length])&&i<F.queue.length)i++;
  l.who=F.queue[(F.next+i)%F.queue.length];const way=route(l);
  if(!way)return;F.next+=i+1;l.way=way;l.prev=way.a;l.u=l.begun?0:l.u;l.begun=true;l.held=0}
function move(dt){
  const t=STILL?6:T,open=new Set();
  for(const m of MOBS)if(!poofing[m.floor]&&!won(m.floor)){m.out=0;if(m.spit)m.spit.setAttribute('opacity',0)}
  for(const l of LANES){
    if(won(l.floor))continue;
    if(l.way){l.u+=dt;if(l.u>=LENGTH){l.way=null;l.held=0;l.retry=0}}
    if(!l.way){l.held=(l.held||0)+dt;l.retry=(l.retry||0)-dt;if(l.retry<=0||!l.begun){l.retry=.5;send1(l)}if(!l.way)continue}
    const m=M[l.who],q=stage(l.way,l.who,STILL?TRIP.lead+TRIP.in+1:l.u);
    if(STILL)q.x+=l.still;
    if(q.door)open.add(q.door);
    m.out=q.shown;m.pose?m.pose(m,q,t):posePuppet(m,q,t);
    const hide=l.way.a==='gate2'||l.way.b==='gate2'?'out1r':HOLE[l.way.a].clip||HOLE[l.way.b].clip||'out'+l.floor;
    if(m.hide!==hide){m.hide=hide;m.g.style.clipPath=`url(#delve-${hide})`}
    /* on Floor 1 whatever is farther back than Juicer goes behind it */
    const layer=m.floor===1&&m.y<JU.y-4?mobLayer:front;if(m.g.parentNode!==layer)layer.append(m.g);
  }
  if(!won(1)&&JU.state==='leave'&&Math.abs(EXIT[JU.door].jamb-JU.x)<130)open.add(JU.door);
  if(!won(1)&&JU.state==='come'&&JU.from==='gate'&&JU.x<EXIT.gate.jamb+130)open.add('gate');
  for(const [name,g] of Object.entries(GATES)){
    g.lifted=STILL?0:g.lifted+cl((open.has(name)?1:0)-g.lifted,-dt*1.8,dt*1.8);
    g.bars.setAttribute('transform',`translate(0 ${(-150*ease(g.lifted)).toFixed(1)})`);
  }
}

/* ---------- Juicer: the shipped mesh, walking at you down the corridor, curling, then off to the side ---------- */
const cv=$('juicer'),sk=SKIN.make(cv,SKINS.juicer,PICS['img/skin-juicer.webp'],null);
const CURL=1.75,curl=q=>q<=0||q>=CURL?0:q<.55?ease(q/.55):q<.85?1:1-ease((q-.85)/.9);
const JU={state:'come',from:'gate',face:1,t:0,d:0,x:-35,y:332,alpha:1},REST=5;
const HORIZON=215,SPOTJ=328,SPOTX=300,tall=y=>196*(y-HORIZON)/(352-HORIZON);
/* his pacing, as [from, to]: on to the right first, the way he came in, then back. Between walks he stands front on
   for a moment and turns there. face: 1 right, -1 left */
const PACE=[[[SPOTX,328],[430,331]],[[430,331],[236,336]]],STAND=.9;
const heading=leg=>Math.sign(PACE[leg][1][0]-PACE[leg][0][0]);
/* the two ways in, taken in turn: from the dark at the back, or crouching through the left gate */
const START={gate:{x:-35,y:332,alpha:1},arch:{x:266,y:258,alpha:0}};
/* x: where he is out of sight; jamb: the near edge of the gate, by which he is fully crouched; open: what shows of him,
   the room and the gate's own arch, in the drawing's pixels */
const arch=(cx,sp,turn)=>Array.from({length:9},(_,i)=>{const a=(turn?i:8-i)/8*Math.PI;return[cx+21*cos(a),sp-21*sin(a)]});
const EXIT={gate:{x:-35,y:332,jamb:107,open:[[864,0],[107,0],...arch(86,205,true),[65,1152],[864,1152]]},
  gate2:{x:648,y:312,jamb:510,open:[[0,0],[510,0],...arch(531,208,false),[552,1152],[0,1152]]}};
const cut=pts=>`polygon(${pts.map(([x,y])=>`${(x/8.64).toFixed(2)}% ${(y/11.52).toFixed(2)}%`).join(',')})`;
/* would what he is about to do put his feet in the Floor 1 mob's? */
function inTheWay(next){
  const l=LANES[0];if(won(1)||!l.way||real(l.who)==='vespa')return false;
  const sim={...JU,...next};
  for(let s=0;l.u+s<LENGTH;s+=STEP_AHEAD){stepJuicer(STEP_AHEAD,sim);if(sim.state==='rest')break;
    const r=stage(l.way,l.who,l.u+s);if(solid(r)&&sim.alpha>.3&&touch({x:sim.x,y:sim.y,k:tall(sim.y)/196},'juicer',r,real(l.who)))return true}
  return false;
}
/* J is Juicer, or a copy of him being run ahead, which neither waits for anyone nor looks further */
function stepJuicer(dt,J=JU){
  const live=J===JU,used=n=>live&&inUse(n),wait=next=>live&&(J.waited=(J.waited||0)+dt)<8&&inTheWay(next);
  J.t+=dt;const h=tall(J.y),px=SKIN.SPEED*h/977;
  if(J.state==='come'){J.face=1;J.d+=SKIN.SPEED*dt;
    if(J.from==='gate'){const D=EXIT.gate;J.x+=px*dt;J.y=mix(D.y,SPOTJ,cl((J.x-D.jamb)/(SPOTX-D.jamb)));J.duck=ease(cl(1-(J.x-D.jamb-10)/80))}
    else{J.y=Math.min(SPOTJ,J.y+px*.45*dt);J.x=mix(266,SPOTX,cl((J.y-258)/(SPOTJ-258)));J.alpha=Math.min(1,J.t/1.2)}
    if(J.from==='gate'?J.x>=SPOTX:J.y>=SPOTJ){J.x=SPOTX;J.y=SPOTJ;J.duck=0;J.state='curl';J.t=0;J.leg=0}}
  else if(J.state==='curl'){if(J.t>3*(CURL+.15)+1.2&&!wait({state:'pace',t:0,f:0})){J.state='pace';J.t=0;J.f=0;J.waited=0}}
  else if(J.state==='pace'){const [from,to]=PACE[J.leg];J.face=heading(J.leg);J.d+=SKIN.SPEED*dt;J.f=Math.min(1,J.f+px*dt/Math.abs(to[0]-from[0]));J.x=mix(from[0],to[0],J.f);J.y=mix(from[1],to[1],J.f);
    /* the door he will leave by is picked as he stops: the left one when the crawlers are standing by the right one */
    if(J.f>=1){J.state='stand';J.t=0;J.door=S.floor===1?'gate':pickOne(['gate','gate2'])}}
  else if(J.state==='stand'){const last=J.leg===PACE.length-1;if(J.t>STAND/2)J.face=last?Math.sign(EXIT[J.door].x-J.x):heading(J.leg+1);
    if(J.t>STAND){if(!last){if(!wait({state:'pace',leg:J.leg+1,t:0,f:0})){J.leg++;J.state='pace';J.t=0;J.f=0;J.waited=0}}
      else{if(S.floor===1)J.door='gate';if(!used(J.door)&&!wait({state:'leave',t:0,fromX:J.x,fromY:J.y})){J.state='leave';J.t=0;J.fromX=J.x;J.fromY=J.y;J.waited=0}}}}
  else if(J.state==='leave'){const D=EXIT[J.door],way=Math.sign(D.x-J.fromX);J.face=way;J.d+=SKIN.SPEED*dt;J.x+=way*px*dt;
    J.y=mix(J.fromY,D.y,cl((J.x-J.fromX)/(D.jamb-J.fromX)));J.duck=ease(cl(1-(way*(D.jamb-J.x)-10)/80));
    if(way*(J.x-D.x)>=0){J.state='rest';J.t=0;J.alpha=0;J.duck=0}}
  else if(J.t>REST){const other=J.from==='gate'?'arch':'gate',from=[other,J.from].find(n=>!used(n));
    const go=from&&{state:'come',from,face:1,t:0,d:0,duck:from==='gate'?1:0,...START[from]};if(go&&!wait(go))Object.assign(J,go,{waited:0})}
}
function drawJuicer(t){
  if(!sk)return;const W=cv.clientWidth,H=cv.clientHeight;if(!W)return;
  if(won(1)&&!poofing[1]){sk.clear();return}
  const s=W/864,k=tall(JU.y)/977*s,gated=JU.state==='come'&&JU.from==='gate',side=gated||JU.state==='leave'||JU.state==='pace';
  let cf=0,cb=0;if(JU.state==='curl'){const a=JU.t-.3,n=CURL+.15;cf=Math.max(curl(a),curl(a-2*n));cb=Math.max(curl(a-n),curl(a-2*n))}
  cv.style.opacity=won(1)?0:JU.alpha;cv.style.clipPath=JU.state==='leave'?cut(EXIT[JU.door].open):gated?cut(EXIT.gate.open):'';
  sk.draw(W,H,JU.x*s,JU.y*s,k,JU.face,{w:JU.d/SKIN.DIST,t,rate:JU.state==='come'||side?1:0,cf,cb,side,duck:JU.duck||0,box:[0,0,W,H],tint:[.96,.92,.86,cl((SPOTJ-JU.y)/70)*.45],ahead:q=>side?[-q,0]:[0,q*.45]});
}

/* ---------- Carl and Donut: paper puppets ---------- */
const top=$('top'),RIG=PARTS;
const dim={},ring=el('rect',{x:8,width:848,rx:26,fill:'none',stroke:'#fff','stroke-width':6,opacity:.9},top);
for(const n of [1,2,3]){const f=FLOOR[n];dim[n]=el('rect',{class:'fade',x:0,y:f.top,width:864,height:f.bot-f.top,fill:'#000',opacity:0},top)}
const puffs=el('g',{},top);

/* a joint: a group that turns about one point of the whole figure */
const joint=(parent,px,py)=>{const g=el('g',{},parent);g.turn=(a,dy=0)=>g.setAttribute('transform',`translate(0 ${dy.toFixed(2)}) rotate(${a.toFixed(2)} ${px} ${py})`);return g};
/* every face of one head sits in the same place, and one shows at a time */
const faces=(parent,list)=>{const made={};for(const [key,name,at] of list){made[key]=art(name,parent,at);made[key].style.display='none'}let now='';return key=>{if(key===now)return;if(now)made[now].style.display='none';made[key].style.display='';now=key}};

function carl(body){
  const cape=joint(body,214,120);art('c-cape',cape);
  const up2=joint(body,275,180);art('c-uarm2',up2);const low2=joint(up2,296,268);art('c-farm2',low2);
  const hip2=joint(body,255,362);art('c-thigh2',hip2);const knee2=joint(hip2,262,482);art('c-shin2',knee2);
  const hip=joint(body,158,368);art('c-thigh',hip);const knee=joint(hip,158,492);art('c-shin',knee);
  const chest=el('g',{},body);art('c-torso',chest);
  const neck=joint(chest,215,122);const F=[161,0,112,129];
  const face=faces(neck,[['walk','c-head'],...['grin','blink','brow','shout','mask'].map(k=>[k,'cf-'+k,F])]);
  art('c-bandana',chest);
  const up=joint(body,116,165);art('c-uarm',up);const low=joint(up,112,262);art('c-farm',low);
  return{pose(q){const{ph,walk,t,cheer}=q,s=sin(ph),breathe=sin(t*2.1);
      body.setAttribute('transform',`translate(0 ${(walk*14*s*s).toFixed(2)})`);
      hip.turn(-21*s*walk);knee.turn(34*Math.max(0,cos(ph))*walk);hip2.turn(21*s*walk);knee2.turn(34*Math.max(0,-cos(ph))*walk);
      chest.setAttribute('transform',`translate(0 ${(breathe*2.2*(1-walk)).toFixed(2)})`);neck.turn(walk?1.5*sin(2*ph):2*sin(t*.8),breathe*(1-walk));
      cape.turn(walk?7+3*sin(2*ph):1.5*sin(t*1.2));
      if(cheer){up.turn(-112+8*sin(t*14));low.turn(-34);up2.turn(10);low2.turn(-12)}
      else{up.turn(17*s*walk+1.5*breathe*(1-walk));low.turn(-6*walk-12*Math.max(0,-s)*walk);up2.turn(-17*s*walk-1.5*breathe*(1-walk));low2.turn(-6*walk-12*Math.max(0,s)*walk)}
      face(q.face)}};
}
function donut(body){
  const tail=joint(body,135,228);art('d-tail',tail);
  const back2=joint(body,182,292);art('d-back2',back2);const front2=joint(body,350,322);art('d-front2',front2);
  const trunk=el('g',{},body);art('d-body',trunk);
  const back=joint(body,128,262);art('d-back',back);const front=joint(body,292,298);art('d-front',front);
  const neck=joint(body,368,285);const F=[296,101,193.5,223];
  const face=faces(neck,[['walk','d-head'],...['open','blink','glow','meow'].map(k=>[k,'df-'+k,F])]);
  const crown=joint(neck,378,145);art('d-crown',crown);
  return{pose(q){const{ph,walk,t,cheer}=q,s=sin(ph),bob=walk*6*s*s;
      front.turn(-20*s*walk);back2.turn(-18*s*walk);back.turn(18*s*walk);front2.turn(20*s*walk);
      trunk.setAttribute('transform',`translate(0 ${(bob+(1-walk)*1.6*sin(t*2.6)).toFixed(2)})`);
      tail.turn(walk?6*sin(ph):9*sin(t*1.7)+(sin(t*.6)>.9?8*sin(t*13):0),bob);
      neck.turn(walk?2*sin(2*ph):2.5*sin(t*.9),bob*.6-(cheer?8:0));crown.turn(cheer?9*sin(t*16):0);
      face(q.face)}};
}
/* what each shows while standing and looking out at you: [face, seconds] round and round */
const LOOK={carl:[['walk',3.2],['grin',1.6],['blink',.14],['grin',.9],['walk',2.4],['brow',1.3],['blink',.14],['brow',.6]],
            donut:[['walk',2.6],['open',1.5],['blink',.16],['open',.8],['walk',1.8],['meow',.7],['open',.7],['blink',.16]]};
const idleFace=(who,t)=>{const L=LOOK[who];let c=t%L.reduce((a,x)=>a+x[1],0);for(const [f,d] of L){if(c<d)return f;c-=d}return 'walk'};

/* scale: figure pixels to drawing pixels; mid and ground: where the figure stands in its own pixels */
const PUPPET={carl:{make:carl,scale:.245,mid:200,ground:686,stride:46,speed:215},
              donut:{make:donut,scale:.18,mid:245,ground:450,stride:30,speed:235}};
const piece=(who,lag)=>{const P=PUPPET[who],g=el('g',{},top),shadow=el('ellipse',{rx:who==='carl'?36:32,ry:8,fill:'#000',opacity:.45},g),root=el('g',{},g),body=el('g',{},root);
  return{who,P,g,root,shadow,puppet:P.make(body),x:SPOT[who],y:FLOOR[1].feet+(who==='carl'?4:14),a:1,path:[],lag,d:0,t:who==='carl'?0:1.4,cheer:0,arrive:0,dir:-1,turn:0,want:-1}};
const feet=(who,f)=>f.feet+(who==='carl'?4:14);
const PIECES=[piece('carl',0),piece('donut',.3)];
/* to the stairs, out of sight up them, in from the other floor's stairs, across to their spot */
function send(from,to){
  for(const p of PIECES){const f=FLOOR[from],g=FLOOR[to],home={x:SPOT[p.who],y:feet(p.who,g),a:1};
    p.wait=p.lag;p.cheer=0;p.path=from===to?[home]:[{x:f.stair[0],y:f.stair[1],a:1},{x:f.up[0],y:f.up[1],a:0},{x:g.up[0],y:g.up[1],a:0,jump:1},{x:g.stair[0],y:g.stair[1],a:1},home];
    if(STILL){Object.assign(p,home);p.path=[]}}
}
function stepPiece(p,dt){
  p.t+=dt;let moving=false;
  if(p.wait>0)p.wait-=dt;else if(p.path.length){const w=p.path[0];
    if(w.jump){Object.assign(p,{x:w.x,y:w.y,a:w.a});p.path.shift()}
    else{const dx=w.x-p.x,dy=w.y-p.y,L=Math.hypot(dx,dy),step=p.P.speed*dt;
      if(L>4&&Math.abs(dx)>3)p.want=dx>0?1:-1;
      if(p.dir===p.want){moving=true;p.d+=Math.min(step,L);
        if(L<=step){p.x=w.x;p.y=w.y;p.a=w.a;p.path.shift();if(!p.path.length){p.want=-1;p.arrive=won(S.floor)?0:1.5}}
        else{p.x+=dx/L*step;p.y+=dy/L*step;p.a+=(w.a-p.a)*Math.min(1,step/L)}}}}
  if(p.turn>0){p.turn-=dt;if(p.turn<=.12)p.dir=p.want;}else if(p.dir!==p.want)p.turn=.24;
  if(STILL){p.dir=p.want=-1;p.turn=0}
  if(p.cheer>0)p.cheer-=dt;if(p.arrive>0&&!moving)p.arrive-=dt;
  p.moving=moving;
}
function placePiece(p){
  const walk=p.moving?1:0,cheer=p.cheer>0;
  let face=walk?'walk':p.who==='carl'?'walk':'walk';
  if(cheer)face=p.who==='carl'?'shout':'glow';
  else if(p.turn>0)face=p.who==='carl'?'grin':'open';
  else if(!walk)face=p.arrive>0?(p.who==='carl'?'mask':'meow'):STILL?'walk':idleFace(p.who,p.t);
  p.puppet.pose({ph:p.d/p.P.stride*Math.PI/2,walk,t:p.t,cheer,face});
  const squeeze=p.turn>0?1-.3*sin((1-p.turn/.24)*Math.PI):1,k=p.P.scale,hop=cheer&&!STILL?Math.abs(sin(p.cheer*8))*16:0;
  p.g.style.display=S.who[p.who]?'':'none';p.g.setAttribute('opacity',p.a);
  p.shadow.setAttribute('cx',p.x);p.shadow.setAttribute('cy',p.y);
  p.root.setAttribute('transform',`translate(${p.x.toFixed(1)} ${(p.y-hop).toFixed(1)}) scale(${(p.dir*k*squeeze).toFixed(4)} ${k}) translate(${-p.P.mid} ${-p.P.ground})`);
}

/* ---------- winning a floor ---------- */
const poofing={1:false,2:false,3:false};let puffList=[],timers=[];
const later=(fn,ms)=>timers.push(setTimeout(fn,ms));
function puff(x,y,size){for(let i=0;i<9;i++){const a=i/9*TAU;puffList.push({e:el('circle',{fill:'url(#delve-puff)'},puffs),x:x+cos(a)*size*.25,y:y+sin(a)*size*.2,vx:cos(a)*size*.9,vy:sin(a)*size*.6-size*.3,r:size*.32,t:0})}}
/* a floor won: its mobs go up in puffs and the crawlers cheer */
function clearFloor(n){
  if(!STILL){for(const m of MOBS)if(m.floor===n&&(m.out??1)>.2)puff(m.x,m.y-50,110);if(n===1&&JU.alpha>.2)puff(JU.x,JU.y-tall(JU.y)/2,150);poofing[n]=true;later(()=>{poofing[n]=false},350);for(const p of PIECES){p.cheer=1.8;p.arrive=0}}
  S.cleared=n;
}
function paint(){
  const f=FLOOR[S.floor];ring.setAttribute('y',f.top+8);ring.setAttribute('height',f.bot-f.top-16);
  for(const n of [1,2,3]){beat[n].setAttribute('opacity',won(n)?1:0);gold[n].setAttribute('opacity',won(n)?1:0);dim[n].setAttribute('opacity',n===S.floor?0:won(n)?.22:.44)}
  if(STILL)frame(0);
}
/* ---------- one clock ---------- */
let T=6,last=0,raf=0;
function frame(dt){
  T+=dt;
  if(!STILL&&!won(1))stepJuicer(dt);
  if(STILL)Object.assign(JU,{state:'rest',x:SPOTX,y:SPOTJ,alpha:1,duck:0,face:1});
  move(dt);
  for(const m of MOBS){const target=won(m.floor)?0:1;m.alpha=STILL?target:m.alpha+cl(target-m.alpha,-dt*3,dt*3);m.g.setAttribute('opacity',m.alpha*m.out);if(m.spit&&won(m.floor))m.spit.setAttribute('opacity',0)}
  drawJuicer(T);
  for(const p of PIECES){stepPiece(p,dt);placePiece(p)}
  for(const n of [1,2,3])if(won(n))for(const m of motes[n]){m.p=(m.p+m.v*dt)%1;m.e.setAttribute('cx',m.x+14*sin(T*1.3+m.x));m.e.setAttribute('cy',FLOOR[n].feet+20-m.p*260);m.e.setAttribute('opacity',sin(m.p*Math.PI))}
  puffList=puffList.filter(q=>{q.t+=dt;if(q.t>.9){q.e.remove();return false}const k=q.t/.9;q.e.setAttribute('cx',q.x+q.vx*ease(k));q.e.setAttribute('cy',q.y+q.vy*ease(k));q.e.setAttribute('r',q.r*(.6+k));q.e.setAttribute('opacity',1-k);return true});
}
let on=false,user=()=>{};
function loop(now){raf=0;if(!on)return;frame(Math.min(.05,(now-last)/1000));last=now;raf=requestAnimationFrame(loop)}
function wake(){if(STILL){frame(0);return}if(on&&!raf){last=performance.now();raf=requestAnimationFrame(loop)}}
$('top').addEventListener('click',e=>{const box=$('top').getBoundingClientRect(),y=(e.clientY-box.top)/box.height*1152;user([1,2,3].find(n=>y<FLOOR[n].bot)||3)});
/* puts the crawlers on the floor, without the walk there */
const stand=n=>{for(const p of PIECES)Object.assign(p,{x:SPOT[p.who],y:feet(p.who,FLOOR[n]),a:1,path:[],wait:0})};
return{
  onpick(pick){user=pick},
  open(){on=true;stand(S.floor);paint();wake()},
  stop(){on=false;cancelAnimationFrame(raf);raf=0;timers.forEach(clearTimeout);timers=[]},
  draw(view){
    const from=S.floor,gained=on&&view.mode==='campaign'&&S.mode==='campaign'&&view.cleared===S.cleared+1;
    S.mode=view.mode;S.who=view.who;
    if(gained)clearFloor(view.cleared);else S.cleared=view.cleared;
    if(view.floor!==from){S.floor=view.floor;if(on)send(from,view.floor)}
    paint();for(const p of PIECES)placePiece(p);
  },
};
}
/* Carl's and Donut's faces, for the buttons under the picture */
const face=(pre,names)=>Object.fromEntries(names.map(n=>[n,PICS['img/'+pre+n+'.webp']]));
return{make,faces:{carl:face('cb-',['grin','blink','brow','mask','shout']),donut:face('df-',['open','blink','meow','glow'])}};
};
