// Monta um episódio do Hermes & Íris: lê o roteiro, gera as vozes no Gemini e encaixa vinhetas e trilhas.
//   node montar.mjs roteiro.md --conferir   confere marcas, falas, duração e custo, sem gastar
//   node montar.mjs roteiro.md              abertura e primeiro destaque
//   node montar.mjs roteiro.md --tudo       episódio inteiro
// Opções: --simular (bipes no lugar das vozes) --sem-vinhetas --vinhetas pasta
//         --ritmo 1.05 (mais rápido) ou 0.95 (mais lento) --ritmo-original (como veio do Gemini)
//         --hermes Charon --iris Sulafat --modelo gemini-3.8-flash-lite-tts
// O áudio sai na pasta "saida", ao lado do roteiro. A chave vem de GEMINI_API_KEY ou de um arquivo .env.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), COM_VALOR = ["roteiro", "vinhetas", "hermes", "iris", "modelo", "ritmo"];
const arg = (nome, padrao) => { const i = args.indexOf("--" + nome); return i >= 0 ? args[i + 1] : padrao; };
const tem = (nome) => args.includes("--" + nome);
const solto = args.find((a, i) => !a.startsWith("--") && !COM_VALOR.includes((args[i - 1] ?? "").slice(2)));
const HZ = 24000, FATOR = Number(arg("ritmo", "1"));
if (!(FATOR >= 0.8 && FATOR <= 1.25)) sair("Use --ritmo com um número entre 0.8 e 1.25. Exemplo: --ritmo 1.05");
// Palavras por minuto, medidas com as vozes reais em 22/12/2026: como o Gemini entrega (base do custo) e depois do ajuste de ritmo.
const RITMO_GEMINI = 168, RITMO = tem("ritmo-original") ? RITMO_GEMINI : 186 * FATOR;
const MODELO = arg("modelo", "gemini-3.8-flash-lite-tts");
const VOZES = { Hermes: arg("hermes", "Charon"), Íris: arg("iris", "Sulafat") };
const API = process.env.GEMINI_API_BASE ?? "https://generativelanguage.googleapis.com";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function sair(msg) { console.error("\n" + msg); process.exit(1); }

const recente = () => fs.readdirSync(AQUI).filter((f) => /^\d{4}-\d\d-\d\d-roteiro\.md$/.test(f)).sort().at(-1);
const indicado = solto ?? arg("roteiro") ?? (recente() && path.join(AQUI, recente()));
if (!indicado) sair("Diga qual é o roteiro: node montar.mjs caminho/do/roteiro.md");
const ROTEIRO = path.resolve(indicado), PASTA_ROTEIRO = path.dirname(ROTEIRO);
if (!fs.existsSync(ROTEIRO)) sair("Não achei o roteiro: " + ROTEIRO);

