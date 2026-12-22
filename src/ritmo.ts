// Ritmo da fala: porte de pausas, encurtarPausas, acelerar e ajustarRitmo do montador da skill, sem mudar números.
// O Gemini deixa pausas longas e iguais entre as falas e muda de velocidade de uma parte para outra.
// Aqui as pausas encolhem e todas as partes vão para o mesmo ritmo, sem mudar o tom da voz.
import { limparFala, type Fala } from "./episodio.ts";
import { HZ } from "./wav.ts";

const SILABAS = 7.25; // sílabas por segundo, fora as pausas
// limparFala tira as marcas <...> e |...| como o montador; juntar espaços não muda a contagem de vogais.
const silabas = (falas: Fala[]) => falas.map((f) => limparFala(f.texto)).join(" ").toLowerCase().match(/[aeiouáéíóúâêôãõàü]+/g)?.length ?? 1;

/** Silêncios de pelo menos 0,12 s, como [início, fim) em amostras. */
function pausas(x: Float32Array): [number, number][] {
  const J = 240, n = Math.floor(x.length / J), db = new Float32Array(n);
  for (let k = 0; k < n; k++) { let e = 0; for (let i = k * J; i < (k + 1) * J; i++) e += x[i] * x[i]; db[k] = 10 * Math.log10(e / J + 1e-12); }
  const limiar = Math.max(-46, [...db].sort((a, b) => a - b)[Math.floor(n * 0.9)] - 32), lista: [number, number][] = [];
  for (let k = 0, a = -1; k <= n; k++) { const q = k < n && db[k] < limiar; if (q && a < 0) a = k; if (!q && a >= 0) { if (k - a >= 12) lista.push([a * J, k === n ? x.length : k * J]); a = -1; } }
  return lista;
}

function encurtarPausas(x: Float32Array): Float32Array {
  const F = 192, pedacos: [number, number][] = []; let de = 0;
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

/** WSOLA: muda a duração e preserva o tom. v > 1 acelera. */
function acelerar(x: Float32Array, v: number): Float32Array {
  if (Math.abs(v - 1) < 0.01) return x;
  const N = 720, H = N / 2, B = 240, saida = new Float32Array(Math.ceil(x.length / v) + N), jan = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  let ant = 0, q = 0;
  for (; ; q++) {
    const alvo = Math.round(q * H * v); if (alvo + N + B >= x.length) break;
    let melhor = alvo;
    if (q) {
      const ref = ant + H; let max = -Infinity;
      const nota = (c: number) => { let s = 0, e = 1e-9; for (let i = 0; i < H; i += 2) { s += x[ref + i] * x[c + i]; e += x[c + i] * x[c + i]; } return s / Math.sqrt(e); };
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

/** Encurta as pausas e leva a parte a 7,25 sílabas por segundo, acelerando entre 0,95 e 1,15 vez (fator 1 do montador). */
export function ajustarRitmo(x: Float32Array, falas: Fala[]): Float32Array {
  const mudo = pausas(x).reduce((t, [a, b]) => t + b - a, 0) / HZ, atual = silabas(falas) / Math.max(1, x.length / HZ - mudo);
  return acelerar(encurtarPausas(x), Math.min(1.15, Math.max(0.95, SILABAS / atual)));
}
