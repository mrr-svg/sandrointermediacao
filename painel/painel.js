(function(){
"use strict";
/* Painel do estoque · Sandro Intermediação
   Mesmo sistema do painel da Canaã (Supabase, projeto vitrine-lojas). Esta página mexe só na loja do Sandro. */
const SUPA_URL = "https://bglaenmqjgyeaajjfsvl.supabase.co";
const SUPA_KEY = "sb_publishable_Ilt6DR0xRLm6bUrG1ZT97g_RB0z5iNY"; // chave pública, pode ficar no site
const LOJA_ID = "903153ed-5059-4ef0-a31d-0b82b65b35e7";
const BUCKET = "fotos";

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const brl = v => Number(v).toLocaleString("pt-BR",{style:"currency",currency:"BRL",minimumFractionDigits:0,maximumFractionDigits:0}).replace(/\s/," ");
const num = s => { const d = String(s == null ? "" : s).replace(/\D/g,""); return d ? Number(d) : null; };
const milhar = n => n == null ? "" : Number(n).toLocaleString("pt-BR");
const antiga = p => /^fotos\/[\w.-]+$/.test(p); // fotos que já estavam no site antes do painel
const fotoURL = p => antiga(p) ? "/" + p : SUPA_URL + "/storage/v1/object/public/" + BUCKET + "/" + p.split("/").map(encodeURIComponent).join("/");
const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === "x" ? r : (r&3|8)).toString(16); });
const STATUS = {disponivel:"Disponível", reservado:"Reservado", vendido:"Vendido"};
const CATS = ["Hatch","Sedã","Perua","SUV","Picape","Minivan","Utilitário","Esportivo"];
const ITENS = ["Sem leilão/sinistro","Ar-condicionado","Direção elétrica","Direção hidráulica","Vidros elétricos","Trava elétrica","Alarme","Central multimídia","Câmera de ré","Sensor de estacionamento","Bancos em couro","Rodas de liga leve","Piloto automático","Partida por botão","Faróis de LED","Faróis de milha","Teto solar","Airbags","Freios ABS","4 pneus novos","Único dono","IPVA pago","Manual e chave reserva"];
const MARCAS = ["Chevrolet","Fiat","Volkswagen","Ford","Toyota","Hyundai","Renault","Honda","Jeep","Nissan","Peugeot","Citroën","Mitsubishi","Kia","BMW","Mercedes-Benz","Audi","BYD","Caoa Chery","Ram","Land Rover","Volvo"];

if (!window.supabase || !window.supabase.createClient) {
  document.getElementById("boot").innerHTML = '<p class="muted" style="padding:24px;text-align:center">Não foi possível carregar o painel. Verifique a internet e recarregue a página.</p>';
  return;
}
const sb = window.supabase.createClient(SUPA_URL, SUPA_KEY, {auth:{persistSession:true, autoRefreshToken:true, storageKey:"painel-sandro"}});

let loja = null, veiculos = [], aba = "venda", busca = "";
let ed = null; // carro em edição
const calmo = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
const espera = ms => new Promise(r => setTimeout(r, calmo ? 0 : ms));
let brilhar = null; // id do carro recém-salvo

const OK = '<span class="ok"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>';
function toast(msg, ok){
  const t=$("#toast"); t.innerHTML=(ok===false?"":OK)+"<span>"+esc(msg)+"</span>"; t.hidden=false;
  t.classList.remove("on");
  requestAnimationFrame(()=>requestAnimationFrame(()=>t.classList.add("on")));
  clearTimeout(toast.t); clearTimeout(toast.h);
  toast.t=setTimeout(()=>{ t.classList.remove("on"); toast.h=setTimeout(()=>{t.hidden=true;},calmo?0:300); },3000);
}
function festa(){
  if(calmo) return;
  const f=$("#festa"), cores=["#e5232d","#ffffff","#ff5a3c","#f2b84b","#1f7fd1"];
  f.innerHTML = Array.from({length:34},(_,i)=>{
    const a=Math.random()*Math.PI*2, d=120+Math.random()*170;
    return `<i style="background:${cores[i%cores.length]};--x:${Math.cos(a)*d}px;--y:${Math.sin(a)*d-60}px;--r:${Math.random()*720-360}deg;animation-delay:${Math.random()*80}ms"></i>`;
  }).join("");
  setTimeout(()=>{ f.innerHTML=""; },1400);
}
function tremer(el){ el.classList.remove("treme"); void el.offsetWidth; el.classList.add("treme"); }
function mostrar(v){ $("#boot").hidden=true; $("#vLogin").hidden = v!=="login"; $("#vApp").hidden = v!=="app"; }
function msgErro(e){
  const m = (e && (e.message || e.error_description)) || String(e);
  if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
  if (/Email not confirmed/i.test(m)) return "Conta ainda não confirmada. Fale com o administrador.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Sem conexão. Verifique a internet e tente de novo.";
  if (/row-level security|permission denied/i.test(m)) return "Sua conta não tem permissão para alterar esta loja.";
  if (/exceeded the maximum allowed size|Payload too large/i.test(m)) return "Foto grande demais. Tente outra foto.";
  if (/numeric field overflow|out of range/i.test(m)) return "Algum número ficou grande demais. Confira o preço e a quilometragem.";
  return "Algo deu errado: " + m;
}

