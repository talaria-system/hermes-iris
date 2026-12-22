import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lerConfig, configDe } from "../src/config.ts";

const base = () => JSON.parse(fs.readFileSync(new URL("../config/programa.json", import.meta.url), "utf8"));

test("lê a configuração do programa", () => {
  const c = lerConfig();
  assert.equal(c.nome, "Hermes & Íris");
  assert.equal(c.vozes.hermes, "Charon");
  assert.equal(c.vozes.iris, "Sulafat");
  assert.equal(c.publico, false);
});

test("config: exige https, uma voz por apresentador e endereço sem barra final", () => {
  const http = base(); http.enderecoBase = "http://hermes-iris.talariasystems.com.br";
  assert.throws(() => configDe(http), /enderecoBase/);
  const barra = base(); barra.enderecoBase += "/";
  assert.throws(() => configDe(barra), /enderecoBase/);
  const semVoz = base(); delete semVoz.vozes.iris;
  assert.throws(() => configDe(semVoz), /vozes\.iris/);
  const fonte = base(); fonte.fontes[0].url = "ftp://x";
  assert.throws(() => configDe(fonte), /fontes\.0\.url/);
});
