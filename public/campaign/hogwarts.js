// The castle's visitors in the Rule Helper's Hogwarts picker, built from the approved design mock (not linted, by the
// owner's choice). Each comes in, does its own moves, casts at the game's window and leaves.
window.gameRoomScenes=window.gameRoomScenes||{};
window.gameRoomScenes.hogwarts=(PICS)=>{
const STILL=matchMedia('(prefers-reduced-motion:reduce)').matches;
const el=(h)=>{const t=document.createElement('template');t.innerHTML=h.trim();return t.content.firstElementChild},Q=(s,r=document)=>r.querySelector(s),QA=(s,r=document)=>[...r.querySelectorAll(s)];
const LU={"k":0.06349206349206349,"feet":[382,1063],"parts":{"ab":{"at":[382,297],"box":[344,260,77,227]},"eb":{"at":[385,455],"box":[351,423,98,243]},"lb":{"at":[382,618],"box":[343,580,77,266]},"kb":{"at":[379,816],"box":[349,787,149,263]},"lf":{"at":[382,634],"box":[343,595,77,266]},"kf":{"at":[379,832],"box":[349,802,149,263]},"hem":{"at":[374,595],"box":[232,554,241,401]},"bod":{"at":[378,602],"box":[279,174,202,457]},"af":{"at":[380,295],"box":[340,256,112,231]},"hd":{"at":[396,200],"box":[264,53,212,343]},"cn":{"at":[564,561],"box":[522,544,65,510]},"ef":{"at":[421,456],"box":[391,426,216,169]}},"coat":[[207,554,257,408],[207,554,257,404],[213,554,252,399],[225,554,245,396],[238,554,238,395],[249,554,234,395],[256,554,233,397],[256,554,235,400],[250,554,239,403],[241,554,241,406],[228,554,245,408],[215,554,249,409]],"tip":[531,1052],"stride":25.025899160370034,"walk":[[-0.0,34.0,-0.0,4.0,0.0,-8,0.0,-3.63,-3.72,0.68,0.0,-1.583],[-3.12,33.15,3.12,4.0,3.33,-8,0.81,-3.38,-6.47,1.02,0.457,-1.677],[-6.1,30.67,6.1,4.0,6.51,-8,1.49,-2.98,-9.17,1.19,0.851,-1.646],[-8.82,26.78,8.82,4.0,9.4,-8,1.9,-3.0,-11.08,1.15,1.127,-1.393],[-11.15,21.79,11.15,4.0,11.89,-8,1.99,-2.4,-13.09,0.91,1.236,-1.092],[-12.99,16.18,12.99,4.0,13.86,-8,1.73,0.99,-17.31,0.52,1.142,-1.1],[-14.27,10.52,14.27,4.0,15.22,-8,1.18,4.94,-21.48,0.03,0.816,-1.088],[-14.92,5.59,14.92,4.0,15.91,-8,0.42,9.31,-25.52,-0.46,0.24,-1.077],[-14.92,4.0,14.92,5.59,15.91,-8,-0.42,12.11,-26.97,-0.87,-0.302,-1.133],[-14.27,4.0,14.27,10.52,15.22,-8,-1.18,13.22,-26.19,-1.13,-0.871,-1.259],[-12.99,4.0,12.99,16.18,13.86,-8,-1.73,13.69,-24.97,-1.2,-1.187,-1.324],[-11.15,4.0,11.15,21.79,11.89,-8,-1.99,13.42,-23.3,-1.06,-1.267,-1.334],[-8.82,4.0,8.82,26.78,9.4,-8,-1.9,12.67,-21.51,-0.73,-1.144,-1.33],[-6.1,4.0,6.1,30.67,6.51,-8,-1.49,11.81,-19.94,-0.28,-0.857,-1.361],[-3.12,4.0,3.12,33.15,3.33,-8,-0.81,11.13,-18.79,0.22,-0.457,-1.448],[-0.0,4.0,0.0,34.0,0.0,-8,-0.0,10.63,-17.97,0.68,0.001,-1.572],[3.12,4.0,-3.12,33.15,-3.33,-9.66,0.81,10.03,-17.05,1.02,0.454,-1.669],[6.1,4.0,-6.1,30.67,-6.51,-11.25,1.49,8.8,-15.36,1.19,0.845,-1.641],[8.82,4.0,-8.82,26.78,-9.4,-12.7,1.9,6.38,-12.23,1.15,1.118,-1.39],[11.15,4.0,-11.15,21.79,-11.89,-13.95,1.99,4.23,-9.03,0.91,1.225,-1.094],[12.99,4.0,-12.99,16.18,-13.86,-14.93,1.73,4.74,-8.15,0.52,1.129,-1.103],[14.27,4.0,-14.27,10.52,-15.22,-15.61,1.18,5.58,-7.3,0.03,0.801,-1.091],[14.92,4.0,-14.92,5.59,-15.91,-15.96,0.42,6.78,-6.61,-0.46,0.225,-1.08],[14.92,5.59,-14.92,4.0,-15.91,-15.96,-0.42,6.86,-5.34,-0.87,-0.319,-1.137],[14.27,10.52,-14.27,4.0,-15.22,-15.61,-1.18,5.6,-3.75,-1.13,-0.888,-1.265],[12.99,16.18,-12.99,4.0,-13.86,-14.93,-1.73,3.86,-2.23,-1.2,-1.202,-1.333],[11.15,21.79,-11.15,4.0,-11.89,-13.95,-1.99,1.73,-0.93,-1.06,-1.28,-1.344],[8.82,26.78,-8.82,4.0,-9.4,-12.7,-1.9,-0.42,-0.19,-0.73,-1.154,-1.342],[6.1,30.67,-6.1,4.0,-6.51,-11.25,-1.49,-2.2,-0.34,-0.28,-0.864,-1.374],[3.12,33.15,-3.12,4.0,-3.33,-9.66,-0.81,-3.3,-1.54,0.22,-0.461,-1.46]]};
const DR={"f-torso":[625,55,137,218],"f-q":[291,82,206,604],"f-head-neutral":[922,95,103,153],"f-head-blink":[1059,95,104,153],"f-head-sneer":[1197,95,103,153],"f-head-roll":[922,283,103,153],"f-head-q":[1058,284,108,144],"f-head-flip":[1182,289,130,139],"f-wand":[849,119,27,109],"f-upper-l":[550,123,59,124],"f-upper-r":[778,123,59,124],"f-fore-l":[495,256,85,174],"f-fore-r":[807,256,86,173],"f-crossed":[613,279,161,124],"f-thigh-l":[552,407,52,144],"f-thigh-r":[783,407,52,144],"f-skirt":[603,412,181,287],"f-shin-l":[541,562,51,162],"f-shin-r":[795,562,50,164],"s-head":[540,34,124,140],"s-upper-near":[776,106,47,127],"s-upper-far":[950,103,59,124],"s-fore-near":[778,249,126,128],"s-fore-far":[979,237,99,159],"s-thigh-far":[785,407,52,144],"s-thigh-near":[957,407,52,145],"s-shin-far":[787,567,74,161],"s-shin-near":[970,565,50,164],"s-wand":[1105,115,16,111],"s-torso":[534,190,121,307],"s-skirt":[510,447,174,287],"f-fist":[8,212,58,133],"s-fist":[228,276,110,96]},TOM={"robe":{"box":[-7.258,-3.665,16.683,39.803]},"torso":{"box":[-6.315,-9.803,12.159,21.49]},"upper-near":{"box":[-2.074,-2.074,6.975,12.819],"len":9.031,"ang":71.75},"fore-near":{"box":[-2.262,-2.262,9.614,15.458],"len":9.201,"ang":60.55},"upper-far":{"box":[-4.901,-2.168,6.975,12.819],"len":8.942,"ang":108.43},"fore-far":{"box":[-2.168,-2.262,8.295,15.741],"len":9.172,"ang":67.65},"thigh-near":{"box":[-3.205,-2.922,6.504,17.155],"len":11.419,"ang":87.16},"thigh-far":{"box":[-3.205,-2.922,6.409,17.249],"len":11.595,"ang":89.07},"shin-near":{"box":[-2.639,-2.451,8.766,17.909],"len":15.458,"ang":89.65},"shin-far":{"box":[-2.922,-2.639,8.954,18.097],"len":15.27,"ang":89.65},"wand":{"box":[-1.885,-8.012,9.143,9.897],"len":10.411,"ang":-47.94},"diary":{"box":[-4.053,-3.393,8.2,6.692]},"head-neutral":{"box":[-5.373,-13.384,13.29,15.119]},"head-blink":{"box":[-5.373,-13.384,13.29,15.119]},"head-charm":{"box":[-5.373,-13.384,13.29,15.163]},"head-sinister":{"box":[-5.373,-13.384,13.29,15.119]}},CG={"c-head":[417,78,90,116],"c-blink":[519,78,90,116],"c-torso":[628,84,141,220],"c-robe":[774,82,144,275],"c-scarf":[628,84,141,220],"c-upper-near":[938,86,54,90],"c-upper-far":[1015,88,48,88],"c-fore-near":[939,188,60,122],"c-fore-far":[1017,188,66,121],"c-thigh-near":[1097,85,62,126],"c-thigh-far":[1185,86,62,125],"c-shin-near":[1105,221,71,138],"c-shin-far":[1193,221,73,137],"c-fist":[164,298,62,104],"g-head":[424,398,77,115],"g-blink":[530,398,77,115],"g-torso":[629,400,132,229],"g-robe":[780,398,126,307],"g-scarf":[629,400,132,229],"g-upper-near":[937,410,57,101],"g-upper-far":[1015,411,51,101],"g-fore-near":[936,525,65,135],"g-fore-far":[1018,525,68,132],"g-thigh-near":[1099,411,62,135],"g-thigh-far":[1187,411,62,135],"g-shin-near":[1106,559,71,144],"g-shin-far":[1195,559,72,143],"g-fist":[362,232,60,114]},QU={"s-head":[397,79,151,189],"s-back":[618,85,137,190],"s-turban":[816,38,192,266],"s-wand":[1082,113,29,120],"s-upper-near":[764,289,61,138],"s-upper-far":[1036,290,60,118],"s-fore-near":[869,350,108,75],"s-fore-far":[1131,359,126,56],"s-upper-rim":[760,285,69,146],"s-fore-rim":[865,346,116,83],"s-upper-far-rim":[1032,286,68,126],"s-fore-far-rim":[1127,355,134,64],"s-thigh-near":[911,445,56,121],"s-thigh-far":[801,471,56,139],"s-shin-near":[912,584,63,135],"s-shin-far":[1171,577,65,135],"s-coat":[597,330,134,361],"drop1":[1194,132,8,16],"drop2":[1217,162,10,20],"f-turban":[60,46,225,256],"f-body":[37,274,274,445],"f-head-neutral":[577,137,156,193],"f-head-shut":[744,137,157,193],"f-head-fright":[911,137,158,193],"f-head-eyes":[577,408,156,193],"f-head-worry":[745,408,157,193],"f-head-turn":[919,407,136,189]},BS={"head":[442,49,301,192],"jaw":[525,241,177,93],"tongue":[749,262,143,42],"front":[779,51,204,188],"hiss":[1004,51,204,239],"glow":[1236,174,65,58],"b0":[0,32,12.68],"b1":[18,58,38.04],"b2":[44,83,63.39],"b3":[69,108,88.75],"b4":[94,134,114.11],"b5":[120,159,139.46],"b6":[145,185,164.82],"b7":[171,210,190.18],"b8":[196,235,215.54],"b9":[221,261,240.89],"b10":[247,286,266.25],"b11":[272,311,291.61],"b12":[297,337,316.96],"b13":[323,362,342.32],"b14":[348,387,367.68],"b15":[373,413,393.04],"b16":[399,438,418.39],"b17":[424,463,443.75],"b18":[449,489,469.11],"b19":[475,514,494.46],"b20":[500,539,519.82],"b21":[525,565,545.18],"b22":[551,590,570.54],"b23":[576,616,595.89],"b24":[602,641,621.25],"b25":[627,666,646.61],"b26":[652,692,671.96],"b27":[678,717,697.32],"b28":[703,742,722.68],"b29":[728,768,748.04],"b30":[754,793,773.39],"b31":[779,818,798.75],"b32":[804,844,824.11],"b33":[830,869,849.46],"b34":[855,895,874.82],"b35":[881,920,900.18],"b36":[906,945,925.54],"b37":[931,971,950.89],"b38":[957,996,976.25],"b39":[982,1021,1001.61],"b40":[1007,1047,1026.96],"b41":[1033,1072,1052.32],"b42":[1058,1097,1077.68],"b43":[1083,1123,1103.04],"b44":[1109,1148,1128.39],"b45":[1134,1173,1153.75],"b46":[1159,1199,1179.11],"b47":[1185,1224,1204.46],"b48":[1210,1249,1229.82],"b49":[1235,1275,1255.18],"b50":[1261,1300,1280.54],"b51":[1286,1326,1305.89],"b52":[1312,1351,1331.25],"b53":[1337,1376,1356.61],"b54":[1362,1402,1381.96],"b55":[1388,1420,1407.32],"n":56,"len":1420,"h":200,"k":0.14,"ks":0.16},PET={"head":[459,23,228,188],"torso":[570,155,246,354],"skirt":[552,481,251,239],"un":[814,63,97,165],"uf":[1100,60,87,152],"fn":[837,151,242,229],"ff":[1131,233,164,174],"tn":[858,382,78,154],"tf":[999,387,80,150],"sn":[863,547,130,188],"sf":[1012,549,124,183],"rat":[1145,473,148,74],"tail":[1109,591,214,72],"fnS":[837,151,242,229],"ffS":[1131,233,164,174],"h-grin":[627,179,179,180],"h-shut":[806,179,175,180],"h-snarl":[988,179,176,180],"h-twitch":[626,399,180,179],"h-dart":[806,399,175,179],"w0":[1194,230,130,67],"w1":[1189,344,139,64],"w2":[1194,457,130,80],"f-body":[18,235,305,410]},DEM={"hood":[446,38,169,222],"torso":[645,57,141,180],"w1":[792,81,98,347],"w2":[887,78,66,288],"w3":[970,323,41,153],"un":[1059,70,75,131],"uf":[1170,73,55,131],"fn":[1055,234,70,161],"ff":[1175,234,76,144],"hand":[1213,403,101,72],"claw":[1107,397,48,100],"puff1":[810,586,89,59],"puff2":[935,565,142,88],"puff3":[1102,540,198,132],"c0":[468,267,16,458,482],"c1":[482,267,17,458,497],"c2":[497,267,16,458,511],"c3":[511,267,17,458,526],"c4":[526,267,16,458,540],"c5":[540,267,17,458,555],"c6":[555,267,16,458,569],"c7":[569,267,17,458,584],"c8":[584,267,16,458,598],"c9":[598,267,17,458,613],"c10":[613,267,16,458,627],"c11":[627,267,16,458,641],"c12":[641,267,17,458,656],"c13":[656,267,16,458,670],"c14":[670,267,17,458,685],"c15":[685,267,16,458,699],"c16":[699,267,17,458,714],"c17":[714,267,16,458,728],"c18":[728,267,17,458,743],"c19":[743,267,16,458,757],"c20":[757,267,17,458,772],"c21":[772,267,14,458,786],"n":22},BAR={"head":[360,41,249,260],"torso":[642,87,133,255],"skirt":[588,379,192,316],"un":[824,133,77,137],"uf":[1094,135,71,138],"fn":[801,291,106,186],"ff":[1122,295,105,166],"wand":[1242,130,35,154],"tn":[931,371,70,167],"tf":[1038,373,71,166],"sn":[932,551,78,167],"sf":[1044,550,80,166],"h-neutral":[631,157,168,194],"h-shut":[806,157,167,194],"h-wild":[981,157,168,194],"h-dart":[1155,157,168,194],"h-lick1":[697,408,168,193],"h-lick2":[886,408,168,194],"f-body":[41,274,263,446],"figure":[41,41,263,679]},DE={"un":[945,277,59,122],"fn":[957,414,70,176],"wand":[970,76,13,151],"smoke1":[1026,140,38,47],"smoke2":[1098,133,65,87],"smoke3":[1192,120,100,115],"head":[287,95,159,193],"body":[240,264,222,426]},DM={"arm":[56,87,333,584],"armred":[56,87,333,584],"hand":[648,99,181,603],"skull":[871,53,419,390],"tail0":[871,440,419,29],"tail1":[871,466,419,29],"tail2":[871,492,419,29],"tail3":[871,518,419,29],"tail4":[871,544,419,29],"tail5":[871,570,419,28],"tail6":[871,595,419,29],"tail7":[871,621,419,29],"tail8":[871,647,419,29],"tail9":[871,673,419,26],"cloudglow":[803,-15,555,782],"tails":10},UMB={"skin":"#feb4a0","head":[372,54,203,228],"torso":[589,170,213,260],"skirt":[569,463,256,245],"un":[843,159,79,155],"uf":[962,165,72,143],"fn":[854,335,114,160],"ff":[993,329,114,154],"sn":[896,542,92,181],"sf":[1000,541,92,170],"wand":[1161,121,62,170],"cup":[1161,344,77,48],"saucer":[1153,440,93,28],"bow":[682,54,98,83],"h-smile":[82,565,162,148],"h-shut":[285,565,162,148],"h-stern":[488,565,162,148],"h-hem":[691,565,161,148],"f-bow":[955,453,119,59],"f-body":[105,188,236,336]},VOL={"head":[381,97,131,168],"torso":[531,108,102,206],"skirt":[372,355,271,347],"un":[910,137,63,131],"uf":[1008,143,53,127],"fn":[912,288,115,190],"ff":[1026,295,140,182],"leg":[931,500,95,200],"leg2":[1046,504,98,188],"wand":[1117,130,47,134],"cape1":[656,131,118,261],"cape2":[665,378,119,312],"smoke1":[1190,123,79,132],"smoke2":[1154,288,146,132],"smoke3":[1178,470,110,160],"h-front":[77,544,136,172],"h-shut":[261,544,136,172],"h-narrow":[445,544,136,172],"h-glow":[614,544,136,172],"h-grin":[784,544,136,172],"h-quarter":[984,552,122,157]},BEL={"hair":[482,37,267,394],"head":[348,124,121,157],"lock":[723,104,110,221],"torso":[837,179,96,192],"skirt":[766,390,192,268],"un":[981,175,61,113],"uf":[1079,179,54,112],"fn":[956,295,48,151],"ff":[1113,299,112,118],"legf":[1012,560,57,155],"legn":[1097,557,85,155],"wand":[1197,466,93,56],"h-manic":[36,36,327,420],"front":[32,247,309,474],"h-calm":[618,44,230,254],"h-shut":[851,44,231,254],"h-laugh":[1085,44,230,254],"h-sly":[618,305,229,254],"h-quarter":[858,316,221,242],"h-qgrin":[1090,316,220,242]},FEN={"head":[395,37,225,166],"jaw":[626,161,110,109],"howl":[1087,61,220,235],"ua":[775,62,103,161],"ub":[900,64,92,157],"fa":[770,231,139,192],"fb":[949,223,128,201],"torso":[438,234,222,262],"legbt":[74,392,114,174],"legbs":[47,531,135,187],"legft":[172,392,118,174],"legfs":[172,531,150,171],"front":[22,232,374,417],"h-calm":[702,181,149,175],"h-shut":[860,181,149,175],"h-snarl":[1017,181,149,175],"h-growl":[1173,182,149,175],"h-roar":[732,415,165,190]};
const TAU=Math.PI*2,sin=Math.sin,cos=Math.cos,cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=k=>{k=cl(k);return k*k*(3-2*k)},back=k=>{k=cl(k)-1;return 1+k*k*(2.7*k+1.7)};
const J=(n,x,y,inner)=>`<g data-j="${n}" data-x="${x}" data-y="${y}" transform="translate(${x} ${y})">${inner}</g>`;
function rigOf(g){const m={};for(const e of g.querySelectorAll('[data-j]'))m[e.dataset.j]={e,x:+e.dataset.x,y:+e.dataset.y};return(n,a=0,dx=0,dy=0,sx=1,sy=sx)=>{const j=m[n];j&&j.e.setAttribute('transform',`translate(${(j.x+dx).toFixed(2)} ${(j.y+dy).toFixed(2)}) rotate(${a.toFixed(2)})${sx!==1||sy!==1?` scale(${sx.toFixed(3)} ${sy.toFixed(3)})`:''}`)}}
const stride=(r,ph,amp,knee,names=['lf','lb'],kn=['kf','kb'],dir=1)=>names.forEach((n,i)=>{const p=ph+i*Math.PI;r(n,-dir*amp*sin(p));r(kn[i],dir*knee*Math.max(0,cos(p)))});
function clock(host,fn){let raf=0,on=false,seen=true,last=0;const f=n=>{raf=0;if(!on||!seen)return;fn(Math.min(.05,(n-last)/1000));last=n;raf=requestAnimationFrame(f)},wake=()=>{if(on&&seen&&!raf&&!STILL){last=performance.now();raf=requestAnimationFrame(f)}};new IntersectionObserver(e=>{seen=e.at(-1).isIntersecting;wake()}).observe(host);return{start(){on=true;wake()},stop(){on=false}}}

const DRACO=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k;
 const KF=62/603,KS=62/617,US=(x,y)=>[(x-185)*KS,(y-689)*KS],UF=(x,y)=>[(x-158)*KF,(y-684)*KF];
 const im=(n,K,jx,jy,extra='')=>{const[x,y,w,h]=DR[n];return`<image href="${PICS[`img/v1-d2-${n}.webp`]}" x="${f2((x-jx)*K)}" y="${f2((y-jy)*K)}" width="${f2(w*K)}" height="${f2(h*K)}" preserveAspectRatio="none"${extra}/>`};
 const BONE={'s-upper-near':[805,128,795,208],'s-fore-near':[800,270,862,345],'s-upper-far':[968,125,990,208],'s-fore-far':[1000,262,1045,352],
  's-thigh-near':[983,432,983,527],'s-thigh-far':[810,432,810,527],'s-shin-near':[987,590,990,724],'s-shin-far':[806,590,812,725],
  'f-upper-l':[590,142,567,230],'f-upper-r':[797,142,820,230],'f-fore-l':[563,275,530,372],'f-fore-r':[825,275,861,372]};
 const boneInfo=n=>{const[ax,ay,bx,by]=BONE[n],K=n[0]==='s'?KS:KF;return{ax,ay,K,len:Math.hypot(bx-ax,by-ay)*K,art:Math.atan2(by-ay,bx-ax)/R}};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.8)"';
 const bone=(e,n,extra)=>{const b=boneInfo(n);return g_(e,im(n,b.K,b.ax,b.ay,extra))};
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const HEADS=['neutral','blink','sneer','roll','q','flip'],H=Object.fromEntries(HEADS.map((h,i)=>[h,i]));
 const headAt={neutral:[973,232],blink:[1110,232],sneer:[1248,232],roll:[973,420],q:[1100,420],flip:[1262,418]};

 const html=()=>{
  const side=bone('s-uf','s-upper-far',far)+bone('s-ff','s-fore-far',far)+bone('s-tf','s-thigh-far',far)+bone('s-sf','s-shin-far',far)+bone('s-tn','s-thigh-near','')+bone('s-sn','s-shin-near','')
   +g_('s-body',g_('s-skirt',g_('s-skew',im('s-skirt',KS,596,462)))+g_('s-torso',im('s-torso',KS,600,196))+g_('s-head',im('s-head',KS,600,170))
   +bone('s-un','s-upper-near','')+bone('s-fn','s-fore-near','')+g_('s-wand',im('s-fist',KS,248,347)+`<g data-tip transform="translate(${f2((330-248)*KS)} ${f2((284-347)*KS)})"></g>`));
  const q=g_('q-img',im('f-q',KF,394,686));
  const leg=(w,tx,sx)=>g_('f-leg'+w,g_('t',im('f-thigh-'+w,KF,tx,430),` transform="translate(${UF(w==='l'?138:180,455).map(f2)})"`)+g_('s',im('f-shin-'+w,KF,sx,590),` transform="translate(${UF(w==='l'?132:186,551).map(f2)})"`));
  const front=leg('l',578,570)+leg('r',809,818)
   +g_('f-body',g_('f-skirt',im('f-skirt',KF,694,420),` transform="translate(${UF(160,378).map(f2)}) scale(.95 .93)"`)+g_('f-torso',im('f-torso',KF,694,80),` transform="translate(${UF(161,196).map(f2)})"`)
   +g_('f-head',HEADS.map(h=>g_('h-'+h,im('f-head-'+h,KF,...headAt[h]))).join(''))
   +g_('f-arms',bone('f-ul','f-upper-l','')+bone('f-ur','f-upper-r','')+bone('f-fl','f-fore-l','')+g_('f-wand',im('f-fist',KF,46,318))+bone('f-fr','f-fore-r',''))
   +g_('f-crossed',im('f-crossed',KF,694,340)));
  return g_('side',side)+g_('q',q)+g_('front',front)};

 const put=(e,p,a=0,sx=1,sy=sx)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})${sx!==1||sy!==1?` scale(${sx.toFixed(3)} ${sy.toFixed(3)})`:''}`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const lay=(e,n,p,a)=>{const b=boneInfo(n);put(e,p,a-b.art);return end(p,a,b.len)};
 const knee=(hip,foot,a,b)=>{const d=Math.min(a+b-.001,Math.max(Math.abs(a-b)+.1,Math.hypot(foot[0]-hip[0],foot[1]-hip[1]))),base=Math.atan2(foot[1]-hip[1],foot[0]-hip[0])/R,up=Math.acos(cl((a*a+d*d-b*b)/(2*a*d),-1,1))/R;
  const t=base-up,k=end(hip,t,a);return[t,Math.atan2(foot[1]-k[1],foot[0]-k[0])/R]};

 function drawSide(m,c,P){
  const STEP=13,HIGH=2.6,walked=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at)):0,w=c.go?cl(Math.min(walked,Math.abs(c.at-c.off)-walked)/6):0,u=walked/(2*STEP*.92),t=c.t;
  const hipY=458+9*w,thigh=boneInfo('s-thigh-near').len,shin=boneInfo('s-shin-near').len;
  for(const[i,T,S,n,hx,rest]of[[0,'s-tn','s-sn','near',182,196],[1,'s-tf','s-sf','far',170,170]]){const q=frac(u+i*.5);let fx,lift=0;
   if(q<.5)fx=STEP/2-q*2*STEP;else{const mm=(q-.5)*2;fx=-STEP/2+STEP*ease(mm);lift=HIGH*sin(mm*Math.PI)}
   const stand=US(rest,689),[a,b]=knee(US(hx,hipY),[stand[0]+fx*w,stand[1]-lift*w],thigh,shin);
   lay(m[S],'s-shin-'+n,lay(m[T],'s-thigh-'+n,US(hx,hipY),a),b)}
  const sw=sin(u*TAU)*w,dy=(hipY-458)*KS-.5*Math.abs(cos(u*TAU))*w;
  put(m['s-body'],[0,dy],.7*sw);
  put(m['s-skirt'],US(168,392),0,.76,.73);m['s-skew'].setAttribute('transform',`skewX(${f2(-4*w+2*sin(u*TAU*2)*w+.6*sin(t*1.6))})`);
  put(m['s-torso'],US(195,193));put(m['s-head'],US(195,204),P.chin+(c.go?-4:0));
  const sh=US(172,262),eF=lay(m['s-uf'],'s-upper-far',sh,92+9*sw);lay(m['s-ff'],'s-fore-far',eF,68+8*sw);
  const up=P.raise,fa=mix(10-5*sw,c.aim+8,up)-14*P.flick,eN=lay(m['s-un'],'s-upper-near',sh,mix(101-7*sw,44,up)),wr=lay(m['s-fn'],'s-fore-near',eN,fa);
  put(m['s-wand'],wr,mix(-37+3*sw,c.aim,up)-16*P.flick+37)}

 function drawFront(m,c,P){
  put(m['f-body'],[0,P.lift],P.lean);
  put(m['f-head'],UF(160,214+P.hy),P.tilt);
  for(const h of HEADS)show(m['h-'+h],H[h]===P.head);
  const crossed=P.cross>.82;show(m['f-arms'],!crossed);show(m['f-crossed'],crossed);
  const mixA=(a,b)=>mix(a,b,cl(P.cross/.82));
  const eL=lay(m['f-ul'],'f-upper-l',UF(120,258),mixA(P.ul,78)),wl=lay(m['f-fl'],'f-fore-l',eL,mixA(P.fl,12));
  const eR=lay(m['f-ur'],'f-upper-r',UF(204,258),mixA(P.ur,102));lay(m['f-fr'],'f-fore-r',eR,mixA(P.fr,168));
  put(m['f-wand'],wl,mixA(P.fl,12)-215);
  put(m['f-crossed'],UF(160,322),0,1+.06*(P.cross-1),1)}

 const REST=()=>({view:0,sx:1,dir:1,head:H.neutral,tilt:0,hy:0,lean:0,lift:0,ul:98,fl:215,ur:78,fr:74,cross:0,raise:0,flick:0,chin:0});
 const BIT=7,PEEK=2.6;

 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 function turnHand(P,s,d){const back_=s>d/2,x=back_?d-s:s;P.view=x<.1?0:x<.24?1:2;P.dir=back_&&x<.24?-1:1;
  P.sx=x<.1?1-.3*(x/.1):x<.24?.86+.14*((x-.1)/.14):x<.36?.8+.2*((x-.24)/.12):1}
 function hand(c){const P=REST();
  if(c.ph==='bit'){const s=c.sec,d=c.dur;turnHand(P,s,d);if(P.view===0&&s>d/2)P.dir=c.won?-1:(c.tgt[0]<c.X-4?-1:1);
   const won=c.won,cross=win(s,.45,.85,won?9:3.15,won?10:3.5);P.cross=cross;
   const sneer=s>1.05&&s<(won?2.2:2.25),roll=cl((s-2.3)/.9),rolling=!won&&s>2.3&&s<3.2,toss=win(s,4.25,4.5,4.75,5.2),up=won?0:win(s,3.7,4.15,5.0,5.55),sweep=win(s,4.25,4.7);
   P.head=sneer?H.sneer:rolling?H.roll:!won&&s>4.02&&s<4.27?H.q:!won&&s>=4.27&&s<4.85?H.flip:s>5.95&&s<6.12?H.blink:H.neutral;
   P.tilt=(sneer?-6*win(s,1.05,1.3,1.95,2.25):0)+(rolling?9*sin(roll*TAU):0)-9*toss;P.hy=-4*toss;P.lean=-1.6*win(s,1.05,1.4,2.0,2.3)+2.2*toss;
   P.ur=mix(78,-59,up);P.fr=mix(74,mix(231,249,sweep),up)}
  else{if(c.ph!=='in'&&c.ph!=='out')P.dir=-1;P.raise=c.arm;P.flick=c.flick;P.chin=c.ph==='laugh'?-13*sin(c.k*Math.PI):0}
  return P}

 const make=(name,drive)=>({name,own:true,proud:1,in:4.6,out:5.4,bit:BIT,peek:PEEK,spell:'#7dffa0',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="draco">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=drive(c,g.__tl||(g.__tl={}));
   for(const[i,n]of['side','q','front'].entries())show(m[n],P.view===i);
   const v=['side','q','front'][P.view];
   const flip=P.view<2&&c.ph==='bit'?P.dir:1;
   m[v].setAttribute('transform',`scale(${f2(flip*(c.ph==='out'&&P.view===0?cl(c.sec/.1,.06):P.sx))} 1)`);
   if(P.view===0)drawSide(m,c,P);else if(P.view===2)drawFront(m,c,P)}});
 return make('Draco (Jess’s sheets)',hand)})();
const G2CAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k,K=64/679,U=(x,y)=>[(x-245)*K,(y-716)*K];
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const im=(n,extra='')=>{const[x,y,w,h]=TOM[n].box;return`<image href="${PICS[`img/v1-tr-${n}.webp`]}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"${extra}/>`};
 const part=(e,n,extra,inner='')=>`<g data-e="${e}">${im(n,extra)}${inner}</g>`,far=' style="filter:brightness(.8)"';
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const lay=(e,n,p,a)=>{e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a-TOM[n].ang)})`);return end(p,a,TOM[n].len)};
 const put=(e,p,a=0)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const knee=(hip,foot,a,b)=>{const d=Math.min(a+b-.001,Math.max(Math.abs(a-b)+.1,Math.hypot(foot[0]-hip[0],foot[1]-hip[1]))),base=Math.atan2(foot[1]-hip[1],foot[0]-hip[0])/R,up=Math.acos(cl((a*a+d*d-b*b)/(2*a*d),-1,1))/R;
  const t=base-up,k=end(hip,t,a);return[t,Math.atan2(foot[1]-k[1],foot[0]-k[0])/R]};
 const glow='<defs><radialGradient id="tr-glow"><stop offset="0" stop-color="#e4ffe9" stop-opacity=".85"/><stop offset=".35" stop-color="#6dffa6" stop-opacity=".5"/><stop offset="1" stop-color="#3dff8c" stop-opacity="0"/></radialGradient></defs><circle r="13" fill="url(#tr-glow)"/>';
 const motes=Array.from({length:6},()=>'<circle r=".55" fill="#e4ffe9"/>').join('');
 const html=()=>`<g data-e="side">${
  `<g data-e="far">${part('ufar','upper-far',far)}${`<g data-e="glow">${glow}</g>`}${part('diary','diary')}${part('ffar','fore-far',far)}<g data-e="motes">${motes}</g></g>`
 }${part('tfar','thigh-far',far)}${part('sfar','shin-far',far)}${part('tnear','thigh-near')}${part('snear','shin-near')}
 <g data-e="body">${part('torso','torso')}<g data-e="robe"><g data-e="skew">${im('robe')}</g></g>
 <g data-e="head">${['neutral','blink','charm','sinister'].map(h=>`<g data-e="h-${h}">${im('head-'+h)}</g>`).join('')}</g></g>
 ${part('unear','upper-near','')}<g data-e="wandg">${im('wand')}<g data-tip></g></g>${part('fnear','fore-near','')}</g>`;
 const tom={name:'Tom Riddle (Jess’s sheets)',own:true,proud:1,stand:50,in:3,out:4.2,bit:6.4,peek:2.6,spell:'#8dff9a',shape:'zig',tip:[0,0],html,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e])));
   const s=c.ph==='bit'?(c.won?c.sec+.6:c.sec):-1,t=c.t;
   const STEP=12,HIGH=2.4,walked=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at)):0,w=c.go?cl(Math.min(walked,Math.abs(c.at-c.off)-walked)/6):0,u=walked/(2*STEP*.92);
   const hipY=434+9*w,hips={near:U(250,hipY),far:U(240,hipY)};
   const thigh=TOM['thigh-near'].len,shin=TOM['shin-near'].len;
   for(const[i,side,rest]of[[0,'near',262],[1,'far',238]]){const q=frac(u+i*.5);let fx,lift=0;
    if(q<.5)fx=STEP/2-q*2*STEP;else{const mm=(q-.5)*2;fx=-STEP/2+STEP*ease(mm);lift=HIGH*sin(mm*Math.PI)}
    const stand=U(rest,716),foot=[stand[0]+fx*w,stand[1]-lift*w],[a,b]=knee(hips[side],foot,thigh,shin),T=side==='near'?'tnear':'tfar',S=side==='near'?'snear':'sfar';
    lay(m[S],'shin-'+side,lay(m[T],'thigh-'+side,hips[side],a),b)}
   const sw=sin(u*TAU)*w,dy=(hipY-434)*K,bob=-.45*Math.abs(cos(u*TAU))*w;
   put(m.body,[0,dy+bob]);
   put(m.robe,U(225,207));m.skew.setAttribute('transform',`skewX(${f2(-5*w+2.2*sin(u*TAU*2)*w+.8*sin(t*1.6))})`);
   put(m.torso,U(250,260));
   const flick=[[2.3,2.42],[2.62,2.82],[3.05,3.22]].some(([a,b])=>s>a&&s<b),evil=flick||(s>3.45&&s<4.75),sweet=s>1.15&&!evil&&s<5.5;
   const casting=c.ph==='ready'||c.ph==='cast'||c.ph==='hold'||c.ph==='cast2',blink=s<0?frac(t*.29)<.05:s>5.55&&s<5.72;
   const face=casting||evil?'sinister':blink?'blink':sweet||c.ph==='laugh'?'charm':'neutral';
   for(const h of['neutral','blink','charm','sinister'])show(m['h-'+h],h===face);
   const tilt=-7*win(s,1.15,1.5,2.1,2.3)+9*win(s,3.45,3.8,4.5,4.8)-(c.ph==='laugh'?11*sin(c.k*Math.PI):0);
   put(m.head,U(256,180),tilt);
   const hold=win(s,.45,1.1,5.6,6.2),sF=[U(262,215)[0],U(262,215)[1]+dy+bob];
   const eF=lay(m.ufar,'upper-far',sF,mix(91+8*sw,48,hold)),a2=mix(62+6*sw,-16,hold),wF=lay(m.ffar,'fore-far',eF,a2);
   const book=end(wF,a2+mix(-8,-46,hold),mix(2.3,3.6,hold));put(m.diary,book,mix(0,-14,hold));
   const beat=hold*(.75+.25*sin(t*7))*(evil?1.35:1);
   m.glow.setAttribute('transform',`translate(${f2(book[0])} ${f2(book[1])}) scale(${f2(Math.max(.05,beat))})`);show(m.glow,beat>.05);show(m.motes,beat>.05);
   [...m.motes.children].forEach((o,i)=>{const q=frac(t*.55+i*.37);o.setAttribute('cx',f2(book[0]+4.2*sin(i*2.3+q*3)));o.setAttribute('cy',f2(book[1]-q*13));o.setAttribute('opacity',f2((1-q)*hold))});
   const up=c.arm,aim=c.aim,sN=[U(248,212)[0],U(248,212)[1]+dy+bob];
   const eN=lay(m.unear,'upper-near',sN,mix(108-6*sw+4*hold,42,up)),b2=mix(10-4*sw+34*hold,aim+8,up)-14*c.flick,wN=lay(m.fnear,'fore-near',eN,b2);
   const grip=end(wN,b2+8,2.4);lay(m.wandg,'wand',grip,mix(-48+3*sw+62*hold,aim,up)-16*c.flick);
   m.wandg.querySelector('[data-tip]').setAttribute('transform',`translate(${f2(end([0,0],TOM.wand.ang,TOM.wand.len)[0])} ${f2(end([0,0],TOM.wand.ang,TOM.wand.len)[1])})`);
   const sx=c.ph==='out'?cl(c.sec/.1,.06):1;m.side.setAttribute('transform',`scale(${f2(sx)} 1)`)}};
 return{tom}})();
const CGCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k,K=66/464;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const BOY={
  c:{x0:96,head:[458,180,96,325],blink:[560,180],torso:[697,100,95,305],robe:[832,92,80,324],wandArm:'near',
   un:[970,100,960,162],fn:[962,205,978,280],uf:[1040,102,1037,162],ff:[1040,205,1062,275],
   tn:[1128,112,1127,185],tf:[1216,112,1216,185],sn:[1128,245,1140,357],sf:[1217,245,1228,356],
   near:[82,348],far:[100,348],hipN:[102,442],hipF:[90,442],footN:110,footF:84,
   restU:74,restF:-14,upU:40,hangU:84,hangF:70,fist:[174,384,219,306],step:8},
  g:{x0:285,head:[460,498,295,262],blink:[566,498],torso:[697,412,292,245],robe:[835,408,273,282],wandArm:'far',
   un:[970,425,958,495],fn:[958,545,975,620],uf:[1042,425,1038,495],ff:[1040,545,1062,615],
   tn:[1130,440,1130,515],tf:[1218,440,1218,515],sn:[1129,585,1140,702],sf:[1219,585,1231,701],
   near:[264,300],far:[294,300],hipN:[296,435],hipF:[284,435],footN:304,footF:276,
   restU:54,restF:-30,upU:-22,hangU:94,hangF:80,fist:[382,320,416,243],step:10}};
 const NAME={un:'upper-near',fn:'fore-near',uf:'upper-far',ff:'fore-far',tn:'thigh-near',tf:'thigh-far',sn:'shin-near',sf:'shin-far'};
 const im=(n,jx,jy,extra='')=>{const[x,y,w,h]=CG[n];return`<image href="${PICS[`img/v1-cg-${n}.webp`]}" x="${f2((x-jx)*K)}" y="${f2((y-jy)*K)}" width="${f2(w*K)}" height="${f2(h*K)}" preserveAspectRatio="none"${extra}/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.8)"';
 const html=who=>{const b=BOY[who],bone=(k,extra='')=>g_(k,im(`${who}-${NAME[k]}`,b[k][0],b[k][1],extra));
  const[fx,fy,tx,ty]=b.fist,wand=g_('s-wand',im(who+'-fist',fx,fy)+`<g data-tip transform="translate(${f2((tx-fx)*K)} ${f2((ty-fy)*K)})"></g>`);
  const farArm=bone('uf',far)+(b.wandArm==='far'?wand:'')+bone('ff',far),nearArm=bone('un')+bone('fn')+(b.wandArm==='near'?wand:'');
  return`<g data-boy="${who}" data-who="cg">${farArm}${bone('tf',far)}${bone('sf',far)}${bone('tn')}${bone('sn')}${g_('body',
   g_('torso',im(who+'-torso',b.torso[0],b.torso[1]))+g_('robe',g_('skew',im(who+'-robe',b.robe[0],b.robe[1])))
   +g_('head',g_('h-open',im(who+'-head',b.head[0],b.head[1]))+g_('h-shut',im(who+'-blink',b.blink[0],b.blink[1])))
   +g_('scarf',im(who+'-scarf',b.torso[0],b.torso[1])))}${nearArm}</g>`};
 const put=(e,p,a=0,sx=1,sy=1)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})${sx!==1||sy!==1?` scale(${sx.toFixed(3)} ${sy.toFixed(3)})`:''}`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const lay=(e,[ax,ay,bx,by],p,a)=>{put(e,p,a-Math.atan2(by-ay,bx-ax)/R);return end(p,a,Math.hypot(bx-ax,by-ay)*K)};
 const knee=(hip,foot,a,b)=>{const d=Math.min(a+b-.001,Math.max(Math.abs(a-b)+.1,Math.hypot(foot[0]-hip[0],foot[1]-hip[1]))),base=Math.atan2(foot[1]-hip[1],foot[0]-hip[0])/R,up=Math.acos(cl((a*a+d*d-b*b)/(2*a*d),-1,1))/R;
  const t=base-up,k=end(hip,t,a);return[t,Math.atan2(foot[1]-k[1],foot[0]-k[0])/R]};
 const len=([ax,ay,bx,by])=>Math.hypot(bx-ax,by-ay)*K;

 function boy(m,who,c,P){
  const b=BOY[who],U=([x,y])=>[(x-b.x0)*K,(y-627)*K],STEP=b.step,u=P.u,w=P.w,t=c.t;
  const hipY=b.hipN[1]+3*w;
  for(const[i,T,S,hx,rest]of[[0,'tn','sn',b.hipN[0],b.footN],[1,'tf','sf',b.hipF[0],b.footF]]){const q=frac(u+i*.5+(who==='g'?.23:0));let fx,lift=0;
   if(q<.5)fx=STEP/2-q*2*STEP;else{const mm=(q-.5)*2;fx=-STEP/2+STEP*ease(mm);lift=1.7*sin(mm*Math.PI)}
   const stand=U([rest,627]),hip=U([hx,hipY]),[a,k]=knee(hip,[stand[0]+fx*w,stand[1]-lift*w],len(b[T]),len(b[S]));
   lay(m[S],b[S],lay(m[T],b[T],hip,a),k)}
  const sw=sin(u*TAU+(who==='g'?1.4:0))*w,dy=(hipY-b.hipN[1])*K-.6*Math.abs(cos(u*TAU))*w+P.bob,lean=2.6*sw+P.lean,pivot=U([b.hipN[0],hipY]);
  const turn=p=>{const x=p[0]-pivot[0],y=p[1]-pivot[1];return[pivot[0]+x*cos(lean*R)-y*sin(lean*R),pivot[1]+dy+x*sin(lean*R)+y*cos(lean*R)]};
  m.body.setAttribute('transform',`translate(0 ${f2(dy)}) rotate(${f2(lean)} ${f2(pivot[0])} ${f2(pivot[1])})`);
  put(m.torso,U(b.torso.slice(2)));put(m.scarf,U(b.torso.slice(2)));
  put(m.robe,U(b.robe.slice(2)));m.skew.setAttribute('transform',`skewX(${f2(-3*w+1.6*sin(u*TAU*2)*w+.5*sin(t*1.5))})`);
  put(m.head,U(b.head.slice(2)),P.head);show(m['h-open'],!P.shut);show(m['h-shut'],P.shut);
  const up=P.raise,wk=b.wandArm,fk=wk==='near'?'far':'near',key=a=>a==='near'?['un','fn']:['uf','ff'];
  const[wu,wf]=key(wk),[hu,hf]=key(fk);
  const fa=mix(b.restF+5*sw,c.aim+6,up)-14*c.flick,e=lay(m[wu],b[wu],turn(U(b[wk])),mix(b.restU-7*sw,b.upU,up)+lean),wr=lay(m[wf],b[wf],e,fa);
  const[fx,fy,tx,ty]=b.fist,art=Math.atan2(ty-fy,tx-fx)/R;
  put(m['s-wand'],wr,mix(art+4*sw,c.aim,up)-art-16*c.flick);
  const s=P.scratch,he=lay(m[hu],b[hu],turn(U(b[fk])),mix(b.hangU+9*sw,-18,s)+lean*(1-s));lay(m[hf],b[hf],he,mix(b.hangF+7*sw,226+9*sin(t*24),s))}

 const cg={name:'Crabbe and Goyle (Jess’s sheet)',own:true,proud:1,in:5.6,out:6.2,enter:-48,bit:6.4,peek:2.8,spell:'#c8ff7a',shape:'zig',tip:[0,0],
  html:()=>html('c')+html('g'),
  play(g,c){const boys=g.__e||(g.__e=Object.fromEntries(['c','g'].map(w=>{const root=g.querySelector(`[data-boy=${w}]`);return[w,{root,...Object.fromEntries([...root.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))}]})));
   const s=c.ph==='bit'?(c.won?c.sec*1.05:c.sec):-1,t=c.t;
   const walked=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at)):0,w=c.go?cl(Math.min(walked,Math.abs(c.at-c.off)-walked)/6):0;
   const close=win(s,.45,1.15,1.15,1.45),back_=win(s,1.15,1.4,1.75,2.3),hit=s>1.13&&s<1.55;
   const wob=s>1.15&&s<2.4?sin((s-1.15)*17)*(1-(s-1.15)/1.25):0;
   const blink=s<0?c.ph==='in'&&frac(t*.31)<.05:(s>2.45&&s<2.85)||(s>3.15&&s<3.6);
   const sync=win(s,2.3,2.6,3.6,3.85),scratch=c.won?0:win(s,3.85,4.3,5.5,5.95);
   for(const who of['c','g']){const C=who==='c',side=C?-1:1,casting=c.ph!=='in'&&c.ph!=='bit';
    const dir=c.ph==='in'?1:c.ph==='bit'?(C?(c.dur-s<.3&&!c.won?-1:1):-1):-1;
    const x=side*(13-2.7*close+2.6*back_),squash=c.ph==='bit'?Math.min(cl(Math.abs(s-(C?c.dur-.3:0))/.1,.15),1):c.ph==='out'?cl(c.sec/.1,.15):1;
    const laugh=c.ph==='laugh'?sin(c.k*Math.PI):0;
    const P={u:walked/(2*BOY[who].step*.92),w,shut:!!blink,raise:casting?c.arm:0,
     head:12*wob*side+(C?-1:1)*0+7*sync*sin((s-2.3)*4.2)-9*laugh+(C?-9*scratch:10*scratch),
     lean:7*close-9*back_+5*wob-3*laugh*Math.abs(sin(t*19)),bob:-1.1*laugh*Math.abs(sin(t*17)),scratch:C?0:scratch};
    const{root}=boys[who];root.setAttribute('transform',`translate(${f2(x*c.face)} 0) scale(${f2(dir*c.face*(c.ph==='bit'||c.ph==='out'?squash:1))} 1)`);
    boy(boys[who],who,c,P)}
   let b=g.querySelector('[data-bonk]');if(!b){b=g.ownerDocument.createElementNS('http://www.w3.org/2000/svg','g');b.setAttribute('data-bonk','');g.append(b)}
   b.innerHTML=hit?[-150,-105,-70,-30].map(a=>{const q=(s-1.13)/.42,d=3+7*q;return`<path d="M${f2(d*cos(a*R))} ${f2(-34+d*sin(a*R))}l${f2(3.4*cos(a*R))} ${f2(3.4*sin(a*R))}" stroke="#ffe9a8" stroke-width="1.3" stroke-linecap="round" opacity="${f2(1-q*.8)}"/>`}).join(''):''}};
 return{cg}})();
const QCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k,K=.1;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-190)*K,(y-719)*K],UF=(x,y)=>[(x-173)*K,(y-719)*K];
 const im=(n,jx,jy,extra='')=>{const[x,y,w,h]=QU[n];return`<image href="${PICS[`img/v1-qu-${n}.webp`]}" x="${f2((x-jx)*K)}" y="${f2((y-jy)*K)}" width="${f2(w*K)}" height="${f2(h*K)}" preserveAspectRatio="none"${extra}/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.82)"';
 const BONE={'s-upper-near':[792,318,805,398],'s-fore-near':[893,404,960,368],'s-upper-far':[1058,317,1075,388],'s-fore-far':[1155,388,1235,377],
  's-thigh-near':[939,473,938,545],'s-thigh-far':[829,505,828,578],'s-shin-near':[938,600,940,692],'s-shin-far':[1193,595,1196,687],'s-wand':[1090,212,1108,117]};
 const HEADS=['neutral','shut','fright','right','left','worry'];
 const bone=(e,n,extra='',pic=n)=>g_(e,im(pic,BONE[n][0],BONE[n][1],extra));
 const rim=(e,n)=>bone(e,n,'',n.replace(/^s-(upper|fore)(-far)?.*/,'s-$1$2-rim'));
 const drops=e=>g_(e,[0,1,2,3].map(i=>g_(e+i,`<g transform="scale(2.15)">${im(i%2?'drop2':'drop1',QU[i%2?'drop2':'drop1'][0]+4,QU[i%2?'drop2':'drop1'][1]+8)}</g>`)).join(''));

 const html=()=>{
  const frontHead=(h,pic,flip)=>{const[x,y]=QU['f-head-'+pic];return g_('h-'+h,im('f-head-'+pic,x+QU['f-head-'+pic][2]/2,y+595),flip?' transform="scale(-1 1)"':'')};
  const side=g_('s-farm',rim('s-ur2','s-upper-far')+bone('s-uf','s-upper-far',far)+rim('s-fr2','s-fore-far')+bone('s-ff','s-fore-far',far))
   +bone('s-tf','s-thigh-far',far)+bone('s-sf','s-shin-far',far)+bone('s-tn','s-thigh-near')+bone('s-sn','s-shin-near')
   +g_('s-body',g_('s-head',g_('s-ahead',im('s-head',463,693))+g_('s-back',im('s-back',678,699)))+g_('s-skew',im('s-coat',662,782))
    +g_('s-turban',g_('t-prof',im('s-turban',933,719))+g_('t-front',im('f-turban',165,738)))
    +rim('s-ur','s-upper-near')+rim('s-fr','s-fore-near')+bone('s-un','s-upper-near')
    +g_('s-wand',im('s-wand',1090,212)+`<g data-tip transform="translate(${f2(18*K)} ${f2(-95*K)})"></g>`)+bone('s-fn','s-fore-near')
    +g_('s-reach',rim('r-ur','s-upper-far')+rim('r-fr','s-fore-far')+bone('r-u','s-upper-far')+bone('r-f','s-fore-far'))+drops('s-drop'));
  const front=g_('f-all',g_('f-head',frontHead('neutral','neutral')+frontHead('shut','shut')+frontHead('fright','fright')+frontHead('right','eyes')+frontHead('left','eyes',1)+frontHead('worry','worry'))
   +im('f-body',173,719)+g_('f-turban',im('f-turban',173,719))+drops('f-drop'));
  return g_('side',side)+g_('front',front)};

 const put=(e,p,a=0)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})`);
 const spin=(e,p,a,dy=0)=>e.setAttribute('transform',`translate(0 ${f2(dy)}) rotate(${f2(a)} ${f2(p[0])} ${f2(p[1])})`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const len=n=>Math.hypot(BONE[n][2]-BONE[n][0],BONE[n][3]-BONE[n][1])*K;
 const lay=(e,n,p,a)=>{const[ax,ay,bx,by]=BONE[n];put(e,p,a-Math.atan2(by-ay,bx-ax)/R);return end(p,a,len(n))};
 const knee=(hip,foot,a,b)=>{const d=Math.min(a+b-.001,Math.max(Math.abs(a-b)+.1,Math.hypot(foot[0]-hip[0],foot[1]-hip[1]))),base=Math.atan2(foot[1]-hip[1],foot[0]-hip[0])/R,up=Math.acos(cl((a*a+d*d-b*b)/(2*a*d),-1,1))/R;
  const t=base-up,k=end(hip,t,a);return[t,Math.atan2(foot[1]-k[1],foot[0]-k[0])/R]};

 function pose(c){const P={view:0,sx:1,dir:1,head:'neutral',back:false,tremble:.3,sweat:.5,wob:0,hunch:0,lean:0,reach:0,raise:0,flick:0},s=c.sec,t=c.t;
  const turn=(at,home)=>{if(s>=at-.12&&s<at)P.sx=1-.75*ease((s-at+.12)/.12);
   else if(s>=at&&s<home){P.view=1;P.sx=.25+.75*ease((s-at)/.16)*(1-ease((s-home+.12)/.12))}
   else if(s>=home){P.dir=c.won?-1:(c.tgt[0]<c.X-4?-1:1);P.sx=.25+.75*ease((s-home)/.16)}};
  if(c.ph==='bit'){
   if(c.won){turn(1.15,2.35);P.back=s>.3&&s<1.02;P.lean=-4*win(s,.3,.45,.9,1.05);
    if(P.view===1){P.head='fright';P.tremble=1;P.sweat=1;P.hunch=1;P.wob=9*sin((s-1.15)*14)*(1-cl((s-1.15)/1.1))}else{P.tremble=.6}}
   else{turn(2.35,5.95);P.back=s>.9&&s<2.15;P.lean=-4*win(s,.9,1.1,1.95,2.15);P.sweat=cl(.5+s*.3);
    if(P.view===1){P.head=s<3.35?'fright':s<3.95?'left':s<4.55?'right':s<5.5?'worry':'shut';
     P.hunch=win(s,2.45,2.65,3.2,3.45);P.tremble=s<3.35?1:.45;P.sweat=s<3.35?1:.7;
     P.wob=s>4.45&&s<5.6?13*sin((s-4.45)*12)*(1-(s-4.45)/1.15):0}
    else if(s>5.95){P.wob=11*sin((s-5.95)*13)*(1-cl((s-5.95)/.95));P.reach=win(s,6.05,6.35,6.75,7)}
    else if(P.back){P.tremble=.55;P.wob=1.5*sin(s*19)}}}
  else if(c.ph==='in'){P.back=c.k>.5&&c.k<.68}
  else if(c.ph==='out'){P.back=c.k>.18&&c.k<.5;P.tremble=.6;P.sweat=1}
  else{P.raise=c.arm;P.flick=c.flick;P.tremble=.35;if(c.ph==='laugh'){P.back=c.k>.3&&c.k<.8;P.sweat=.9}}
  if(c.go)P.wob+=3.5*sin(c.X*1.1);
  return P}

 function sweat(m,pre,c,P,spots){for(let i=0;i<4;i++){const e=m[pre+i],[at,vx]=spots[i%spots.length],q=frac(c.t*1.15+i*.29),on=P.sweat>i*.24;show(e,on);
  if(on){put(e,[at[0]+vx*(1+6.5*q),at[1]-3*q+8*q*q]);e.setAttribute('opacity',f2(cl((1-q)*2.2)*cl(q*8)))}}}

 function side(m,c,P){
  const STEP=1.15*9,walked=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at)):0,w=c.go?cl(Math.min(walked,Math.abs(c.at-c.off)-walked)/6):0,u=walked/(2*STEP*.55*.92),t=c.t;
  const hipY=529+5*w;
  for(const[i,T,S,n,hx,rest]of[[0,'s-tn','s-sn','near',202,197],[1,'s-tf','s-sf','far',180,176]]){const q=frac(u+i*.5);let fx,lift=0;
   if(q<.5)fx=STEP*.28-q*2*STEP*.55;else{const mm=(q-.5)*2;fx=-STEP*.28+STEP*.55*ease(mm);lift=1.4*sin(mm*Math.PI)}
   const stand=US(rest,692),hip=US(hx,hipY),[a,b]=knee(hip,[stand[0]+fx*w,stand[1]-lift*w],len('s-thigh-'+n),len('s-shin-'+n));
   lay(m[S],'s-shin-'+n,lay(m[T],'s-thigh-'+n,hip,a),b)}
  const bob=-.7*Math.abs(cos(u*TAU))*w+.35*sin(t*31)*P.tremble,hip=US(190,hipY),lean=P.lean+2.5*w+1.4*sin(u*TAU)*w;
  spin(m['s-body'],hip,lean,bob);
  m['s-skew'].setAttribute('transform',`translate(${f2(US(190,330)[0])} ${f2(US(190,330)[1])}) skewX(${f2(-3.5*w+1.5*sin(u*TAU*2)*w+.5*sin(t*1.7))}) translate(${f2(-US(190,330)[0])} ${f2(-US(190,330)[1])})`);
  spin(m['s-head'],US(195,285),1.6*sin(t*26)*P.tremble+(P.back?-4:0),.5*P.hunch);
  show(m['s-ahead'],!P.back);show(m['s-back'],P.back);show(m['t-prof'],!P.back);show(m['t-front'],P.back);
  spin(m['s-turban'],US(190,190),P.wob+1.2*sin(t*23)*P.tremble);
  const turnP=p=>{const x=p[0]-hip[0],y=p[1]-hip[1];return[hip[0]+x*cos(lean*R)-y*sin(lean*R),hip[1]+bob+x*sin(lean*R)+y*cos(lean*R)]};
  const wring=sin(t*9),up=P.raise,shN=US(170,318),shF=US(186,316);
  const e=lay(m['s-un'],'s-upper-near',shN,mix(80+3*wring*(1-w)+6*sin(u*TAU)*w,42,up)),fa=mix(-22+5*wring,c.aim+10+2.5*sin(t*33),up)-14*P.flick,wr=lay(m['s-fn'],'s-fore-near',e,fa);
  lay(m['s-ur'],'s-upper-near',shN,mix(80+3*wring*(1-w)+6*sin(u*TAU)*w,42,up));lay(m['s-fr'],'s-fore-near',e,fa);
  put(m['s-wand'],wr,mix(-79+6*sin(t*17)*P.tremble,c.aim+2.5*sin(t*33),up)-16*P.flick+79);
  const show2=P.reach>.25;show(m['s-reach'],show2);show(m['s-farm'],!show2);
  const fu=mix(84-6*sin(u*TAU)*w,230,P.reach),ff=mix(-10-7*wring,286+5*sin(t*16),P.reach);
  const q=turnP(shF),e2=lay(m['s-uf'],'s-upper-far',q,fu+lean);lay(m['s-ff'],'s-fore-far',e2,ff+lean);
  lay(m['s-ur2'],'s-upper-far',q,fu+lean);lay(m['s-fr2'],'s-fore-far',e2,ff+lean);
  const e3=lay(m['r-u'],'s-upper-far',shF,fu);lay(m['r-f'],'s-fore-far',e3,ff);lay(m['r-ur'],'s-upper-far',shF,fu);lay(m['r-fr'],'s-fore-far',e3,ff);
  sweat(m,'s-drop',c,P,P.back?[[US(250,160),1],[US(132,170),-1],[US(255,215),1],[US(130,215),-1]]:[[US(225,180),-1],[US(268,165),1],[US(150,200),-1]])}

 function front(m,c,P){const t=c.t;
  m['f-all'].setAttribute('transform',`translate(0 ${f2(.3*sin(t*31)*P.tremble)})`);
  spin(m['f-head'],UF(173,285),2.2*sin(t*27)*P.tremble,1.2*P.hunch);
  for(const h of HEADS)show(m['h-'+h],P.head===h);
  spin(m['f-turban'],UF(173,150),P.wob+1.2*sin(t*23)*P.tremble,1.2*P.hunch);
  sweat(m,'f-drop',c,P,[[UF(232,185),1],[UF(112,185),-1],[UF(240,140),1],[UF(108,140),-1]])}

 const qu={name:'Quirrell (Jess’s sheets)',own:true,proud:1,in:4.6,out:4.8,bit:7.1,peek:2.9,spell:'#b79bff',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="quirrell">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c);
   show(m.side,P.view===0);show(m.front,P.view===1);
   const v=m[P.view?'front':'side'],flip=!P.view&&c.ph==='bit'?P.dir:1,shiver=c.go?.25*sin(c.t*37):.45*sin(c.t*37)*P.tremble;
   v.setAttribute('transform',`translate(${f2(shiver)} 0) scale(${f2(flip*P.sx)} 1)`);
   (P.view?front:side)(m,c,P)}};
 return{qu}})();
const BASCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const img=(n,x,y,w,h)=>`<image href="${PICS[`img/v2-bas-${n}.webp`]}" x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" preserveAspectRatio="none"/>`;
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`;
 const bit=(n,jx,jy)=>{const[x,y,w,h]=BS[n],K=BS.k;return img(n,(x-jx)*K,(y-jy)*K,w*K,h*K)};
 const SIDE_EYE=()=>[(690-559)*BS.k,(143-148)*BS.k],FRONT_EYES=()=>[[-45,0],[45,0]].map(([x,y])=>[x*BS.k,(y-2)*BS.k]);
 const halo=(e,[x,y])=>g_(e,[[9,.15],[6,.26],[3.8,.45]].map(([r,o])=>`<circle cx="${f2(x)}" cy="${f2(y)}" r="${r}" fill="#ffe24a" opacity="${o}"/>`).join('')+`<circle cx="${f2(x)}" cy="${f2(y)}" r="1.9" fill="#fffbd0" opacity=".85"/>`);

 const html=()=>{const K=BS.k,ks=BS.ks;
  let body='';for(let j=0;j<BS.n;j++){const[x0,x1,c]=BS['b'+j];body+=g_('b'+j,img('b'+j,(x0-c)*ks,-BS.h/2*ks,(x1-x0)*ks,BS.h*ks))}
  const eye=SIDE_EYE();
  const head=g_('h-side',g_('jaw',bit('jaw',546,268))+g_('tongue',bit('tongue',754,272))
    +`<g transform="scale(-1 1)">${bit('head',690,148)}</g>`+halo('glow-s',eye)+`<g data-tip transform="translate(${f2(eye[0])} ${f2(eye[1])})"></g>`)
   +g_('h-front',g_('f-shut',bit('front',881,146))+g_('f-open',bit('hiss',1106,146))+FRONT_EYES().map((p,i)=>halo('glow-'+i,p)).join(''));
  const knot=g_('knot','<path d="M-2-16.500C8-16.500 16.500-9 16.500 0S8 16.500-2 16.500Z" fill="#007a56"/><path d="M-2 16.500C7 16.500 13.500 12 15.800 5.500C12 10 6 11.500-2 11Z" fill="#dce9bc"/>');
  return g_('side',knot+body+g_('head',head))};

 const bez=(p,t)=>{const u=1-t;return[0,1].map(i=>u*u*u*p[0][i]+3*u*u*t*p[1][i]+3*u*t*t*p[2][i]+t*t*t*p[3][i])};
 function spine(c,P){
  const l=P.lunge,HX=mix(12+P.reach,P.to[0],l),HY=mix(-52-P.rise,P.to[1],l),GX=-36;
  const sway=P.sway*(1-l),neck=[[HX,HY],[HX-26-6*sway-P.coil*10,HY+6],[GX+38+9*sway-P.coil*12,-7],[GX,-9]];
  const pts=[];for(let i=0;i<=24;i++)pts.push(bez(neck,i/24));
  const wx=(c.ph==='out'?c.at:c.X)/.92+3.5*sin(c.t*1.5),total=BS.len*BS.ks;let x=GX;
  const hump=(lx)=>{const d=GX-lx,grow=cl(d/22),fade=1-cl((d-110)/90)*.6,q=.5-.5*cos((wx+lx)/82*TAU);return[lx,-9+cl((d-60)/110)*4.5-11.5*grow*fade*q]};
  for(let i=0;i<110&&x>GX-total;i++){x-=2.5;pts.push(hump(x))}
  return pts}

 function wayOut(pts,c){const[hx,hy]=pts[0],line=pts.slice().reverse(),head=line.length-1,down=[[hx,hy],[hx+17,hy+3],[hx+8,-24],[hx+28,-24]];
  for(let i=1;i<=20;i++)line.push(bez(down,i/20));
  const fold=line.length+5;for(let i=1;i<=12;i++){const a=(-90+180*i/12)*R;line.push([hx+28+9*cos(a),-15+9*sin(a)])}
  const wx=c.at/.92;for(let x=hx+25;x>hx-470;x-=3)line.push([x,-6-6*cl((hx+16-x)/40)*(.5-.5*cos((wx+x)/82*TAU))]);
  return{line,head,flip:fold}}

 function draw(m,c,P){
  const pts=spine(c,P),out=c.ph==='out'?wayOut(pts,c):null,line=out?out.line:pts.slice().reverse();
  const len=[0];for(let i=1;i<line.length;i++)len.push(len[i-1]+Math.hypot(line[i][0]-line[i-1][0],line[i][1]-line[i-1][1]));
  const at=s=>{let lo=0,hi=len.length-1;while(hi-lo>1){const md=(lo+hi)>>1;len[md]<s?lo=md:hi=md}const q=cl((s-len[lo])/((len[hi]-len[lo])||1));return[mix(line[lo][0],line[hi][0],q),mix(line[lo][1],line[hi][1],q)]};
  const total=BS.len*BS.ks,du=total/BS.n;
  const p=out?cl(c.sec/c.dur):0,front0=len[out?out.head:len.length-1],headAt=front0+(out?440*(.35*p+.65*p*p):0),flipAt=out?len[out.flip]:1e9;
  for(let j=0;j<BS.n;j++){const s=headAt-(total-BS['b'+j][2]*BS.ks),q=at(s),a=at(s-du/2),b=at(s+du/2);
   const ang=Math.atan2(b[1]-a[1],b[0]-a[0])/R;m['b'+j].setAttribute('transform',`translate(${f2(q[0])} ${f2(q[1])}) rotate(${f2(ang)})${s>flipAt?' scale(1 -1)':''}`)}
  const round=!!out&&Math.abs(headAt-(flipAt-5))<19,h=at(headAt),back=at(headAt-9),front=P.front>.5||round,squash=out?1-.35*win(Math.abs(headAt-(flipAt-5)),14,19,19,24):1-.8*sin(cl(P.front)*Math.PI);
  let heading=front?3*sin(c.t*2.2):P.nod;
  if(out&&!front&&headAt>front0+1){const a=Math.atan2(h[1]-back[1],h[0]-back[0])/R;heading=headAt<flipAt?Math.max(-60,Math.min(32,a)):180+Math.max(-14,Math.min(14,((a+360)%360)-180))}
  m.head.setAttribute('transform',`translate(${f2(h[0])} ${f2(h[1]-(round?7:0))}) rotate(${f2(heading)}) scale(${f2(squash)} ${headAt>flipAt&&!front?-1:1})`);
  show(m['h-side'],!front);show(m['h-front'],front);
  const bent=!!out&&headAt>flipAt+8&&headAt-total<flipAt-10;show(m.knot,bent);if(bent)m.knot.setAttribute('transform',`translate(${f2(pts[0][0]+28)} -15)`);
  const open=P.jaw;
  m.jaw.setAttribute('transform',`translate(${f2(88*BS.k)} ${f2(40*BS.k)}) rotate(${f2(-13+34*open)})`);
  const lick=P.tongue;show(m.tongue,lick>.03);
  m.tongue.setAttribute('transform',`translate(${f2(122*BS.k)} ${f2((44+8*open)*BS.k)}) rotate(${f2(6+P.wiggle*14+10*open)}) scale(${f2(Math.max(.05,lick))} ${f2(1-.25*P.wiggle)})`);
  show(m['f-shut'],open<.35);show(m['f-open'],open>=.35);
  for(const e of['glow-s','glow-0','glow-1']){show(m[e],P.glow>.02);m[e].setAttribute('opacity',f2(cl(P.glow*(.82+.18*sin(c.t*11)))))}}
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');

 const flick=(s,at)=>{const q=(s-at)/.55;return q<0||q>1?[0,0]:[sin(Math.min(1,q*1.25)*Math.PI*.8+.1*Math.PI)>0?cl(q*5)*cl((1-q)*4):0,sin(q*26)]};
 function pose(c){const t=c.t,P={reach:0,rise:2.5*sin(t*1.9),sway:sin(t*1.5)*.6,coil:0,nod:3*sin(t*1.9+1),jaw:0,tongue:0,wiggle:0,glow:0,front:0,lunge:0,to:[0,-52]},s=c.sec;
  P.to=[(c.tgt[0]-c.X)/.92-30.5,(c.tgt[1]-340)/.92+3.600];
  const tongue=(...ats)=>{for(const a of ats){const[o,w]=flick(c.ph==='bit'?s:frac(t/2.3)*2.3,a);if(o>P.tongue){P.tongue=o;P.wiggle=w}}};
  if(c.ph==='in'){tongue(.4);P.rise-=8*(1-win(c.k,.65,1))}
  else if(c.ph==='bit'){const won=c.won,T1=won?.9:1.7,T2=won?2.2:4.5;
   P.sway=sin(s*3.6)*(1-win(s,T1-.3,T1));P.nod=4*sin(s*3.6+.8);tongue(.15,.9);
   P.front=win(s,T1,T1+.3,T2,T2+.3);P.glow=win(s,T1+.35,T1+.8,T2-.25,T2);P.rise+=9*P.front;P.reach=-6*P.front;
   if(P.front>.5){P.jaw=!won&&s>3.2&&s<4.2?1:won&&s>1.6?1:0;P.tongue=0}
   if(!won){const hiss=win(s,5.05,5.35,6.0,6.3);P.jaw=Math.max(P.jaw*(P.front>.5),hiss);P.rise+=8*hiss;P.reach+=-5*hiss;P.nod-=12*hiss;tongue(5.3,6.4)}}
  else if(c.ph==='ready'){const q=ease(c.k);P.coil=q;P.reach=-18*q;P.rise+=15*q;P.nod=mix(P.nod,-6,q);P.jaw=q}
  else if(c.ph==='cast'){const q=cl((c.k-.3)/.45),l=q*q;P.lunge=l;P.coil=1-l;P.reach=-18;P.rise+=15;P.sway=0;P.nod=mix(-6,-30,q);P.jaw=c.k<.75?1:1-.9*cl((c.k-.75)/.12)}
  else if(c.ph==='hold'){P.lunge=1;P.sway=0;P.jaw=.1;P.nod=-30+3.500*sin(c.k*38)*(1-c.k)}
  else if(c.ph==='cast2'){const tug=sin(cl(c.k/.35)*Math.PI),q=ease(cl((c.k-.35)/.65));P.lunge=1-q-.05*tug;P.sway=0;P.jaw=.1+.35*sin(q*Math.PI);P.nod=mix(-30,0,q)}
  else if(c.ph==='laugh'){P.rise+=7*sin(c.k*Math.PI);P.jaw=sin(cl(c.k*2)*Math.PI);P.nod=-12*sin(cl(c.k*2)*Math.PI);tongue(.2,1.0,1.6)}
  else{P.sway=0;P.rise=0;P.nod=0;tongue(.3,2.2,3.6)}
  return P}

 const SINCE={cast:[-.375,.5],hold:[.125,.75],cast2:[.875,.5],laugh:[1.375,2]};
 const HOLES=[[-1.800,1.800,1.900,[[-150,7],[95,6],[30,5],[-80,4]],15],[1.900,-2.800,1.400,[[-60,6],[15,5],[165,4]],11]];
 function venom(ph,k,[x,y]){if(!SINCE[ph])return'';const v=SINCE[ph][0]+k*SINCE[ph][1];if(v<0)return'';
  const w=v-1.100,fade=1-cl((w-1.600)/.6);if(fade<=0)return'';let o='';
  for(const[dx,dy,r,cracks,long]of HOLES){const px=x+dx,py=y+dy,g=cl(v/.09);
   for(const[a,n]of cracks){const c1=cos(a*R),s1=sin(a*R),L=n*g;
    o+=`<path d="M${f2(px)} ${f2(py)}l${f2(L*.5*c1-.9*s1*g)} ${f2(L*.5*s1+.9*c1*g)}L${f2(px+L*c1)} ${f2(py+L*s1)}" fill="none" stroke="#fffaf0" stroke-width=".8" opacity="${f2(fade*.95)}"/>`}
   o+=`<circle cx="${f2(px)}" cy="${f2(py)}" r="${f2(r*g)}" fill="#1c1208" stroke="#fffaf0" stroke-width=".6" opacity="${f2(fade)}"/>`;
   if(w<0)continue;
   const bead=cl(w/.25),run=ease(cl((w-.2)/1.100)),end=py+long*run,drop=cl((w-1.100)/.45);
   o+=`<g opacity="${f2(fade)}"><circle cx="${f2(px)}" cy="${f2(py+.3)}" r="${f2(r*bead*.95)}" fill="#a6e63a"/><path d="M${f2(px)} ${f2(py)}L${f2(px)} ${f2(end)}" stroke="#8fd32a" stroke-width="${f2(r*.85)}" stroke-linecap="round"/><circle cx="${f2(px)}" cy="${f2(end)}" r="${f2(r*.75*bead)}" fill="#a6e63a"/>`
    +(drop>0&&drop<1?`<path d="M${f2(px)} ${f2(end+9*drop*drop)}q1.600 2.200 1.600 3.200a1.600 1.600 0 0 1-3.200 0q0-1 1.600-3.200Z" fill="#a6e63a"/>`:'')+'</g>'}
  if(v<.16){const q=v/.16;o+=`<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(4+9*q)}" fill="none" stroke="#fff3b0" stroke-width="${f2(2*(1-q))}" opacity="${f2(1-q)}"/>`}
  return o}

 const bas={name:'Basilisk (Jess’s sheets)',own:true,proud:1,in:5,out:5.2,after:2,bite:venom,enter:-70,stand:74,bit:6.9,peek:2.8,spell:'#ffe24a',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="basilisk">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e])));
   m.side.setAttribute('transform',`scale(${c.face} 1)`);draw(m,c,pose(c))}};
 return{bas}})();
const PETCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k,K=.09,KF=.11;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-215)*K,(y-690)*K];
 const im=(n,jx,jy,k=K)=>{const[x,y,w,h]=PET[n];return`<image href="${PICS[`img/v3-pet-${n}.webp`]}" x="${f2((x-jx)*k)}" y="${f2((y-jy)*k)}" width="${f2(w*k)}" height="${f2(h*k)}" preserveAspectRatio="none"/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.82)"';
 const BONE={un:[862,90,855,200],fn:[865,290,1012,250],uf:[1130,88,1150,185],ff:[1165,262,1262,350],tn:[895,412,902,510],tf:[1038,414,1040,512],sn:[895,575,892,690],sf:[1045,575,1040,690]};
 const bone=(k,extra='',pic=k,inner='')=>g_(k,im(pic,BONE[k][0],BONE[k][1])+inner,extra);
 const HEADS=['grin','shut','snarl','twitch','dart','dartL'];

 const html=()=>{
  const tail=g_('tail',`<g transform="scale(-1 1)">${im('tail',1118,603)}</g>`);
  const farArm=g_('farm',bone('uf')+g_('ff',g_('ff-hand',im('ff',BONE.ff[0],BONE.ff[1]))+g_('ff-bare',im('ffS',BONE.ff[0],BONE.ff[1]))),far);
  const tip=`<g data-tip transform="translate(${f2((1075-865)*K)} ${f2((153-290)*K)})"></g>`;
  const nearArm=bone('un')+g_('fn',g_('fn-hand',im('fn',BONE.fn[0],BONE.fn[1])+tip)+g_('fn-bare',im('fnS',BONE.fn[0],BONE.fn[1])));
  const clasp=g_('clasp',[0,1,2].map(i=>{const[x,y,w,h]=PET['w'+i];return g_('w'+i,im('w'+i,x+w/2,y+h/2,KF*.82))}).join(''));
  const side=tail+farArm+bone('tf',far)+bone('sf',far)+bone('tn')+bone('sn')
   +g_('body',im('skirt',672,777)+g_('torso',im('torso',680,653))+g_('head',im('head',459,631))+nearArm+clasp);
  const head=(h,pic,flip)=>{const[x,y,w]=PET['h-'+pic];return g_('h-'+h,im('h-'+pic,x+w/2,y+493,KF),flip?' transform="scale(-1 1)"':'')};
  const front=g_('f-all',g_('f-head',head('grin','grin')+head('shut','shut')+head('snarl','snarl')+head('twitch','twitch')+head('dart','dart')+head('dartL','dart',1))+im('f-body',170,643,KF));
  const rat=g_('rat',g_('rat-tail',`<g transform="scale(-.75 .75)">${im('tail',1118,603)}</g>`,' transform="translate(-8 -4)"')+g_('rat-body',im('rat',1220,546,K*1.45)));
  const puff=g_('puff',Array.from({length:9},(_,i)=>g_('p'+i,'<circle r="5" fill="#cfc7dc"/>')).join(''));
  return g_('man',g_('side',side)+g_('front',front))+rat+puff};

 const put=(e,p,a=0)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const len=k=>Math.hypot(BONE[k][2]-BONE[k][0],BONE[k][3]-BONE[k][1])*K;
 const lay=(e,k,p,a)=>{const[ax,ay,bx,by]=BONE[k];put(e,p,a-Math.atan2(by-ay,bx-ax)/R);return end(p,a,len(k))};
 const knee=(hip,foot,a,b)=>{const d=Math.min(a+b-.001,Math.max(Math.abs(a-b)+.1,Math.hypot(foot[0]-hip[0],foot[1]-hip[1]))),base=Math.atan2(foot[1]-hip[1],foot[0]-hip[0])/R,up=Math.acos(cl((a*a+d*d-b*b)/(2*a*d),-1,1))/R;
  const t=base-up,k=end(hip,t,a);return[t,Math.atan2(foot[1]-k[1],foot[0]-k[0])/R]};

 function pose(c){const P={view:0,sx:1,dir:1,head:'grin',twitch:0,wring:1,hunch:0,nod:0,raise:0,flick:0,shiver:.25},s=c.sec,t=c.t;
  const turn=(at,home)=>{if(s>=at-.12&&s<at)P.sx=1-.75*ease((s-at+.12)/.12);
   else if(s>=at&&s<home){P.view=1;P.sx=.25+.75*ease((s-at)/.16)*(1-ease((s-home+.12)/.12))}
   else if(s>=home){P.dir=c.won?-1:(c.tgt[0]<c.X-4?-1:1);P.sx=.25+.75*ease((s-home)/.16)}};
  const sniff=(x,...ats)=>ats.reduce((v,a)=>v+win(x,a,a+.05,a+.4,a+.45),0);
  if(c.ph==='bit'){
   if(c.won){turn(.75,2.3);if(P.view===1){P.head=s<1.25?'dart':s<1.6?'dartL':'twitch';P.twitch=win(s,1.6,1.7,2.2,2.3);P.shiver=.7}else{P.hunch=win(s,.1,.3,.6,.75);P.shiver=.6}}
   else{turn(1.95,5.3);
    if(P.view===1){P.head=s<2.35?'dart':s<2.75?'dartL':s<3.05?'dart':s<4.5?'twitch':'grin';P.twitch=win(s,3.05,3.15,4.4,4.5);P.shiver=s<3.05?.5:.2}
    else{P.nod=7*sniff(s,.3,1.2,6.0,6.6)*sin(s*34);P.hunch=win(s,5.6,5.9,6.7,7.0)}}}
  else if(c.ph==='in'){P.nod=7*sniff(c.k*c.dur,1.6,3.0)*sin(t*34);P.hunch=.6}
  else if(c.ph==='out'){P.hunch=1;P.shiver=1}
  else{P.raise=c.arm;P.flick=c.flick;P.wring=c.arm<.15?1:0;if(c.ph==='laugh'){P.nod=6*sin(t*30)*sin(c.k*Math.PI);P.hunch=.5*sin(c.k*Math.PI)}}
  return P}

 function side(m,c,P){
  const STEP=62,walked=c.go&&c.ph==='in'?Math.abs(c.X-c.off):0,w=c.ph==='in'?cl(Math.min(walked,Math.abs(c.at-c.off)-walked)/6):0,u=walked/(2*STEP*K*.92),t=c.t;
  const hipY=438+14*w+8*P.hunch;
  for(const[i,T,S,hx,rest]of[[0,'tn','sn',255,262],[1,'tf','sf',212,212]]){const q=frac(u+i*.5);let fx,lift=0;
   if(q<.5)fx=STEP*K/2-q*2*STEP*K;else{const mm=(q-.5)*2;fx=-STEP*K/2+STEP*K*ease(mm);lift=2.4*sin(mm*Math.PI)}
   const stand=US(rest,645),hip=US(hx,hipY),[a,b]=knee(hip,[stand[0]+fx*w,stand[1]-lift*w],len(T),len(S));
   lay(m[S],S,lay(m[T],T,hip,a),b)}
  const bob=-.9*Math.abs(cos(u*TAU))*w+(hipY-438)*K+.3*sin(t*2.6),lean=4*w+6*P.hunch+1.4*sin(u*TAU)*w,pivot=US(215,470);
  m.body.setAttribute('transform',`translate(0 ${f2(bob)}) rotate(${f2(lean)} ${f2(pivot[0])} ${f2(pivot[1])})`);
  const neck=US(281,259);m.head.setAttribute('transform',`rotate(${f2(P.nod+2.5*sin(t*2.2)+3*P.hunch)} ${f2(neck[0])} ${f2(neck[1])})`);
  m.tail.setAttribute('transform',`translate(${f2(US(165,628)[0])} ${f2(US(165,628)[1]+bob*.5)}) rotate(${f2(-4+9*sin(t*(w?11:3.1)))})`);
  const wring=P.wring,ro=sin(t*11),up=P.raise;
  const e=lay(m.un,'un',US(215,268),mix(80+3*ro,42,up)),fa=wring?-6+4*ro:mix(-6,c.aim+42,up)-14*P.flick,hand=end(e,fa,(145)*K);
  lay(m.fn,'fn',e,fa);show(m['fn-hand'],!wring);show(m['fn-bare'],!!wring);
  const turn=p=>{const x=p[0]-pivot[0],y=p[1]-pivot[1];return[pivot[0]+x*cos(lean*R)-y*sin(lean*R),pivot[1]+bob+x*sin(lean*R)+y*cos(lean*R)]};
  const e2=lay(m.uf,'uf',turn(US(250,262)),mix(96-3*ro,78,up)+lean);lay(m.ff,'ff',e2,mix(-2-4*ro,30,up)+lean);
  show(m['ff-hand'],!wring);show(m['ff-bare'],!!wring);
  show(m.clasp,!!wring);if(wring){put(m.clasp,[hand[0]+.7*ro,hand[1]+.6*cos(t*11)],8*ro);const n=Math.floor(t*(c.ph==='bit'?7:4))%3;for(let i=0;i<3;i++)show(m['w'+i],i===n)}}

 function front(m,c,P){const t=c.t,tw=P.twitch*(frac(t*7)<.5?1:0);
  m['f-all'].setAttribute('transform',`translate(${f2(.35*sin(t*33)*P.shiver)} ${f2(.3*sin(t*2.6))})`);
  const neck=[0,(305-643)*KF],head=P.head==='twitch'?(tw?'twitch':'snarl'):P.head;
  m['f-head'].setAttribute('transform',`translate(0 ${f2(-.9*tw)}) rotate(${f2(3*sin(t*44)*P.twitch+1.5*sin(t*1.8))} ${f2(neck[0])} ${f2(neck[1])})`);
  for(const h of HEADS)show(m['h-'+h],head===h)}

 function leave(m,c){const out=c.ph==='out',s=out?c.sec:0,u=x=>(x-c.X)/(c.face*.92),q=ease(cl(s/1.1)),gone=out&&s>1.05;
  const size=1-.82*q;m.man.setAttribute('transform',out?`translate(${f2(u(c.at)+.9*sin(c.t*55)*q)} 0) scale(${f2(size)} ${f2(size*(1-.18*sin(q*Math.PI*3)*(1-q)))})`:'');
  show(m.man,!gone);show(m.rat,gone);
  if(gone){const p=cl((s-1.45)/(c.dur-1.45)),x=c.at+(c.off-c.at)*p*p,hop=Math.abs(sin(c.t*19))*(p>0?1.6:.3);
   m.rat.setAttribute('transform',`translate(${f2(u(x))} ${f2(-hop)}) rotate(${f2(p>0?5*sin(c.t*38):0)})`);
   m['rat-tail'].setAttribute('transform',`translate(-7 -4.5) rotate(${f2(12*sin(c.t*17))})`)}
  const b=cl((s-.8)/.8),on=out&&b>0&&b<1;show(m.puff,on);
  if(on){m.puff.setAttribute('transform',`translate(${f2(u(c.at))} -9)`);for(let i=0;i<9;i++){const a=i*40*R,d=3+15*b;m['p'+i].setAttribute('transform',`translate(${f2(d*cos(a))} ${f2(d*.65*sin(a)-5*b)}) scale(${f2((i%3?1:1.35)*(1-b*.4))})`);m['p'+i].setAttribute('opacity',f2(.85*(1-b)))}}}

 const pet={name:'Peter Pettigrew (Jess’s sheets)',own:true,proud:1,in:4.4,out:3.8,enter:-44,bit:7.2,peek:2.7,spell:'#d9e4ee',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="pettigrew">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c);
   show(m.side,P.view===0);show(m.front,P.view===1);
   const v=m[P.view?'front':'side'],flip=!P.view&&c.ph==='bit'?P.dir:1;
   v.setAttribute('transform',`translate(${f2(.4*sin(c.t*37)*P.shiver)} 0) scale(${f2(flip*P.sx)} 1)`);
   (P.view?front:side)(m,c,P);leave(m,c)}};
 return{p:pet}})();
const DEMCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k,K=.11,LIFT=9;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-300)*K,(y-719)*K-LIFT];
 const im=(n,jx,jy)=>{const[x,y,w,h]=DEM[n];return`<image href="${PICS[`img/v3-dem-${n}.webp`]}" x="${f2((x-jx)*K)}" y="${f2((y-jy)*K)}" width="${f2(w*K)}" height="${f2(h*K)}" preserveAspectRatio="none"/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.75)"';
 const BONE={un:[1108,92,1080,180],fn:[1095,252,1085,368],uf:[1195,92,1200,180],ff:[1210,252,1200,358],hand:[1226,414,1300,466],claw:[1128,408,1130,492]};
 const bone=(k,pic=k,inner='')=>g_(k,im(pic,BONE[k][0],BONE[k][1])+inner);
 const CJ=[730,727];

 const html=()=>{
  const wisp=(e,n,x,y)=>g_(e,im(n,x,y));
  const farArm=g_('farm',bone('uf')+bone('ff')+g_('claw',im('claw',BONE.claw[0],BONE.claw[1])),far);
  const wisps=g_('wisps',wisp('s1','w1',848,90)+wisp('s2','w2',915,90)+wisp('s3','w3',985,336),far);
  const cloak=g_('cloak',Array.from({length:DEM.n},(_,i)=>g_('c'+i,im('c'+i,CJ[0],CJ[1]))).join(''),' transform="translate(0 -'+LIFT+')"');
  const tip=`<g data-tip transform="translate(${f2((352-300)*K)} ${f2((185-719)*K-LIFT)})"></g>`;
  const puffs=[0,1,2].map(i=>g_('puff'+i,im('puff'+(i+1),DEM['puff'+(i+1)][0],DEM['puff'+(i+1)][1]+DEM['puff'+(i+1)][3]/2))).join('');
  return g_('hole',`<path d="${ARCH}" fill="#0d0b22"/>`+g_('teeth','<path fill="#5a6499" d="M-11 14.500V6L-7 10L-5.500 14.500ZM-11 -1L-6 2L-11 6ZM-10 -9L-5.500 -6L-7.500 -13ZM-4 -14L0 -7L3.500 -14ZM8.500 -11L4 -5L11 -4ZM11 4L6 7L11 10ZM11 14.500H3L8 8ZM-3 14.500L0 10L2.500 14.500Z"/>')
   +`<path d="${ARCH}" fill="none" stroke="#2a2440" stroke-width="1.500"/>`
   +'<path fill="none" stroke="#dfe6ff" stroke-width=".800" d="M-11 -4L-16 -8M11 -5L17 -10M-11 8L-17 12M11 7L16 8M0 -14.500V-20"/>')+g_('side',farArm+wisps+cloak+g_('upper',g_('torso',im('torso',690,584+LIFT/K))+g_('hood',im('hood',511,719+LIFT/K))+tip
    +g_('narm',bone('un')+bone('fn')+bone('hand'),' style="filter:brightness(1.18)"'))+puffs)};

 const put=(e,p,a=0,s=1)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})${s!==1?` scale(${f2(s)})`:''}`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const lay=(e,k,p,a,s=1)=>{const[ax,ay,bx,by]=BONE[k];put(e,p,a-Math.atan2(by-ay,bx-ax)/R,s);return end(p,a,Math.hypot(bx-ax,by-ay)*K*s)};

 const ARCH='M-11 14.500V-3.500A11 11 0 0 1 11 -3.500V14.500Z';
 function pose(c){const t=c.t,P={dir:1,sx:1,reach:0,billow:1,breath:-1,tilt:2*sin(t*1.1)},s=c.sec;
  const puff=(x,...ats)=>{for(const a of ats)if(x>=a&&x<a+1.1)P.breath=(x-a)/1.1};
  if(c.ph==='bit'){const turn=c.won?1.1:2.4;
   if(s>=turn-.2&&s<turn)P.sx=1-.75*ease((s-turn+.2)/.2);else if(s>=turn){P.dir=c.won?-1:(c.tgt[0]<c.X-4?-1:1);P.sx=.25+.75*ease((s-turn)/.25)}
   if(c.won){puff(s,1.5);P.billow=1.3}
   else{P.reach=Math.max(win(s,.3,1.3,1.8,2.2),win(s,4.4,5.2,5.8,6.2));puff(s,.9);P.billow=1+.8*win(s,2.7,3.0,4.6,5.0);P.tilt+=-5*win(s,2.7,3,3.3,3.8)+4*P.reach}}
  else if(!c.won&&c.ph==='ready'){P.reach=ease(c.k);P.billow=1.2+.6*c.k;P.tilt-=11*ease(c.k)}
  else if(!c.won&&(c.ph==='cast'||c.ph==='hold')){P.reach=1;P.billow=2.200;P.tilt+=c.ph==='cast'?mix(-11,26,ease(c.k*2)):26}
  else if(c.ph==='in'||c.ph==='out'){P.billow=1.25;P.tilt+=3;if(c.ph==='out')puff(s,.4)}
  else{P.reach=0}
  return P}

 function draw(m,c,P){const t=c.t,B=P.billow;
  const bob=2.6*sin(t*1.7)+1*sin(t*.9+1);
  const right=(DEM['c'+(DEM.n-1)][4]-CJ[0])*K,left=(DEM.c0[0]-CJ[0])*K;
  const d=x=>{const q=cl((right-x)/(right-left));return B*(.25+3.4*q*q)*sin(x*.2+t*4.2)*cl(q*5)};
  for(let i=0;i<DEM.n;i++){const[x,,,,x1]=DEM['c'+i],a=(x-CJ[0])*K,b=(x1-CJ[0])*K,mm=(d(b)-d(a))/(b-a);
   m['c'+i].setAttribute('transform',`matrix(1 ${mm.toFixed(4)} 0 1 0 ${f2(d(a)-mm*a)})`)}
  const sway=i=>9*B*sin(t*2.7+i*1.9);
  put(m.s1,US(215,330),48+sway(0));put(m.s2,US(260,420),34+sway(1));put(m.s3,US(190,450),62+sway(2));
  const sh=US(272,232),r=P.reach;
  const e=lay(m.un,'un',sh,mix(68+3*sin(t*1.7),22,r)),wr=lay(m.fn,'fn',e,mix(14+5*sin(t*1.3),-10+3*sin(t*9),r));
  lay(m.hand,'hand',wr,mix(34+8*sin(t*2.1),4+9*sin(t*7),r),1+.16*r);
  const shf=US(300,240),e2=lay(m.uf,'uf',shf,mix(58,30,r*.6)),w2=lay(m.ff,'ff',e2,mix(30+6*sin(t*1.5+2),6,r*.6));lay(m.claw,'claw',w2,mix(66+9*sin(t*2.4),30,r*.6));
  const hood=US(300,210);m.hood.setAttribute('transform',`rotate(${f2(2.5*sin(t*1.3)+4*(P.breath>=0?sin(cl(P.breath)*Math.PI):0))} ${f2(hood[0])} ${f2(hood[1])})`);
  m.upper.setAttribute('transform','');
  for(let i=0;i<3;i++){const e=m['puff'+i],q=P.breath<0?-1:P.breath*1.35-i*.17,on=q>0&&q<1;show(e,on);
   if(on){const at=US(336+120*q+i*10,192+16*q-4*i);put(e,at,6*sin(t*3+i),.7+.75*q);e.setAttribute('opacity',f2(cl(q*5)*cl((1-q)*2.2)*.92))}}
  return bob}

 const dem={name:'Dementor (Jess’s sheet)',own:true,proud:1,in:5.4,out:.05,enter:-52,bit:6.4,quiet:true,seq:[['in',0],['bit',6.4],['ready',.6],['cast',.75],['hold',1.700],['out',0]],peek:2.8,spell:'#cfeaff',shape:'mist',tip:[0,0],
  html:()=>`<g data-who="dementor">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c),bob=draw(m,c,P);
   const flip=c.ph==='bit'?P.dir:1,pivot=US(300,300);
   const broke=!c.won&&(c.ph==='hold'||c.ph==='out'),T=broke?(c.ph==='out'?1.700+c.sec:c.sec):0;
   show(m.hole,broke);
   if(broke){m.hole.setAttribute('transform',`translate(${f2((c.tgt[0]-c.X)/(c.face*.92))} ${f2((c.tgt[1]-340)/.92)}) scale(${(c.face/.92).toFixed(4)} ${(1/.92).toFixed(4)})`);m.hole.setAttribute('opacity',f2(1-cl((T-1.300)/.4)))}
   if(!c.won&&(c.ph==='ready'||c.ph==='cast'||broke)){const[cx,cy]=US(300,330),lx=(c.tgt[0]-c.X)/(.92*c.face),ly=(c.tgt[1]-340)/.92;
    const q=c.ph==='cast'?cl(c.k)**2:broke?1:0,back=c.ph==='ready'?ease(c.k):c.ph==='cast'?1-cl(c.k*3):0,deep=broke?ease(T/.7):0,size=mix(1,.38,q)*(1-.72*deep);
    const x=mix(cx,lx,q)-9*back,y=mix(cy,ly,q)+bob*(1-q)+3*back+3*deep;
    m.side.setAttribute('transform',`translate(${f2(x)} ${f2(y)}) scale(${f2(size)}) translate(${f2(-cx)} ${f2(-cy)}) rotate(${f2(P.tilt)} ${f2(pivot[0])} ${f2(pivot[1])})`);
    m.side.setAttribute('opacity',f2(1-cl((T-.25)/.45)));show(m.side,T<.75);return}
   show(m.side,true);
   m.side.removeAttribute('opacity');
   m.side.setAttribute('transform',`translate(0 ${f2(bob)}) scale(${f2(flip*P.sx)} 1) rotate(${f2(P.tilt)} ${f2(pivot[0])} ${f2(pivot[1])})`)},
  bite(ph,k,[x,y]){if(ph!=='hold')return'';const T=k*1.700;let o='';
   if(T<.18)o+=`<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(12+90*T)}" fill="#e6efff" opacity="${f2(.9*(1-T/.18))}"/>`;
   for(let i=0;i<22;i++){const a=i*2.399+.3,v=26+((i*37)%23)*2.200,sx=x+((i*53)%19)-9,sy=y+((i*29)%27)-13,px=sx+cos(a)*v*T,py=sy+sin(a)*v*T-14*T+95*T*T,r=2+((i*13)%5)*.7,spin=a+T*(i%2?9:-7),al=1-cl((T-.8)/.45);
    if(al<=0)continue;
    o+=`<path d="M${[0,2.300,4.100].map((d,j)=>`${f2(px+r*(j?1:1.700)*cos(spin+d))} ${f2(py+r*(j?1:1.700)*sin(spin+d))}`).join('L')}Z" fill="${['#5a6499','#3a4270','#cfd6ff'][i%3]}" stroke="#fff" stroke-width=".3" opacity="${f2(al)}"/>`}
   return o}};
 return{d:dem}})();
const BARCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),frac=x=>x-Math.floor(x),mix=(a,b,k)=>a+(b-a)*k,K=.089,KH=K*1.31;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-165)*K,(y-716)*K];
 const im=(n,jx,jy,k=K)=>{const[x,y,w,h]=BAR[n];return`<image href="${PICS[`img/v4-bar-${n}.webp`]}" x="${f2((x-jx)*k)}" y="${f2((y-jy)*k)}" width="${f2(w*k)}" height="${f2(h*k)}" preserveAspectRatio="none"/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.75)"';
 const BONE={un:[875,160,848,246],fn:[852,315,880,452],uf:[1118,162,1145,246],ff:[1150,320,1196,438],tn:[966,408,966,508],tf:[1074,408,1074,508],sn:[968,585,962,690],sf:[1080,585,1072,690],wand:[1252,250,1272,136]};
 const bone=(k,extra='')=>g_(k,im(k,BONE[k][0],BONE[k][1]),extra);
 const HEADS=['neutral','shut','wild','dart','dartL','lick1','lick2'];
 const FIST='<g transform="scale(.88)"><ellipse rx="2.500" ry="2.300" cx="0" cy="-.400" fill="#fbcdb2" stroke="#d9a08a" stroke-width=".350"/>'
  +[0,1,2,3].map(i=>`<rect x="${f2(-2.4+i*1.15)}" y="-.600" width="1.200" height="${f2(3.3-.18*Math.abs(i-1.5))}" rx=".600" fill="#fdd3b9" stroke="#d9a08a" stroke-width=".300"/>`).join('')
  +'<path d="M-.6 -2.3C1 -2.9 2.6 -2 2.9 -.4Q2.9 .7 2 .5C1.6 -.6 .8 -1.1 -.6 -1.1Z" fill="#fdd3b9" stroke="#d9a08a" stroke-width=".300"/></g>';
 const html=()=>{
  const tongue=g_('tongue','<path d="M0 0q1.500 1.300 3.200 .5" fill="none" stroke="#e8677a" stroke-width="1.300" stroke-linecap="round"/>');
  const tip=`<g data-tip transform="translate(${f2((1272-1252)*K)} ${f2((136-250)*K)})"></g>`;
  const side=g_('farm',bone('uf')+bone('ff'),far)+bone('tf',far)+bone('sf',far)+bone('tn')+bone('sn')
   +g_('body',g_('skew',im('skirt',705,774))+g_('torso',im('torso',705,558))+g_('head',im('head',485,716)+tongue)
    +g_('narm',bone('un')+g_('s-wand',im('wand',1252,250)+tip)+g_('fist',FIST)+bone('fn')));
  const[fx,fy,fw]=BAR.figure,cx=fx+fw/2;
  const head=(h,pic,flip)=>{const[x,y,w]=BAR['h-'+pic];return g_('h-'+h,im('h-'+pic,x+w/2,y-(42-720)*K/KH,KH),flip?' transform="scale(-1 1)"':'')};
  const front=g_('f-all',g_('f-head',HEADS.map(h=>head(h,h==='dartL'?'dart':h,h==='dartL')).join(''))+im('f-body',cx,720));
  return g_('side',side)+g_('front',front)};

 const put=(e,p,a=0)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const len=k=>Math.hypot(BONE[k][2]-BONE[k][0],BONE[k][3]-BONE[k][1])*K;
 const lay=(e,k,p,a)=>{const[ax,ay,bx,by]=BONE[k];put(e,p,a-Math.atan2(by-ay,bx-ax)/R);return end(p,a,len(k))};
 const knee=(hip,foot,a,b)=>{const d=Math.min(a+b-.001,Math.max(Math.abs(a-b)+.1,Math.hypot(foot[0]-hip[0],foot[1]-hip[1]))),base=Math.atan2(foot[1]-hip[1],foot[0]-hip[0])/R,up=Math.acos(cl((a*a+d*d-b*b)/(2*a*d),-1,1))/R;
  const t=base-up,k=end(hip,t,a);return[t,Math.atan2(foot[1]-k[1],foot[0]-k[0])/R]};

 const flick=(x,at)=>{const q=(x-at)/.42;return q<0||q>1?0:[1,2,2,1,0,2,1][Math.floor(q*6.99)]};
 function pose(c){const P={view:0,sx:1,dir:1,head:'neutral',tilt:0,lick:0,jit:0,raise:0,flick:0,back:0},s=c.sec,t=c.t;
  const turn=(at,home)=>{if(s>=at-.12&&s<at)P.sx=1-.75*ease((s-at+.12)/.12);
   else if(s>=at&&s<home){P.view=1;P.sx=.25+.75*ease((s-at)/.16)*(1-ease((s-home+.12)/.12))}
   else if(s>=home){P.dir=c.won?-1:(c.tgt[0]<c.X-4?-1:1);P.sx=.25+.75*ease((s-home)/.16)}};
  const licks=(x,...ats)=>ats.reduce((v,a)=>v||flick(x,a),0);
  if(c.ph==='bit'){
   if(c.won){turn(.6,2.4);if(P.view===1){P.head=s<1.2?'wild':s<1.5?'dart':s<1.8?'dartL':'neutral';P.lick=licks(s,1.85);P.jit=s<1.2?1:0;P.tilt=14*win(s,1.8,2,2.2,2.35)}else P.lick=licks(s,.05)}
   else{turn(1.35,5.9);
    if(P.view===1){P.lick=licks(s,1.65,2.25,5.15);P.head=s<2.8?'neutral':s<3.5?'wild':s<3.85?'dart':s<4.2?'dartL':s<4.4?'shut':s<5.1?'wild':'neutral';
     P.jit=win(s,2.8,2.9,3.4,3.5)+win(s,4.4,4.5,5,5.1);P.tilt=17*win(s,3.55,3.95,4.0,4.3)-19*win(s,4.3,4.75,5.2,5.7)}
    else{P.tilt=s<1.35?11*win(s,.2,.5,1,1.3):9*win(s,6.3,6.6,6.9,7.1);P.lick=licks(s,.55,6.4)}}}
  else if(c.ph==='in'){P.tilt=4*sin(t*5);P.lick=licks(c.k*c.dur,2.2)}
  else if(c.ph==='out'){P.tilt=-8;P.lick=licks(s,.5)}
  else{P.raise=c.arm;P.flick=c.flick;if(c.ph==='laugh'){P.back=sin(c.k*Math.PI);P.tilt=-22*P.back+3*sin(t*32)*P.back;P.lick=licks(c.k,.55)}else P.tilt=-4*c.arm}
  return P}

 function side(m,c,P){
  const STEP=96,walked=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at)):0,w=c.go?cl(Math.min(walked,Math.abs(c.at-c.off)-walked)/6):0,u=walked/(2*STEP*K*.92),t=c.t;
  const hipY=488+7*w;
  for(const[i,T,S,hx,rest]of[[0,'tn','sn',182,190],[1,'tf','sf',150,148]]){const q=frac(u+i*.5);let fx,lift=0;
   if(q<.5)fx=STEP*K/2-q*2*STEP*K;else{const mm=(q-.5)*2;fx=-STEP*K/2+STEP*K*ease(mm);lift=2*sin(mm*Math.PI)}
   const stand=US(mix(rest,hx+6,w),695),hip=US(hx,hipY),[a,b]=knee(hip,[stand[0]+fx*w,stand[1]-lift*w],len(T),len(S));
   lay(m[S],S,lay(m[T],T,hip,a),b)}
  const bob=-.9*Math.abs(cos(u*TAU))*w+(hipY-488)*K+.3*sin(t*2.4),lean=3*w-7*P.back+1.2*sin(u*TAU)*w,pivot=US(165,500);
  m.body.setAttribute('transform',`translate(0 ${f2(bob)}) rotate(${f2(lean)} ${f2(pivot[0])} ${f2(pivot[1])})`);
  m.skew.setAttribute('transform',`translate(${f2(US(160,340)[0])} ${f2(US(160,340)[1])}) skewX(${f2(-5*w+1.4*sin(u*TAU*2)*w+.6*sin(t*1.7))}) translate(${f2(-US(160,340)[0])} ${f2(-US(160,340)[1])})`);
  const neck=US(165,275);m.head.setAttribute('transform',`rotate(${f2(P.tilt+2*sin(t*1.9))} ${f2(neck[0])} ${f2(neck[1])})`);
  const mouth=US(248,238);show(m.tongue,!!P.lick);if(P.lick)m.tongue.setAttribute('transform',`translate(${f2(mouth[0])} ${f2(mouth[1])}) scale(${P.lick===2?1:.55} 1) rotate(${f2(P.lick===2?8*sin(t*40):0)})`);
  const up=P.raise,swing=sin(u*TAU)*w,e=lay(m.un,'un',US(160,322),mix(mix(74,88,w)+9*swing,34,up)),fa=mix(mix(-2+4*sin(t*2),24,w)+12*swing,c.aim+4,up)-14*P.flick,hand=lay(m.fn,'fn',e,fa);
  const grip=end(e,fa,11.600),art=Math.atan2(136-250,1272-1252)/R,aimed=mix(mix(-78+5*sin(t*3),-42+10*swing,w),c.aim,up)-16*P.flick;put(m['s-wand'],grip,aimed-art);put(m.fist,grip,aimed);
  const turnP=p=>{const x=p[0]-pivot[0],y=p[1]-pivot[1];return[pivot[0]+x*cos(lean*R)-y*sin(lean*R),pivot[1]+bob+x*sin(lean*R)+y*cos(lean*R)]};
  const e2=lay(m.uf,'uf',turnP(US(170,325)),mix(mix(96,100,w)-12*swing,125,P.back)+lean);lay(m.ff,'ff',e2,mix(mix(84,98,w)-17*swing,150,P.back)+lean)}

 function front(m,c,P){const t=c.t;
  m['f-all'].setAttribute('transform',`translate(${f2(.6*sin(t*47)*P.jit)} ${f2(.3*sin(t*2.4))})`);
  const neck=[0,(285-720)*K],head=P.lick?(P.lick===2?'lick2':'lick1'):P.head;
  m['f-head'].setAttribute('transform',`rotate(${f2(P.tilt+2.5*sin(t*40)*P.jit+1.5*sin(t*1.8))} ${f2(neck[0])} ${f2(neck[1])})`);
  for(const h of HEADS)show(m['h-'+h],head===h)}

 const bar={name:'Barty Crouch Jr. (Jess’s sheets)',own:true,proud:1,in:6,out:5,enter:-44,bit:7.1,peek:2.8,spell:'#9dff7a',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="barty">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c);
   show(m.side,P.view===0);show(m.front,P.view===1);
   const v=m[P.view?'front':'side'],flip=!P.view&&c.ph==='bit'?P.dir:1;
   v.setAttribute('transform',`scale(${f2(flip*P.sx)} 1)`);
   (P.view?front:side)(m,c,P)}};
 return{b:bar}})();
const DECAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),mix=(a,b,k)=>a+(b-a)*k,frac=x=>x-Math.floor(x),K=.104;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-366)*K,(y-689)*K];
 const im=(n,jx,jy)=>{const[x,y,w,h]=DE[n];return`<image href="${PICS[`img/v4-de-${n}.webp`]}" x="${f2((x-jx)*K)}" y="${f2((y-jy)*K)}" width="${f2(w*K)}" height="${f2(h*K)}" preserveAspectRatio="none"/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`;
 const BONE={un:[975,296,976,386],fn:[986,434,997,556],wand:[976,212,978,80]};
 const bone=k=>g_(k,im(k,BONE[k][0],BONE[k][1]));
 const WHO=[[-31,-4,.9,.5],[30,-3,.9,1],[0,0,1,0]];

 const dm=(n,jx,jy,k)=>{const[x,y,w,h]=DM[n];return`<image href="${PICS[`img/v4-dm-${n}.webp`]}" x="${f2((x-jx)*k)}" y="${f2((y-jy)*k)}" width="${f2(w*k)}" height="${f2(h*k)}" preserveAspectRatio="none"/>`};
 const LENS=[159,205],LENSR=52,SKY=[94,128],SKYK=.19,ARM=[-10.800,-35.500],TAILS=Array.from({length:DM.tails},(_,i)=>i);
 const summons=i=>g_('burn'+i,`<circle cx="${ARM[0]}" cy="${ARM[1]}" r="6" fill="url(#dmred)"/><circle cx="${ARM[0]}" cy="${ARM[1]}" r="1.500" fill="#ffd2c4"/>`);
 const defs='<defs><radialGradient id="dmred"><stop offset="0" stop-color="#ff6a48"/><stop offset=".45" stop-color="#ff2418" stop-opacity=".75"/><stop offset="1" stop-color="#ff2418" stop-opacity="0"/></radialGradient>'
   +`<clipPath id="dmlens"><circle r="${LENSR}"/></clipPath></defs>`;
 const lens=()=>g_('lens',g_('glass',`<path d="M-9 ${LENSR-3}L0 ${LENSR+15}L9 ${LENSR-3}Z" fill="#e9e2ff"/><circle r="${LENSR}" fill="#3b3470"/><g clip-path="url(#dmlens)">`+g_('lflare',`<circle r="34" fill="url(#dmred)"/>`)
     +g_('larm',dm('arm',245,368,.175)+g_('lred',dm('armred',245,368,.175)))+g_('lhand',dm('hand',655,697,.125))+`</g>`
     +g_('rim',`<circle r="${LENSR}" fill="none" stroke="#e9e2ff" stroke-width="2.500"/>`)+g_('rimred',`<circle r="${LENSR}" fill="none" stroke="#ff3a28" stroke-width="3.500"/>`)));
 const html=()=>{
  const tip=`<g data-tip transform="translate(${f2((978-976)*K)} ${f2((80-212)*K)})"></g>`;
  const one=i=>g_('p'+i,g_('fig'+i,im('body',366,689)+g_('head'+i,im('head',366,689))
    +g_('arm'+i,g_('un'+i,im('un',BONE.un[0],BONE.un[1]))+g_('s-wand',g_('wand'+i,im('wand',BONE.wand[0],BONE.wand[1])+tip))+g_('fn'+i,im('fn',BONE.fn[0],BONE.fn[1]))))
    +summons(i)+g_('smoke'+i,[1,2,3].map(j=>{const[x,y,w,h]=DE['smoke'+j];return g_(`s${i}-${j}`,im('smoke'+j,x+w/2,y+h/2))}).join('')));
  return defs+g_('cloud',g_('cglow',dm('cloudglow',1080,250,1))+TAILS.map(j=>g_('tail'+j,dm('tail'+j,1080,250,1))).join('')+dm('skull',1080,250,1))+g_('beams','')+g_('side',WHO.map((w,i)=>one(i)).join(''))+lens()};

 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const len=k=>Math.hypot(BONE[k][2]-BONE[k][0],BONE[k][3]-BONE[k][1])*K;
 const lay=(e,k,p,a)=>{const[ax,ay,bx,by]=BONE[k];e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a-Math.atan2(by-ay,bx-ax)/R)})`);return end(p,a,len(k))};

 function pose(c){const s=c.sec,P={tilt:0,up:0,aim:-64,flick:0,there:[1,1,1],smoke:[-1,-1,-1],burn:[0,0,0],touch:0,lens:0,hand:0,flare:0,shake:[0,0,0]};
  const all=(k,v)=>P[k]=[v,v,v];
  if(c.ph==='in'){all('there',ease((s-.55)/.7));all('smoke',cl(s/c.dur));if(!c.won){P.there[0]=P.there[1]=0;P.smoke[0]=P.smoke[1]=-1}}
  else if(c.ph==='out'){all('there',1-ease((s-.5)/.7));all('smoke',cl(s/c.dur))}
  else if(c.ph==='bit'){if(c.won){P.tilt=16*win(s,.3,.5,1.0,1.15)-16*win(s,1.1,1.3,1.9,2.1);P.up=win(s,2.0,2.4)}
   else{
    const pulse=.55+.45*Math.abs(sin((s-1.6)*4.600));
    P.lens=win(s,.3,.75,3.4,3.8);P.hand=win(s,.8,1.55,2.5,3.0);P.flare=s<1.55?0:sin((s-1.55)*4.600+1.2)**2;
    P.touch=win(s,.8,1.55,2.5,3.0);P.burn[2]=s<1.55?0:pulse*(1-win(s,4.6,5.1));
    for(const i of[0,1]){P.there[i]=ease((s-2.3-i*.15)/.6);P.smoke[i]=s<2.0?-1:cl((s-2.0-i*.15)/1.7);
     P.burn[i]=s<3.1?0:pulse*win(s,3.1,3.25,4.6,5.1);P.shake[i]=win(s,3.1,3.2,3.7,3.9)}
    P.tilt=-9*win(s,1.0,1.4,4.6,5.0)+14*win(s,5.0,5.2,5.45,5.65)}}
  else if(c.ph==='ready'){P.up=c.arm;P.aim=mix(-78,-64,ease(c.k))}
  else if(c.ph==='cast'||c.ph==='cast2'||c.ph==='hold'){P.up=1;P.flick=c.flick}
  else if(c.ph==='laugh'){P.up=1;P.tilt=12*sin(c.k*TAU*3)*sin(c.k*Math.PI)}
  return P}

 function closeup(m,c,P){const a=P.lens;show(m.lens,a>.02);if(a<=.02)return;
  const[lx,ly]=[(LENS[0]-c.X)/(c.face*.92),(LENS[1]-340)/.92],k=back(cl(a));
  m.glass.setAttribute('transform',`translate(${f2(lx)} ${f2(ly)}) scale(${(c.face*k/.92).toFixed(4)} ${(k/.92).toFixed(4)})`);m.glass.setAttribute('opacity',f2(cl(a*2)));
  const q=P.hand;show(m.lhand,q>.02);m.lhand.setAttribute('transform',`translate(${f2(-2-(1-q)*30)} ${f2(-1-(1-q)*24)}) rotate(-60)`);
  m.larm.setAttribute('transform',`translate(${f2(.7*sin(c.t*47)*P.flare)} ${f2(2+.5*sin(c.t*39)*P.flare)}) rotate(72.500)`);
  const burning=c.sec<1.55?0:1;m.lred.setAttribute('opacity',f2(burning*(.15+.85*P.flare)));
  m.lflare.setAttribute('opacity',f2(burning*(.3+.7*P.flare)));m.rimred.setAttribute('opacity',f2(burning*P.flare))}

 const SKYT={cast:0,hold:.5,cast2:1.25,laugh:1.75,out:4.35};
 function sky(m,c,g){const T=c.won||SKYT[c.ph]===undefined?-1:SKYT[c.ph]+c.sec,a=T<0?0:cl(T/.25)*(1-cl((T-4.9)/1.4));
  show(m.cloud,a>.01);show(m.beams,T>=0&&T<1.7);if(T<0)return;
  const grow=back(cl((T-.2)/1.1)),s=SKYK*(.25+.75*grow)*(1+.025*sin(c.t*3)),local=(x,y)=>[(x-c.X)/(c.face*.92),(y-340)/.92],[lx,ly]=local(...SKY);
  m.cloud.setAttribute('transform',`translate(${f2(lx)} ${f2(ly)}) scale(${(c.face*s/.92).toFixed(4)} ${(s/.92).toFixed(4)}) rotate(${f2(2.500*sin(c.t*1.4))})`);
  m.cloud.setAttribute('opacity',f2(a));m.cglow.setAttribute('opacity',f2(.45+.25*sin(c.t*4.200)));
  TAILS.forEach(j=>m['tail'+j].setAttribute('transform',`translate(${f2((4+j*4.200)*sin(c.t*3.400-j*.7))} 0)`));
  if(T>=1.7){m.beams.innerHTML='';return}
  const to=local(SKY[0],SKY[1]+420*SKYK),inv=g.getScreenCTM().inverse(),on=cl(T/.35),fade=1-cl((T-1.1)/.6);let o='';
  for(const tip of m.side.querySelectorAll('[data-tip]')){const q=inv.multiply(tip.getScreenCTM()),a0=[q.e,q.f],pts=[];
   for(let n=0;n<=8;n++){const u=n/8*on,j=n&&n<8?2.200*sin(n*2.700+c.t*31):0;pts.push(`${f2(a0[0]+(to[0]-a0[0])*u+j)} ${f2(a0[1]+(to[1]-a0[1])*u-j*.5)}`)}
   const d='M'+pts.join('L');o+=`<g fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${f2(fade)}"><path d="${d}" stroke="#5cff7a" stroke-width="5" opacity=".3"/><path d="${d}" stroke="#8dff66" stroke-width="2"/><path d="${d}" stroke="#fff" stroke-width=".7"/></g><circle cx="${f2(a0[0])}" cy="${f2(a0[1])}" r="${f2(2.500*fade)}" fill="#c8ffb8" opacity="${f2(fade)}"/>`}
  m.beams.innerHTML=o}

 function draw(m,c,P){const t=c.t;
  WHO.forEach(([x,y,z,late],i)=>{
   m['p'+i].setAttribute('transform',`translate(${x} ${y}) scale(${z})`);
   const fig=m['fig'+i],bob=.35*sin(t*1.8+late*3),th=P.there[i],rise=(1-th)*9;
   fig.setAttribute('transform',`translate(${f2(.7*sin(t*46+i)*P.shake[i])} ${f2(bob-rise*.4)}) scale(${f2(.7+.3*th)} ${f2(.85+.15*th)})`);
   fig.setAttribute('opacity',f2(th));show(fig,th>.02);
   const burn=m['burn'+i];show(burn,P.burn[i]>.02);burn.setAttribute('opacity',f2(P.burn[i]));
   const neck=US(366,280);m['head'+i].setAttribute('transform',`rotate(${f2(P.tilt+1.2*sin(t*1.3))} ${f2(neck[0])} ${f2(neck[1])})`);
   const tap=i===2?P.touch:0,fa=mix(mix(-12,P.aim+8,P.up)-12*P.flick,185,tap);
   const sh=US(420,318),e=lay(m['un'+i],'un',sh,mix(mix(62,0,P.up),28,tap)),wr=lay(m['fn'+i],'fn',e,fa);
   const grip=end(e,fa,len('fn')*.86);
   lay(m['wand'+i],'wand',grip,mix(mix(-84,P.aim,P.up)-14*P.flick,180,tap));
   const sm=m['smoke'+i],q=P.smoke[i];show(sm,q>=0&&q<1);
   if(q>=0&&q<1){const thick=Math.sin(cl(q*1.15)*Math.PI);
    for(let j=1;j<=3;j++){const a=t*(5.5-j*.7)+j*2.1+i,r=(4+3*j)*(.4+q),e=m[`s${i}-${j}`];
     e.setAttribute('transform',`translate(${f2(r*cos(a))} ${f2(-12-11*j+r*.35*sin(a)+(q-.5)*-8)}) rotate(${f2((a/R)%360)}) scale(${f2((.7+1.5*thick)*(1.15-j*.1))})`);e.setAttribute('opacity',f2(cl(thick*1.5)*.95))}}})}

 const de={name:'Death Eaters (Jess’s sheet)',own:true,proud:1,in:2.6,out:2.4,bit:5.8,after:2.6,quiet:true,bite:()=>'',peek:2.8,spell:'#8dff66',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="deatheaters">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e])));
   m.side.setAttribute('transform',`translate(${f2((c.at-c.X)/(c.face*.92))} 0) scale(${f2(-c.face)} 1)`);
   const P=pose(c);draw(m,c,P);closeup(m,c,P);sky(m,c,g)}};
 return{d:de}})();
const UMBCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),mix=(a,b,k)=>a+(b-a)*k,K=56/688,KF=K*688/480,KH=KF*1.07;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-200)*K,(y-723)*K],UF=(x,y)=>[(x-222)*KF,(y-524)*KF];
 const im=(n,jx,jy,k=K)=>{const[x,y,w,h]=UMB[n];return`<image href="${PICS[`img/v5-um-${n}.webp`]}" x="${f2((x-jx)*k)}" y="${f2((y-jy)*k)}" width="${f2(w*k)}" height="${f2(h*k)}" preserveAspectRatio="none"/>`};
 const mid=(n,k=K,extra='')=>{const[x,y,w,h]=UMB[n];return im(n,x+w/2,y+h/2,k)};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.85)"';
 const BONE={un:[895,184,868,292],fn:[884,362,942,462],uf:[990,188,1010,286],ff:[1018,352,1080,462],sn:[928,568,935,690],sf:[1033,566,1040,680],wand:[1172,272,1216,128]};
 const bone=k=>g_(k,im(k,BONE[k][0],BONE[k][1]));

 const html=()=>{
  const eye=US(260,170),lid=g_('lid',`<ellipse cx="${f2(eye[0])}" cy="${f2(eye[1])}" rx="1" ry="1.250" fill="${UMB.skin}"/><path d="M${f2(eye[0]-1)} ${f2(eye[1])}q1 .9 2 0" fill="none" stroke="#5a2a22" stroke-width=".45" stroke-linecap="round"/>`);
  const tip=`<g data-tip transform="translate(${f2((1216-1172)*K)} ${f2((128-272)*K)})"></g>`;
  const side=g_('farm',bone('uf')+g_('saucer',mid('saucer'))+bone('ff'),far)+g_('sf',im('sf',BONE.sf[0],BONE.sf[1]),far)+bone('sn')
   +g_('body',im('skirt',692,815)+im('torso',696,687)+g_('head',im('head',478,721)+lid+g_('bow',mid('bow',K),''))
    +g_('narm',bone('un')+g_('s-wand',g_('wand',im('wand',BONE.wand[0],BONE.wand[1])+tip))+g_('cup',`<g transform="scale(-1 1)">${mid('cup')}</g>`)+bone('fn')));
  const head=(h,pic)=>{const[x,y,w]=UMB['h-'+pic];return g_('h-'+h,im('h-'+pic,x+w/2,y+(524-56)*KF/KH,KH))};
  const word=(x,y,extra)=>`<text x="${x}" y="${y}" font-size="7.500" font-weight="700" font-style="italic" font-family="Georgia,serif" text-anchor="middle" ${extra}>hem</text>`;
  const bubble=(e,x,y)=>g_(e,word(x,y,'fill="#a82f6c" stroke="#a82f6c" stroke-width="2.200" stroke-linejoin="round"')+word(x,y,'fill="#fff"'));
  const front=g_('f-all',im('f-body',222,524,KF)+g_('f-head',['smile','shut','stern','hem'].map(h=>head(h,h)).join('')+g_('f-bow',mid('f-bow',KF*.62))))
   +bubble('hem1',16,-50)+bubble('hem2',23,-58);
  return g_('side',side)+g_('front',front)};

 const put=(e,p,a=0)=>e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a)})`);
 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const len=k=>Math.hypot(BONE[k][2]-BONE[k][0],BONE[k][3]-BONE[k][1])*K;
 const lay=(e,k,p,a)=>{const[ax,ay,bx,by]=BONE[k];put(e,p,a-Math.atan2(by-ay,bx-ax)/R);return end(p,a,len(k))};

 function pose(c){const P={view:0,sx:1,dir:1,head:'smile',tilt:0,jolt:0,bow:0,sip:0,hem1:0,hem2:0,raise:0,flick:0,giggle:0},s=c.sec,t=c.t;
  const turn=(at,home)=>{if(s>=at-.12&&s<at)P.sx=1-.75*ease((s-at+.12)/.12);
   else if(s>=at&&s<home){P.view=1;P.sx=.25+.75*ease((s-at)/.16)*(1-ease((s-home+.12)/.12))}
   else if(s>=home){P.dir=c.won?-1:(c.tgt[0]<c.X-4?-1:1);P.sx=.25+.75*ease((s-home)/.16)}};
  const hop=(x,at)=>x<at||x>at+.8?0:Math.abs(Math.sin((x-at)*11))*(1-(x-at)/.8);
  const hem=(x,a,b)=>{P.hem1=win(x,a,a+.08,b+.3,b+.5);P.hem2=win(x,b,b+.08,b+.3,b+.5);if((x>a&&x<a+.28)||(x>b&&x<b+.28)){P.head='hem';P.jolt=Math.sin(((x>b?x-b:x-a)/.28)*Math.PI)}};
  if(c.ph==='bit'){
   if(c.won){turn(.4,2.6);if(P.view===1){P.head=s<.85?'smile':s<1.35?'stern':'smile';if(s>=.85&&s<1.35)P.jolt=win(s,.85,.9,1.0,1.2);hem(s,1.45,1.95);P.bow=hop(s,1.45)+hop(s,1.95)}}
   else{turn(.55,5.25);
    if(P.view===1){P.bow=hop(s,.9)+hop(s,3.7)+hop(s,4.25);P.tilt=9*win(s,.9,1.2,1.7,1.85)-9*win(s,4.7,4.9,5.1,5.25);
     if(s>=1.9&&s<3.0){P.head='stern';P.jolt=win(s,1.9,1.95,2.05,2.3)}else if(s>=3.0&&s<3.45)P.head='shut';hem(s,3.6,4.15)}
    else if(s>5){P.sip=win(s,5.55,6.15,6.95,7.45)}}}
  else if(c.ph==='out'){P.bow=Math.abs(sin(t*9))*.4}
  else if(c.ph!=='in'){P.raise=c.arm;P.flick=c.flick;if(c.ph==='laugh'){P.giggle=sin(c.k*Math.PI);P.bow=hop(c.k,.05)+hop(c.k,.5)}}
  return P}

 function side(m,c,P){
  const walked=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at)):0,w=c.go?cl(Math.min(walked,Math.abs(c.at-c.off)-walked)/5):0,u=walked/(2*5.600*.92),t=c.t;
  lay(m.sn,'sn',US(188,565),87-17*sin(u*TAU)*w);lay(m.sf,'sf',US(214,562),87+17*sin(u*TAU)*w);
  const bob=-1.100*Math.abs(cos(u*TAU))*w+.25*sin(t*2.2)-.9*Math.abs(sin(t*19))*P.giggle,lean=2.600*sin(u*TAU)*w-4*P.sip-5*P.giggle,pivot=US(200,520);
  m.body.setAttribute('transform',`translate(0 ${f2(bob)}) rotate(${f2(lean)} ${f2(pivot[0])} ${f2(pivot[1])})`);
  const neck=US(215,250);m.head.setAttribute('transform',`rotate(${f2(-9*P.sip-10*P.giggle+1.500*sin(t*1.6))} ${f2(neck[0])} ${f2(neck[1])})`);
  show(m.lid,P.sip>.6);
  const bw=US(225,62);put(m.bow,[bw[0],bw[1]-3.500*P.bow-.6*Math.abs(cos(u*TAU))*w],6*sin(t*13)*P.bow);
  const up=P.raise,cast=up>.02,e=lay(m.un,'un',US(170,292),cast?mix(78,40,up):mix(78,34,P.sip));
  const fa=cast?mix(-14,c.aim+2,up)-14*P.flick:mix(-14+2*sin(t*2.1),-74,P.sip),hand=lay(m.fn,'fn',e,fa);
  show(m.cup,!cast);show(m['s-wand'],cast);
  put(m.cup,[hand[0]+mix(2.400,1.600,P.sip),hand[1]+mix(-1.200,-1.800,P.sip)],-28*P.sip);
  const art=Math.atan2(128-272,1216-1172)/R;put(m.wand,end(e,fa,len('fn')*.95),(cast?mix(-70,c.aim,up):-70)-art-14*P.flick);
  const turnP=p=>{const x=p[0]-pivot[0],y=p[1]-pivot[1];return[pivot[0]+x*cos(lean*R)-y*sin(lean*R),pivot[1]+bob+x*sin(lean*R)+y*cos(lean*R)]};
  const e2=lay(m.uf,'uf',turnP(US(196,292)),72+lean),h2=lay(m.ff,'ff',e2,-6+lean);put(m.saucer,[h2[0]+2.200,h2[1]-.4])}

 function front(m,c,P){const t=c.t;
  m['f-all'].setAttribute('transform',`translate(0 ${f2(.25*sin(t*2.2)-1.200*P.jolt)})`);
  const neck=UF(222,212);m['f-head'].setAttribute('transform',`translate(0 ${f2(1.200*P.jolt)}) rotate(${f2(P.tilt+1.200*sin(t*1.5))} ${f2(neck[0])} ${f2(neck[1])})`);
  for(const h of['smile','shut','stern','hem'])show(m['h-'+h],P.head===h);
  const bw=UF(266,78);put(m['f-bow'],[bw[0],bw[1]-4.500*P.bow],24+9*sin(t*13)*P.bow);
  for(const k of['hem1','hem2']){show(m[k],P[k]>.02);m[k].setAttribute('opacity',f2(P[k]))}}

 const umb={name:'Umbridge (Jess’s sheets)',own:true,proud:1,in:5,out:4.4,enter:-40,bit:7.6,peek:2.9,spell:'#ff8fc7',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="umbridge">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c);
   show(m.side,P.view===0);show(m.front,P.view===1);
   const v=m[P.view?'front':'side'],flip=!P.view&&c.ph==='bit'?P.dir:1;
   v.setAttribute('transform',`scale(${f2(flip*P.sx)} 1)`);
   (P.view?front:side)(m,c,P)}};
 return{u:umb}})();
const VOLCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),mix=(a,b,k)=>a+(b-a)*k,frac=x=>x-Math.floor(x),K=.113;
 const S=19,LEG=22;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-205)*K,(y-695)*K];
 const im=(n,jx,jy)=>{const[x,y,w,h]=VOL[n];return`<image href="${PICS[`img/v5-vo-${n}.webp`]}" x="${f2((x-jx)*K)}" y="${f2((y-jy)*K)}" width="${f2(w*K)}" height="${f2(h*K)}" preserveAspectRatio="none"/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.75)"';
 const BONE={un:[950,162,928,252],fn:[938,312,996,438],uf:[1035,165,1035,250],ff:[1052,322,1134,438],wand:[1125,254,1158,134]};
 const bone=k=>g_(k,im(k,BONE[k][0],BONE[k][1]));
 const NECK={side:[450,262],quarter:[1030,710],front:[145,712],shut:[328,712],narrow:[513,712],glow:[682,712],grin:[852,712]};

 const ICONS=[
  '<path d="M-4.500-5.500h8l1 1v10h-9z" fill="#3a2a22" stroke="#e7c46a" stroke-width=".8"/><path d="M-2.500-2.500h5M-2.500 0h5" stroke="#e7c46a" stroke-width=".7"/>',
  '<circle cy="1.500" r="4" fill="none" stroke="#e7c46a" stroke-width="1.700"/><path d="M0-6l2.800 2.600L0-.6-2.800-3.400Z" fill="#2a2a2e" stroke="#e7c46a" stroke-width=".7"/>',
  '<path d="M-4-7Q0-1 4-7" fill="none" stroke="#e7c46a" stroke-width=".8"/><ellipse cy="1.500" rx="4.200" ry="5" fill="#e7c46a"/><path d="M1.600-1.200q-4 .4-1.600 2.700t-1.600 2.700" fill="none" stroke="#1f6b4a" stroke-width="1.200"/>',
  '<path d="M-5-5h10q0 7-5 7t-5-7Z" fill="#e7c46a"/><path d="M-5-3.500q-3 .5-1 3.500M5-3.500q3 .5 1 3.500M0 2v3M-3 6h6" fill="none" stroke="#e7c46a" stroke-width="1.100"/>',
  '<path d="M-6 3l1-7 2.800 3.500L0-7l2.200 6.500L5-4l1 7Z" fill="#cfd8e8" stroke="#8fa0c0" stroke-width=".5"/><circle cy="0" r="1.500" fill="#4a8ad8"/>',
  '<path d="M-6 4q3 2.500 7 0t0-4-5-3 3-3.500" fill="none" stroke="#4f9a4a" stroke-width="2.200" stroke-linecap="round"/><circle cx="0" cy="-6.400" r="1.900" fill="#4f9a4a"/><circle cx=".6" cy="-6.800" r=".55" fill="#ffe24a"/>',
  '<path d="M2-7l-6 8h3.500l-2 6 7-9H1Z" fill="#ffe27a" stroke="#d99a2a" stroke-width=".6"/>'];
 const ARC=i=>{const a=(200+i*23.333)*R;return[42*Math.cos(a),-41+46*Math.sin(a)]};

 const html=seven=>{
  const tip=`<g data-tip transform="translate(${f2((1158-1125)*K)} ${f2((134-254)*K)})"></g>`;
  const head=(e,pic,key)=>g_(e,im(pic,NECK[key][0],NECK[key][1]));
  const eyes=g_('eyes',[[-33,-68],[33,-68]].map(([x,y])=>`<circle cx="${f2(x*K)}" cy="${f2(y*K)}" r="3.600" fill="#ff2a2a" opacity=".28"/><circle cx="${f2(x*K)}" cy="${f2(y*K)}" r="1.900" fill="#ff5a4a" opacity=".5"/>`).join(''));
  const smoke=g_('smoke',[1,2,3].map(j=>g_('s'+j,(()=>{const[x,y,w,h]=VOL['smoke'+j];return im('smoke'+j,x+w/2,y+h/2)})())).join(''));
  const side=g_('cape',g_('c1',im('cape1',740,150))+g_('c2',im('cape2',755,395)),far)+g_('farm',bone('uf')+bone('ff'),far)+g_('leg2',im('leg2',1088,524),far)+g_('leg',im('leg',973,520))
   +g_('body',g_('skew',im('skirt',562,695))+im('torso',555,581)
    +g_('head',head('h-side','head','side')+head('h-quarter','h-quarter','quarter')+['front','shut','narrow','glow','grin'].map(n=>head('h-'+n,'h-'+n,n)).join('')+eyes)
    +g_('narm',bone('un')+g_('s-wand',g_('wand',im('wand',BONE.wand[0],BONE.wand[1])+tip))+bone('fn')));
  const icons=seven?g_('icons',ICONS.map((d,i)=>g_('hx'+i,g_('whole'+i,`<circle r="9.500" fill="#1b1440" opacity=".55"/>${d}`)+g_('bits'+i,Array.from({length:7},(_,j)=>g_(`b${i}-${j}`,'<path d="M-2-1.500L2.400-.5 0 2.200Z" fill="#ffe9a8"/>')).join('')+'<circle r="6" fill="#fff" opacity=".75" data-flash/>'))).join('')):'';
  return smoke+g_('man',g_('side',side))+icons};

 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const len=k=>Math.hypot(BONE[k][2]-BONE[k][0],BONE[k][3]-BONE[k][1])*K;
 const lay=(e,k,p,a)=>{const[ax,ay,bx,by]=BONE[k];e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a-Math.atan2(by-ay,bx-ax)/R)})`);return end(p,a,len(k))};

 function pose(c,seven){const P={dir:1,head:'side',hsx:1,tilt:0,raise:0,flick:0,billow:1,there:1,smoke:0},s=c.sec;
  const look=(at,home,face)=>{const steps=[[at,'quarter'],[at+.55,face||'front'],[home,'quarter'],[home+.5,'side']];for(const[t0,h]of steps){if(s>=t0)P.head=h;const q=(s-t0)/.16;if(q>-1&&q<1)P.hsx=1-.3*(1-Math.abs(q))}};
  if(c.ph==='in'){P.billow=1.6;if(seven){P.there=ease((c.sec-.5)/.9);P.smoke=1-cl((c.sec-1.4)/1.2)}}
  else if(c.ph==='out'){P.billow=1.7;if(seven){P.there=1-ease((c.sec-.4)/.9);P.smoke=cl(c.sec*1.5)}}
  else if(c.ph==='bit'){
   if(c.won){look(.3,1.9,'glow');P.billow=1.2}
   else if(seven){look(4.6,6.6,'glow');if(s>6&&s<6.6)P.head='grin';P.billow=1+1.2*win(s,4.9,5.3,6.4,6.8);P.raise=win(s,7.2,8.2)}
   else{look(.9,5.7);if(P.head==='front'){P.head=s<2.7?'front':s<3.55?'narrow':s<4.5?'glow':s<5.1?'grin':'shut';P.tilt=7*win(s,2.3,3.1,3.5,4)-6*win(s,4.4,4.9,5.3,5.7)}
    P.billow=1+1.1*win(s,3.4,3.8,4.6,5.2);P.raise=win(s,6.4,7.3)}
   if(s>(seven?6.6:c.won?2.5:5.95))P.dir=c.won?-1:(c.tgt[0]<c.X-4?-1:1)}
  else{P.raise=1;P.flick=c.flick;P.billow=1.5;if(c.ph==='ready')P.raise=Math.max(c.arm,1-.0);if(c.ph==='laugh'){P.raise=1-ease(c.k);P.head='side';P.tilt=-12*sin(c.k*Math.PI)}}
  if(P.head==='side'&&c.ph!=='laugh')P.tilt=0;
  return P}

 function draw(m,c,P,seven){const t=c.t,walk=c.go?1:0,B=P.billow;
  const bob=.7*sin(t*1.7),pivot=US(215,330);
  const stepw=c.go&&!seven?cl((c.ph==='in'?1-c.k:c.k)/.1):0,d=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at))/.92:0,swing=stepw*sin(Math.PI*d/S);
  m.body.setAttribute('transform',`translate(0 ${f2(bob+1.800*stepw*(1-Math.abs(sin(Math.PI*d/S))))})`);
  m.skew.setAttribute('transform',`translate(${f2(US(200,400)[0])} ${f2(US(200,400)[1])}) skewX(${f2(-3*walk+1.800*sin(t*2.6)*B+2.500*swing)}) scale(1 ${f2(1-.26*stepw)}) translate(${f2(-US(200,400)[0])} ${f2(-US(200,400)[1])})`);
  const sh=US(200,285);
  m.c1.setAttribute('transform',`translate(${f2(sh[0]-1)} ${f2(sh[1]+bob)}) rotate(${f2(24+14*B+6*B*sin(t*3.1))}) scale(1 ${f2(1+.06*sin(t*4.2)*B)})`);
  m.c2.setAttribute('transform',`translate(${f2(sh[0]+1)} ${f2(sh[1]+bob+2)}) rotate(${f2(12+9*B+5*B*sin(t*2.3+1.4))})`);
  for(const[k,x0,half]of[['leg',238,0],['leg2',224,.5]]){const q=frac(d/(2*S)+half),r=(q-.5)*2;let x=S/2-q*2*S,lift=0;if(q>=.5){x=-S/2+S*r*r*(3-2*r);lift=4*sin(Math.PI*r)}
   const a=Math.asin(x*stepw/LEG)/R,p=US(x0,500);m[k].setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1]+LEG*(1-cos(a*R))-lift*stepw)}) rotate(${f2(-a)})`)}
  const neck=US(248,258),key=P.head==='side'?'side':P.head;
  m.head.setAttribute('transform',`translate(${f2(neck[0])} ${f2(neck[1])}) rotate(${f2(P.tilt)}) scale(${f2(P.hsx)} 1)`);
  for(const h of['side','quarter','front','shut','narrow','glow','grin'])show(m['h-'+h],h===key);
  show(m.eyes,key==='glow');if(key==='glow')m.eyes.setAttribute('opacity',f2(.8+.2*sin(t*11)));
  const up=P.raise,e=lay(m.un,'un',US(205,292),mix(78,c.aim<-35?4:36,up)),fa=mix(-18+3*sin(t*1.6)+5*swing,Math.max(-52,c.aim+6),up)-13*P.flick,hand=lay(m.fn,'fn',e,fa);
  const art=Math.atan2(134-254,1158-1125)/R,grip=end(e,fa,len('fn')*.9);
  m.wand.setAttribute('transform',`translate(${f2(grip[0])} ${f2(grip[1])}) rotate(${f2(mix(-72,c.aim,up)-art-13*P.flick)})`);
  const e2=lay(m.uf,'uf',US(225,295),88+2*sin(t*1.3)+24*swing);lay(m.ff,'ff',e2,62+4*sin(t*1.9));
  show(m.smoke,P.smoke>.01);if(P.smoke>.01){const thick=seven?P.smoke:P.smoke*.8;
   for(let j=1;j<=3;j++){const a=t*(4.6-j*.6)+j*2.1,r=(6+4*j)*(seven?1:.6);
    m['s'+j].setAttribute('transform',`translate(${f2(r*cos(a)-(seven?0:14*walk))} ${f2(seven?-14-13*j+r*.3*sin(a):-6-3*j+2*sin(a))}) rotate(${f2(seven?(a/R)%360:8*sin(a))}) scale(${f2(seven?.8+1.3*thick:.55)})`);m['s'+j].setAttribute('opacity',f2(cl(thick*1.3)*.9))}}
  m.man.setAttribute('opacity',f2(P.there));show(m.man,P.there>.02)}

 function horcruxes(m,c){const t=c.t,s=c.ph==='bit'?c.sec:c.ph==='in'?-1:99;
  for(let i=0;i<7;i++){const born=c.ph==='in'?ease((c.sec-1.4-i*.12)/.5):1,breaks=c.won?.2+i*.16:.7+i*.55,q=(s-breaks)/.6,[x,y]=ARC(i),whole=q<0&&born>.02,bits=q>=0&&q<1;
   const e=m['hx'+i];show(e,whole||bits);if(!(whole||bits))continue;
   e.setAttribute('transform',`translate(${f2(x)} ${f2(y+1.600*sin(t*2.2+i))})`);
   const shake=cl((s-breaks+.35)/.35);show(m['whole'+i],whole);show(m['bits'+i],bits);
   if(whole){m['whole'+i].setAttribute('transform',`translate(${f2(shake*1.200*sin(t*71))} 0) scale(${f2(born*(1+.25*shake))})`);m['whole'+i].setAttribute('opacity',f2(born))}
   else{for(let j=0;j<7;j++){const a=(j*51+i*19)*R,d=3+17*q,b=m[`b${i}-${j}`];b.setAttribute('transform',`translate(${f2(d*cos(a))} ${f2(d*sin(a)+9*q*q)}) rotate(${f2(j*50+q*360)}) scale(${f2(1.200*(1-q))})`)}
    const fl=m['bits'+i].querySelector('[data-flash]');fl.setAttribute('r',f2(5+9*q));fl.setAttribute('opacity',f2(cl(1-q*3)*.8))}}}

 const make=(seven)=>({name:seven?'Voldemort, Game 7 (Jess’s sheets)':'Voldemort (Jess’s sheets)',own:true,proud:1,in:seven?2.8:6.6,out:seven?2.4:6,
  bit:seven?8.4:7.6,peek:seven?2.6:2.9,enter:-44,spell:'#5dff7a',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="voldemort">${html(seven)}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c,seven);
   const face=c.ph==='bit'?P.dir:1,hold=seven?(c.at-c.X)/(c.face*.92):0;
   m.man.setAttribute('transform',`translate(${f2(hold)} 0) scale(${face} 1)`);
   draw(m,c,P,seven);
   if(seven){m.smoke.setAttribute('transform',`translate(${f2(hold)} 0)`);m.icons.setAttribute('transform',`translate(${f2(hold)} 0) scale(${c.face} 1)`);horcruxes(m,c)}}});
 return{v:make(false),seven:make(true)}})();
const BELCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),mix=(a,b,k)=>a+(b-a)*k,K=.1;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-215)*K,(y-720)*K];
 const im=(n,jx,jy)=>{const[x,y,w,h]=BEL[n];return`<image href="${PICS[`img/v6-bl-${n}.webp`]}" x="${f2((x-jx)*K)}" y="${f2((y-jy)*K)}" width="${f2(w*K)}" height="${f2(h*K)}" preserveAspectRatio="none"/>`};
 const put=(n,dx)=>im(n,215-dx,720);
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.78)"';
 const BONE={un:[1025,192,995,280],fn:[986,310,972,412],uf:[1095,194,1116,278],ff:[1128,314,1180,392],wand:[1208,474,1282,518]};
 const bone=k=>g_(k,im(k,BONE[k][0],BONE[k][1]));
 const CHIN={manic:[200,246],calm:[734,244],shut:[967,244],laugh:[1200,250],sly:[734,505],quarter:[990,495],qgrin:[1222,495]};
 const HEADS=Object.keys(CHIN),FACE=[200,246];

 const html=()=>{
  const tip=`<g data-tip transform="translate(${f2((1280-1208)*K)} ${f2((517-474)*K)})"></g>`;
  const side=g_('farm',bone('uf')+bone('ff'),far)+g_('legf',im('legf',1040,575),far)+g_('legn',im('legn',1122,575))
   +g_('skirt',put('skirt',-656))+put('head',-170)+g_('hair',put('hair',-447))+g_('lock',put('lock',-509))+im('torso',837-183+215,179-234+720)
   +g_('narm',bone('un')+g_('s-wand',g_('wand',im('wand',BONE.wand[0],BONE.wand[1])+tip))+bone('fn'));
  const neck=(()=>{const p=(x,y)=>`${f2((x-195)*K)} ${f2((y-721)*K)}`;return`<path d="M${p(162,218)}L${p(240,218)}L${p(262,276)}L${p(146,276)}Z" fill="#1b2021"/><path d="M${p(188,222)}L${p(213,222)}L${p(212,252)}L${p(215,268)}L${p(201,292)}L${p(186,268)}L${p(189,252)}Z" fill="#f4cbac"/><path d="M${p(188.500,236)}Q${p(200,252)} ${p(212.500,236)}L${p(212,252)}Q${p(200,259)} ${p(189,252)}Z" fill="#dba98e"/>`})();
  const front=g_('fbody',neck+im('front',195,721)+g_('twirl',im('wand',BONE.wand[0],BONE.wand[1])))
   +g_('fhead',HEADS.map(h=>g_('h-'+h,im('h-'+h,CHIN[h][0],CHIN[h][1]))).join(''));
  return g_('man',g_('side',side)+g_('front',front))};

 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const end=(p,a,len)=>[p[0]+len*cos(a*R),p[1]+len*sin(a*R)];
 const len=k=>Math.hypot(BONE[k][2]-BONE[k][0],BONE[k][3]-BONE[k][1])*K;
 const lay=(e,k,p,a)=>{const[ax,ay,bx,by]=BONE[k];e.setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(a-Math.atan2(by-ay,bx-ax)/R)})`);return end(p,a,len(k))};

 function pose(c){const P={dir:1,view:'side',head:'manic',hsx:1,tilt:0,raise:0,flick:0,skip:0,spin:-112,bounce:1},s=c.sec;
  const turns=(...ts)=>{for(const t of ts){const q=(s-t)/.14;if(q>-1&&q<1)P.hsx=1-.55*(1-Math.abs(q))}};
  if(c.ph==='in'||c.ph==='out')P.skip=1;
  else if(c.ph==='bit'){
   const back=c.won?2.1:5.5;
   if(s>.6&&s<back){P.view='front';
    if(c.won){P.head=s<1.3?'calm':'sly';P.tilt=13*win(s,1.2,1.5,1.8,2.1)}
    else{P.head=s<1.5?'manic':s<2.2?'calm':s<2.9?'sly':s<4.3?'laugh':s<4.9?'shut':'manic';
     P.tilt=-15*win(s,1.5,1.8,2,2.3)+15*win(s,2.2,2.5,2.8,3.1)-9*win(s,4.3,4.6,4.8,5)+4*sin(s*19)*win(s,2.9,3.1,4,4.3);
     P.spin=-112+1080*ease((s-2.9)/1.5);P.bounce=1+2.200*win(s,2.9,3.2,4.1,4.5)}}
   turns(.6,back);if(s>back){P.raise=c.won?0:win(s,5.9,6.7);if(c.won){P.skip=1;if(s>2.5)P.dir=-1}}}
  else{P.raise=1;P.flick=c.flick;
   if(c.ph==='laugh'){P.view='front';P.head=c.k<.75?'laugh':'qgrin';P.tilt=8*sin(c.k*19);P.bounce=2.600;P.spin=-112+25*sin(c.k*26)}}
  return P}

 function draw(m,c,P){const t=c.t,skip=P.skip,B=P.bounce;
  const hop=skip*2.200*Math.abs(sin(t*6.2)),jig=hop+(B>1.3?(B-1)*.55*Math.abs(sin(t*9)):0);
  show(m.side,P.view==='side');show(m.front,P.view==='front');
  if(P.view==='side'){
   m.side.setAttribute('transform',`translate(0 ${f2(-hop+.4*sin(t*2))}) scale(${f2(P.hsx)} 1)`);
   const top=US(250,70);
   m.hair.setAttribute('transform',`translate(${f2(top[0])} ${f2(top[1])}) rotate(${f2(1.800*sin(t*2.1)+skip*(3+3*sin(t*12.4)))}) scale(1 ${f2(1+.012*sin(t*3.3)+skip*.04*sin(t*12.4+1))}) translate(${f2(-top[0])} ${f2(-top[1])})`);
   const lk=US(285,120);m.lock.setAttribute('transform',`rotate(${f2(2*sin(t*2.7)+skip*5*sin(t*12.4+2))} ${f2(lk[0])} ${f2(lk[1])})`);
   for(const[k,x,ph]of[['legf',197,Math.PI],['legn',237,0]]){const p=US(x,575);m[k].setAttribute('transform',`translate(${f2(p[0])} ${f2(p[1])}) rotate(${f2(skip*19*sin(t*6.2+ph))})`)}
   const w=US(235,400);m.skirt.setAttribute('transform',`rotate(${f2(skip*3*sin(t*6.2)+.8*sin(t*1.7))} ${f2(w[0])} ${f2(w[1])})`);
   const up=P.raise,e=lay(m.un,'un',US(208,292),mix(96+skip*10*sin(t*6.2),c.aim<-35?8:30,up)),fa=mix(48+3*sin(t*1.6),Math.max(-52,c.aim+5),up)-13*P.flick;
   const hand=lay(m.fn,'fn',e,fa),grip=end(e,fa,len('fn')*1.18),art=Math.atan2(518-474,1282-1208)/R;
   m.wand.setAttribute('transform',`translate(${f2(grip[0])} ${f2(grip[1])}) rotate(${f2(mix(38,c.aim,up)-art-13*P.flick)})`);
   const e2=lay(m.uf,'uf',US(232,294),72-skip*14*sin(t*6.2)+2*sin(t*1.3));lay(m.ff,'ff',e2,60-skip*10*sin(t*6.2+1))}
  else{
   const sway=1.300*sin(t*3.4)*(B-1);
   m.front.setAttribute('transform',`translate(0 ${f2(-jig)}) scale(${f2(P.hsx)} 1)`);
   m.fbody.setAttribute('transform',`rotate(${f2(sway)})`);
   const grip=[(46-195)*K,(254-721)*K],art=Math.atan2(518-474,1282-1208)/R;
   m.twirl.setAttribute('transform',`translate(${f2(grip[0])} ${f2(grip[1])}) rotate(${f2(P.spin-art)})`);
   const chin=[(FACE[0]-195)*K,(FACE[1]-721)*K],boing=1+.018*(B-1)*sin(t*18);
   m.fhead.setAttribute('transform',`rotate(${f2(sway)}) translate(${f2(chin[0])} ${f2(chin[1])}) rotate(${f2(P.tilt+1.200*sin(t*2.2))}) scale(${f2(1/boing)} ${f2(boing)})`);
   for(const h of HEADS)show(m['h-'+h],h===P.head)}}

 return{b:{name:'Bellatrix (Jess’s sheets)',own:true,proud:1,in:4.6,out:4.2,bit:7.4,peek:2.9,enter:-44,spell:'#c861ff',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="bellatrix">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c);
   m.man.setAttribute('transform',`scale(${c.ph==='bit'?P.dir:1} 1)`);
   draw(m,c,P)}}}})();
const FENCAST=(()=>{
 const R=Math.PI/180,f2=x=>x.toFixed(2),mix=(a,b,k)=>a+(b-a)*k,frac=x=>x-Math.floor(x),K=.11,KF=.1436;
 const win=(x,a,b,c=1e9,d=1e9+1)=>ease((x-a)/(b-a))*(1-ease((x-c)/(d-c)));
 const US=(x,y)=>[(x-190)*K,(y-716)*K];
 const put=(n,x,y,sc=1,key=n)=>{const[,,w,h]=FEN[n],[X,Y]=US(x,y);return`<image href="${PICS[`img/v6-fe-${key}.webp`]}" x="${f2(X)}" y="${f2(Y)}" width="${f2(w*K*sc)}" height="${f2(h*K*sc)}" preserveAspectRatio="none"/>`};
 const g_=(e,inner,extra='')=>`<g data-e="${e}"${extra}>${inner}</g>`,far=' style="filter:brightness(.74)"';
 const HEADS=['calm','shut','snarl','growl','roar'];

 const LEGS={legb:[[165,430],[135,548],[105,668],172,0],legf:[[215,430],[232,548],[252,668],204,.5]},STEP=180,FLOOR=668;
 const ang=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])/R,dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
 const bend=(m,n,hipY,foot,w)=>{const[H,Kn,A]=LEGS[n],hip=[H[0],hipY],a=dist(H,Kn),b=dist(Kn,A),d=cl(dist(hip,foot),Math.abs(a-b)+1,a+b-.5),base=ang(hip,foot),up=Math.acos(cl((a*a+d*d-b*b)/(2*a*d),-1,1))/R,
   th=base-up,knee=[hip[0]+a*cos(th*R),hip[1]+a*sin(th*R)],sh=ang(knee,foot),t=(th-ang(H,Kn))*w,k=((sh-ang(Kn,A))-(th-ang(H,Kn)))*w;
  const p=US(...H),q=US(...Kn);m[n+'t'].setAttribute('transform',`translate(0 ${f2((hipY-H[1])*K*w)}) rotate(${f2(t)} ${f2(p[0])} ${f2(p[1])})`);m[n+'s'].setAttribute('transform',`rotate(${f2(k)} ${f2(q[0])} ${f2(q[1])})`)};

 const html=()=>{
  const leg=n=>g_(n+'t',put(n+'t',FEN[n+'t'][0],FEN[n+'t'][1])+g_(n+'s',put(n+'s',FEN[n+'s'][0],FEN[n+'s'][1])));
  const arm=(id,u,f,ux,uy,fx,fy)=>put(u,ux,uy,.85)+g_(id+'2',put(f,fx,fy,.85));
  const side=g_('hips',g_('farm',arm('fa','ub','fb',232,222,251,340),far))+g_('legf',leg('legf'),far)+g_('legn',leg('legb'))+g_('hips2',`<ellipse cx="${f2(US(178,408)[0])}" cy="${f2(US(178,408)[1])}" rx="${f2(62*K)}" ry="${f2(28*K)}" fill="#28283c"/>`
   )+g_('hips3',g_('upper',put('torso',95,173,.85)+g_('head',g_('jaw',put('jaw',200,148))+g_('hmain',put('head',100,39))+g_('howl',put('howl',92,-6)))
    +g_('narm',arm('na','ua','fa',56,213,35,348))));
  const front=(()=>{const[,,w,h]=FEN.front;
   const body=`<image href="${PICS['img/v6-fe-front.webp']}" x="${f2((FEN.front[0]-209)*KF)}" y="${f2((FEN.front[1]-649)*KF)}" width="${f2(w*KF)}" height="${f2(h*KF)}" preserveAspectRatio="none"/>`;
   const heads=HEADS.map(n=>{const[,,hw,hh]=FEN['h-'+n],s=KF*.88;return g_('h-'+n,`<image href="${PICS[`img/v6-fe-h-${n}.webp`]}" x="${f2(-hw*s/2)}" y="${f2((134-649)*KF)}" width="${f2(hw*s)}" height="${f2(hh*s)}" preserveAspectRatio="none"/>`)}).join('');
   return body+g_('fhead',heads)})();
  const fx=g_('sniff',[0,1,2].map(i=>g_('p'+i,'<path d="M0 0q3-2.500 6 0t6 0" fill="none" stroke="#dbe4ff" stroke-width=".9" stroke-linecap="round"/>')).join(''))
   +g_('sound',[0,1,2].map(i=>g_('r'+i,'<path d="M-6-3q6-6 12 0" fill="none" stroke="#fdf6d0" stroke-width="1.300" stroke-linecap="round"/>')).join(''));
  return g_('dust',[0,1,2,3,4,5].map(i=>g_('d'+i,'<circle r="2.600" fill="#cfd3ee"/>')).join(''))+g_('man',g_('side',side)+g_('front',front)+fx)};

 const show=(e,on)=>on?e.removeAttribute('display'):e.setAttribute('display','none');
 const turn=(e,deg,x,y)=>{const p=US(x,y);e.setAttribute('transform',`rotate(${f2(deg)} ${f2(p[0])} ${f2(p[1])})`)};

 function pose(c){const P={dir:1,view:'side',head:'calm',hsx:1,walk:0,nod:0,jaw:0,howl:0,flex:0,lean:0,crouch:0,tilt:0,arm:0,fore:0,q:0,arc:0,air:0,slide:0,feet:null,sniff:-1,shake:0},s=c.sec,t=c.t;
  const turns=(...ts)=>{for(const x of ts){const q=(s-x)/.14;if(q>-1&&q<1)P.hsx=1-.5*(1-Math.abs(q))}};
  if(c.ph==='in'||c.ph==='out'){P.walk=1;P.nod=6+4*sin(t*9.6)}
  else if(c.ph==='bit'){
   if(c.won){if(s>.4&&s<2){P.view='front';P.head=s<1.1?'calm':s<1.6?'growl':'snarl';P.shake=win(s,1.5,1.6,1.9,2)}turns(.4,2);if(s>2){P.walk=1;if(s>2.4)P.dir=-1}}
   else{
    if(s<1.5){P.sniff=s;P.nod=14*win(s,.1,.35,1.15,1.4)-9*Math.abs(sin(s*11))*win(s,.3,.45,1.1,1.3)}
    else if(s<3.6){P.view='front';P.head=s<2.1?'shut':s<2.55?'growl':s<3.35?'snarl':'growl';P.shake=win(s,2.55,2.75,3.25,3.4)}
    turns(1.5,3.6);
    P.flex=win(s,3.7,4,4.4,4.6);P.howl=win(s,4.6,4.9,6,6.25);P.lean=-8*P.howl;
    const bite=win(s,6.25,6.4);P.jaw=bite*(.7+.3*sin(t*30));P.nod+=6*bite}}
  else if(c.ph==='ready'){const q=ease(c.k);P.crouch=q;P.tilt=10*q;P.arm=38*q;P.fore=-30*q;P.jaw=.5*q}
  else if(c.ph==='cast'){const k=c.k;P.q=k;P.arc=34;P.air=1;P.jaw=1;P.tilt=mix(30,8,ease(k));P.arm=mix(20,-102,ease(cl(k/.55)));P.fore=mix(-10,-12,k);
   const a=ease(cl((k-.12)/.33)),b=ease(cl((k-.6)/.4));P.feet=[mix(mix(-70,-20,a),55,b),mix(mix(250,150,a),185,b)]}
  else if(c.ph==='hold'){const u=c.k,rake=ease(cl(u/.3)),f=cl((u-.3)/.7);P.air=1;P.jaw=.8*(1-f);P.q=1-f;P.arc=12;P.slide=7*rake*(1-f);
   P.arm=mix(-102,-25,rake)+mix(0,55,ease(f));P.fore=mix(-12,18,rake);P.tilt=mix(8,-4,rake)-12*sin(f*Math.PI);
   const e=ease(cl((f-.45)/.55));P.feet=[mix(mix(55,20,rake),0,e),mix(mix(185,170,rake),235,e)]}
  else if(c.ph==='cast2'){const u=c.k,land=u<.3?ease(u/.3):1-ease((u-.3)/.7);P.crouch=land;P.tilt=14*land;P.arm=-20*land;P.fore=-25*land}
  else if(c.ph==='laugh'){P.howl=win(c.k,.08,.25,.8,.95);P.lean=-8*P.howl}
  return P}

 function draw(m,c,P){const t=c.t,w=P.walk,step=sin(t*4.8);
  show(m.side,P.view==='side');show(m.front,P.view==='front');
  const br=.6*sin(t*2.4);
  if(P.view==='side'){
   const gone=c.go?Math.abs(c.X-(c.ph==='in'?c.off:c.at))/.92/K:0,ww=c.go||(c.ph==='bit'&&w)?(c.go?cl((c.ph==='in'?1-c.k:c.k)/.08):1):0;
   let hipY=430,foot={},weight={};
   for(const n in LEGS){const[H,,A,cx,half]=LEGS[n];
    if(P.air){foot[n]=[H[0]+P.feet[0]+(n==='legf'?22:-10),H[1]+P.feet[1]+(n==='legf'?-12:6)];weight[n]=1}
    else if(ww){const q=frac(gone/(2*STEP)+half),r=(q-.5)*2;let x=STEP/2-q*2*STEP,y=FLOOR;if(q>=.5){x=-STEP/2+STEP*r*r*(3-2*r);y-=48*sin(Math.PI*r)}
     foot[n]=[cx+x,y];weight[n]=ww;if(q<.5)hipY=Math.max(hipY,FLOOR-Math.sqrt(Math.max(0,(dist(H,LEGS[n][1])+dist(LEGS[n][1],A))**2*.975-x*x)))}
    else{foot[n]=A;weight[n]=P.crouch?1:0}}
   if(!P.air)hipY=430+(hipY-430)*ww+72*P.crouch;
   for(const n in LEGS)bend(m,n,hipY,foot[n],weight[n]);
   const drop=(hipY-430)*K;
   m.side.setAttribute('transform',`scale(${f2(P.hsx)} 1)`);
   for(const h of['hips','hips2','hips3'])m[h].setAttribute('transform',`translate(0 ${f2(drop)})`);
      turn(m.upper,P.lean+ww*(3+1.500*sin(t*9.6))+br*.4+8*P.crouch,185,430);
   turn(m.head,P.nod-4*P.howl,200,195);
   turn(m.jaw,16*P.jaw,212,160);
   show(m.hmain,P.howl<.5);show(m.jaw,P.howl<.5);show(m.howl,P.howl>=.5);
   const up=P.flex,swing=ww*sin(Math.PI*2*gone/(2*STEP)),pulse=1+.09*up*Math.abs(sin(t*9));
   turn(m.narm,-17*swing-52*up+P.arm+br+18*P.howl,112,255);
   const e=US(78,372);m.na2.setAttribute('transform',`translate(${f2(e[0])} ${f2(e[1])}) rotate(${f2(-62*up+P.fore-8*swing)}) scale(${f2(pulse)}) translate(${f2(-e[0])} ${f2(-e[1])})`);
   turn(m.farm,15*swing-40*up+P.arm*.8-br,265,262);
   const e2=US(290,372);m.fa2.setAttribute('transform',`translate(${f2(e2[0])} ${f2(e2[1])}) rotate(${f2(-55*up)}) scale(${f2(pulse)}) translate(${f2(-e2[0])} ${f2(-e2[1])})`)}
  else{const sh=P.shake*1.100*sin(t*55),puff=1+.02*sin(t*2.4)+.05*P.shake;
   m.front.setAttribute('transform',`translate(${f2(sh*.6)} 0) scale(${f2(P.hsx*puff)} ${f2(puff)})`);
   const neck=[0,(270-649)*KF];
   m.fhead.setAttribute('transform',`translate(${f2(sh*.7)} ${f2(P.head==='shut'?-1.400*Math.abs(sin(t*10)):br*.4)}) rotate(${f2(P.head==='shut'?-6*sin(t*5):2*sin(t*1.7)+sh)} ${f2(neck[0])} ${f2(neck[1])})`);
   for(const h of HEADS)show(m['h-'+h],h===P.head)}
  const s=P.sniff;show(m.sniff,s>.25&&s<1.45);if(s>.25&&s<1.45){const[nx,ny]=US(345,140);for(let i=0;i<3;i++){const q=frac(s*1.800+i/3);m['p'+i].setAttribute('transform',`translate(${f2(nx+14*(1-q))} ${f2(ny+(i-1)*4*(1-q)+P.nod*.35)}) scale(${f2(.5+.5*(1-q))})`);m['p'+i].setAttribute('opacity',f2(sin(q*Math.PI)*.9))}}
  const h=P.howl>.6;show(m.sound,h);if(h){const[x,y]=US(285,-20);for(let i=0;i<3;i++){const q=frac(t*1.300+i/3);m['r'+i].setAttribute('transform',`translate(${f2(x+9*q)} ${f2(y-13*q)}) rotate(28) scale(${f2(.5+1.100*q)})`);m['r'+i].setAttribute('opacity',f2((1-q)*P.howl))}}}

 const SINCE={cast:[-.16,.5],hold:[.34,.75],cast2:[1.09,.5],laugh:[1.59,2]};
 function claws(ph,k,[x,y]){if(!SINCE[ph])return'';const v=SINCE[ph][0]+k*SINCE[ph][1]-.34;if(v<0)return'';
  const fade=1-cl((v-1.7)/.8);if(fade<=0)return'';const q=cl(v/.14);let o='';
  for(const d of[-6,0,6]){const x0=x+d+7,y0=y-13+Math.abs(d)*.25,x1=x0-13*q,y1=y0+24*q;
   o+=`<path d="M${f2(x0)} ${f2(y0)}Q${f2((x0+x1)/2+3)} ${f2((y0+y1)/2)} ${f2(x1)} ${f2(y1)}" fill="none" stroke="#ff5a3c" stroke-width="3.2" stroke-linecap="round" opacity="${f2(fade*.55)}"/><path d="M${f2(x0)} ${f2(y0)}Q${f2((x0+x1)/2+3)} ${f2((y0+y1)/2)} ${f2(x1)} ${f2(y1)}" fill="none" stroke="#fff4e0" stroke-width="1.3" stroke-linecap="round" opacity="${f2(fade)}"/>`}
  return o}

 return{f:{name:'Fenrir Greyback (Jess’s sheets)',own:true,proud:1,in:6.2,out:5.4,after:1.6,bite:claws,bit:6.8,peek:2.8,enter:-48,spell:'#ff5a3c',shape:'zig',tip:[0,0],
  html:()=>`<g data-who="fenrir">${html()}</g>`,
  play(g,c){const m=g.__e||(g.__e=Object.fromEntries([...g.querySelectorAll('[data-e]')].map(e=>[e.dataset.e,e]))),P=pose(c);
   const to=[(c.tgt[0]-c.X)/(.92*c.face)-19,(c.tgt[1]-340)/.92+52],q=P.q,x=to[0]*q,y=to[1]*q-P.arc*4*q*(1-q)+P.slide,piv=US(190,430);
   m.man.setAttribute('transform',`translate(${f2(x)} ${f2(y)}) rotate(${f2(P.tilt)} ${f2(piv[0])} ${f2(piv[1])}) scale(${c.ph==='bit'?P.dir:1} 1)`);
   const puff=c.ph==='cast'?c.k/.8:c.ph==='cast2'?c.k/.9:-1,on=puff>=0&&puff<1;show(m.dust,on);
   if(on)for(let i=0;i<6;i++){const side=i%2?1:-1,d=8+(i>>1)*4;m['d'+i].setAttribute('transform',`translate(${f2(side*(d+12*puff))} ${f2(-2-(i>>1)*2.500*puff)}) scale(${f2(1-puff*.6)})`);m['d'+i].setAttribute('opacity',f2(.55*(1-puff)))}
   draw(m,c,P)}}}})();
const VIL=(()=>{
 const wand='<path d="M0 0L11 -1.500" stroke="#d9b98a" stroke-width="1.300" stroke-linecap="round"/>';
 const arm=(n,c,skin,cuff,hold='')=>J('a'+n,n==='f'?1.5:-1.5,-43,`<path d="M-2.800 -1C-2.800 -4 3 -4 3 -1L2.600 10.500H-2.600Z" fill="${c}"/>`+J('e'+n,0,9.5,`<path d="M-2.500 -1.500H2.500L3.700 9H-3.700Z" fill="${c}"/><path d="M-3.700 8h7.400v1.800h-7.400z" fill="${cuff}"/><circle cx="0" cy="11.500" r="2.200" fill="${skin}"/>`+(hold?J('w',0,12,`<g transform="rotate(90)">${wand}</g>`):'')));
 const leg=(n,c,shoe)=>J('l'+n,n==='f'?1:-1,-25,`<path d="M-2.400 -1h4.800l-.4 13h-4z" fill="${c}"/>`+J('k'+n,0,12,`<path d="M-2 -1h4l-.4 11.500h-3.200z" fill="${c}"/><path d="M-2 9.800h3.400c2.600.3 4 1.500 4 3.200h-7.400z" fill="${shoe}"/>`));
 const man=o=>J('all',0,0,(o.behind||'')+arm('b',o.robe2,o.skin,o.trim)+leg('b',o.leg||'#14131c',o.shoe||'#0b0a10')+leg('f',o.leg||'#1a1924',o.shoe||'#0d0c13')+J('bod',0,-25,`<g transform="translate(0 25)">${J('hem',0,-26,`<path d="${o.skirt||'M-6 -1H6L10.500 19C6 21.500 -6 21.500 -10.500 19Z'}" fill="${o.robe}"/>${o.skirt2||'<path d="M1 0L3.500 20.300H-1L0 0Z" fill="#0004"/>'}`)}<path d="M-5.500 -45.500C-3 -48 3 -48 5.500 -45.500L6.500 -25C3 -23.500 -3 -23.500 -6.500 -25Z" fill="${o.robe}"/>${o.chest||''}${J('hd',0,-46.500,`<g transform="translate(0 46.500)">${o.head}</g>`)}</g>`)+arm('f',o.robe,o.skin,o.trim,1));
 const face=(s,x='')=>`<path d="M-1.800 -49h3.600v4h-3.600z" fill="${s}"/><path d="M-5 -56C-5 -61 5 -61 5.200 -56C5.600 -55 6.600 -53.800 6.400 -53.200C6 -52.800 5.500 -52.900 5.300 -52.600C5 -49 3 -47.300 .5 -47.300C-3 -47.300 -5 -51 -5 -56Z" fill="${s}"/>${x}`;
 const eye=(c='#17131a',y=-55)=>`<circle cx="3.100" cy="${y}" r=".95" fill="${c}"/>`;
 const mouth='<path d="M2.300 -50.300l2.500 -.5" stroke="#7a3b32" stroke-width=".8" stroke-linecap="round"/>';
 const boots='#2a2320';
 const ear=(x,y,c,i,h=9,l=0)=>`<path d="M${x-3} ${y}L${x+l} ${y-h}L${x+3.200} ${y+.4}Z" fill="${c}"/><path d="M${x-1.200} ${y}L${x+l*.8} ${y-h*.62}L${x+1.700} ${y}Z" fill="${i}"/>`;
 const dot=(x,y,c='#17131a',r=1.100)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x+.4}" cy="${y-.4}" r=".32" fill="#fff"/>`;
 const lucius={name:'Lucius (Jess’s picture)',bit:5.6,
  extra(r,g,ph,s){const e=this.els&&this.els.g===g?this.els:(this.els={g,hs:g.querySelector('[data-hs]'),hf:g.querySelector('[data-hf]'),glint:g.querySelector('[data-glint]'),tap:g.querySelector('[data-tap]')}),bit=ph==='bit';
   const f=bit?ease((s-1.6)/.9)*(1-ease((s-3.9)/.6)):0,front=f>.5,sx=front?.62+.38*(f-.5)*2:1-.3*f*2,c=1.100;
   front?(e.hs.setAttribute('display','none'),e.hf.removeAttribute('display')):(e.hf.setAttribute('display','none'),e.hs.removeAttribute('display'));
   (front?e.hf:e.hs).setAttribute('transform',`translate(${c} 0) scale(${sx.toFixed(3)} 1) translate(${-c} 0)`);
   e.glint.setAttribute('opacity',bit&&s>2.9&&s<3.5?Math.sin((s-2.9)/.6*Math.PI).toFixed(2):0);
   let lift=0,ring=1;for(const at of[.3,.85]){const q=(s-at)/.34;if(bit&&q>=0&&q<1)lift=q<.7?ease(q/.7):1-(q-.7)/.3;const w=(s-at-.34)/.4;if(bit&&w>=0&&w<1)ring=w}
   if(bit){this.arm(r,-3*lift,-22*lift,22*lift);r('hd',-4*f);r('ab',(1-f)*1.300*Math.sin(s*1.3))}
   e.tap.setAttribute('rx',(1+7*ring).toFixed(2));e.tap.setAttribute('ry',(.35+2.200*ring).toFixed(2));e.tap.setAttribute('opacity',(1-ring).toFixed(2));
   if(bit&&s>=4.2){if(!this.st.swished){this.st.swished=1;this.st.v=(this.st.v||0)+170;this.st.wave=.9}}else this.st.swished=0},in:80/25*1.35,stand:44,proud:1,out:6,spell:'#9dffb0',shape:'zig',tip:[0,0],
  html(){const K=LU.k,im=(n,box,at,extra='')=>`<image href="${PICS[`img/lu-${n}.webp`]}" x="${(box[0]-at[0])*K}" y="${(box[1]-at[1])*K}" width="${box[2]*K}" height="${box[3]*K}"${extra}/>`;
   const bit=(n,parent,inner='',dim)=>{const q=LU.parts[n];return J(n,(q.at[0]-parent[0])*K,(q.at[1]-parent[1])*K,im(n,q.box,q.at,dim)+inner)},at=n=>LU.parts[n].at,feet=LU.feet;
   const tip=J('w',(LU.tip[0]-at('cn')[0])*K,(LU.tip[1]-at('cn')[1])*K,'');
   const coat=(()=>{const q=LU.parts.hem,rest=im('hem',q.box,q.at,' data-c="r"'),waves=LU.coat.map((b,i)=>im('coat'+i,b,q.at,` data-c="${i}" opacity="0"`)).join('');return J('hem',(q.at[0]-feet[0])*K,(q.at[1]-feet[1])*K,`<g data-skew>${rest}${waves}</g>`)})();
   const upper=J('af2',(at('af')[0]-feet[0])*K,(at('af')[1]-feet[1])*K,J('ef',(at('ef')[0]-at('af')[0])*K,(at('ef')[1]-at('af')[1])*K,bit('cn',at('ef'),tip)+im('ef',LU.parts.ef.box,at('ef'))));
   return J('all',0,0,bit('ab',feet,bit('eb',at('ab')))+bit('lb',feet,bit('kb',at('lb')))+bit('lf',feet,bit('kf',at('lf')))+coat+bit('bod',feet)+bit('af',feet)+J('hd',(at('hd')[0]-feet[0])*K,(at('hd')[1]-feet[1])*K,`<g data-hs>${im('hd',LU.parts.hd.box,at('hd'))}</g><g data-hf display="none"><image href="${PICS['img/lu-front.webp']}" x="-5.650" y="-10.300" width="11.950" height="19.600"/><g data-glint opacity="0"><circle cx="-1.400" cy="-4.650" r=".420" fill="#dff0ff"/><circle cx="1.500" cy="-4.650" r=".420" fill="#dff0ff"/></g></g>`)+upper+'<ellipse data-tap cx="9.500" cy="-.500" rx="1" ry=".400" fill="none" stroke="#eef0ff" stroke-width=".700" opacity="0"/>')},
  arm(r,a,e,c){r('af',a);r('af2',a);r('ef',e);r('cn',c)},
  coat(r,g,t,walking,flare){const st=this.st,dt=st.t===undefined||t<st.t?0:Math.min(.05,t-st.t);if(st.t===undefined||t<st.t){st.lean=0;st.v=0;st.wave=0}st.t=t;
   const want=walking?-7:-6*flare+1.3*Math.sin(t*1.7);st.v+=(70*(want-st.lean)-5.5*st.v)*dt;st.lean+=st.v*dt;
   st.wave=walking?.25:Math.max(0,st.wave-dt);const k=g.querySelector('[data-skew]');k.setAttribute('transform',`skewX(${st.lean.toFixed(2)})`);
   const u=walking?this.u:t*.9,show=st.wave>0?String(((Math.floor(u*24)%12)+12)%12):'r';if(show!==st.show||!k.querySelector(`[data-c="${show}"]`).hasAttribute('data-on')){for(const c of k.children){const on=c.dataset.c===show;c.setAttribute('opacity',on?1:0);on?c.setAttribute('data-on',''):c.removeAttribute('data-on')}st.show=show}},
  st:{},u:0,
  stick(u,dx,dy){const K=LU.k,D=.6,rad=Math.PI/180,at=n=>LU.parts[n].at,rel=(a,b)=>[(a[0]-b[0])*K,(a[1]-b[1])*K],rot=([x,y],d)=>[x*Math.cos(d*rad)-y*Math.sin(d*rad),x*Math.sin(d*rad)+y*Math.cos(d*rad)];
   const S=rel(at('af'),LU.feet),SE=rel(at('ef'),at('af')),EG=rel(at('cn'),at('ef')),GT=rel(LU.tip,at('cn')),L=Math.hypot(...GT),beta=Math.asin(-GT[0]/L)/rad,T=[S[0]+SE[0]+EG[0]+GT[0],S[1]+SE[1]+EG[1]+GT[1]];
   const q=(((u-.75)%1)+1)%1,travel=D*LU.stride;let off,lift=0;
   if(q<D)off=travel/2-q*LU.stride;else{const m=(q-D)/(1-D);off=-travel/2+travel*m*m*(3-2*m);lift=2.6*Math.sin(m*Math.PI)}
   const tx=T[0]+3+off-dx,ty=T[1]+.9-lift-dy,a=-6*off/(travel/2);let lo=-32,hi=32,e=0,psi=0;
   for(let i=0;i<18;i++){e=(lo+hi)/2;const E=rot(SE,a),G=rot(EG,a+e),gx=S[0]+E[0]+G[0],gy=S[1]+E[1]+G[1];psi=Math.asin(Math.max(-1,Math.min(1,(gx-tx)/L)));gy+L*Math.cos(psi)>ty?hi=e:lo=e}
   return[a,e,psi/rad-beta-a-e]},
  move(r,p,t){const W=LU.walk,N=W.length,u=p.d*39/(LU.stride*.92),w=p.w??1;this.u=u;
   r('hem',0);r('w',0);
   if(p.go){const x=((u%1)+1)%1*N,i=Math.floor(x)%N,j=(i+1)%N,f=x-Math.floor(x),v=W[i].map((a,n)=>a+(W[j][n]-a)*f),[lf,kf,lb,kb,ab,eb,,,,hd,dx,dy]=v,mix=(a,rest)=>rest+(a-rest)*w;
    r('lf',mix(lf,9));r('kf',mix(kf,3));r('lb',mix(lb,-9));r('kb',mix(kb,5));r('ab',ab*w);r('eb',eb*w);r('hd',hd*w);r('all',0,dx*w,dy*w);
    const[a,e,c]=this.stick(u,dx*w,dy*w);this.arm(r,a*w,e*w,c*w)}
   else{r('lf',0);r('kf',0);r('lb',0);r('kb',0);r('ab',Math.sin(t*1.3));r('eb',0);this.arm(r,0,0,0);r('hd',Math.sin(t*1.9));r('all',0)}},
  cast(r,k,t,aim){if(!k)return;const a=-42*k,e=-48*k,to=-90+aim-3.9;this.arm(r,a,e,(to-a-e)*Math.max(0,Math.min(1,k)))}};
 return{
 1:[DRACO,CGCAST.cg,QCAST.qu],
 2:[G2CAST.tom,lucius,BASCAST.bas],
 3:[PETCAST.p,DEMCAST.d],
 4:[BARCAST.b,DECAST.d],
 5:[UMBCAST.u,VOLCAST.v],
 6:[BELCAST.b,FENCAST.f],
 7:[VOLCAST.seven]}})();