/* Efeito de onda ao tocar nos botões */
document.addEventListener("pointerdown", e => {
  const b = e.target.closest(".btn"); if(!b || calmo) return;
  const r = b.getBoundingClientRect(), o = document.createElement("span");
  o.className="onda"; o.style.left=(e.clientX-r.left)+"px"; o.style.top=(e.clientY-r.top)+"px";
  b.appendChild(o); setTimeout(()=>o.remove(),600);
});

/* ===== Login ===== */
$("#fLogin").addEventListener("submit", async e => {
  e.preventDefault();
  const email=$("#lEmail").value.trim(), senha=$("#lSenha").value, err=$("#lErro"), btn=$("#lBtn");
  err.hidden=true;
  const box=$("#fLogin");
  if(!email || !senha){ err.textContent="Preencha e-mail e senha."; err.hidden=false; tremer(box); return; }
  btn.disabled=true; btn.innerHTML='<span class="spin sm"></span>Entrando…';
  const {error} = await sb.auth.signInWithPassword({email, password:senha});
  btn.disabled=false; btn.textContent="Entrar";
  if(error){ err.textContent=msgErro(error); err.hidden=false; tremer(box); return; }
  $("#lSenha").value="";
  entrar();
});
$("#bSair").addEventListener("click", async () => { await sb.auth.signOut(); loja=null; veiculos=[]; mostrar("login"); });

async function entrar(){
  const {data, error} = await sb.from("loja_membros").select("loja_id, lojas(id,nome,slug)").eq("loja_id", LOJA_ID);
  if(error){ mostrar("login"); const err=$("#lErro"); err.textContent=msgErro(error); err.hidden=false; return; }
  loja = (data||[]).map(r=>r.lojas).filter(Boolean)[0] || null;
  if(!loja){ await sb.auth.signOut(); mostrar("login"); const err=$("#lErro"); err.textContent="Esta conta não tem acesso ao estoque do Sandro. Fale com o administrador."; err.hidden=false; return; }
  mostrar("app");
  await carregar();
}

async function carregar(){
  $("#lista").innerHTML = '<div class="sk"><i></i><div><b></b><b></b><b></b></div></div>'.repeat(4);
  const {data, error} = await sb.from("veiculos").select("*").eq("loja_id", loja.id).order("destaque",{ascending:false}).order("created_at",{ascending:false});
  if(error){ $("#lista").innerHTML = `<div class="vazio"><b>Não foi possível carregar o estoque</b><p class="muted">${esc(msgErro(error))}</p></div>`; return; }
  veiculos = data || [];
  render(true);
}