function chave() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  const lugares = [PASTA_ROTEIRO, path.dirname(PASTA_ROTEIRO), process.cwd(), AQUI, path.dirname(AQUI)];
  for (const env of lugares.map((p) => path.join(p, ".env"))) {
    const linha = fs.existsSync(env) && fs.readFileSync(env, "utf8").match(/^\s*GEMINI_API_KEY\s*=\s*["']?([^"'\s]+)/m);
    if (linha) return linha[1];
  }
  return sair("Falta a chave do Gemini. Crie um arquivo .env ao lado do roteiro ou na raiz do projeto com a linha:\nGEMINI_API_KEY=sua-chave");
}

// ---------- roteiro ----------
// Um bloco é um título "## ..." com itens em ordem: { fala }, { vinheta } ou { trilha }.
function lerRoteiro(arquivo) {
  const blocos = [], erros = []; let n = 0;
  for (const linha of fs.readFileSync(arquivo, "utf8").split(/\r?\n/)) {
    n++;
    if (linha.startsWith("## ")) { const titulo = linha.slice(3).trim(); if (/^Bastidores/.test(titulo)) break; blocos.push({ titulo, itens: [] }); continue; }
    if (!blocos.length) continue;
    const itens = blocos.at(-1).itens;
    const marca = linha.match(/^\[(vinheta|trilha):\s*([\w-]+)\]\s*$/i), fala = linha.match(/^\*\*(Hermes|Íris)(?::\*\*|\*\* \(([^)]*)\):)\s*(.+)$/);
    if (marca) itens.push({ [marca[1].toLowerCase()]: marca[2].toLowerCase() });
    else if (fala) itens.push({ fala: { quem: fala[1], estilo: fala[2], texto: fala[3].trim() } });
    else if (/^(\*\*|\[)/.test(linha)) erros.push(`linha ${n}: não entendi "${linha.slice(0, 60)}"`);
  }
  if (!blocos.some((b) => b.itens.some((i) => i.vinheta || i.trilha))) for (const b of blocos) marcarPeloTitulo(b);
  return { blocos: blocos.filter((b) => b.itens.length), erros };
}
// Roteiros antigos, sem marcas, recebem os sons conforme o título do bloco.
function marcarPeloTitulo(b) {
  if (/^Abertura/.test(b.titulo)) b.itens.unshift({ vinheta: "abertura" }, { trilha: "cama" });
  else if (/^(Destaque|Passagem)/.test(b.titulo)) b.itens.unshift({ vinheta: "destaque" });
  else if (/^Rápida/.test(b.titulo)) b.itens.unshift({ vinheta: "rapida" });
  else if (/^Curiosidade/.test(b.titulo)) b.itens.unshift({ vinheta: "curiosidade" });
  else if (/^Encerramento/.test(b.titulo)) { b.itens.unshift({ trilha: "cama-final" }); b.itens.push({ vinheta: "encerramento" }); }
}
const falasDe = (b) => b.itens.filter((i) => i.fala).map((i) => i.fala);
const palavras = (falas) => falas.map((f) => f.texto.replace(/<[^>]+>|\|[^|]*\|/g, " ")).join(" ").split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
function partes(falas, max = 300) {
  const saida = [[]];
  for (const f of falas) {
    if (saida.at(-1).length && palavras([...saida.at(-1), f]) > max) saida.push([]);
    saida.at(-1).push(f);
  }
  return saida;
}

// ---------- som (amostras mono de 24 kHz, entre -1 e 1) ----------
function lerWav(buf) {
  if (buf.toString("latin1", 0, 4) !== "RIFF") throw new Error("a resposta não é um WAV");
  let p = 12, fmt;
  while (p + 8 <= buf.length) {
    const id = buf.toString("latin1", p, p + 4), tam = buf.readUInt32LE(p + 4), ini = p + 8;
    if (id === "fmt ") fmt = { canais: buf.readUInt16LE(ini + 2), hz: buf.readUInt32LE(ini + 4), bits: buf.readUInt16LE(ini + 14) };
    if (id === "data") {
      if (!fmt || fmt.hz !== HZ || fmt.canais !== 1 || fmt.bits !== 16) throw new Error("formato de áudio inesperado: " + JSON.stringify(fmt));
      const n = Math.floor(Math.min(tam, buf.length - ini) / 2), x = new Float32Array(n);
      for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(ini + 2 * i) / 32768;
      return x;
    }
    p = ini + tam + (tam % 2);
  }
  throw new Error("WAV sem áudio");
}
function gravarWav(arquivo, x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(HZ, 24); b.writeUInt32LE(HZ * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + 2 * i);
  fs.writeFileSync(arquivo, b);
}
// Volume médio só dos trechos com som, para igualar vozes e vinhetas.
function nivelar(x, alvo) {
  const J = 1200, rms = [];
  for (let i = 0; i + J <= x.length; i += J) { let s = 0; for (let k = i; k < i + J; k++) s += x[k] * x[k]; rms.push(Math.sqrt(s / J)); }
  const max = Math.max(...rms, 1e-6), ativos = rms.filter((r) => r > max * 0.1);
  const g = alvo / Math.max(1e-6, Math.sqrt(ativos.reduce((s, r) => s + r * r, 0) / Math.max(1, ativos.length)));
  return x.map((v) => limitar(v * g));
}
// Segura os picos sem estourar.
function limitar(y) { const a = Math.abs(y); return a < 0.48 ? y : Math.sign(y) * (0.48 + 0.18 * Math.tanh((a - 0.48) / 0.18)); }
const PASTA = path.resolve(arg("vinhetas") ?? [path.join(AQUI, "vinhetas"), path.join(AQUI, "..", "assets", "vinhetas")].find((p) => fs.existsSync(p)) ?? "vinhetas");
// As vinhetas já vêm niveladas entre si; mixagem.json diz como encaixá-las.
const vinheta = (nome) => lerWav(fs.readFileSync(path.join(PASTA, nome + ".wav")));
if (!tem("sem-vinhetas") && !fs.existsSync(path.join(PASTA, "mixagem.json"))) sair("Não achei as vinhetas em " + PASTA + ". Use --sem-vinhetas ou --vinhetas pasta.");
const MIX = tem("sem-vinhetas") ? null : JSON.parse(fs.readFileSync(path.join(PASTA, "mixagem.json"), "utf8"));

// ---------- ritmo ----------
// O Gemini deixa pausas longas e iguais entre as falas e muda de velocidade de uma parte para outra.
// Aqui as pausas encolhem e todas as partes vão para o mesmo ritmo, sem mudar o tom da voz.
const SILABAS = 7.25;                                        // sílabas por segundo, fora as pausas
const silabas = (falas) => falas.map((f) => f.texto.replace(/<[^>]+>|\|[^|]*\|/g, " ")).join(" ").toLowerCase().match(/[aeiouáéíóúâêôãõàü]+/g)?.length ?? 1;
function pausas(x) {
  const J = 240, n = Math.floor(x.length / J), db = new Float32Array(n);
  for (let k = 0; k < n; k++) { let e = 0; for (let i = k * J; i < (k + 1) * J; i++) e += x[i] * x[i]; db[k] = 10 * Math.log10(e / J + 1e-12); }
  const limiar = Math.max(-46, [...db].sort((a, b) => a - b)[Math.floor(n * 0.9)] - 32), lista = [];
  for (let k = 0, a = -1; k <= n; k++) { const q = k < n && db[k] < limiar; if (q && a < 0) a = k; if (!q && a >= 0) { if (k - a >= 12) lista.push([a * J, k === n ? x.length : k * J]); a = -1; } }
  return lista;
}
function encurtarPausas(x) {
  const F = 192, pedacos = []; let de = 0;
  for (const [a, b] of pausas(x)) {
    const d = (b - a) / HZ, ponta = a === 0 || b === x.length, nova = ponta ? 0.05 : Math.min(0.55, 0.17 + 0.42 * (d - 0.12));
    if (d - nova < 0.03) continue;
    const meio = Math.round(nova * HZ / 2); pedacos.push([de, a === 0 ? 0 : a + meio]); de = b === x.length ? x.length : b - meio;
  }
  pedacos.push([de, x.length]);
  const uteis = pedacos.filter(([a, b]) => b > a), y = new Float32Array(uteis.reduce((t, [a, b]) => t + b - a, 0)); let p = 0;
  uteis.forEach(([a, b], k) => { for (let i = a; i < b; i++) { const g = Math.min(k ? (i - a) / F : 1, k < uteis.length - 1 ? (b - i) / F : 1, 1); y[p++] = x[i] * g; } });
  return y;
}
function acelerar(x, v) {                                     // WSOLA: muda a duração e preserva o tom
  if (Math.abs(v - 1) < 0.01) return x;
  const N = 720, H = N / 2, B = 240, saida = new Float32Array(Math.ceil(x.length / v) + N), jan = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  let ant = 0, q = 0;
  for (; ; q++) {
    const alvo = Math.round(q * H * v); if (alvo + N + B >= x.length) break;
    let melhor = alvo;
    if (q) {
      const ref = ant + H; let max = -Infinity;
      const nota = (c) => { let s = 0, e = 1e-9; for (let i = 0; i < H; i += 2) { s += x[ref + i] * x[c + i]; e += x[c + i] * x[c + i]; } return s / Math.sqrt(e); };
      for (let c = Math.max(0, alvo - B); c <= alvo + B; c += 4) { const s = nota(c); if (s > max) { max = s; melhor = c; } }
      const centro = melhor; for (let c = Math.max(0, centro - 3); c <= centro + 3; c++) { const s = nota(c); if (s > max) { max = s; melhor = c; } }
    }
    for (let i = 0; i < N; i++) saida[q * H + i] += x[melhor + i] * (q || i >= H ? jan[i] : 1);
    ant = melhor;
  }
  const resto = ant + H, fim = q * H; let n = fim;             // cauda sem alteração
  for (let i = 0; resto + i < x.length && fim + i < saida.length; i++) { saida[fim + i] = (i < H ? saida[fim + i] : 0) + x[resto + i] * (i < H ? 1 - jan[H + i] : 1); n = fim + i + 1; }
  return saida.subarray(0, n);
}
function ajustarRitmo(x, falas) {
  if (tem("ritmo-original") || tem("simular")) return x;
  const mudo = pausas(x).reduce((t, [a, b]) => t + b - a, 0) / HZ, atual = silabas(falas) / Math.max(1, x.length / HZ - mudo);
  return acelerar(encurtarPausas(x), Math.min(1.15, Math.max(0.95, SILABAS / atual)) * FATOR);
}

class Fita {
  x = new Float32Array(HZ * 60); fim = 0;
  colocar(y, em) {
    const i0 = Math.max(0, Math.round(em * HZ));
    while (i0 + y.length > this.x.length) { const n = new Float32Array(this.x.length * 2); n.set(this.x); this.x = n; }
    for (let i = 0; i < y.length; i++) this.x[i0 + i] += y[i];
    this.fim = Math.max(this.fim, (i0 + y.length) / HZ);
  }
}
// Trilha em laço. O volume segue pontos [segundo, ganho], com passagem suave entre eles.
function trilha(nome, pontos) {
  const laco = vinheta(nome), n = Math.round(pontos.at(-1)[0] * HZ), y = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++) {
    const t = i / HZ; while (k < pontos.length - 2 && t >= pontos[k + 1][0]) k++;
    const [t0, g0] = pontos[k], [t1, g1] = pontos[k + 1], a = Math.min(1, Math.max(0, (t - t0) / Math.max(1e-6, t1 - t0)));
    y[i] = laco[i % laco.length] * (g0 + (g1 - g0) * (0.5 - 0.5 * Math.cos(Math.PI * a)));
  }
  return y;
}

