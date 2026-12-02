// pinup.wall precedent engine. Finds architects on Wikidata and their drawings on Wikimedia Commons and the
// Art Institute of Chicago, and shapes them into pin-up walls: 7-8 drawings and one photograph per building.
// Shared by the daily builder (Node, on GitHub Actions) and the site itself (in the browser, as a fallback).
// Nothing is copied: every sheet points at the image on Wikimedia or the museum's own server.
function PWEngine(env){
const get=env.get,txt=env.txt;
const api=p=>get("https://commons.wikimedia.org/w/api.php?"+new URLSearchParams({format:"json",formatversion:"2",origin:"*",maxlag:"5",...p}));
const wd=p=>get("https://www.wikidata.org/w/api.php?"+new URLSearchParams({format:"json",origin:"*",...p}));
const sparql=async q=>((await get("https://query.wikidata.org/sparql?format=json&query="+encodeURIComponent(q),{headers:{Accept:"application/sparql-results+json"}})).results||{}).bindings||[];
const slug=s=>String(s).replace(/[øØ]/g,"o").replace(/[æÆ]/g,"ae").replace(/ß/g,"ss").replace(/[łŁ]/g,"l").replace(/[đĐ]/g,"d").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60);
const fold=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
const qid=u=>String(u).split("/").pop();
const LANG="en,mul,de,fr,it,es,nl,pt";
const FREE=/^(cc0|public domain|pd\b|pd-|cc[- ]by(?:[- ]sa)?(?:[- ]\d(?:\.\d)?)?|cc by(?:-sa)? \d|attribution|gfdl|fal|free art)/i,NONFREE=/\b(nc|nd)\b|non-?commercial|no-?deriv/i;
const DRAW=/(\bplans?\b|floor ?plan|site ?plan|\bdrawings?\b|\bsections?\b|cross[- ]section|\belevations?\b|axonometr|isometr|blueprint|\bsketch|grundriss|schnitt|aufriss|\bplanta\b|\bplanos?\b|alzado|secci[oó]n|\bpianta|sezione|prospetto|coupe (transversale|longitudinale)|[ée]l[ée]vation|\bplan de\b|technical drawing|architectural drawing)/i;
const PHOTOISH=/\b(views?|photograph|photos?|exposure|looking|panorama|interior|exterior|night)\b/i,STRONG=/(\bplans?\b|section|elevation|grundriss|pianta|planta|drawing|sheet \d+ of)/i;
const OBJ=/\b(vases?|vessels?|mirrors?|alabastr|relief|amphora|coins?|statue|sculpture|bust|kylix|krater|lekythos|hydria|oinochoe|figurine|papyrus|tablet|sarcophag|portrait|painting by|textile|jewel|stamps?|postage|banknote|logo|icon|flag|coat of arms|map of|maps of|locator|diagram of the|train|locomotive|bus|tram|car\b)/i;
const JUNKB=/\b(university|college|institution|organi[sz]ation|company|firm|corporation|book|treatise|journal|film|exhibition|competition|style|movement|plan for|city|town|village|municipality|commune|district|neighbou?rhood|county|province|region)\b/i,ISB=/\b(building|house|hall|church|chapel|cathedral|basilica|museum|library|tower|bridge|palace|villa|mosque|pavilion|campus|station|theatre|theater|stadium|school building|residence|monument)\b/i;
const IP={prop:"imageinfo|categories",cllimit:"max",clshow:"!hidden",iiprop:"url|size|mime|extmetadata",iiurlwidth:"1920",iiextmetadatafilter:"LicenseShortName|Artist|LicenseUrl|DateTimeOriginal|ObjectName"};
const DTERMS=["plan","section","elevation","drawing","grundriss","axonometric","sheet","model","maquette"];
const MODEL=/\b(architectural model|scale model|models? of|maquettes?|modell|maqueta|plastico|massing model|study model|wooden model|presentation model)\b/i;
const DOCS=/(\bplans?\b|section|elevation|grundriss|pianta|planta|drawing|axonometr|isometr|blueprint|measured|schnitt|aufriss|coupe|alzado|prospetto|sezione|doorsnede|plattegrond|aanzicht|ontwerp|entwurf|design for|sheet \d+ of)/i;
const MORE=["floor plan","cross section","facade","measured drawing","HABS","blueprint","architectural drawing","architectural model","maquette","Modell","plano","pianta","coupe","schnitt","aufriss","isometric","entwurf","grundriss"];