/* ===== Lista ===== */
const ordenar = () => veiculos.sort((a,b)=> (b.destaque-a.destaque) || (new Date(b.created_at)-new Date(a.created_at)));
const ABAS = [["venda","À venda",v=>v.status!=="vendido"],["reservado","Reservados",v=>v.status==="reservado"],["vendido","Vendidos",v=>v.status==="vendido"],["todos","Todos",()=>true]];
let contAnterior = null;
function contar(alvo){
  const el=$("#resumo"), txt=n=>n===1 ? "1 carro à venda no site" : `${n} carros à venda no site`;
  const de = contAnterior==null ? 0 : contAnterior; contAnterior = alvo;
  if(calmo || de===alvo){ el.textContent=txt(alvo); return; }
  const t0=performance.now(), dur=600;
  (function passo(t){ const p=Math.min(1,(t-t0)/dur), e=1-Math.pow(1-p,3); el.textContent=txt(Math.round(de+(alvo-de)*e)); if(p<1) requestAnimationFrame(passo); })(t0);
}
let numsAbas = {};
function render(anim){
  ordenar();
  $("#tabs").innerHTML = ABAS.map(([k,n,f])=>{ const c=veiculos.filter(f).length, muda=numsAbas[k]!=null && numsAbas[k]!==c; numsAbas[k]=c;
    return `<button type="button" role="tab" data-aba="${k}" aria-selected="${k===aba}">${n}<i${muda?' class="muda"':''}>${c}</i></button>`; }).join("");
  contar(veiculos.filter(v=>v.status!=="vendido").length);
  const f = ABAS.find(a=>a[0]===aba)[2], q = busca.trim().toLowerCase();
  const L = veiculos.filter(f).filter(v=>!q || [v.marca,v.modelo,v.versao,v.cor,v.ano_modelo].join(" ").toLowerCase().includes(q));
  if(!veiculos.length){ $("#lista").innerHTML = '<div class="vazio"><b>Nenhum carro cadastrado ainda</b><p class="muted">Toque em "Adicionar carro" para colocar o primeiro no site.</p></div>'; return; }
  if(!L.length){ $("#lista").innerHTML = '<div class="vazio"><b>Nada por aqui</b><p class="muted">Nenhum carro nesta lista.</p></div>'; return; }
  $("#lista").innerHTML = L.map((v,idx)=>{
    const ano = v.ano_fabricacao && v.ano_modelo && v.ano_fabricacao!==v.ano_modelo ? `${v.ano_fabricacao}/${v.ano_modelo}` : (v.ano_modelo || v.ano_fabricacao);
    const meta = [ano, v.km!=null ? milhar(v.km)+" km" : null, v.cambio].filter(Boolean).join(" · ");
    const acao = v.status==="vendido"
      ? `<button class="btn ghost" type="button" data-st="disponivel" data-id="${v.id}">Voltar à venda</button>`
      : `<button class="btn ghost" type="button" data-st="vendido" data-id="${v.id}">Marcar vendido</button>`;
    const cls = (anim ? " in" : "") + (v.id===brilhar ? " flash" : "");
    const nf = (v.fotos||[]).length;
    return `<article class="item${cls}" data-id="${v.id}" style="--i:${Math.min(idx,8)}">
      <div class="thumb">${nf ? `<img src="${esc(fotoURL(v.fotos[0]))}" alt="" loading="lazy">${nf>1?`<span class="nf">${nf} fotos</span>`:""}` : '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m21 17-5-5-9 8"/></svg>'}</div>
      <div class="info">
        <div class="l1"><b>${esc(v.marca)} ${esc(v.modelo)}${v.destaque?'<span class="star" title="Destaque">★</span>':''}</b><span class="pill ${v.status}">${STATUS[v.status]}</span></div>
        ${v.versao?`<span class="v">${esc(v.versao)}</span>`:""}
        <span class="p${v.preco==null?' c':''}">${v.preco==null?"Consulte":brl(v.preco)}</span>
        ${meta?`<span class="m">${esc(meta)}</span>`:""}
      </div>
      <div class="acts"><button class="btn main" type="button" data-ed="${v.id}">Editar</button>${acao}<button class="btn ghost bstar" type="button" data-star="${v.id}" aria-pressed="${!!v.destaque}" aria-label="${v.destaque?"Tirar dos destaques":"Colocar nos destaques"}" title="Destaque">★</button></div>
    </article>`;
  }).join("");
  brilhar = null;
}
$("#tabs").addEventListener("click", e => { const b=e.target.closest("[data-aba]"); if(b && b.dataset.aba!==aba){ aba=b.dataset.aba; render(true); } });
$("#busca").addEventListener("input", e => { busca=e.target.value; render(); });
$("#lista").addEventListener("click", async e => {
  const be=e.target.closest("[data-ed]"); if(be){ abrir(veiculos.find(v=>v.id===be.dataset.ed)); return; }
  const bd=e.target.closest("[data-star]");
  if(bd){
    const v=veiculos.find(x=>x.id===bd.dataset.star); bd.disabled=true;
    const {error} = await sb.from("veiculos").update({destaque:!v.destaque}).eq("id", v.id);
    bd.disabled=false;
    if(error){ toast(msgErro(error), false); return; }
    v.destaque=!v.destaque; brilhar=v.id; render();
    const art=document.querySelector('.item[data-id="'+v.id+'"]'); if(art) art.scrollIntoView({block:"nearest", behavior: calmo?"auto":"smooth"});
    toast(v.destaque ? "Agora aparece primeiro no site." : "Saiu dos destaques.");
    return;
  }
  const bs=e.target.closest("[data-st]"); if(!bs) return;
  bs.disabled=true;
  const {error} = await sb.from("veiculos").update({status:bs.dataset.st}).eq("id", bs.dataset.id);
  if(error){ bs.disabled=false; toast(msgErro(error), false); return; }
  const v=veiculos.find(x=>x.id===bs.dataset.id); v.status=bs.dataset.st;
  const fica = ABAS.find(a=>a[0]===aba)[2](v);
  if(!fica){ const art=bs.closest(".item"); art.classList.add("sai"); await espera(320); }
  else brilhar=v.id;
  render();
  toast(bs.dataset.st==="vendido" ? "Marcado como vendido. Saiu do site." : "De volta à venda no site.");
});
$("#bNovo").addEventListener("click", () => abrir(null));