// ---------- voz ----------
async function pedirVoz(falas, segredo) {
  const quem = [...new Set(falas.map((f) => f.quem))], nome = (q) => (q === "Íris" ? "Iris" : q);
  const corpo = {
    model: MODELO,
    input: [{ type: "user_input", content: falas.map((f) => ({
      type: "text", text: f.texto,
      annotations: [{ type: "speech_metadata", ...(quem.length > 1 && { speaker: nome(f.quem) }), ...(f.estilo && { style: f.estilo }) }],
    })) }],
    response_format: { type: "audio" },
    generation_config: { speech_config: quem.length > 1
      ? { speakers: quem.map((q) => ({ speaker: nome(q), voice: VOZES[q] })) }
      : [{ voice: VOZES[quem[0]] }] },
  };
  const r = await fetch(API + "/v1beta/interactions", {
    method: "POST", headers: { "x-goog-api-key": segredo, "Content-Type": "application/json" },
    body: JSON.stringify(corpo), signal: AbortSignal.timeout(300_000),
  });
  const texto = await r.text();
  if (!r.ok) {
    let msg = texto; try { msg = JSON.parse(texto).error?.message ?? texto; } catch {}
    throw Object.assign(new Error(`HTTP ${r.status}: ${msg.slice(0, 400)}`), { status: r.status, pausa: Number(r.headers.get("retry-after")) || 0 });
  }
  const audio = JSON.parse(texto).steps?.filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).filter((c) => c.type === "audio").at(-1);
  if (!audio?.data) throw new Error("a resposta veio sem áudio");
  return Buffer.from(audio.data, "base64");
}
function bipes(falas) {
  const tons = falas.map((f) => { const n = Math.round(palavras([f]) / RITMO * 60 * HZ), w = 2 * Math.PI * (f.quem === "Hermes" ? 150 : 230) / HZ;
    return Float32Array.from({ length: n }, (_, i) => 0.2 * Math.sin(w * i) * (0.6 + 0.4 * Math.sin(i / 1900)) * Math.min(1, i / 400, (n - i) / 2400)); });
  const y = new Float32Array(tons.reduce((s, t) => s + t.length, 0)); let p = 0; for (const t of tons) { y.set(t, p); p += t.length; } return y;
}
async function vozDaParte(falas, segredo, pasta) {
  if (tem("simular")) return bipes(falas);
  const id = createHash("sha256").update(JSON.stringify([MODELO, VOZES, falas])).digest("hex").slice(0, 16), arq = path.join(pasta, id + ".wav");
  if (fs.existsSync(arq)) { process.stdout.write(" (já gerada)"); return lerWav(fs.readFileSync(arq)); }
  const previsto = palavras(falas) / RITMO * 60;
  for (let t = 1; ; t++) {
    try {
      const wav = await pedirVoz(falas, segredo), x = lerWav(wav), s = x.length / HZ;
      if (s < previsto * 0.5 || s > previsto * 2) throw new Error(`duração estranha: ${s.toFixed(0)} s para ${previsto.toFixed(0)} s previstos`);
      fs.writeFileSync(arq, wav); return x;
    } catch (e) {
      if ([400, 401, 402, 403, 404].includes(e.status)) sair("O Gemini recusou o pedido. " + e.message);
      if (t >= 4) sair("\nParei depois de 4 tentativas. " + e.message + "\nRode de novo: o que já foi gerado não é cobrado outra vez.");
      const pausa = e.pausa || (e.status === 429 ? 35 : 4 * t);
      process.stdout.write(`\n   tentativa ${t} falhou (${e.message.slice(0, 120)}). Nova tentativa em ${pausa} s...`); await esperar(pausa * 1000);
    }
  }
}

