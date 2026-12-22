// Leitura e gravação de WAV: amostras mono de 24 kHz, entre -1 e 1. Porte de lerWav e gravarWav do montador.

export const HZ = 24000;

/** Lê um WAV RIFF de 24 kHz, mono, 16 bits. Recusa qualquer outro formato. */
export function lerWav(buf: Buffer): Float32Array {
  if (buf.toString("latin1", 0, 4) !== "RIFF") throw new Error("a resposta não é um WAV");
  let p = 12, fmt: { canais: number; hz: number; bits: number } | undefined;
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

/** O WAV de 24 kHz, mono, 16 bits, com as amostras limitadas a [-1, 1]. */
export function wavDe(x: Float32Array): Buffer {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(HZ, 24); b.writeUInt32LE(HZ * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + 2 * i);
  return b;
}

/** Duração em segundos. Recusa o que não for WAV de 24 kHz, mono, 16 bits. */
export function duracaoWav(wav: Buffer): number {
  return lerWav(wav).length / HZ;
}