// One Commons file as a sheet. "full" is Wikimedia's 1920 px rendition (or the original when smaller);
// the wall uses the 960 px one. Both are standard sizes that Wikimedia serves for any file.
const sheetOf=(p,o)=>{const ii=(p.imageinfo||[])[0];if(!ii||!ii.thumburl)return null;const m=ii.extmetadata||{},lic=txt((m.LicenseShortName||{}).value);
  if(!lic||!FREE.test(lic)||NONFREE.test(lic))return null;const full=ii.thumburl,src=/\/\d+px-/.test(full)&&ii.width>960?full.replace(/\/\d+px-/,"/960px-"):full;
  const name=txt((m.ObjectName||{}).value)||p.title.replace(/^File:/,"").replace(/\.[a-z0-9]{2,4}$/i,"").replace(/_/g," ");
  const cats=(p.categories||[]).map(c=>c.title).join(" | ");
  let d=!!o.draw||DRAW.test(p.title)||DRAW.test(name)||DRAW.test(cats)||/\(sheet \d+ of \d+\)|measured drawing/i.test(p.title+cats)||ii.mime==="image/svg+xml";
  if(PHOTOISH.test(p.title+" "+name)&&!STRONG.test(p.title+" "+name))d=false;if(/\b(VIEW|LOOKING|DETAIL OF|PHOTOGRAPH|OBLIQUE)\b/.test(p.title))d=false;
  const mdl=!!o.model||MODEL.test(p.title+" "+name)||/\b(architectural models|models of)\b/i.test(cats);
  const art=/\b(paintings?|prints?|engravings?|etchings?|watercolou?rs?|illustrations?|works by|portraits?|books?|manuscripts?|collections? of|in the collection|artworks?|poets?|painters?)\b/i.test(p.title+" "+cats);
  const yr=(txt((m.DateTimeOriginal||{}).value).match(/\b(1[2-9]\d\d|20[0-2]\d)\b/)||[])[0]||"";
  return {title:p.title,name:name.slice(0,70),d,mdl,art,mime:ii.mime,big:Math.max(ii.width,ii.height),src,full,w:ii.thumbwidth||ii.width,h:ii.thumbheight||ii.height,yr,cats,
    credit:{author:(txt((m.Artist||{}).value)||"Unknown").slice(0,120),licence:lic.slice(0,40),url:/^https:\/\//.test(txt((m.LicenseUrl||{}).value))?txt(m.LicenseUrl.value):"",source:ii.descriptionurl||""}}};
const files=async(gen,o)=>{const r=await api({action:"query",...gen,...IP});const out=[];
  for(const p of (r.query&&r.query.pages)||[]){if(OBJ.test(p.title))continue;const s=sheetOf(p,o);if(!s||!/^image\/(jpeg|png|svg\+xml|tiff|webp)$/.test(s.mime)||s.big<(o.photo?1200:600))continue;
    if(o.need){const hay=(p.title+" "+s.cats).toLowerCase().replace(/_/g," ");if(!o.need.some(n=>hay.includes(n)))continue}s.score=o.score||0;out.push(s)}return out};
const isDraw=x=>x.mdl||(x.d&&(STRONG.test(x.title+" "+x.name)||/axonometr|isometr|blueprint|measured|schnitt|aufriss|coupe|alzado|prospetto|sezione/i.test(x.title+" "+x.name+" "+x.cats)));
const drawingSheet=(x,g)=>({src:x.src,full:x.full,t:g,g,s:((x.mdl?"Model":"Drawing")+(x.yr?" · "+x.yr:"")+" · "+x.name).slice(0,120),w:x.w,h:x.h,credit:x.credit});
const isStudy=x=>/^(Drawing|Model)/.test(String(x.s||""));

// Drawings found by an architect's name anywhere on Commons.
async function archDrawings(name){const raw=await api({action:"query",generator:"search",gsrnamespace:"6",gsrsearch:`"${name}" (plan OR section OR elevation OR axonometric OR drawing OR grundriss OR schnitt OR coupe OR measured)`,gsrlimit:"50",...IP});
  if(!raw||raw.error||!Object.keys(raw).length)throw new Error("commons");const out=[];
  for(const p of (raw.query&&raw.query.pages)||[]){if(OBJ.test(p.title))continue;const x=sheetOf(p,{});if(!x||!/^image\/(jpeg|png|svg\+xml|tiff|webp)$/.test(x.mime)||x.big<600)continue;if(isDraw(x)&&!PHOTOISH.test(x.title)&&!x.art)out.push(x)}
  return out.sort((a,b)=>(b.big>=1500)-(a.big>=1500))}
// Art Institute of Chicago (Ryerson & Burnham archives): public-domain architectural drawings, served by the museum over IIIF.
async function aicDrawings(name){const sur=fold(name).split(/\s+/).pop();
  const j=await get("https://api.artic.edu/api/v1/artworks/search?"+new URLSearchParams({q:name,"query[term][is_public_domain]":"true",fields:"id,title,image_id,artist_title,date_display,artwork_type_title,thumbnail",limit:"80"}));
  return ((j&&j.data)||[]).filter(d=>d.image_id&&d.artwork_type_title==="Architectural Drawing"&&fold(d.artist_title).includes(sur)).map(d=>{const tw=(d.thumbnail&&d.thumbnail.width)||4,th=(d.thumbnail&&d.thumbnail.height)||3;
    return {title:"AIC "+d.id,name:String(d.title||"Drawing").slice(0,70),yr:String(d.date_display||"").slice(0,12),src:`https://www.artic.edu/iiif/2/${d.image_id}/full/843,/0/default.jpg`,full:`https://www.artic.edu/iiif/2/${d.image_id}/full/1686,/0/default.jpg`,w:tw,h:th,
      credit:{author:String(d.artist_title||"Unknown").slice(0,120),licence:"Public domain",url:"https://creativecommons.org/publicdomain/zero/1.0/",source:"https://www.artic.edu/artworks/"+d.id}}})}

// Europeana: Europe's libraries, archives and museums, openly reusable items only (drawings, plans, models).
const EOPEN=/creativecommons\.org\/(publicdomain\/(zero|mark)|licenses\/by(-sa)?\/)/i;
async function euroDrawings(query,words,rows){const j=await get("https://api.europeana.eu/record/v2/search.json?"+new URLSearchParams({wskey:"api2demo",query:query+" AND (plan OR section OR elevation OR drawing OR model OR grundriss OR plattegrond OR doorsnede OR entwurf OR maquette OR pianta)",reusability:"open",media:"true",qf:"TYPE:IMAGE",rows:String(rows||40),profile:"rich"}));
  const out=[],seen=new Set();for(const d of (j&&j.items)||[]){const img=((d.edmIsShownBy||[])[0])||"",rights=((d.rights||[])[0])||"",title=String(((d.title||[])[0])||"").slice(0,90);
    if(!/^https:\/\//.test(img)||!EOPEN.test(rights)||!title||seen.has(img))continue;seen.add(img);const txt2=fold(title+" "+((d.dcDescription||[])[0]||""));
    if(words&&words.length&&!words.some(w=>txt2.includes(w)))continue;const mdl=MODEL.test(title),dr=DOCS.test(title);if(!mdl&&!dr)continue;
    const yr=(String(((d.year||[])[0])||"").match(/\d{3,4}/)||[])[0]||"";
    out.push({title:"EU "+img,name:title.slice(0,70),yr,mdl,src:img,full:img,w:4,h:3,
      credit:{author:String(((d.dcCreator||[])[0])||((d.dataProvider||[])[0])||"Unknown").slice(0,120),licence:/zero|mark/i.test(rights)?"Public domain":/by-sa/i.test(rights)?"CC BY-SA":"CC BY",url:rights,source:String(d.guid||"").replace(/\?.*$/,"")}})}
  return out}
// Cleveland Museum of Art: CC0 drawings by the architect.
async function clevelandDrawings(name){const sur=fold(name).split(/\s+/).pop();
  const j=await get("https://openaccess-api.clevelandart.org/api/artworks/?"+new URLSearchParams({q:name,cc0:"1",has_image:"1",limit:"60"}));
  return ((j&&j.data)||[]).filter(d=>d.images&&d.images.web&&d.images.web.url&&((d.creators||[]).some(c=>fold(c.description).includes(sur)))&&(DOCS.test(d.title)||MODEL.test(d.title)||/architect/i.test(d.type||""))).map(d=>{const im=d.images,w=im.web.width||4,h=im.web.height||3;
    return {title:"CMA "+d.id,name:String(d.title).slice(0,70),yr:String(d.creation_date||"").slice(0,12),mdl:MODEL.test(d.title),src:im.web.url,full:(im.print&&im.print.url)||im.web.url,w,h,
      credit:{author:String(((d.creators||[])[0]||{}).description||"Unknown").slice(0,120),licence:"Public domain",url:"https://creativecommons.org/publicdomain/zero/1.0/",source:d.url||""}}})}
// 1. The index: Wikidata's architects with at least three buildings, most documented first, each with the
// photograph of their best-known building as a starting card.
async function buildIndex(onPartial){
  const rows=await sparql(`SELECT ?a ?aLabel ?d ?sl ?n (MIN(YEAR(?b)) AS ?by) (MIN(YEAR(?x)) AS ?dy) WHERE {{SELECT ?a ?sl (COUNT(DISTINCT ?w) AS ?n) WHERE {?a wdt:P106 wd:Q42973; wikibase:sitelinks ?sl. FILTER(?sl>=8) ?w wdt:P84 ?a.} GROUP BY ?a ?sl HAVING(COUNT(DISTINCT ?w)>=3)} OPTIONAL{?a wdt:P569 ?b} OPTIONAL{?a wdt:P570 ?x} OPTIONAL{?a schema:description ?d FILTER(lang(?d)="en")} SERVICE wikibase:label{bd:serviceParam wikibase:language "${LANG}"}} GROUP BY ?a ?aLabel ?d ?sl ?n ORDER BY DESC(?sl) LIMIT 3000`);
  const arch=[],seen=new Set();for(const r of rows){const q=qid(r.a.value),n=r.aLabel&&r.aLabel.value;if(!n||/^Q\d+$/.test(n)||seen.has(q))continue;seen.add(q);
    arch.push({q,k:slug(n),n,y:r.by?r.by.value+"–"+(r.dy?r.dy.value:""):"",d:r.d?r.d.value:""})}
  const out={arch,hero:{}};
  const chunks=[];for(let i=0;i<arch.length;i+=120)chunks.push(arch.slice(i,i+120));
  await Promise.all([0,1,2].map(async()=>{while(chunks.length){const chunk=chunks.shift();
    const hr=await sparql(`SELECT ?a ?b ?bLabel ?img ?bsl WHERE {VALUES ?a {${chunk.map(a=>"wd:"+a.q).join(" ")}} ?b wdt:P84 ?a; wdt:P18 ?img; wikibase:sitelinks ?bsl. SERVICE wikibase:label{bd:serviceParam wikibase:language "${LANG}"}}`);
    const best={};for(const r of hr){const q=qid(r.a.value),sl=+r.bsl.value;if(!best[q]||sl>best[q].sl)best[q]={sl,b:r.bLabel.value,f:decodeURIComponent(r.img.value.split("/").pop()).replace(/_/g," ")}}
    const want=Object.entries(best).filter(([,v])=>!/^Q\d+$/.test(v.b));
    for(let j=0;j<want.length;j+=45){const r=await api({action:"query",titles:want.slice(j,j+45).map(([,v])=>"File:"+v.f).join("|"),...IP});const by={};
      const norm={};for(const n of (r.query&&r.query.normalized)||[])norm[n.to]=n.from;for(const p of (r.query&&r.query.pages)||[]){by[p.title]=p;if(norm[p.title])by[norm[p.title]]=p}
      for(const [q,v] of want.slice(j,j+45)){const p=by["File:"+v.f];const s=p&&sheetOf(p,{photo:true});if(s)out.hero[q]={b:v.b.slice(0,80),g:v.b.slice(0,80),s:"Photograph",src:s.src,full:s.full,w:s.w,h:s.h,credit:s.credit}}}
    if(onPartial)onPartial(out)}}));
  return out}

// 2. One building: up to 8 drawings from (in order of trust) Wikidata's plan and section images, the building's
// drawing folders on Commons, drawing-like files in its main folder, and name searches; a wider second search
// when it has fewer than 7; and one photograph for context.
async function building(B,used){const cat=B.cat?"Category:"+B.cat:"",need=[B.label.toLowerCase(),...(B.cat?[B.cat.toLowerCase()]:[])],nd=20,drawings=[];
  const STOP=/^(the|and|for|of|del|della|di|de|la|le|les|der|die|das|von|van|church|chapel|basilica|museum|house|palace|palazzo|villa|building|centre|center|hall|gallery|art|arts|national|saint|santa|san|st|new|old|university|library|tower)$/i;
  const words=[...new Set(fold(B.label+" "+(B.cat||"")).split(/[^a-z0-9]+/).filter(w=>w.length>3&&!STOP.test(w)))];
  const named=x=>{const h=fold(x.title+" "+x.name).replace(/_/g," ");return !words.length||words.some(w=>h.includes(w))};
  const cand=[];let top=[];
  const wdT=[B.plan,B.sec].filter(Boolean).map(f=>"File:"+f);if(wdT.length)cand.push(...(await files({titles:wdT.join("|")},{draw:true,score:10})));
  if(cat){const sr=await api({action:"query",list:"categorymembers",cmtitle:cat,cmtype:"subcat",cmlimit:"200"});
    const subs=((sr.query&&sr.query.categorymembers)||[]).map(x=>x.title).filter(t=>(DRAW.test(t)||MODEL.test(t)||/HABS|measured|axonometr|isometr|\bmodels?\b/i.test(t))&&!/photograph|collection|\b(drawings|prints|paintings|works|watercolou?rs|sketches)\s+(in|from|at|by|of the collection)\b/i.test(t)).slice(0,10);
    for(const sc of subs)cand.push(...await files({generator:"categorymembers",gcmtitle:sc,gcmtype:"file",gcmlimit:"80"},{draw:!/\bmodels?\b|maquette|modell/i.test(sc),model:/\bmodels?\b|maquette|modell/i.test(sc),score:7}));
    top=await files({generator:"categorymembers",gcmtitle:cat,gcmtype:"file",gcmlimit:"150"},{score:5});
    cand.push(...top.filter(x=>isDraw(x)&&named(x)))}
  for(const k of DTERMS){if(cand.length>=nd*2)break;cand.push(...(await files({generator:"search",gsrnamespace:"6",gsrsearch:`"${B.label}" ${k}`,gsrlimit:"20"},{score:3,need})).filter(x=>isDraw(x)&&named(x)))}
  const uniq=()=>new Set(cand.filter(x=>!used.has(x.title)&&!x.art).map(x=>x.title)).size;
  if(uniq()<14){for(const nm of [...new Set([B.label,B.cat].filter(Boolean))])for(const k of MORE){if(uniq()>=24)break;
      cand.push(...(await files({generator:"search",gsrnamespace:"6",gsrsearch:`"${nm}" ${k}`,gsrlimit:"20"},{score:2,need})).filter(x=>isDraw(x)&&named(x)))}}
  for(const x of cand.sort((a,b)=>b.score-a.score)){if(drawings.length>=nd)break;if(!used.has(x.title)&&!drawings.some(y=>y.title===x.title)&&!x.art){drawings.push(x);used.add(x.title)}}
  let photo=null;const ph=B.img?await files({titles:"File:"+B.img},{photo:true,score:9}):[];
  for(const x of ph.concat(top.filter(x=>!x.d&&!x.art&&x.big>=1200)))if(!used.has(x.title)){photo=x;used.add(x.title);break}
  const g=B.label.slice(0,80),meta=[B.year,B.place].filter(Boolean).join(" · ").slice(0,120);
  // Library and museum collections: Europeana (with the building's name) for more drawings and models.
  if(drawings.length<20){for(const x of await euroDrawings(`"${B.label}"`,words).catch(()=>[])){if(drawings.length>=20)break;if(!used.has(x.title)){drawings.push(x);used.add(x.title)}}}
  return {nd:drawings.length,sheets:[...drawings.map(x=>drawingSheet(x,g)),...(photo?[{src:photo.src,full:photo.full,t:g,g,s:meta||"Photograph",w:photo.w,h:photo.h,credit:photo.credit}]:[])]}}

// 3. One architect: up to 25 buildings, the architect's loose drawings and the Art Institute's, shaped into walls.
async function buildArchitect(q,name,meta,onProgress){meta=meta||{};
  if(!q){const s=await wd({action:"wbsearchentities",language:"en",limit:"1",search:name});q=((s.search||[])[0]||{}).id}
  const doc={title:meta.title||name,year:meta.year||"",blurb:meta.blurb||"",sheets:[],dn:0};if(!q)return doc;
  const rows=await sparql(`SELECT ?b ?bLabel ?desc ?cat ?img ?plan ?sec ?inc ?open ?placeLabel ?countryLabel ?sl WHERE {{?b wdt:P84 wd:${q}} UNION {wd:${q} wdt:P800 ?b} ?b wikibase:sitelinks ?sl. OPTIONAL{?b schema:description ?desc FILTER(lang(?desc)="en")} MINUS{?b wdt:P31 wd:Q571} MINUS{?b wdt:P31 wd:Q7725634} MINUS{?b wdt:P31 wd:Q47461344} MINUS{?b wdt:P31 wd:Q3305213} MINUS{?b wdt:P31 wd:Q860861} MINUS{?b wdt:P31 wd:Q93184}
    OPTIONAL{?b wdt:P373 ?cat} OPTIONAL{?b wdt:P18 ?img} OPTIONAL{?b wdt:P3311 ?plan} OPTIONAL{?b wdt:P2713 ?sec} OPTIONAL{?b wdt:P571 ?inc} OPTIONAL{?b wdt:P1619 ?open} OPTIONAL{?b wdt:P131 ?place} OPTIONAL{?b wdt:P17 ?country} SERVICE wikibase:label{bd:serviceParam wikibase:language "${LANG}"}} ORDER BY DESC(?sl) LIMIT 200`);
  const fn=v=>v?decodeURIComponent(v.value.split("/").pop()).replace(/_/g," "):"";
  const m=new Map();for(const r of rows){const id=r.b.value,ds=r.desc?r.desc.value:"";if(ds&&JUNKB.test(ds)&&!ISB.test(ds))continue;
    if(!m.has(id))m.set(id,{label:r.bLabel.value,cat:r.cat?r.cat.value:"",img:fn(r.img),plan:fn(r.plan),sec:fn(r.sec),year:((String((r.open||r.inc||{}).value||"").match(/^[+-]?0*(\d{3,4})-/)||[])[1])||"",place:[r.placeLabel&&r.placeLabel.value,r.countryLabel&&r.countryLabel.value].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(", ")})}
  const bs=[...m.values()].filter(b=>!/^Q\d+$/.test(b.label)&&(b.cat||b.img||b.plan||b.sec)).sort((x,y)=>((y.plan||y.sec)?1:0)-((x.plan||x.sec)?1:0)).slice(0,30),used=new Set(),got=[];
  const loose=archDrawings(name).catch(()=>[]);
  const queue=bs.slice();let withD=0;
  await Promise.all([0,1,2,3].map(async()=>{while(queue.length&&withD<16){const B=queue.shift();try{const r=await building(B,used);if(r.nd>=5)withD++;got.push(r);doc.sheets.push(...r.sheets);doc.dn+=r.nd;if(onProgress)onProgress(doc)}catch(e){}}}));
  const aic=(await aicDrawings(name).catch(()=>[])).concat(await clevelandDrawings(name).catch(()=>[]),await euroDrawings(`"${name}"`,null,100).catch(()=>[]));
  const ld=(await loose).concat(aic),lab=bs.map(B=>({B,w:fold(B.label).split(/[^a-z0-9]+/).filter(w=>w.length>4)}));
  let extra=0;for(const x of ld){if(used.has(x.title)||extra>=80)continue;used.add(x.title);const h=fold(x.title+" "+x.name);
    const hit=lab.find(o=>o.w.length&&o.w.some(w=>h.includes(w)));const g=hit?hit.B.label.slice(0,80):"Drawings and studies";doc.sheets.unshift(drawingSheet(x,g));extra++}
  // Shape the walls: drawings and models first, 10-20 per wall where the archives allow, at least 5, plus one
  // photograph for context. Loose drawings become "Drawings and studies" walls.
  const by=new Map();for(const x of doc.sheets){if(!by.has(x.g))by.set(x.g,[]);by.get(x.g).push(x)}
  const walls=[],spare=[];for(const [g,list] of by){const dr=list.filter(isStudy),ph=list.filter(x=>!isStudy(x));if(g==="Drawings and studies"){spare.push(...dr);continue}
    walls.push({g,dr:dr.slice(0,20),ph:ph.slice(0,1)});spare.push(...dr.slice(20))}
  const keep=walls.filter(w=>w.dr.length>=5).sort((a,b)=>b.dr.length-a.dr.length);
  const lo=spare.filter(x=>!keep.some(w=>w.dr.includes(x)));for(let i=0;i+5<=lo.length&&i<64;i+=16){const g=i?`Drawings and studies ${i/16+1}`:"Drawings and studies";keep.push({g,dr:lo.slice(i,i+16).map(x=>({...x,g,t:g})),ph:[]})}
  doc.sheets=keep.flatMap(w=>[...w.dr,...w.ph]);doc.dn=keep.reduce((t,w)=>t+w.dr.length,0);
  return doc}

// 4. A quick count of an architect's drawings (one search), for ordering the index before a full build.
async function probe(name){const ds=await archDrawings(name);const x=ds[0];return {n:ds.length,h:x?drawingSheet(x,"Drawings and studies"):null}}

return {slug,buildIndex,buildArchitect,probe}}
if(typeof module!=="undefined"&&module.exports)module.exports=PWEngine;