// ---------- conferência ----------
function conferir({ blocos, erros }) {
  const sons = MIX ? fs.readdirSync(PASTA).filter((f) => f.endsWith(".wav")).map((f) => f.slice(0, -4)) : null, avisos = [];
  for (const b of blocos) {
    const falas = falasDe(b), w = palavras(falas);
    if (!falas.length) erros.push(`"${b.titulo}": bloco sem falas`);
    for (const i of b.itens) { const som = i.vinheta ?? i.trilha; if (sons && som && som !== "fim" && !sons.includes(som)) erros.push(`"${b.titulo}": não existe o som "${som}". Use: ${sons.join(", ")}`); }
    if (!b.itens.some((i) => i.vinheta || i.trilha)) avisos.push(`"${b.titulo}": sem vinheta`);
    const faixa = [[/^Abertura/, 100, 190], [/^Destaque/, 350, 850], [/^Rápida/, 120, 250], [/^Curiosidade/, 140, 290], [/^Encerramento/, 35, 90]].find(([r]) => r.test(b.titulo));
    if (faixa && (w < faixa[1] || w > faixa[2])) avisos.push(`"${b.titulo.slice(0, 50)}": ${w} palavras, fora de ${faixa[1]} a ${faixa[2]}`);
    for (const f of falas) for (const m of f.texto.match(/<[^>]+>/g) ?? []) if (!/^<(short pause|long pause|laugh|chuckle|sigh|breath|gasp)>$/.test(m)) avisos.push(`"${b.titulo.slice(0, 50)}": marca de voz fora da lista: ${m}`);
    console.log(`${String(w).padStart(5)} palavras  ${b.titulo.slice(0, 60).padEnd(60)}  ${b.itens.filter((i) => !i.fala).map((i) => i.vinheta ?? "trilha " + i.trilha).join(", ")}`);
  }
  const total = blocos.reduce((s, b) => s + palavras(falasDe(b)), 0), seg = total / RITMO_GEMINI * 60;
  const caro = /flash-tts$/.test(MODELO), preco = (caro ? 9 : 6) * (new Date() >= new Date("2027-01-01") ? 2 : 1);
  console.log(`\nTotal: ${total} palavras, cerca de ${Math.round(total / RITMO)} min de fala. Com créditos, a voz custa cerca de US$ ${(seg * 25 * preco / 1e6).toFixed(2)} (tabela de dez/2026).`);
  for (let k = 1; k < blocos.length; k++) {
    const antes = falasDe(blocos[k - 1]).at(-1)?.quem, depois = falasDe(blocos[k])[0]?.quem;
    if (antes && antes === depois) avisos.push(`"${blocos[k].titulo.slice(0, 50)}": ${depois} fechou o bloco anterior e abre este; troque a voz para marcar a mudança de assunto`);
  }
  if (total < 1000 || total > 3600) avisos.push(`episódio com ${total} palavras, fora de 1.000 a 3.600`);
  for (const a of avisos) console.log("Aviso: " + a);
  for (const e of erros) console.log("ERRO: " + e);
  return erros.length === 0;
}