/* ===== Editor ===== */
const dlg=$("#ed");
function renderCats(atual){
  const lista = CATS.includes(atual) || !atual ? CATS : CATS.concat(atual);
  $("#eCategoria").innerHTML = '<option value="">—</option>' + lista.map(c=>`<option>${esc(c)}</option>`).join("");
  $("#eCategoria").value = atual || "";
}
function renderItens(){
  const lista = ITENS.concat(ed.itens.filter(i=>!ITENS.includes(i)));
  $("#itens").innerHTML = lista.map(i=>`<button type="button" data-item="${esc(i)}" aria-pressed="${ed.itens.includes(i)}">${esc(i)}</button>`).join("");
}
function renderFotos(mov){
  const n=ed.fotos.length;
  $("#fotos").innerHTML = ed.fotos.map((f,i)=>`<div class="ft${f.novo?" novo":""}${mov&&mov.includes(i)?" mov":""}">
    <img src="${esc(f.url)}" alt="Foto ${i+1}">${i===0?'<span class="capa">Capa</span>':''}
    <div class="fa"><button type="button" data-mv="-1" data-i="${i}" aria-label="Mover para a esquerda" ${i===0?"disabled":""}>‹</button><button type="button" class="rm" data-rm="${i}" aria-label="Remover foto">✕</button><button type="button" data-mv="1" data-i="${i}" aria-label="Mover para a direita" ${i===n-1?"disabled":""}>›</button></div>
  </div>`).join("") + `<button type="button" class="add" id="bAddFoto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>${n?"Mais fotos":"Adicionar fotos"}</button>`;
  ed.fotos.forEach(f=>{ f.novo=false; });
}
function abrir(v){
  ed = { id: v ? v.id : null, novo: !v, itens: v ? (v.opcionais||[]).slice() : [],
         fotos: v ? (v.fotos||[]).map(p=>({path:p, url:fotoURL(p)})) : [], removidas: [] };
  $("#edTit").textContent = v ? `${v.marca} ${v.modelo}` : "Novo carro";
  $("#edExcluir").hidden = !v; $("#edErro").hidden = true;
  $("#cardColar").hidden = !!v; $("#eColar").value = "";
  $("#eMarca").value = v ? v.marca : ""; $("#eModelo").value = v ? v.modelo : ""; $("#eVersao").value = v ? (v.versao||"") : "";
  renderCats(v ? v.categoria : "");
  $("#ePreco").value = v && v.preco!=null ? milhar(Math.round(v.preco)) : ""; $("#eConsulta").checked = !!v && v.preco==null; $("#ePreco").disabled = $("#eConsulta").checked;
  $("#eAnoF").value = v && v.ano_fabricacao ? v.ano_fabricacao : ""; $("#eAnoM").value = v && v.ano_modelo ? v.ano_modelo : "";
  $("#eKm").value = v && v.km!=null ? milhar(v.km) : ""; $("#eCor").value = v ? (v.cor||"") : "";
  $("#eCambio").value = v ? (v.cambio||"") : ""; $("#ePortas").value = v ? (v.portas ? String(v.portas) : "") : "4";
  $("#eComb").value = v ? (v.combustivel||"") : "";
  $("#eStatus").value = v ? v.status : "disponivel"; $("#eDestaque").checked = !!(v && v.destaque);
  renderItens(); renderFotos();
  dlg.querySelector(".edb").scrollTop = 0;
  dlg.showModal();
}
async function fechar(){
  if(!dlg.open || dlg.classList.contains("fechando")) return;
  dlg.classList.add("fechando"); await espera(220);
  dlg.classList.remove("fechando"); dlg.close();
  ed.fotos.filter(f=>f.blob).forEach(f=>URL.revokeObjectURL(f.url));
}
$("#edFechar").addEventListener("click", () => {
  if(ed && ed.fotos.some(f=>f.blob) && !confirm("Fechar sem salvar? As fotos novas serão descartadas.")) return;
  fechar();
});
dlg.addEventListener("cancel", e => { e.preventDefault(); $("#edFechar").click(); });
$("#itens").addEventListener("click", e => { const b=e.target.closest("[data-item]"); if(!b) return; const i=b.dataset.item; ed.itens = ed.itens.includes(i) ? ed.itens.filter(x=>x!==i) : ed.itens.concat(i); b.setAttribute("aria-pressed", ed.itens.includes(i)); b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); });
function addItem(){ const v=$("#eItemNovo").value.trim(); if(!v) return; if(!ed.itens.includes(v)) ed.itens.push(v); $("#eItemNovo").value=""; renderItens(); const b=[...$("#itens").children].find(x=>x.dataset.item===v); if(b) b.classList.add("pop"); }
$("#bItem").addEventListener("click", addItem);
$("#eItemNovo").addEventListener("keydown", e => { if(e.key==="Enter"){ e.preventDefault(); addItem(); } });
$("#eConsulta").addEventListener("change", e => { $("#ePreco").disabled = e.target.checked; });
/* Preço: centavos são ignorados ("84.900,00" vira 84.900). Limites evitam números impossíveis. */
const LIM = {preco:50000000, km:3000000};
function mascara(el, maxDig, corta){ el.addEventListener("input", () => {
  let v = el.value, dec = null;
  const i = corta ? v.indexOf(",") : -1;
  if(i >= 0){ dec = v.slice(i+1).replace(/\D/g,"").slice(0,2); v = v.slice(0,i); }
  const d = v.replace(/\D/g,"").replace(/^0+(?=\d)/,"").slice(0,maxDig);
  el.value = d ? milhar(Number(d)) + (dec != null ? "," + dec : "") : "";
}); }
mascara($("#ePreco"), 8, true);
mascara($("#eKm"), 7, false);
["#eAnoF","#eAnoM"].forEach(s => $(s).addEventListener("input", e => { e.target.value = e.target.value.replace(/\D/g,"").slice(0,4); }));

