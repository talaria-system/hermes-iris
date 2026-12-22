import { test } from "node:test";
import assert from "node:assert/strict";
import { lerConfig } from "../src/config.ts";
import { gerarFeed } from "../src/feed.ts";
import type { Publicado } from "../src/paginas.ts";

const config = { ...lerConfig(), publico: true };
const pub = (o: Partial<Publicado> = {}): Publicado => ({
  data: "2026-01-15", titulo: "Título", resumo: "Resumo", segundos: 1260, bytes: 12_096_000,
  audio: "2026-01-15/audio-a1b2c3d4.mp3", conteudo: "a1b2c3d4e5f6", publicadoEm: "2026-01-15T09:00:00-03:00", ...o,
});
/** Confere o que um parser simples confere: tags balanceadas e nenhum "&" solto. */
function xmlBemFormado(xml: string) {
  assert.ok(xml.startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"));
  assert.ok(!/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")), "& solto");
  const pilha: string[] = [];
  for (const m of xml.replace(/<\?[\s\S]*?\?>/g, "").matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) assert.equal(pilha.pop(), m[2]); else pilha.push(m[2]);
  }
  assert.equal(pilha.length, 0);
}

test("feed: enclosure com URL completa, bytes e tipo audio/mpeg; do mais novo ao mais antigo", () => {
  const xml = gerarFeed([pub({ data: "2026-01-14", titulo: "Antigo", audio: "2026-01-14/audio-11111111.mp3" }), pub({ titulo: "Novo" })], config);
  xmlBemFormado(xml);
  assert.ok(xml.includes('<enclosure url="https://hermes-iris.talariasystems.com.br/2026-01-15/audio-a1b2c3d4.mp3" length="12096000" type="audio/mpeg"/>'));
  assert.ok(xml.indexOf("Novo") < xml.indexOf("Antigo"));
  assert.ok(xml.includes('<guid isPermaLink="false">hermes-iris-2026-01-15</guid>'));
  assert.ok(xml.includes("<pubDate>Thu, 15 Jan 2026 12:00:00 +0000</pubDate>"));
  assert.ok(xml.includes("<itunes:duration>1260</itunes:duration>"));
  assert.ok(xml.includes("<language>pt-BR</language>"));
  assert.ok(xml.includes('<atom:link href="https://hermes-iris.talariasystems.com.br/feed.xml" rel="self" type="application/rss+xml"/>'));
  assert.ok(xml.includes('<itunes:image href="https://hermes-iris.talariasystems.com.br/capa.png"/>'));
  assert.ok(xml.includes("<link>https://hermes-iris.talariasystems.com.br/2026-01-15/</link>"));
});

test("feed: valores externos são escapados", () => {
  const xml = gerarFeed([pub({ titulo: "A & B <script>", resumo: 'Disse "oi" & saiu' })], config);
  xmlBemFormado(xml);
  assert.ok(xml.includes("A &amp; B &lt;script&gt;"));
  assert.ok(!xml.includes("<script>"));
});

test("feed vazio é XML válido", () => {
  const xml = gerarFeed([], config);
  xmlBemFormado(xml);
  assert.ok(!xml.includes("<item>"));
  assert.ok(xml.includes("<channel>") && xml.includes("</rss>"));
});

test("publico false bloqueia o feed nos diretórios; publico true não", () => {
  assert.ok(gerarFeed([], { ...config, publico: false }).includes("<itunes:block>Yes</itunes:block>"));
  assert.ok(!gerarFeed([], config).includes("itunes:block"));
});