function duel(svg){const NS='http://www.w3.org/2000/svg',root=document.createElementNS(NS,'g');root.setAttribute('pointer-events','none');root.setAttribute('data-duel','');svg.append(root);
 let n=0,v=null,g,fx,r,t=0,wait=.7,side=1,tgt=[0,0],won=false,X=0;
 const SEGO=(b,a=.9)=>[['in',0],['bit',b],['ready',.45],['cast',.5],['hold',.75],['cast2',.5],['laugh',a],['out',0]];
 const G=340,seg=[['in',0],['ready',.45],['cast',.5],['hold',.75],['cast2',.5],['laugh',.9],['duck',.45],['out',0]],PEEK=[['in',0],['peep',1.6],['duck',.45],['out',0]];
 const AT={1:122,2:66,3:166,4:158,5:148,6:160,7:104},BEND={5:[172,178],6:[262,98]};
 let turn={};const begin=()=>{const q=VIL[n];v=Array.isArray(q)?q[(turn[n]=(turn[n]??-1)+1)%q.length]:q;side=-1;root.innerHTML='<g></g><g></g>';g=root.firstChild;fx=root.lastChild;g.innerHTML=v.html();r=rigOf(g);t=0};
 const line=(a,b,c,shape,k)=>{const m=BEND[n];if(m&&shape!=='mist'){const L=16,P=[];for(let i=0;i<=L;i++){const q=i/L,z=1-q,j=i&&i<L?4:0;P.push(`${(z*z*a[0]+2*z*q*m[0]+q*q*b[0]+(Math.random()-.5)*j).toFixed(1)} ${(z*z*a[1]+2*z*q*m[1]+q*q*b[1]+(Math.random()-.5)*j).toFixed(1)}`)}const on=k<.45?k/.45:1,o=k>.6?1-(k-.6)/.4:1,d=`pathLength="1" stroke-dasharray="${on} 2"`,p=`M${P.join('L')}`;return`<g fill="none" stroke-linejoin="round" opacity="${o}"><path d="${p}" stroke="${c}" stroke-width="7" opacity=".28" ${d}/><path d="${p}" stroke="${c}" stroke-width="2.600" ${d}/><path d="${p}" stroke="#fff" stroke-width="1" ${d}/></g>`}if(shape==='mist')return Array.from({length:9},(_,i)=>{const q=cl(k*1.25-i*.06),x=a[0]+(b[0]-a[0])*q+4*sin(i*2+t*5),y=a[1]+(b[1]-a[1])*q-10*sin(q*Math.PI)+3*cos(i*3+t*4);return`<circle cx="${x}" cy="${y}" r="${2+5*q}" fill="${c}" opacity="${q>0&&q<1?.34:0}"/>`}).join('');
  const L=7,pts=[];for(let i=0;i<=L;i++){const q=i/L,j=i&&i<L?(shape==='zig'?6:0):0;pts.push(`${(a[0]+(b[0]-a[0])*q+(Math.random()-.5)*j).toFixed(1)} ${(a[1]+(b[1]-a[1])*q+(Math.random()-.5)*j).toFixed(1)}`)}
  const len=Math.hypot(b[0]-a[0],b[1]-a[1])*1.15,on=k<.45?len*k/.45:len,o=k>.6?1-(k-.6)/.4:1;const p=`M${pts.join('L')}`,d=`stroke-dasharray="${on} ${len*2}"`;return`<g fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${o}"><path d="${p}" stroke="${c}" stroke-width="7" opacity=".28" ${d}/><path d="${p}" stroke="${c}" stroke-width="2.600" ${d}/><path d="${p}" stroke="#fff" stroke-width="1" ${d}/></g>`};
 const shield=(b,k)=>{const o=1-k;return`<circle cx="${b[0]}" cy="${b[1]}" r="${17+10*back(k)}" fill="none" stroke="#ffd76a" stroke-width="${2.6*o+.4}" opacity="${o}"/>`+Array.from({length:8},(_,i)=>{const a=i/8*TAU+.3,d=17+20*k;return`<circle cx="${b[0]+d*cos(a)}" cy="${b[1]+d*sin(a)}" r="${1.9*o}" fill="#ffe9a8" opacity="${o}"/>`}).join('')};
 const smoke=(k,c)=>Array.from({length:10},(_,i)=>{const q=(i*.37+t*1.6)%1;return`<circle cx="${-side*0+(-7-q*34)*1+3*sin(i*5)}" cy="${-34+13*sin(i*2.4)+q*5}" r="${(4+q*7)*k}" fill="${c}" opacity="${(1-q)*.75*k}"/>`}).join('');
 const pose=()=>{let T=t,ph='in',k=0,dur=0;for(const[s,d0]of v.own?(won?[['in',0],['bit',v.peek],['out',0]]:v.seq||SEGO(v.bit,v.after)):won?(v.proud?[['in',0],['peep',1.6],['out',0]]:PEEK):v.bit?[['in',0],['bit',v.bit],...seg.slice(1)]:seg){const d=s==='in'?v.in:s==='out'?v.out??v.in*(v.snake?1.05:1):d0;if(T<d){ph=s;k=T/d;dur=d;break}T-=d;ph='end'}
  if(ph==='end'){root.innerHTML='';v=null;wait=1.8;return}
  const gone=ph==='out',off=gone?(v.snake?-235:-75):v.enter??-34,at=v.stand??AT[n],ar=ph==='in'?1:ph==='out'?1-k:1,e=v.snake||v.air!==undefined?ease(ph==='in'?k:ar):(ph==='in'?k:ar);
  const go=ph==='in'||ph==='out';const ramp=.1,glide=v.proud&&go?(ph==='in'?(k<1-ramp?k:k-(k-1+ramp)**2/(2*ramp))/(1-ramp/2):(k<ramp?k*k/(2*ramp):k-ramp/2)/(1-ramp/2)):null,w=glide===null?1:cl(ph==='in'?(1-k)/ramp:k/ramp);X=off+(at-off)*(glide===null?(ph==='in'?e:ph==='out'?e:1):ph==='in'?glide:1-glide);const dist=Math.abs(X-off)/39;const leaving=ph==='out',f=side>0?-1:1,face=leaving?-1:go||(v.own&&ph==='bit')?1:tgt[0]<X-4?-1:1;
  const casting=ph==='cast'||ph==='cast2',arm=ph==='ready'?back(k):casting||ph==='hold'?1:ph==='laugh'?1-ease(k*3):0,flick=casting?sin(cl(k*3)*Math.PI):0,duck=v.proud?0:ph==='duck'?sin(k*Math.PI/2)*.8+.2*k:leaving?Math.max(0,1-k*3):0;
  const p={d:leaving?-dist:dist,go:go?1:0,fly:v.air!==undefined&&go?cl((1-e)*2.2):0,duck,w};let up=0;
  if(v.own){v.play(g,{ph,k,sec:T,dur,go,X,off,at,face,t,won,arm,flick,tgt,aim:Math.atan2(tgt[1]-(G-40),Math.abs(tgt[0]-X))*180/Math.PI})}
  else if(v.snake){const rise=ph==='in'?ease((k-.6)/.4):leaving?ease(1-k*2.2):ph==='duck'?1-.35*k:1,S=[],bite=casting?(k<.34?ease(k/.34):1-ease((k-.4)/.6)):0,coil=ph==='ready'?ease(k):0,rx=8+2*sin(t*2)-9*coil,ry=-7-52*rise-5*coil,hx=rx+((tgt[0]-X)/.92-16-rx)*bite,hy=ry+((tgt[1]-G)/.92+2-ry)*bite;for(let i=0;i<=22;i++){const q=i/22,b=1-q;let x,y;if(q>.62){const z=(q-.62)/.38;x=-5+z*(hx+3)+15*rise*sin(z*Math.PI)*-1*(1-bite*.6);y=-6+(hy+6)*z}else{x=-5-(.62-q)*190;y=-6-4.500*sin(q*13-t*5*(go?1:.35))*(1-q*.6)}S.push(`${x.toFixed(1)} ${y.toFixed(1)}`)}const d='M'+S.join('L');for(const b of g.querySelectorAll('[data-b]'))b.setAttribute('d',d);
   r('hd',(1-rise)*0-6*rise+(casting?-22*bite:3*sin(t*2.3)),hx,hy+40);r('jaw',casting?(k<.3?38:k<.4?38*(1-(k-.3)*10):3):ph==='ready'?30*k:4+4*sin(t*3))}
  else{if(go)v.move(r,p,t);else{v.move(r,{...p,d:v.air!==undefined?0:.0},t);if(!v.air&&v.air!==0){r('lf',9);r('lb',-9);r('kf',3);r('kb',5);r('all',0)}}
   if(!v.cast){const aim=Math.atan2((BEND[n]||tgt)[1]-(G-43-(v.high||0)),Math.abs((BEND[n]||tgt)[0]-X))*180/Math.PI;const A=-90+(n===5||n===1?Math.max(aim,-24):aim);r('af',go?(v.air!==undefined?-20:-22*sin(p.d*7.2)):A*arm-10*(1-arm)+flick*22);r('ef',go?-18:-24*(1-arm)-flick*30);r('w',0);if(arm>0&&!go)r('hd',ph==='laugh'?0:-6*arm)}else v.cast(r,go?0:arm,t,Math.atan2((BEND[n]||tgt)[1]-(G-43),Math.abs((BEND[n]||tgt)[0]-X))*180/Math.PI);v.extra&&v.extra(r,g,ph,T,t);
   if(ph==='laugh'&&v.proud)r('hd',-9*sin(k*Math.PI));else if(ph==='laugh'){r('hd',-14*sin(k*Math.PI)+3*sin(t*30)*(v.cackle?1.6:.6));r('all',(v.cackle?-7:-2)*sin(k*Math.PI),0,(v.air?-v.air:0)-(v.cackle?Math.abs(sin(t*16))*1.4:0))}
   if(duck){r('lf',-44*duck);r('kf',84*duck);r('lb',-30*duck);r('kb',78*duck);up=(v.dip??14)*duck;r('hem',0,0,0,1+.1*duck,1-.45*duck)}}
  v.coat?.(r,g,t,!!go,arm,duck);
  g.setAttribute('transform',`translate(${X.toFixed(2)} ${(G+up-(v.high||0)).toFixed(2)}) scale(${face*.92} .92)`);
  if(v.smoke){let s=g.querySelector('[data-smoke]');if(!s){s=document.createElementNS(NS,'g');s.setAttribute('data-smoke','');g.prepend(s)}s.innerHTML=p.fly>.02?smoke(cl(p.fly*1.6),v.smoke):''}
  svg.toggleAttribute('data-hit',!v.quiet&&(ph==='hold'||ph==='cast2'||ph==='laugh'&&k<.6));let o='';if(v.bite){o=v.bite(ph,k,tgt)}else if(v.snake){if(casting&&k>.28)o=shield(tgt,(k-.28)/.72)}else if(casting&&v.own){const m=svg.getScreenCTM().inverse();for(const q of g.querySelectorAll('[data-e=side] [data-tip],[data-e=s-wand] [data-tip]')){const c=m.multiply(q.getScreenCTM()),a=[c.e,c.f];o+=line(a,tgt,v.spell,v.shape,k)+(k<.5?`<circle cx="${a[0]}" cy="${a[1]}" r="${3+3*Math.random()}" fill="${v.spell}" opacity=".8"/>`:'')}o+=k>.38?shield(tgt,(k-.38)/.62):''}else if(casting){let a;const m=root.getCTM?.()&&svg.getScreenCTM().inverse(),q=g.querySelector('[data-j=w]')||g.querySelector('[data-j=af]');const c=m.multiply(q.getScreenCTM()),pt=v.tip||(v.cast?[7,17]:[1.500,11]);a=[c.a*pt[0]+c.c*pt[1]+c.e,c.b*pt[0]+c.d*pt[1]+c.f];o=line(a,tgt,v.spell,v.shape,k)+(k<.5?`<circle cx="${a[0]}" cy="${a[1]}" r="${3+3*Math.random()}" fill="${v.spell}" opacity=".8"/>`:'')+(k>.38?shield(tgt,(k-.38)/.62):'')}
  fx.innerHTML=o};
 return{cue(game,i){turn[game]=i-1;root.innerHTML='';v=null;wait=.15},open(){if(STILL)return;root.innerHTML='';v=null;turn={};wait=.5},calm(){if(v)root.innerHTML='';v=null;wait=2.4},at(game,xy,done){tgt=xy;if(game===n&&done===won)return;n=game;won=done;v=null;root.innerHTML='';wait=.5;if(STILL){begin();t=v.in+(won?.5:1.25);pose()}},front(){svg.append(root)},peek(game,xy,time){n=game;tgt=xy;won=false;begin();t=time;pose()},len:()=>v?.in,
  tick(dt){if(!v){wait-=dt;if(wait<0&&VIL[n])begin();if(!v)return}t+=dt;pose()}}}

const ROBE=['#8c2336','#1f7048','#2c4f94','#9a6a12','#6b3a86'];
const enchant=svg=>{QA('circle.fill-castle-figure',svg).forEach((c,i)=>{if(c.getAttribute('r')!=='2.2'||c.dataset.w)return;c.dataset.w=1;const col=ROBE[(i*2+i)%5],head=c.parentNode,body=head.parentNode,who=body.parentNode;c.style.fill=['#f0c39c','#8d5a3a','#e3ab7e','#f6d2b0'][i%4];
  head.insertAdjacentHTML('beforeend',`<circle cx="1.100" cy="-15.800" r=".42" fill="#1c1420"/><path d="M-4.400 -16.900C-2 -18.200 2.500 -18.300 4.600 -17.200C2.500 -16.300 -2 -16 -4.400 -16.900Z" fill="${col}" stroke="#1c1420" stroke-width=".35"/><path d="M-2.300 -17.300C-1.800 -20.500 -1.600 -23 -3.600 -25.600C-.2 -25.200 2 -21.500 2.500 -17.400C1 -16.800 -1 -16.700 -2.300 -17.300Z" fill="${col}" stroke="#1c1420" stroke-width=".35"/><path d="M-2.100 -18.200C-.6 -17.700 1 -17.700 2.300 -18.300" stroke="#ffd76a" stroke-width=".8" fill="none"/>`);
  for(const p of who.querySelectorAll('path')){if(p.closest('g')===head)continue;if(p.classList.contains('fill-castle-figure'))p.style.cssText=`fill:${col}`;else if(p.classList.contains('stroke-castle-figure')&&!/^M-3-12V0/.test(p.getAttribute('d')))p.style.stroke=col}
  const torso=[...body.children].find(p=>p.classList?.contains('fill-castle-figure'));if(torso){const sit=/H1\.6L/.test(torso.getAttribute('d'));torso.insertAdjacentHTML('afterend',sit?`<path d="M-2 -7H1.500L4.800 -5.800L5.600 -1.200L1.200 -.8L-2.600 -4Z" fill="${col}"/><path d="M-1.300 -13H1.500L.6 -11Z" fill="#ffd76a"/>`:`<path d="M-2 -9H1.800L3.800 -.4H-3.800Z" fill="${col}"/><path d="M0 -13.500V-1" stroke="#0004" stroke-width=".7"/><path d="M-1.400 -14H1.500L.3 -11.500Z" fill="#ffd76a"/>`)}})};
return{duel,clock,enchant}};