/* Fotos: reduz no próprio celular antes de enviar (até 1280 px, WebP; JPEG se o aparelho não gerar WebP) */
function lerImagem(file){ return new Promise((ok,falha)=>{ const u=URL.createObjectURL(file), img=new Image(); img.onload=()=>{ ok(img); setTimeout(()=>URL.revokeObjectURL(u),0); }; img.onerror=()=>{ URL.revokeObjectURL(u); falha(new Error("Não foi possível abrir esta imagem.")); }; img.src=u; }); }
async function reduzir(file){
  const img = await lerImagem(file), max = 1280;
  const s = Math.min(1, max/Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth*s); c.height = Math.round(img.naturalHeight*s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const gera = (tipo, q) => new Promise(ok=>c.toBlob(ok, tipo, q));
  let b = await gera("image/webp", 0.78);
  if(!b || b.type!=="image/webp") b = await gera("image/jpeg", 0.82);
  if(!b) throw new Error("Falha ao preparar a foto.");
  return b;
}
$("#fotos").addEventListener("click", e => {
  if(e.target.closest("#bAddFoto")){ $("#fFotos").click(); return; }
  const mv=e.target.closest("[data-mv]");
  if(mv){ const i=+mv.dataset.i, j=i+(+mv.dataset.mv); const a=ed.fotos; [a[i],a[j]]=[a[j],a[i]]; renderFotos([i,j]); return; }
  const rm=e.target.closest("[data-rm]");
  if(rm && !rm.disabled){
    rm.disabled=true; rm.closest(".ft").classList.add("sai");
    setTimeout(()=>{ const f=ed.fotos.splice(+rm.dataset.rm,1)[0]; if(f.path && !antiga(f.path)) ed.removidas.push(f.path); if(f.blob) URL.revokeObjectURL(f.url); renderFotos(); }, calmo?0:200);
  }
});
$("#fFotos").addEventListener("change", async e => {
  const files=[...e.target.files]; e.target.value="";
  if(!files.length) return;
  let k=0;
  for(const file of files){
    k++; progresso(files.length===1 ? "Preparando a foto…" : `Preparando foto ${k} de ${files.length}…`);
    try{ const blob=await reduzir(file); ed.fotos.push({blob, url:URL.createObjectURL(blob), novo:true}); }
    catch(err){ $("#edErro").textContent = err.message; $("#edErro").hidden=false; }
  }
  progresso(null); renderFotos();
});
function progresso(t){ $("#prog").hidden = !t; if(t) $("#progTxt").textContent=t; }

/* ===== Colar anúncio do WhatsApp ===== */
const SIGLAS = {VW:"Volkswagen",VOLKSWAGEN:"Volkswagen",GM:"Chevrolet",CHEVROLET:"Chevrolet",CHEV:"Chevrolet",FORD:"Ford",FIAT:"Fiat",CITROEN:"Citroën","CITROËN":"Citroën",PEUGEOT:"Peugeot",RENAULT:"Renault",TOYOTA:"Toyota",HONDA:"Honda",HYUNDAI:"Hyundai",NISSAN:"Nissan",JEEP:"Jeep",MITSUBISHI:"Mitsubishi",KIA:"Kia",BMW:"BMW",AUDI:"Audi",BYD:"BYD"};
const MODELOS = [ // [como vem no anúncio, nome certo, marca, categoria]
  ["NEW FIESTA","New Fiesta","Ford","Hatch"],["FIESTA","Fiesta","Ford","Hatch"],["FUSION","Fusion","Ford","Sedã"],["KA","Ka","Ford","Hatch"],["ECOSPORT","EcoSport","Ford","SUV"],["FOCUS","Focus","Ford","Hatch"],["RANGER","Ranger","Ford","Picape"],
  ["CELTA","Celta","Chevrolet","Hatch"],["ONIX","Onix","Chevrolet","Hatch"],["PRISMA","Prisma","Chevrolet","Sedã"],["CRUZE","Cruze","Chevrolet","Sedã"],["SPIN","Spin","Chevrolet","Minivan"],["VECTRA","Vectra","Chevrolet","Sedã"],["CORSA","Corsa","Chevrolet","Hatch"],["S10","S10","Chevrolet","Picape"],["TRACKER","Tracker","Chevrolet","SUV"],["COBALT","Cobalt","Chevrolet","Sedã"],["AGILE","Agile","Chevrolet","Hatch"],["MONTANA","Montana","Chevrolet","Picape"],["ASTRA","Astra","Chevrolet","Hatch"],
  ["GOLF VARIANT","Golf Variant","Volkswagen","Perua"],["SPACEFOX","SpaceFox","Volkswagen","Perua"],["GOLF","Golf","Volkswagen","Hatch"],["GOL","Gol","Volkswagen","Hatch"],["FOX","Fox","Volkswagen","Hatch"],["POLO","Polo","Volkswagen","Hatch"],["JETTA","Jetta","Volkswagen","Sedã"],["VOYAGE","Voyage","Volkswagen","Sedã"],["SAVEIRO","Saveiro","Volkswagen","Picape"],["VIRTUS","Virtus","Volkswagen","Sedã"],["T-CROSS","T-Cross","Volkswagen","SUV"],["NIVUS","Nivus","Volkswagen","SUV"],["AMAROK","Amarok","Volkswagen","Picape"],["UP","Up!","Volkswagen","Hatch"],
  ["GRAND SIENA","Grand Siena","Fiat","Sedã"],["SIENA","Siena","Fiat","Sedã"],["PALIO","Palio","Fiat","Hatch"],["UNO","Uno","Fiat","Hatch"],["ARGO","Argo","Fiat","Hatch"],["MOBI","Mobi","Fiat","Hatch"],["STRADA","Strada","Fiat","Picape"],["TORO","Toro","Fiat","Picape"],["CRONOS","Cronos","Fiat","Sedã"],["PUNTO","Punto","Fiat","Hatch"],["IDEA","Idea","Fiat","Minivan"],["PULSE","Pulse","Fiat","SUV"],["500","500","Fiat","Hatch"],
  ["SANDERO","Sandero","Renault","Hatch"],["LOGAN","Logan","Renault","Sedã"],["KWID","Kwid","Renault","Hatch"],["DUSTER","Duster","Renault","SUV"],["CAPTUR","Captur","Renault","SUV"],
  ["COROLLA CROSS","Corolla Cross","Toyota","SUV"],["COROLLA","Corolla","Toyota","Sedã"],["ETIOS","Etios","Toyota","Hatch"],["HILUX","Hilux","Toyota","Picape"],["YARIS","Yaris","Toyota","Hatch"],
  ["CIVIC","Civic","Honda","Sedã"],["FIT","Fit","Honda","Hatch"],["CITY","City","Honda","Sedã"],["HR-V","HR-V","Honda","SUV"],["HRV","HR-V","Honda","SUV"],
  ["HB20S","HB20S","Hyundai","Sedã"],["HB20","HB20","Hyundai","Hatch"],["CRETA","Creta","Hyundai","SUV"],["TUCSON","Tucson","Hyundai","SUV"],
  ["2008","2008","Peugeot","SUV"],["208","208","Peugeot","Hatch"],["207","207","Peugeot","Hatch"],
  ["C3","C3","Citroën","Hatch"],["C4","C4","Citroën","Hatch"],
  ["SENTRA","Sentra","Nissan","Sedã"],["MARCH","March","Nissan","Hatch"],["VERSA","Versa","Nissan","Sedã"],["KICKS","Kicks","Nissan","SUV"],
  ["RENEGADE","Renegade","Jeep","SUV"],["COMPASS","Compass","Jeep","SUV"]
];
const reEsc = s => s.replace(/[-.!]/g,"\\$&");
const bonito = s => s.split(/\s+/).filter(Boolean).map(w => /^[\d.,]+$/.test(w) || (w.length<=3 && w===w.toUpperCase() && /[A-Z]/.test(w) && !/^(DE|DO|DA|COM)$/.test(w)) ? w : w[0]+w.slice(1).toLowerCase()).join(" ");
const frase = s => { s=s.trim().replace(/\s+/g," "); const l=s.toLowerCase(); return l.charAt(0).toUpperCase()+l.slice(1); };
const limpa = s => s.replace(/^[^\p{L}\p{N}]+/u,"").trim();
function lerAnuncio(texto){
  const linhas = texto.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(!linhas.length) return null;
  const r = {itens:[]}; let motor=null;
  let resto = limpa(linhas[0]).toUpperCase();
  const barra = resto.match(/^([A-ZÀ-Ü]+)\s*\/\s*(.*)$/);
  if(barra && SIGLAS[barra[1]]){ r.marca=SIGLAS[barra[1]]; resto=barra[2]; }
  else { const w=resto.split(/\s+/)[0]; if(SIGLAS[w]){ r.marca=SIGLAS[w]; resto=resto.slice(w.length).trim(); } }
  resto = resto.replace(/\//g," ").replace(/\s+/g," ").trim();
  const mod = MODELOS.find(([k]) => new RegExp("(^|\\s)"+reEsc(k)+"(\\s|$)").test(resto));
  if(mod){ r.modelo=mod[1]; r.marca=r.marca||mod[2]; r.categoria=mod[3]; resto=resto.replace(new RegExp("(^|\\s)"+reEsc(mod[0])+"(\\s|$)")," ").trim(); }
  else if(resto){ const [m,...v]=resto.split(" "); r.modelo=bonito(m); resto=v.join(" "); }
  if(/\bHATCH\b/.test(resto)){ r.categoria="Hatch"; resto=resto.replace(/\bHATCH\b/,"").replace(/\s+/g," ").trim(); }
  if(/\bSEDAN\b|\bSEDÃ\b/.test(resto)){ r.categoria="Sedã"; resto=resto.replace(/\bSEDAN\b|\bSEDÃ\b/,"").replace(/\s+/g," ").trim(); }
  resto = resto.replace(/\bHL\b/,"HIGHLINE").replace(/\bTENDENCE\b/,"TENDANCE");
  for(const bruta of linhas.slice(1)){
    const l=limpa(bruta), L=l.toUpperCase(); let m;
    if(!l) continue;
    if((m=L.match(/^ANO\s*:?\s*(\d{4})(?:\s*\/\s*(\d{4}))?/))){ r.anoF=m[1]; r.anoM=m[2]||m[1]; continue; }
    if((m=L.match(/^(?:KM|QUILOMETRAGEM)\s*:?\s*([\d.\s]+)/))){ r.km=m[1].replace(/\D/g,""); continue; }
    if((m=L.match(/^MOTOR\s*:?\s*(\d[.,]\d)?\s*(?:TURBO|TSI)?\s*(FLEX|GASOL\w*|DIESEL|ETANOL|ÁLCOOL|ALCOOL)?/))){
      motor = m[1] ? m[1].replace(",",".") : null;
      if(m[2]) r.comb = /GASOL/.test(m[2]) ? "Gasolina" : /DIESEL/.test(m[2]) ? "Diesel" : /FLEX/.test(m[2]) ? "Flex" : "Etanol";
      continue;
    }
    if((m=L.match(/^C[ÂA]MBIO\s*:?\s*(.*)$/))){
      const v=m[1];
      if(/MEC|MANU/.test(v)) r.cambio="Manual";
      else if(/CVT/.test(v)) r.cambio="Automático CVT";
      else if(/AUT/.test(v)){ const x=v.match(/(\d+)\s*MARCHAS/); r.cambio="Automático"+(/POWERSHIFT/.test(v)?" (Powershift)":x?` (${x[1]} marchas)`:""); }
      else r.cambio=frase(v);
      continue;
    }
    if((m=L.match(/^PORTAS?\s*:?\s*(\d)/))){ r.portas=m[1]; continue; }
    if((m=L.match(/^COR\s*:?\s*(.+)$/))){ r.cor=frase(m[1]); continue; }
    if((m=L.match(/^COMBUST[ÍI]VEL\s*:?\s*(.+)$/))){ r.comb=bonito(m[1]); continue; }
    if(/R\$|^VALOR|^PRE[ÇC]O/.test(L)){
      if(/FIPE/.test(L)) continue;
      const v=L.match(/(\d{1,3}(?:\.\d{3})+|\d{4,})(?:,\d{2})?/);
      if(v){ r.preco=v[1].replace(/\D/g,""); if(/REPASSE/.test(L)) r.itens.unshift("Valor de repasse"); continue; }
    }
    if(/LEIL[ÃA]O|SINISTRO/.test(L)){ if(/N[ÃA]O/.test(L)) r.itens.unshift("Sem leilão/sinistro"); continue; }
    r.itens.push(frase(l));
  }
  r.versao = bonito([resto, motor && !resto.includes(motor) ? motor : null, r.comb==="Flex" && !/FLEX/.test(resto) ? "FLEX" : null].filter(Boolean).join(" "));
  if(/aut/i.test(r.cambio||"") && !/aut/i.test(r.versao)) r.versao += " Automático";
  r.versao = r.versao.trim();
  r.itens = [...new Set(r.itens)];
  return r;
}
function preenche(sel, valor){
  if(valor==null || valor==="") return false;
  const el=$(sel); el.value=valor; el.dispatchEvent(new Event("input"));
  const alvo = el.closest(".money") || el;
  alvo.classList.remove("preenchido"); void alvo.offsetWidth; alvo.classList.add("preenchido");
  return true;
}
$("#bColar").addEventListener("click", () => {
  const r = lerAnuncio($("#eColar").value), err=$("#edErro");
  if(!r || !r.modelo){ tremer($("#cardColar")); toast("Não consegui ler essa mensagem. Preencha à mão.", false); return; }
  err.hidden=true;
  let n=0;
  n+=preenche("#eMarca", r.marca); n+=preenche("#eModelo", r.modelo); n+=preenche("#eVersao", r.versao);
  if(r.categoria){ renderCats(r.categoria); preenche("#eCategoria", r.categoria); n++; }
  n+=preenche("#ePreco", r.preco); if(r.preco){ $("#eConsulta").checked=false; $("#ePreco").disabled=false; }
  n+=preenche("#eAnoF", r.anoF); n+=preenche("#eAnoM", r.anoM); n+=preenche("#eKm", r.km);
  n+=preenche("#eCor", r.cor); n+=preenche("#eCambio", r.cambio); n+=preenche("#ePortas", r.portas); n+=preenche("#eComb", r.comb);
  if(r.itens.length){ r.itens.forEach(i=>{ if(!ed.itens.includes(i)) ed.itens.push(i); }); renderItens(); n+=r.itens.length; }
  toast(`Pronto! ${n} informações preenchidas. Confira e coloque as fotos.`);
  const c=$("#cardColar"); c.classList.add("sai");
  setTimeout(()=>{ c.hidden=true; c.classList.remove("sai"); }, calmo?0:250);
});

/* ===== Salvar ===== */
$("#fEd").addEventListener("submit", async e => {
  e.preventDefault();
  const err=$("#edErro"); err.hidden=true;
  const marca=$("#eMarca").value.trim(), modelo=$("#eModelo").value.trim();
  if(!marca || !modelo){ err.textContent="Preencha marca e modelo."; err.hidden=false; tremer(err); (marca?$("#eModelo"):$("#eMarca")).focus(); return; }
  const preco = $("#eConsulta").checked ? null : num($("#ePreco").value.split(",")[0]);
  const km = num($("#eKm").value);
  if(preco!=null && preco>LIM.preco){ err.textContent="Confira o preço: o máximo é R$ 50 milhões."; err.hidden=false; $("#ePreco").focus(); return; }
  if(km!=null && km>LIM.km){ err.textContent="Confira a quilometragem."; err.hidden=false; $("#eKm").focus(); return; }
  let anoF=num($("#eAnoF").value), anoM=num($("#eAnoM").value);
  if(anoF && !anoM) anoM=anoF; if(anoM && !anoF) anoF=anoM;
  const anoOk = a => a==null || (a>=1950 && a<=2100);
  if(!anoOk(anoF) || !anoOk(anoM)){ err.textContent="Confira o ano (4 dígitos, ex.: 2016)."; err.hidden=false; return; }
  if(!ed.fotos.length && !confirm("Salvar sem nenhuma foto? No site aparece \"Fotos em breve\".")) return;
  const id = ed.id || uuid();
  $("#edSalvar").disabled = true; $("#edSalvar").innerHTML='<span class="spin sm"></span>Salvando';
  const pronto = () => { $("#edSalvar").disabled=false; $("#edSalvar").textContent="Salvar"; };
  try{
    const paths=[], novas=ed.fotos.filter(f=>f.blob).length; let k=0;
    for(const f of ed.fotos){
      if(f.path){ paths.push(f.path); continue; }
      k++; progresso(`Enviando foto ${k} de ${novas}…`);
      const ext = f.blob.type==="image/webp" ? "webp" : "jpg";
      const path = `${loja.id}/${id}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
      const {error:ue} = await sb.storage.from(BUCKET).upload(path, f.blob, {contentType:f.blob.type, cacheControl:"31536000", upsert:false});
      if(ue) throw ue;
      f.path = path; paths.push(path);
    }
    progresso("Salvando…");
    const row = { id, loja_id: loja.id, tipo: "carro", marca, modelo, versao: $("#eVersao").value.trim() || null,
      categoria: $("#eCategoria").value || null, ano_fabricacao: anoF, ano_modelo: anoM, km,
      cambio: $("#eCambio").value.trim() || null, portas: num($("#ePortas").value),
      combustivel: $("#eComb").value || null, cilindrada: null,
      cor: $("#eCor").value.trim() || null, preco, opcionais: ed.itens, fotos: paths,
      status: $("#eStatus").value, destaque: $("#eDestaque").checked };
    const {data, error} = await sb.from("veiculos").upsert(row).select().single();
    if(error) throw error;
    if(ed.removidas.length) await sb.storage.from(BUCKET).remove(ed.removidas);
    const i = veiculos.findIndex(v=>v.id===id);
    if(i>=0) veiculos[i]=data; else veiculos.unshift(data);
    const novo = ed.novo;
    progresso(null); pronto(); await fechar();
    if(!ABAS.find(a=>a[0]===aba)[2](data)) aba = "todos";
    brilhar = id; render();
    const art = document.querySelector('.item[data-id="'+id+'"]'); if(art) art.scrollIntoView({block:"center", behavior: calmo?"auto":"smooth"});
    if(novo){ festa(); toast(`${marca} ${modelo} já está no site!`); } else toast("Alterações salvas. O site já foi atualizado.");
  }catch(x){
    progresso(null); pronto();
    err.textContent = msgErro(x); err.hidden=false; err.scrollIntoView({block:"center"});
  }
});

/* ===== Excluir ===== */
$("#edExcluir").addEventListener("click", async () => {
  if(!confirm("Excluir este carro e as fotos dele? Isso não pode ser desfeito. Se ele foi vendido, prefira \"Marcar vendido\".")) return;
  progresso("Excluindo…");
  const v = veiculos.find(x=>x.id===ed.id);
  const {error} = await sb.from("veiculos").delete().eq("id", ed.id);
  if(error){ progresso(null); $("#edErro").textContent=msgErro(error); $("#edErro").hidden=false; return; }
  const fotos = (v && v.fotos || []).concat(ed.removidas).filter(p=>!antiga(p));
  if(fotos.length) await sb.storage.from(BUCKET).remove(fotos);
  veiculos = veiculos.filter(x=>x.id!==ed.id);
  progresso(null); await fechar();
  const art=document.querySelector('.item[data-id="'+ed.id+'"]'); if(art){ art.classList.add("sai"); await espera(320); }
  render(); toast("Carro excluído.");
});

$("#dlMarcas").innerHTML = MARCAS.map(m=>`<option value="${m}">`).join("");

/* Início */
sb.auth.getSession().then(({data}) => { if(data && data.session) entrar(); else mostrar("login"); }).catch(() => mostrar("login"));
sb.auth.onAuthStateChange(ev => { if(ev==="SIGNED_OUT") mostrar("login"); });
})();