// ---------- montagem ----------
const lido = lerRoteiro(ROTEIRO);
if (!lido.blocos.length) sair("O roteiro não tem falas no formato esperado.");
if (tem("conferir")) { const ok = conferir(lido); console.log(ok ? "\nRoteiro pronto para montar." : "\nCorrija os erros antes de montar."); process.exit(ok ? 0 : 1); }
if (lido.erros.length) sair(lido.erros.join("\n") + "\nRode com --conferir para ver tudo.");
const blocos = tem("tudo") ? lido.blocos : lido.blocos.slice(0, 2);
const saida = path.join(PASTA_ROTEIRO, "saida"), pasta = path.join(saida, "partes"); fs.mkdirSync(pasta, { recursive: true });
const segredo = tem("simular") ? "" : chave(), total = blocos.reduce((s, b) => s + palavras(falasDe(b)), 0);
console.log(`${blocos.length} blocos, ${total} palavras, cerca de ${Math.round(total / RITMO)} min. Vozes: Hermes = ${VOZES.Hermes}, Íris = ${VOZES.Íris}.`);

const VOZ = 0.13, fita = new Fita(); let agora = 0, ativa = null, ultima = null;
const volume = (nome) => ({ cama: MIX.cama, "cama-final": MIX.camaFinal })[nome] ?? 0.2;
function fecharTrilha() {
  if (!ativa) return;
  const fim = agora - ativa.ini, v = volume(ativa.nome);
  fita.colocar(trilha(ativa.nome, [...ativa.entrada, [Math.max(fim - 0.1, ativa.entrada.at(-1)[0] + 0.01), v], [fim + 0.5, 0]]), ativa.ini);
  ativa = null; agora += 0.3;
}
function tocar(nome) {
  if (ativa && nome === "encerramento") {                    // a trilha cresce e o final entra na cabeça do compasso
    const fim = agora - ativa.ini, v = volume(ativa.nome), virada = Math.ceil((fim + 0.5) / MIX.compasso) * MIX.compasso;
    fita.colocar(trilha(ativa.nome, [...ativa.entrada, [fim, v], [virada - 0.1, 1], [virada, 1]]), ativa.ini);
    agora = ativa.ini + virada; ativa = null;
  } else fecharTrilha();
  const y = vinheta(nome); fita.colocar(y, agora);
  agora += y.length / HZ - (nome === "abertura" ? MIX.sobraAbertura : MIX.sobrepoe[nome] ?? 0);
}
function abrirTrilha(nome) {
  fecharTrilha(); if (nome === "fim") return;
  const v = volume(nome), colada = ultima === "abertura";    // depois da abertura, continua no mesmo compasso
  ativa = { nome, ini: agora + (colada ? 0 : 0.2), entrada: colada ? [[0, 0], [0.7, v]] : [[0, 0], [0.6, 0.8], [1.3, v]] };
  agora = ativa.ini + (colada ? 0.45 : 1.3);
}
async function falar(falas) {
  for (const p of partes(falas)) { const v = nivelar(ajustarRitmo(await vozDaParte(p, segredo, pasta), p), VOZ); fita.colocar(v, agora); agora += v.length / HZ + 0.2; }
  agora -= 0.2;
}
for (const b of blocos) {
  process.stdout.write("- " + b.titulo.slice(0, 70));
  let fila = [];
  const soltar = async () => { if (fila.length) { await falar(fila); fila = []; ultima = "fala"; } };
  for (const i of b.itens) {
    if (i.fala) { fila.push(i.fala); continue; }
    if (!MIX) continue;
    await soltar();
    if (i.vinheta) { tocar(i.vinheta); ultima = i.vinheta; } else { abrirTrilha(i.trilha); ultima = "trilha"; }
  }
  await soltar(); fecharTrilha(); agora += MIX ? 0.9 : 1;
  console.log();
}
const nome = path.join(saida, path.basename(ROTEIRO, ".md").replace(/-?roteiro$/, "") + (tem("tudo") ? "-episodio" : "-trecho") + (tem("simular") ? "-simulado" : ""));
const final = fita.x.subarray(0, Math.ceil(fita.fim * HZ)).map(limitar);
gravarWav(nome + ".wav", final);
const mp3 = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", nome + ".wav", "-b:a", "96k", "-ac", "1", nome + ".mp3"]).status === 0;
if (mp3) fs.rmSync(nome + ".wav");
console.log(`\nPronto: ${nome}${mp3 ? ".mp3" : ".wav"} (${Math.floor(final.length / HZ / 60)} min ${Math.round(final.length / HZ % 60)} s)`);
