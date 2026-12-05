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

// 5. Survey collections, building-first (public domain first).
// HABS/HAER: the Historic American Buildings Survey and Historic American Engineering Record, public domain,
// on Commons as "<Building>, <place> HABS <code> (sheet 1 of N)". Every set with 5+ sheets becomes a wall.
const US={AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"District of Columbia",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",PR:"Puerto Rico",VI:"U.S. Virgin Islands",GU:"Guam"};
const SETRE=/^File:(.+?)\s+(HABS|HAER)\s+([A-Z][A-Z.]*,[^\s(]*)\s*\(sheet\s+1\s+of\s+(\d+)\)/i;
async function surveySets(kind){const seen=new Map();
  for(const sort of ["create_timestamp_asc","create_timestamp_desc"])for(let off=0;off<10000;off+=500){
    const r=await api({action:"query",list:"search",srnamespace:"6",srsearch:`"sheet 1 of" ${kind}`,srlimit:"500",sroffset:String(off),srsort:sort,srprop:""});
    const hits=(r.query&&r.query.search)||[];if(!hits.length)break;
    for(const h of hits){const m=h.title.match(SETRE);if(!m)continue;const n=+m[4];if(n<1)continue;const code=m[2].toUpperCase()+" "+m[3];if(seen.has(code))continue;
      const parts=m[1].split(/,\s*/),st=(m[1].match(/,\s*([A-Z]{2})\s*$/)||[])[1]||"";
      seen.set(code,{code,kind:m[2].toUpperCase(),n,name:parts[0].slice(0,90),place:parts.slice(1).join(", ").slice(0,120),st})}
    if(hits.length<500)break}
  return [...seen.values()]}
async function surveyWall(set){const r=await api({action:"query",generator:"search",gsrnamespace:"6",gsrsearch:`"${set.code}" sheet`,gsrlimit:"60",...IP});const out=[];
  for(const p of (r.query&&r.query.pages)||[]){if(!p.title.includes(set.code.split(" ")[1].split(",")[0]))continue;const m=p.title.match(/\(sheet\s+(\d+)\s+of\s+(\d+)\)/i);if(!m)continue;
    const x=sheetOf(p,{draw:true});if(!x)continue;x.no=+m[1];x.name=`${set.name}, sheet ${m[1]} of ${m[2]}`;out.push(x)}
  out.sort((a,b)=>a.no-b.no);const uniq=[];for(const x of out)if(!uniq.some(y=>y.no===x.no))uniq.push(x);
  const g=set.name;return {g,place:set.place,sheets:uniq.slice(0,20).map(x=>({...drawingSheet(x,g),s:("Drawing · "+(set.kind==="HAER"?"HAER":"HABS")+" measured drawing · "+x.name).slice(0,120)}))}}

// HABS/HAER photographs, for sites documented mainly in photos: "<caption> - <Building>, <place> HABS <code>-<photo no>.tif"
// (older codes "NY,60-TARY,1C-", newer "CA-2783-"). Listed per state, since one search reaches 10,000 results at most.
const HPRE=/^File:(?:(.*?) - )?([^]*?)\s+(HABS|HAER)\s+((?:[A-Z]{2},\s?[^\s(]*?,\s?[0-9]+[A-Z0-9]*-)|(?:[A-Z]{2}-\d+(?:-[A-Z0-9]+)*-))(\d+)(?:\s*\([^)]*\))*\.(?:tif|tiff|jpg|jpeg|png)$/i;
const CAPTION=/^(part \d|views?\b|general|detail|interior|exterior|photocopy|looking|oblique|elevation|north|south|east|west|front|rear|side|close|first|second|third|aerial|historic|copy of|contextual|overall|perspective|\d)/i;
// Photo sets judge artwork by the file's own title only (its categories often say "Prints and Photographs").
const ART_T=/\b(paintings?|engravings?|etchings?|lithographs?|watercolou?rs?|portraits?|postcards?|drawings? by|sketch(es)? by)\b/i;
const photoSheet=(x,g,label)=>({src:x.src,full:x.full,t:g,g,s:("Photo · "+label+(x.yr?" · "+x.yr:"")+" · "+String(x.name).replace(/^[\s\-–—]+/,"")).slice(0,120),w:x.w,h:x.h,credit:x.credit});
async function photoSets(kind,st){const by=new Map();
  for(const sort of ["create_timestamp_asc","create_timestamp_desc"])for(let off=0;off<10000;off+=500){
    const r=await api({action:"query",list:"search",srnamespace:"6",srsearch:`intitle:"${kind} ${st}" -intitle:sheet`,srlimit:"500",sroffset:String(off),srsort:sort,srprop:""});
    const hits=(r.query&&r.query.search)||[];if(!hits.length)break;
    for(const h of hits){const m=h.title.match(HPRE);if(!m||m[3].toUpperCase()!==kind)continue;const code=kind+" "+m[4].replace(/\s+/g,"").toUpperCase();
      let o=by.get(code);if(!o){o={code,kind,files:new Set(),names:new Map(),place:""};by.set(code,o)}
      if(o.files.size<40)o.files.add(h.title);
      const nm=String(m[2]).split(/ - /).pop().trim(),parts=nm.split(/,\s*/),n=parts[0];
      if(n&&n.length>2&&n.length<70&&!CAPTION.test(n)&&n!==n.toUpperCase()){o.names.set(n,(o.names.get(n)||0)+1);if(!o.place)o.place=parts.slice(1).join(", ").slice(0,120)}}
    if(hits.length<500)break}
  return [...by.values()].filter(o=>o.files.size>=5&&o.names.size).map(o=>({code:o.code,kind:o.kind,st,files:[...o.files],name:[...o.names].sort((a,b)=>b[1]-a[1])[0][0].slice(0,90),place:o.place}))}
async function photoWall(set){const out=[],t=set.files.slice(0,40);
  for(let i=0;i<t.length;i+=20)for(const x of await files({titles:t.slice(i,i+20).join("|")},{photo:true}))if(!out.some(y=>y.title===x.title))out.push(x);
  const no=x=>+((x.title.match(/-(\d+)(?:\s*\([^)]*\))*\.\w+$/)||[])[1]||999);out.sort((a,b)=>no(a)-no(b));
  const g=set.name,lab=set.kind+" photograph";return {g,place:set.place,sheets:out.slice(0,20).map(x=>x.d?drawingSheet(x,g):photoSheet(x,g,lab))}}

// Commons drawing folders: "Plans of X", "Drawings of X", ... with 5+ files, where Wikidata confirms X is a building.
const FOLDERS=["Plans of ","Floor plans of ","Architectural drawings of ","Drawings of ","Elevations of ","Sections of ","Cross sections of ","Technical drawings of ","Designs for ","Blueprints of ","Construction drawings of ","Architectural plans of ","HABS drawings of ","Architectural models of ","Models of "];
const NOTX=/\b(aircraft|airplanes?|ships?|boats?|locomotives?|trains?|cars?|vehicles?|animals?|birds?|insects?|plants?|flowers?|people|men|women|children|portraits?|maps?|coins?|weapons?|guns?|cannons?|costumes?|machines?|engines?|furniture|ornaments?|anatomy|horses?|dogs?|cats?|fish)\b/i;
async function folderCandidates(){const by=new Map();
  for(const pre of FOLDERS){let cont=null,pages=0;do{const r=await api({action:"query",list:"allcategories",acprefix:pre,acprop:"size",aclimit:"500",...(cont?{accontinue:cont}:{})});
      for(const c of (r.query&&r.query.allcategories)||[]){const name=c.category.slice(pre.length).trim();if((c.files||0)<3||!name||NOTX.test(name)||/^(buildings|houses|churches|castles|the )/i.test(name))continue;
        const o=by.get(name)||{name,cats:[],files:0};o.cats.push("Category:"+c.category);o.files+=c.files||0;by.set(name,o)}
      cont=r.continue&&r.continue.accontinue;pages++}while(cont&&pages<60)}
  const cand=[...by.values()].filter(o=>o.files>=1);
  // Keep only folders whose subject is an architectural structure on Wikidata.
  const keep=[];for(let i=0;i<cand.length;i+=45){const chunk=cand.slice(i,i+45);
    const pr=await api({action:"query",prop:"pageprops",ppprop:"wikibase_item",titles:chunk.map(o=>"Category:"+o.name).join("|")});
    const norm={};for(const n of (pr.query&&pr.query.normalized)||[])norm[n.to]=n.from;const qOf={};
    for(const p of (pr.query&&pr.query.pages)||[]){const q=p.pageprops&&p.pageprops.wikibase_item;if(q)qOf[(norm[p.title]||p.title).slice(9)]=q}
    // Folders not linked from Commons: use the folder's parent category (usually the building's own), via its
    // Wikidata link or, failing that, the item whose Commons category (P373) has that name.
    const miss=chunk.filter(o=>!qOf[o.name]);
    if(miss.length){const pc=await api({action:"query",prop:"categories",clshow:"!hidden",cllimit:"max",titles:miss.map(o=>o.cats[0]).join("|")});const parOf={};
      for(const p of (pc.query&&pc.query.pages)||[]){const o=miss.find(m=>m.cats[0]===p.title);if(!o)continue;
        const par=(p.categories||[]).map(c=>c.title).filter(t=>!/^Category:(Plans|Floor plans|Drawings|Architectural drawings|Elevations|Sections|Models|Architectural models|HABS drawings) (of|by|in)\b/i.test(t)&&!/Historic American|Survey|by (country|century|architect)|Historic District/i.test(t));
        if(par[0])parOf[o.name]=par[0]}
      const pts=[...new Set(Object.values(parOf))];
      if(pts.length){const pp=await api({action:"query",prop:"pageprops",ppprop:"wikibase_item",titles:pts.join("|")});const qq={};for(const p of (pp.query&&pp.query.pages)||[])if(p.pageprops&&p.pageprops.wikibase_item)qq[p.title]=p.pageprops.wikibase_item;
        const nolink=pts.filter(t=>!qq[t]).map(t=>t.slice(9));if(nolink.length){const rs=await sparql(`SELECT ?i ?c WHERE {VALUES ?c {${nolink.map(n=>JSON.stringify(n)).join(" ")}} ?i wdt:P373 ?c.}`);for(const r of rs)qq["Category:"+r.c.value]=qid(r.i.value)}
        for(const [n,t] of Object.entries(parOf))if(qq[t])qOf[n]=qq[t]}}
    let qs=Object.values(qOf);if(!qs.length)continue;
    // Category items often point at the topic item (P301); resolve, then test "instance of architectural structure".
    const ents=(await wd({action:"wbgetentities",ids:qs.join("|"),props:"claims"})).entities||{};const topic={};
    for(const [q,e] of Object.entries(ents)){const t=(((e.claims||{}).P301||[])[0]||{}).mainsnak;topic[q]=t&&t.datavalue&&t.datavalue.value&&t.datavalue.value.id||q}
    const tq=[...new Set(Object.values(topic))];
    const rows=await sparql(`SELECT DISTINCT ?i ?iLabel ?placeLabel ?countryLabel WHERE {VALUES ?i {${tq.map(q=>"wd:"+q).join(" ")}} ?i wdt:P31/wdt:P279* wd:Q811979. OPTIONAL{?i wdt:P131 ?place} OPTIONAL{?i wdt:P17 ?country} SERVICE wikibase:label{bd:serviceParam wikibase:language "${LANG}"}}`);
    const ok=new Map();for(const r of rows){const q=qid(r.i.value);if(!ok.has(q))ok.set(q,{label:r.iLabel&&r.iLabel.value,place:[r.placeLabel&&r.placeLabel.value,r.countryLabel&&r.countryLabel.value].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(", "),country:r.countryLabel&&r.countryLabel.value||""})}
    for(const o of chunk){const q=qOf[o.name],t=q&&topic[q],hit=t&&ok.get(t);if(hit)keep.push({...o,q:t,label:hit.label&&!/^Q\d+$/.test(hit.label)?hit.label:o.name,place:hit.place,country:hit.country||"Elsewhere"})}}
  return keep}
async function folderWall(o){const out=[];
  for(const c of o.cats){const r=await files({generator:"categorymembers",gcmtitle:c,gcmtype:"file",gcmlimit:"80"},{draw:!/models/i.test(c),model:/models/i.test(c),score:5});
    for(const x of r)if(!x.art&&!out.some(y=>y.title===x.title))out.push(x);if(out.length>=30)break}
  const pd=x=>/public domain|^pd|cc0/i.test(x.credit.licence)?1:0;out.sort((a,b)=>pd(b)-pd(a));
  const g=o.label.slice(0,90);return {g,place:o.place,sheets:out.slice(0,20).map(x=>drawingSheet(x,g))}}


// Museum drawing archives on Europeana, harvested whole and grouped by project (one wall per building).
// Each archive titles its sheets "Project, Place: Sheet", so the part before ": " names the project.
// Each archive titles its sheets differently, so each has a way to name the project a sheet belongs to:
// "colon": "Project, Place: Sheet" (TU Berlin); "ark": the description's first line (ArkDes / DigitaltMuseum);
// "title": the title with drawing-type words ("Grundriss", "elevation"...) removed (most others).
const EQ="grundriss OR aufriss OR ansicht OR schnitt OR entwurf OR plattegrond OR bouwtekening OR doorsnede OR plan OR elevation OR section OR architectural OR architektur OR pianta OR ritning OR fasad";
const EARCH=[
  {k:"tub",v:"4",dp:"Museum of Architecture at Berlin Institute of Technology",name:"Architekturmuseum TU Berlin",q:"*:*",key:"colon"},
  {k:"arkdes",v:"4",dp:"Swedish Centre for Architecture and Design",name:"ArkDes, Swedish Centre for Architecture and Design",q:"*:*",key:"ark"},
  {k:"albertina",v:"4",dp:"The Albertina Museum",name:"Albertina, Vienna (architecture collection)",q:EQ,key:"title"},
  {k:"labw",v:"4",dp:"State Archives of Baden-Württemberg",name:"Landesarchiv Baden-Württemberg",q:EQ,key:"title"},
  {k:"fotothek",v:"4",dp:"Deutsche Fotothek",name:"Deutsche Fotothek",q:EQ,key:"title"},
  {k:"rijks",v:"4",dp:"Rijksmuseum",name:"Rijksmuseum",q:EQ,key:"title"}];
const ENOT=/^(skizzenbuch|reiseskizz|studien|studie\b|dekorationsstudien|ornament|ohne titel|unbekannt|sammlung|mappe|album|varia|gravvårdar|biografiskt|restaurering|arkitekttävling|inredning)/i;
const EDT=/^(ritning(ar)?|plan(ritning)?|fasad(er)?|sektion|perspektiv|montage|situationsplan|detalj(er)?|tävling|förslag|skiss|grundri(ss|ß)e?|aufri(ss|ß)e?|ansicht(en)?|schnitt(e)?|querschnitt|längsschnitt|durchschnitt|entwurf|entwürfe|lageplan|details?|plattegrond(en)?|doorsneden?|gevels?|bouwtekening(en)?|tekening(en)?|elevations?|sections?|cross[- ]section|floor ?plans?|ground ?plans?|designs?|ideal design|idealtypische[rn]? entw(urf|ürfe)|perspective|sketch(es)?|skizzen?|drawings?|zeichnung(en)?|pianta|prospetto|sezione|planta|alzado|coupe|élévation|fa[çc]ade|front|rückseite|seitenansicht|vorderansicht|cut|architektur|architecture|ohne titel|untitled|okänd)$/i;
const EDW=/(ritning|skiss|perspektiv|detalj|sketch|skizze|plan\b|planritning|fasad|sektion|grundri|aufri|ansicht|schnitt|entwurf|plattegrond|doorsnede|gevel|tekening|elevation|section|drawing|zeichnung|design|pianta|prospetto|bouw|riss\b)/i;
const eTitleKey=t=>{const keep=[];for(const s0 of String(t).split(/\s*(?:\n|:|;|,|\.\s)\s*/)){const s=s0.trim(),w=s.toLowerCase();if(!s)continue;
    if(EDT.test(w)||/\b(und|and|och|en|et|e)\b/.test(w)&&/(riss|plan|schnitt|section|elevation|fasad|ansicht|cut|perspektiv)/.test(w)||/^\d|^1:\d|^blatt|^sheet|^nr\.?|^no\.?\s?\d/.test(w)||/^(entwurf|design|plan|grundriss|ansicht|schnitt|ritning|perspektiv|fasad)\b/.test(w))continue;
    keep.push(s);if(keep.length>=2)break}
  const k=keep.join(", ");return k.length>=8&&/\s|,/.test(k)?k:""};
// ArkDes captions read "Building, place. What the sheet shows": the project is the part before the sheet's own caption,
// so "Jägmästarboställe i Höje. Fasad mot söder" and "Jägmästarboställe i Höje. Tvärsektion" land on one wall.
const arkCut=x=>{const re=/\.\s+/g;let m;while((m=re.exec(x))){if(m.index>=6)return x.slice(0,m.index)}return x};
const eArkKey=d=>{const L=String(d).split(/\s*(?:\n| \/ )\s*/).map(x=>x.trim().replace(/\.$/,"")).filter(x=>x&&x.length>=4&&!/^(anmärkningar|arkitekt|ritningsnummer|skala|datering|signerad|kommentar|fotograf)\b/i.test(x)&&!EDT.test(x.toLowerCase()));return L[0]?arkCut(L[0]).replace(/\s+/g," ").trim():""};
async function euroArchive(a,log){const recs=[];let cur="*",pg=0;
  while(cur){const j=await get("https://api.europeana.eu/record/v2/search.json?"+new URLSearchParams({wskey:"api2demo",query:a.q||"*:*",qf:`DATA_PROVIDER:"${a.dp}"`,reusability:"open",media:"true",rows:"100",cursor:cur,profile:a.key==="ark"?"rich":"standard"}));
    if(!j||!j.items)break;cur=j.nextCursor;if(++pg%100===0&&log)log(`${a.name}: ${recs.length} sheets read…`);
    for(const d of j.items){const img=((d.edmIsShownBy||[])[0])||"",rights=((d.rights||[])[0])||"",ti=String(((d.title||[])[0])||"").replace(/\s+/g," ").trim(),de=(d.dcDescription||[]).join(" / ");
      if(!/^https:\/\//.test(img)||!EOPEN.test(rights))continue;let key="",sheet="";
      if(a.key==="colon"){const i=ti.indexOf(": ");if(i<3)continue;key=ti.slice(0,i).trim();sheet=ti.slice(i+2).trim()}
      else if(a.key==="ark"){key=eArkKey(de);sheet=(de.split(/\n/).slice(1).join(" · ")||ti).replace(/\s+/g," ").slice(0,80)}
      else{if(!EDW.test(ti))continue;key=eTitleKey(ti);sheet=ti.slice(0,80)}
      if(!key||ENOT.test(key))continue;
      const drawn=a.key!=="ark"||EDW.test(ti+" "+JSON.stringify(d.dcTypeLangAware||""));
      const cr=(d.dcCreator||[]).concat((d.dcCreatorLangAware||{}).def||[]).find(x=>!/^https?:/.test(x)&&!/^okänd$/i.test(x))||"";
      recs.push({key,sheet:(drawn?"":"Foto · ")+sheet,c:cr.replace(/\s*\([^)]*\)\s*/g," ").replace(/^([^,]+), ([^,]+)$/,"$2 $1").trim(),yr:(String(((d.year||[])[0])||"").match(/\d{3,4}/)||[])[0]||"",img,rights,guid:String(d.guid||"").replace(/\?.*$/,"")})}}
  return recs}
function euroProjects(a,recs){const by=new Map();for(const r of recs){const k=r.key.toLowerCase();if(!by.has(k))by.set(k,[]);by.get(k).push(r)}
  const out=[];for(const [,l] of by){const seen=new Set(),u=l.filter(r=>!seen.has(r.img)&&seen.add(r.img));if(u.length<1)continue;
    u.sort((x,y)=>x.sheet.localeCompare(y.sheet,"de",{numeric:true}));
    // Large projects: an even spread of 20 sheets across the set.
    // Drawings first: a project with many photographs still gets its drawings on the wall.
    const even=(l,n)=>l.length<=n?l:Array.from({length:n},(_,i)=>l[Math.floor(i*l.length/n)]);
    const dr=u.filter(r=>!/^Foto · /.test(r.sheet)),ph=u.filter(r=>/^Foto · /.test(r.sheet));
    if(dr.length<1&&ph.length<5)continue;
    const pick=even(dr,18).concat(even(ph,20-Math.min(dr.length,18))).sort((x,y)=>x.sheet.localeCompare(y.sheet,"de",{numeric:true}));
    const cnt={};for(const r of u)if(r.c)cnt[r.c]=(cnt[r.c]||0)+1;const author=Object.keys(cnt).sort((x,y)=>cnt[y]-cnt[x])[0]||"";
    const key=u[0].key.charAt(0).toUpperCase()+u[0].key.slice(1);
    const sheets=pick.map(r=>{const photo=/^foto|\bfoto|photograph/i.test(r.sheet),mdl=/modell|model/i.test(r.sheet);
      return {src:r.img,full:r.img,t:key,g:key,s:((photo?"Photo":mdl?"Model":"Drawing")+(r.yr?" · "+r.yr:"")+" · "+r.sheet.replace(/^Foto · /,"")).slice(0,120),w:4,h:3,
        credit:{author:(r.c||a.name).slice(0,120),licence:/zero|mark/i.test(r.rights)?"Public domain":/by-sa/i.test(r.rights)?"CC BY-SA":"CC BY",url:r.rights,source:r.guid}}});
    out.push({g:key,place:(key.split(",").slice(1).join(",").trim()),author,sheets,total:u.length,drawings:dr.length})}
  return out}

// Building sweep: every building on Wikidata that has a Commons category, class by class and country by country,
// keeping those whose category holds 5+ drawings (files named plan/section/elevation..., or a "Plans of" style subfolder).
const SW_CLASSES=["Q41176","Q16970","Q3947","Q23413","Q16560","Q3950","Q879050","Q12280","Q12518","Q2977","Q108325","Q44613","Q543654","Q55488","Q1244442","Q24354","Q32815","Q34627","Q44539","Q57821","Q39715","Q11303","Q1021645","Q13402009","Q185187","Q38720","Q489357","Q39364","Q856584","Q483110","Q276173","Q11755880","Q317557","Q1088552"];
const SW_COUNTRIES={Q30:"United States",Q145:"United Kingdom",Q183:"Germany",Q142:"France",Q38:"Italy",Q29:"Spain",Q55:"Netherlands",Q31:"Belgium",Q39:"Switzerland",Q40:"Austria",Q34:"Sweden",Q20:"Norway",Q35:"Denmark",Q33:"Finland",Q36:"Poland",Q213:"Czech Republic",Q28:"Hungary",Q45:"Portugal",Q27:"Ireland",Q159:"Russia",Q212:"Ukraine",Q16:"Canada",Q408:"Australia",Q17:"Japan",Q148:"China",Q668:"India",Q155:"Brazil",Q96:"Mexico",Q414:"Argentina",Q43:"Turkey",Q41:"Greece",Q218:"Romania",Q191:"Estonia",Q211:"Latvia",Q37:"Lithuania",Q214:"Slovakia",Q215:"Slovenia",Q224:"Croatia",Q403:"Serbia",Q219:"Bulgaria",Q801:"Israel",Q79:"Egypt",Q258:"South Africa",Q664:"New Zealand",Q298:"Chile",Q884:"South Korea",Q252:"Indonesia",Q794:"Iran",Q32:"Luxembourg",Q189:"Iceland"};
const SW_DR=/(\bplans?\b|floor ?plan|grundri|\bsections?\b|querschnitt|längsschnitt|\bschnitt\b|elevation|aufri|plattegrond|doorsnede|\bgevel\b|pianta|planta\b|alzado|\bdrawing|zeichnung|blueprint|\bplan de\b|\bcoupe\b|axonometr|isometr|measured)/i;
const SW_SUB=/^Category:(Plans|Floor plans|Drawings|Architectural drawings|Elevations|Sections|Cross sections|Technical drawings|Architectural models|Models|Designs|Blueprints|Construction drawings)\b/i;
const sweepTasks=()=>{const t=[];for(const c of SW_CLASSES)for(const k of Object.keys(SW_COUNTRIES))for(const so of ["asc","desc"])t.push([c,k,so]);return t};
async function sweepPage(task,off){const [c,k,so]=task;
  const r=await wd({action:"query",list:"search",srsearch:`haswbstatement:P31=${c} haswbstatement:P373 haswbstatement:P17=${k}`,srlimit:"500",sroffset:String(off),srsort:"create_timestamp_"+so,srprop:""});
  const q=r.query||{};return {ids:(q.search||[]).map(x=>x.title),total:(q.searchinfo||{}).totalhits||0}}
async function sweepCheck(ids,country){const cand=[];
  for(let i=0;i<ids.length;i+=50){const e=(await wd({action:"wbgetentities",ids:ids.slice(i,i+50).join("|"),props:"claims|labels",languages:"en|mul|de|fr|it|es|nl|sv|pl"})).entities||{};
    for(const [q,v] of Object.entries(e)){const c=(((v.claims||{}).P373||[])[0]||{}).mainsnak;const cat=c&&c.datavalue&&c.datavalue.value;if(!cat)continue;
      const L=v.labels||{},lab=((L.en||L.mul||Object.values(L)[0])||{}).value||cat;cand.push({q,cat,label:lab,country})}}
  return cand}
async function sweepWall(o){const r=await api({action:"query",list:"categorymembers",cmtitle:"Category:"+o.cat,cmlimit:"500",cmtype:"file|subcat",cmprop:"title"});
  const m=(r.query&&r.query.categorymembers)||[];const subs=m.filter(x=>x.ns===14&&SW_SUB.test(x.title)).map(x=>x.title).slice(0,4);
  const named=m.filter(x=>x.ns===6&&SW_DR.test(x.title)).map(x=>x.title);
  if(named.length+(subs.length?5:0)<1){
    // No drawings: a building with 5+ freely licensed photographs becomes a photo wall (views first, at most 20).
    if(!o.photos)return null;const ps=[];
    for(const x of await files({generator:"categorymembers",gcmtitle:"Category:"+o.cat,gcmtype:"file",gcmlimit:"50"},{photo:true}))if(!x.d&&!ART_T.test(x.title)&&!ps.some(y=>y.title===x.title||y.src===x.src))ps.push(x);
    if(ps.length<5)return null;const v=x=>/\b(view|exterior|interior|fa[cç]ade|front|aerial|ansicht|vue|vista)\b/i.test(x.title)?1:0;ps.sort((a,b)=>v(b)-v(a));
    const g=String(o.label).slice(0,90);return {g,place:o.country,sheets:ps.slice(0,20).map(x=>photoSheet(x,g,"Photograph"))}}
  const out=[];
  for(const c of subs){for(const x of await files({generator:"categorymembers",gcmtitle:c,gcmtype:"file",gcmlimit:"60"},{draw:!/models/i.test(c),model:/models/i.test(c),score:5}))if(!x.art&&!out.some(y=>y.title===x.title))out.push(x);if(out.length>=30)break}
  for(let i=0;i<named.length&&out.length<30;i+=40){for(const x of await files({titles:named.slice(i,i+40).join("|")},{draw:true,score:4}))if(!x.art&&!out.some(y=>y.title===x.title))out.push(x)}
  const pd=x=>/public domain|^pd|cc0/i.test(x.credit.licence)?1:0;out.sort((a,b)=>pd(b)-pd(a));
  const g=String(o.label).slice(0,90);return {g,place:o.country,sheets:out.slice(0,20).map(x=>drawingSheet(x,g))}}
// Named Commons files (e.g. Wikidata's plan image) as drawing sheets.
async function drawingsFor(titles,g){const t=titles.map(x=>/^File:/i.test(x)?x:"File:"+x).slice(0,40);if(!t.length)return [];return (await files({titles:t.join("|")},{draw:true,score:4})).filter(x=>!x.art).map(x=>drawingSheet(x,g))}
return {drawingsFor,slug,buildIndex,buildArchitect,probe,surveySets,surveyWall,photoSets,photoWall,folderCandidates,folderWall,EARCH,euroArchive,euroProjects,SW_COUNTRIES,sweepTasks,sweepPage,sweepCheck,sweepWall,US}}
if(typeof module!=="undefined"&&module.exports)module.exports=PWEngine;
