const W=1080,H=1920,c=document.getElementById("c").getContext("2d");
const BG="#FAFAF8",INK="#141414",MUTE="#6B6B67",WALL="#EDEDEA",RED="#E0261B",LINE="#E2E2DE";
const cl=x=>Math.max(0,Math.min(1,x)),ease=t=>1-Math.pow(1-cl(t),3),eio=t=>{t=cl(t);return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2},back=t=>{t=cl(t);const k=1.7;return 1+(k+1)*Math.pow(t-1,3)+k*Math.pow(t-1,2)};
const F=(w,s,f)=>`${w} ${s}px ${f}`;
function txt(t,x,y,font,col,al,a){c.save();c.globalAlpha=a==null?1:a;c.font=font;c.fillStyle=col;c.textAlign=al||"left";c.textBaseline="alphabetic";c.fillText(t,x,y);c.restore()}
function pin(x,y,r,a){if(r<=0)return;c.save();c.globalAlpha=a==null?1:a;c.fillStyle="rgba(0,0,0,.2)";c.beginPath();c.arc(x+r*.3,y+r*.4,r,0,7);c.fill();c.fillStyle=RED;c.beginPath();c.arc(x,y,r,0,7);c.fill();c.fillStyle="rgba(255,255,255,.5)";c.beginPath();c.arc(x-r*.32,y-r*.32,r*.3,0,7);c.fill();c.restore()}
function rr(x,y,w,h,r,fill,stroke){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=2;c.stroke()}}
function sheet(im,x,y,w,h,rot,sh){c.save();c.translate(x+w/2,y+h/2);c.rotate(rot||0);c.shadowColor="rgba(0,0,0,.22)";c.shadowBlur=sh||22;c.shadowOffsetY=8;c.fillStyle="#fff";c.fillRect(-w/2,-h/2,w,h);c.shadowColor="transparent";
  const ir=im.naturalWidth/im.naturalHeight,br=w/h;let dw=w,dh=h;if(ir>br)dh=w/ir;else dw=h*ir;c.drawImage(im,-dw/2,-dh/2,dw,dh);c.restore()}
// person silhouette, height h, feet at (x,y)
function person(x,y,h,col){c.save();c.fillStyle=col||INK;const u=h/8;c.beginPath();c.arc(x,y-h+u*.55,u*.55,0,7);c.fill();
  c.beginPath();c.roundRect(x-u*.75,y-h+u*1.25,u*1.5,u*3.1,u*.6);c.fill();c.fillRect(x-u*.7,y-h+u*4,u*.6,u*4);c.fillRect(x+u*.1,y-h+u*4,u*.6,u*4);c.restore()}
function endCard(t){const a=ease(t/.5);c.fillStyle=BG;c.fillRect(0,0,W,H);c.save();c.globalAlpha=a;
  c.font=F(900,150,"Doto");const lw=c.measureText("pinup.wall").width;txt("pinup.wall",W/2+40,H*.42,F(900,150,"Doto"),INK,"center");pin(W/2+40-lw/2-62,H*.42-46,34*back((t-.25)/.5));
  txt("Pin up. Get crits.",W/2,H*.42+130,F(500,54,"SG"),"#2a2a28","center",ease((t-.4)/.5));txt("Find precedents.",W/2,H*.42+200,F(500,54,"SG"),"#2a2a28","center",ease((t-.55)/.5));
  rr(W/2-300,H*.42+290,600,96,48,INK);txt("pinup-wall.pages.dev",W/2,H*.42+352,F(400,36,"SM"),"#fff","center",ease((t-.7)/.5));c.restore()}
// a wrapped paragraph
function para(s,x,y,maxW,font,col,lh,a){c.save();c.font=font;c.fillStyle=col;c.globalAlpha=a==null?1:a;let line="",yy=y;for(const w of s.split(" ")){const t2=line?line+" "+w:w;if(c.measureText(t2).width>maxW&&line){c.fillText(line,x,yy);line=w;yy+=lh}else line=t2}c.fillText(line,x,yy);c.restore();return yy}


function hook(lines,kicker,t){c.fillStyle=BG;c.fillRect(0,0,W,H);{let r=11;const R=()=>(r=(r*9301+49297)%233280)/233280;for(let i=0;i<46;i++){const x=R()*W,d=R()*1.6,y=-80+(H+160)*ease((t-d)/1.4)*(.3+R()*.7);if(t>d)pin(x,y,10+R()*14,.18+R()*.25)}}const n=lines.length,size=n>2?124:118,top=H/2-((n-1)*size*1.1)/2+40;
  if(kicker)txt(kicker,W/2,top-size-60,F(400,34,"SM"),MUTE,"center",ease(t/.5));pin(W/2,top-size-150,30*back((t-.8)/.5));
  lines.forEach((l,i)=>{const red=l.startsWith("*");txt(red?l.slice(1):l,W/2,top+i*size*1.1-40*(1-ease((t-.1-i*.22)/.6)),F(900,size,"Doto"),red?RED:INK,"center",ease((t-.1-i*.22)/.6))})}
