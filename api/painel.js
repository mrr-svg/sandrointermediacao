// API do painel do estoque (Sandro Intermediação).
// O estoque fica em estoque.json no repositório do GitHub; cada alteração vira um commit
// e a Vercel publica o site sozinha.
// Variáveis de ambiente necessárias na Vercel: PAINEL_SENHA e GITHUB_TOKEN.

const crypto = require("crypto");

const REPO = "mrr-svg/sandrointermediacao";
const BRANCH = "main";
const ARQUIVO = "estoque.json";
const COOKIE = "painel";
const DIAS = 30;
const MAX_FOTO = 250 * 1024; // bytes por foto, já comprimida no celular
const MAX_FOTOS = 15;

// ---------- sessão ----------
function chave() {
  return crypto.createHash("sha256")
    .update("sandro-painel:" + (process.env.PAINEL_SENHA || "") + ":" + (process.env.GITHUB_TOKEN || ""))
    .digest();
}
function assina(exp) {
  return crypto.createHmac("sha256", chave()).update(String(exp)).digest("hex");
}
function iguais(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function lerCookie(req) {
  const m = (req.headers.cookie || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : null;
}
function logado(req) {
  const v = lerCookie(req);
  if (!v) return false;
  const [exp, sig] = v.split(".");
  if (!exp || !sig || Date.now() > +exp) return false;
  return iguais(sig, assina(exp));
}
function cookieSessao(res) {
  const exp = Date.now() + DIAS * 864e5;
  res.setHeader("Set-Cookie",
    `${COOKIE}=${exp}.${assina(exp)}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${DIAS * 86400}`);
}
function limpaCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}

// ---------- GitHub ----------
async function gh(caminho, opcoes = {}) {
  const r = await fetch("https://api.github.com/repos/" + REPO + caminho, {
    ...opcoes,
    headers: {
      Authorization: "Bearer " + process.env.GITHUB_TOKEN,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "sandro-painel",
      ...(opcoes.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const texto = await r.text();
  const dados = texto ? JSON.parse(texto) : {};
  if (!r.ok) {
    const e = new Error("GitHub " + r.status + ": " + (dados.message || texto));
    e.status = r.status;
    throw e;
  }
  return dados;
}

async function lerEstoque() {
  const ref = await gh(`/git/ref/heads/${BRANCH}`);
  const commit = ref.object.sha;
  const arq = await gh(`/contents/${ARQUIVO}?ref=${commit}`);
  const json = JSON.parse(Buffer.from(arq.content, "base64").toString("utf8"));
  return { commit, estoque: json };
}

// arquivos: [{ path, base64 }] para criar/alterar, [{ path, apagar: true }] para remover
async function gravar(commitBase, arquivos, mensagem) {
  const base = await gh(`/git/commits/${commitBase}`);
  const tree = [];
  for (const a of arquivos) {
    if (a.apagar) { tree.push({ path: a.path, mode: "100644", type: "blob", sha: null }); continue; }
    const blob = await gh("/git/blobs", { method: "POST", body: JSON.stringify({ content: a.base64, encoding: "base64" }) });
    tree.push({ path: a.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const novaArvore = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
  const novo = await gh("/git/commits", {
    method: "POST",
    body: JSON.stringify({ message: mensagem, tree: novaArvore.sha, parents: [commitBase] }),
  });
  // sem "force": se alguém publicou no meio do caminho, dá erro 422 e tentamos de novo
  await gh(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: novo.sha, force: false }) });
}

// ---------- validação ----------
const txt = (v, max = 80) => (v == null ? "" : String(v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max));
const ou = (v) => (v === "" ? null : v);
const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const TIPOS = ["Hatch", "Sedã", "Perua", "Minivan", "SUV", "Picape"];
const SHAPE = { "Sedã": "sedan" };
const CORES = { branco: "#f2f3f5", prata: "#b8bec6", preto: "#16181c", cinza: "#6b7078", grafite: "#4a4f57",
  vermelho: "#c8282e", azul: "#1f7fd1", bege: "#cbb994", verde: "#2f6b3a", marrom: "#5a3a22", amarelo: "#e0b528", laranja: "#d9661f", vinho: "#6e1b24", dourado: "#b8954a" };
function corHex(nome, atual) {
  const n = (nome || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const k = Object.keys(CORES).find((c) => n.startsWith(c));
  return k ? CORES[k] : atual || "#b8bec6";
}

function limpaCarro(c, anterior) {
  const carro = {
    id: anterior ? anterior.id : null,
    make: txt(c.make, 40),
    model: txt(c.model, 40),
    ver: txt(c.ver, 80),
    type: TIPOS.includes(c.type) ? c.type : "Hatch",
    colorName: ou(txt(c.colorName, 30)),
    color: "",
    shape: anterior && anterior.type === c.type && anterior.shape ? anterior.shape : SHAPE[c.type] || "hatch",
    year: ou(txt(c.year, 12)),
    km: num(c.km),
    cambio: ou(txt(c.cambio, 40)),
    comb: ou(txt(c.comb, 20)),
    portas: num(c.portas),
    price: num(c.price),
    opts: (Array.isArray(c.opts) ? c.opts : []).map((o) => txt(o, 60)).filter(Boolean).slice(0, 30),
    fotos: [],
  };
  carro.color = anterior && anterior.colorName === carro.colorName ? anterior.color : corHex(carro.colorName, anterior && anterior.color);
  if (!carro.make || !carro.model) throw Object.assign(new Error("Preencha marca e modelo."), { status: 400 });
  return carro;
}

function novoId(carro, existentes) {
  const base = (carro.model + "-" + (carro.year || ""))
    .toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "carro";
  let id = base, i = 2;
  while (existentes.has(id)) id = base + "-" + i++;
  return id;
}

function tipoFoto(buf) {
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  return null;
}

// ---------- ações ----------
async function salvar(body) {
  const { commit, estoque } = await lerEstoque();
  const carros = estoque.carros || [];
  const idx = body.carro && body.carro.id ? carros.findIndex((c) => c.id === body.carro.id) : -1;
  if (body.carro && body.carro.id && idx < 0) throw Object.assign(new Error("Esse carro não está mais no estoque."), { status: 409 });
  const anterior = idx >= 0 ? carros[idx] : null;
  const carro = limpaCarro(body.carro || {}, anterior);
  if (!carro.id) carro.id = novoId(carro, new Set(carros.map((c) => c.id)));

  const arquivos = [];
  const fotos = Array.isArray(body.carro.fotos) ? body.carro.fotos.slice(0, MAX_FOTOS) : [];
  const stamp = Date.now().toString(36);
  fotos.forEach((f, i) => {
    if (typeof f === "string") {
      if (anterior && anterior.fotos.includes(f)) carro.fotos.push(f);
      return;
    }
    if (!f || typeof f.base64 !== "string") return;
    const buf = Buffer.from(f.base64, "base64");
    const ext = tipoFoto(buf);
    if (!ext || buf.length > MAX_FOTO) throw Object.assign(new Error("Uma das fotos não pôde ser lida. Tente escolher de novo."), { status: 400 });
    const path = `fotos/${carro.id}-${stamp}-${i + 1}.${ext}`;
    arquivos.push({ path, base64: f.base64 });
    carro.fotos.push(path);
  });

  // fotos que saíram do carro e não são usadas por outro carro
  if (anterior) {
    const emUso = new Set(carros.filter((c) => c.id !== carro.id).flatMap((c) => c.fotos));
    anterior.fotos.filter((f) => !carro.fotos.includes(f) && !emUso.has(f) && f.startsWith("fotos/"))
      .forEach((f) => arquivos.push({ path: f, apagar: true }));
  }

  if (idx >= 0) carros[idx] = carro; else carros.unshift(carro);
  const novo = { atualizado: new Date().toISOString(), carros };
  arquivos.push({ path: ARQUIVO, base64: Buffer.from(JSON.stringify(novo, null, 1)).toString("base64") });
  const nome = `${carro.make} ${carro.model}${carro.year ? " " + carro.year : ""}`;
  await gravar(commit, arquivos, `Painel: ${idx >= 0 ? "atualiza" : "adiciona"} ${nome}`);
  return { carros, id: carro.id };
}

async function remover(body) {
  const { commit, estoque } = await lerEstoque();
  const carros = estoque.carros || [];
  const idx = carros.findIndex((c) => c.id === body.id);
  if (idx < 0) return { carros };
  const [carro] = carros.splice(idx, 1);
  const emUso = new Set(carros.flatMap((c) => c.fotos));
  const arquivos = carro.fotos.filter((f) => !emUso.has(f) && f.startsWith("fotos/")).map((f) => ({ path: f, apagar: true }));
  arquivos.push({ path: ARQUIVO, base64: Buffer.from(JSON.stringify({ atualizado: new Date().toISOString(), carros }, null, 1)).toString("base64") });
  await gravar(commit, arquivos, `Painel: remove ${carro.make} ${carro.model}${carro.year ? " " + carro.year : ""} (vendido)`);
  return { carros };
}

async function ordenar(body) {
  const { commit, estoque } = await lerEstoque();
  const carros = estoque.carros || [];
  const ids = Array.isArray(body.ids) ? body.ids : [];
  const pos = new Map(ids.map((id, i) => [id, i]));
  carros.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9));
  await gravar(commit, [{ path: ARQUIVO, base64: Buffer.from(JSON.stringify({ atualizado: new Date().toISOString(), carros }, null, 1)).toString("base64") }],
    "Painel: muda a ordem do estoque");
  return { carros };
}

async function comRetentativa(fn) {
  try { return await fn(); }
  catch (e) {
    if (e.status === 422 || e.status === 409 && /GitHub/.test(e.message)) return await fn();
    throw e;
  }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.PAINEL_SENHA || !process.env.GITHUB_TOKEN) {
    return res.status(503).json({ erro: "O painel ainda não foi configurado na Vercel (PAINEL_SENHA e GITHUB_TOKEN)." });
  }
  if (req.method !== "POST") return res.status(405).json({ erro: "Use POST." });
  const body = req.body || {};

  try {
    if (body.acao === "login") {
      if (!iguais(body.senha || "", process.env.PAINEL_SENHA)) {
        await new Promise((r) => setTimeout(r, 1200));
        return res.status(401).json({ erro: "Senha incorreta." });
      }
      cookieSessao(res);
      return res.json({ ok: true });
    }
    if (body.acao === "sair") { limpaCookie(res); return res.json({ ok: true }); }
    if (!logado(req)) return res.status(401).json({ erro: "Sessão expirada. Entre de novo." });

    if (body.acao === "estoque") { const { estoque } = await lerEstoque(); return res.json({ carros: estoque.carros || [] }); }
    if (body.acao === "salvar") return res.json(await comRetentativa(() => salvar(body)));
    if (body.acao === "remover") return res.json(await comRetentativa(() => remover(body)));
    if (body.acao === "ordem") return res.json(await comRetentativa(() => ordenar(body)));
    return res.status(400).json({ erro: "Ação desconhecida." });
  } catch (e) {
    console.error(e);
    const status = e.status && e.status < 500 && !/GitHub/.test(e.message) ? e.status : 502;
    const msg = /GitHub 401|GitHub 403|GitHub 404/.test(e.message)
      ? "O acesso ao GitHub foi recusado. Confira o GITHUB_TOKEN na Vercel."
      : status === 502 ? "Não consegui salvar agora. Tente de novo em alguns segundos." : e.message;
    return res.status(status).json({ erro: msg });
  }
};
