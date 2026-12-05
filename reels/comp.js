// Frame compositor: the filmed phone screen inside a phone, under a moving headline, with callouts and wipes.
const PH={x:120,y:372,w:840,h:1493,r:74,b:16};
const imgOf=b64=>new Promise(r=>{const im=new Image();im.onload=()=>r(im);im.src="data:image/jpeg;base64,"+b64});
function bgField(g,dark){c.fillStyle=dark?"#141414":BG;c.fillRect(0,0,W,H);c.fillStyle=dark?"rgba(255,255,255,.06)":"rgba(20,20,20,.07)";
  const off=(g*24)%60;for(let y=-60+off;y<H;y+=60)for(let x=(y/60|0)%2?30:0;x<W;x+=60){c.beginPath();c.arc(x,y,2.4,0,7);c.fill()}}
function headline(lines,sub,t,dark){const size=lines.length>1?78:92;let y=lines.length>1?150:205;
  lines.forEach((l,i)=>{let x=0;const words=l.split(" ");c.font=F(900,size,"Doto");const tw=c.measureText(l.replace(/\*/g,"")).width;x=W/2-tw/2;
    words.forEach((w,j)=>{const red=w.startsWith("*"),ww=red?w.slice(1):w,u=ease((t-.05-(i*3+j)*.07)/.45);c.save();c.globalAlpha=u;c.font=F(900,size,"Doto");c.fillStyle=red?RED:(dark?"#F4F4F2":INK);c.textAlign="left";c.fillText(ww,x,y+(1-u)*36);c.restore();x+=c.measureText(ww+" ").width});y+=size*1.05});
  if(sub)txt(sub,W/2,y+6,F(400,28,"SM"),dark?"#9A9A96":MUTE,"center",ease((t-.35)/.5))}
function phone(im,o){const p=PH,y=p.y+(1-ease(o.in==null?1:o.in))*1700,sx=p.x+p.b,sy=y+p.b,sw=p.w-p.b*2,sh=p.h-p.b*2;
  c.save();c.shadowColor="rgba(0,0,0,.28)";c.shadowBlur=60;c.shadowOffsetY=24;rr(p.x,y,p.w,p.h,p.r,"#111");c.restore();
  c.save();c.beginPath();c.roundRect(sx,sy,sw,sh,p.r-p.b);c.clip();
  const z=o.zoom||{s:1,fx:.5,fy:.5},s=z.s||1,iw=im.naturalWidth/s,ih=im.naturalHeight/s,ix=Math.max(0,Math.min(im.naturalWidth-iw,z.fx*im.naturalWidth-iw/2)),iy=Math.max(0,Math.min(im.naturalHeight-ih,z.fy*im.naturalHeight-ih/2));
  c.drawImage(im,ix,iy,iw,ih,sx,sy,sw,sh);
  // tap ring
  if(o.tap&&o.tap.a>0){const tx=sx+((o.tap.x-ix/im.naturalWidth*1)*0+((o.tap.x*im.naturalWidth-ix)/iw)*sw),ty=sy+((o.tap.y*im.naturalHeight-iy)/ih)*sh,a=o.tap.a;
    c.globalAlpha=a;c.strokeStyle=RED;c.lineWidth=7;c.fillStyle="rgba(224,38,27,.18)";c.beginPath();c.arc(tx,ty,42+(1-a)*40,0,7);c.fill();c.stroke();c.globalAlpha=1}
  c.restore();rr(p.x+p.w/2-80,y+30,160,34,17,"#111");
  // callout: a red pill pointing at a spot on the screen
  if(o.call&&o.call.t>0){const u=back(o.call.t/.45),px=sx+((o.call.x*im.naturalWidth-ix)/iw)*sw,py=sy+((o.call.y*im.naturalHeight-iy)/ih)*sh;c.save();c.font=F(700,40,"SG");
    const tw=c.measureText(o.call.text).width+60,bx=Math.max(40,Math.min(W-40-tw,px-tw/2)),by=py+(o.call.up?-170:110);c.globalAlpha=cl(o.call.t/.25);
    c.strokeStyle=RED;c.lineWidth=5;c.beginPath();c.moveTo(px,py);c.lineTo(px+(bx+tw/2-px)*u,py+(by+(o.call.up?84:0)-py)*u);c.stroke();pin(px,py,12,1);
    c.translate(bx+tw/2,by+42);c.scale(u,u);rr(-tw/2,-42,tw,84,42,RED);txt(o.call.text,0,14,F(700,40,"SG"),"#fff","center");c.restore()}}
function wipe(v,x,y){if(v<=0)return;c.save();c.fillStyle=RED;c.beginPath();c.arc(x||W/2,y||H/2,Math.hypot(W,H)*ease(v),0,7);c.fill();c.restore()}
window.C={comp:async(b64,o)=>{const im=await imgOf(b64);bgField(o.g||0,o.dark);headline(o.head||[],o.sub,o.t||0,o.dark);phone(im,o);wipe(o.wipeIn||0);if(o.wipeOut)wipe(o.wipeOut);
  return document.getElementById("c").toDataURL("image/jpeg",.9)}};