window.CARD={hookA:t=>hook(["Every","architecture","*precedent."],"[ free · open archives · credited ]",t),hookB:t=>hook(["Stuck on","a","*precedent?"],"",t),hookC:t=>hook(["Any wall,","now a","*reel."],"[ made in the browser ]",t),hookD:t=>hook(["Small","finds,","*big ideas."],"[ 28,000 sets of 1–4 drawings ]",t),
  stat:t=>{c.fillStyle="#1A1A1A";c.fillRect(0,0,W,H);txt("36,000+",W/2,H/2-60,F(900,170,"Doto"),"#F4F4F2","center",ease(t/.5));txt("precedent walls",W/2,H/2+30,F(500,50,"SG"),"#BDBDB8","center",ease((t-.2)/.5));
    txt("130,000+",W/2,H/2+230,F(900,120,"Doto"),"#F4F4F2","center",ease((t-.5)/.5));txt("drawings and photos, every one credited",W/2,H/2+310,F(500,40,"SG"),"#BDBDB8","center",ease((t-.7)/.5))},
  end:t=>endCard(t),
  // Promo hook: "Free plans of / <building>", the name wrapped and sized to fit.
  hookW:(t,o)=>{c.fillStyle=BG;c.fillRect(0,0,W,H);{let r=5;const R=()=>(r=(r*9301+49297)%233280)/233280;for(let i=0;i<30;i++){const x=R()*W,d=R()*1.2,y=-80+(H+160)*ease((t-d)/1.3)*(.3+R()*.7);if(t>d)pin(x,y,10+R()*12,.15+R()*.2)}}
    let size=150,lines=[];const nm=o.name;for(;size>=70;size-=8){c.font=F(900,size,"Doto");lines=[];let ln="";for(const w of nm.split(" ")){const t2=ln?ln+" "+w:w;if(c.measureText(t2).width>W-120&&ln){lines.push(ln);ln=w}else ln=t2}lines.push(ln);if(lines.length<=3)break}
    const top=H/2-60;txt(o.kicker||"",W/2,top-300,F(400,34,"SM"),MUTE,"center",ease(t/.4));txt(o.lead||"Free plans of",W/2,top-170,F(700,64,"SG"),INK,"center",ease((t-.05)/.4));
    lines.forEach((l,i)=>txt(l,W/2,top+i*size*1.05-40*(1-ease((t-.2-i*.12)/.5)),F(900,size,"Doto"),RED,"center",ease((t-.2-i*.12)/.5)));pin(W/2,top-390,28*back((t-.6)/.5))},
  stat2:t=>{c.fillStyle="#1A1A1A";c.fillRect(0,0,W,H);txt("38,000+",W/2,H/2-40,F(900,170,"Doto"),"#F4F4F2","center",ease(t/.4));txt("buildings with free drawings",W/2,H/2+50,F(500,50,"SG"),"#BDBDB8","center",ease((t-.2)/.4));
    txt("plans · sections · elevations · every one credited",W/2,H/2+140,F(400,30,"SM"),"#9A9A96","center",ease((t-.5)/.4))},
  cta:(t,o)=>{const a=ease(t/.4);c.fillStyle=BG;c.fillRect(0,0,W,H);c.save();c.globalAlpha=a;
    txt("Find any",W/2,H*.30,F(900,120,"Doto"),INK,"center");txt("building's",W/2,H*.30+130,F(900,120,"Doto"),INK,"center");txt("plans.",W/2,H*.30+260,F(900,120,"Doto"),RED,"center");
    c.font=F(900,96,"Doto");const lw=c.measureText("pinup.wall").width;txt("pinup.wall",W/2+30,H*.62,F(900,96,"Doto"),INK,"center");pin(W/2+30-lw/2-46,H*.62-30,24*back((t-.3)/.5));
    rr(W/2-310,H*.62+60,620,96,48,INK);txt("pinup-wall.pages.dev",W/2,H*.62+122,F(400,36,"SM"),"#fff","center");
    const b=.5+.5*Math.sin(t*5);txt("↑ link in bio · free, no sign-up",W/2,H*.62+230,F(500,36,"SG"),RED,"center",ease((t-.6)/.4)*(.7+.3*b));c.restore()}};
window.R={load:async()=>{for(const f of [F(900,40,"Doto"),F(500,40,"SG"),F(700,40,"SG"),F(400,40,"SM")])await document.fonts.load(f)},
  frame:(k,t,o)=>{CARD[k](t,o);return document.getElementById("c").toDataURL("image/jpeg",.92)}};
