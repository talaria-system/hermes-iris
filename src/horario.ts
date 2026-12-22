// Hora de publicar: o episódio do dia vai ao ar às 5h59 de São Paulo, mesmo que fique pronto antes.
export const HORA_DE_PUBLICAR = { hora: 5, minuto: 59 };
/** Espera mais longa aceita. Acima disso o publicar falha antes de gastar com voz. */
export const ESPERA_MAXIMA_MIN = 90;

export const horaDePublicar = (): string => `${HORA_DE_PUBLICAR.hora}h${String(HORA_DE_PUBLICAR.minuto).padStart(2, "0")}`;

/** Diferença de São Paulo para o UTC naquele instante, como "-03:00". Segue o horário de verão, se ele voltar. */
function fusoDeSaoPaulo(instante: Date): string {
  const nome = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", timeZoneName: "longOffset" })
    .formatToParts(instante).find((p) => p.type === "timeZoneName")?.value ?? "";
  const m = /^GMT([+-]\d{2}:\d{2})?$/.exec(nome);
  if (!m) throw new Error(`fuso de São Paulo inesperado: ${nome}`);
  return m[1] ?? "+00:00";
}

/** Milissegundos até a hora de publicar o episódio da data. Zero se a hora já passou. */
export function esperaAtePublicar(data: string, agora: Date): number {
  const meioDia = new Date(`${data}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(meioDia.getTime())) {
    throw new Error(`a data precisa estar no formato AAAA-MM-DD: ${data}`);
  }
  const { hora, minuto } = HORA_DE_PUBLICAR;
  const alvo = new Date(`${data}T${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}:00${fusoDeSaoPaulo(meioDia)}`);
  const espera = Math.max(0, alvo.getTime() - agora.getTime());
  if (espera > ESPERA_MAXIMA_MIN * 60_000) {
    throw new Error(`faltam ${Math.ceil(espera / 60_000)} min para as ${horaDePublicar()} de ${data} em São Paulo, e o publicar espera no máximo ${ESPERA_MAXIMA_MIN} min.`);
  }
  return espera;
}
