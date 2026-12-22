// Feed RSS 2.0 com itunes e atom.
import type { Config } from "./config.ts";
import { esc, type Publicado } from "./paginas.ts";

const rfc822 = (iso: string): string => new Date(iso).toUTCString().replace("GMT", "+0000");

export function gerarFeed(lista: Publicado[], config: Config): string {
  const base = config.enderecoBase;
  const ordenada = [...lista].sort((a, b) => b.data.localeCompare(a.data));
  const itens = ordenada.map((p) => `<item>
<title>${esc(p.titulo)}</title>
<link>${esc(`${base}/${p.data}/`)}</link>
<guid isPermaLink="false">${esc(`hermes-iris-${p.data}`)}</guid>
<pubDate>${rfc822(p.publicadoEm)}</pubDate>
<description>${esc(p.resumo)}</description>
<enclosure url="${esc(`${base}/${p.audio}`)}" length="${Math.round(p.bytes)}" type="audio/mpeg"/>
<itunes:duration>${Math.round(p.segundos)}</itunes:duration>
<itunes:explicit>false</itunes:explicit>
</item>`).join("\n");
  const ultima = ordenada.length ? `<lastBuildDate>${rfc822(ordenada[0].publicadoEm)}</lastBuildDate>\n` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(config.nome)}</title>
<link>${esc(base + "/")}</link>
<atom:link href="${esc(base + "/feed.xml")}" rel="self" type="application/rss+xml"/>
<description>${esc(config.descricao)}</description>
<language>pt-BR</language>
${ultima}<image>
<url>${esc(base + "/capa.png")}</url>
<title>${esc(config.nome)}</title>
<link>${esc(base + "/")}</link>
</image>
<itunes:author>${esc(config.autor)}</itunes:author>
<itunes:summary>${esc(config.descricao)}</itunes:summary>
<itunes:image href="${esc(base + "/capa.png")}"/>
<itunes:category text="Technology"/>
<itunes:explicit>false</itunes:explicit>
${config.publico ? "" : "<itunes:block>Yes</itunes:block>\n"}${itens}
</channel>
</rss>
`;
}
