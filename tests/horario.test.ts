import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { esperaAtePublicar } from "../src/horario.ts";

const MIN = 60_000;

test("antes das 5h59 de São Paulo, espera até lá", () => {
  // 8h40 UTC = 5h40 em São Paulo
  assert.equal(esperaAtePublicar("2026-12-23", new Date("2026-12-23T08:40:00Z")), 19 * MIN);
  assert.equal(esperaAtePublicar("2026-12-23", new Date("2026-12-23T08:58:30Z")), 30_000);
});

test("a partir das 5h59, ou com episódio de dia anterior, publica na hora", () => {
  assert.equal(esperaAtePublicar("2026-12-23", new Date("2026-12-23T08:59:00Z")), 0);
  assert.equal(esperaAtePublicar("2026-12-23", new Date("2026-12-23T11:00:00Z")), 0);
  assert.equal(esperaAtePublicar("2026-12-22", new Date("2026-12-23T08:40:00Z")), 0);
});

test("espera de mais de 90 minutos falha, antes de gastar com voz", () => {
  // 6h UTC = 3h em São Paulo: faltam 179 min
  assert.throws(() => esperaAtePublicar("2026-12-23", new Date("2026-12-23T06:00:00Z")), /179 min/);
  assert.equal(esperaAtePublicar("2026-12-23", new Date("2026-12-23T07:29:00Z")), 90 * MIN);
  assert.throws(() => esperaAtePublicar("2026-12-24", new Date("2026-12-23T08:40:00Z")), /máximo 90 min/);
});

test("data fora do formato AAAA-MM-DD falha", () => {
  assert.throws(() => esperaAtePublicar("23/12/2026", new Date("2026-12-23T08:40:00Z")), /AAAA-MM-DD/);
  assert.throws(() => esperaAtePublicar("2026-13-45", new Date("2026-12-23T08:40:00Z")), /AAAA-MM-DD/);
});

test("CLI: esperar --conferir só informa, sem esperar", () => {
  const cli = (...a: string[]) => spawnSync(process.execPath, ["src/cli.ts", ...a], { encoding: "utf8" });
  const passado = cli("esperar", "2000-01-01", "--conferir");
  assert.equal(passado.status, 0);
  assert.match(passado.stdout, /publica agora/);
  const futuro = cli("esperar", "2999-01-01", "--conferir");
  assert.equal(futuro.status, 1);
  assert.match(futuro.stderr, /máximo 90 min/);
  assert.equal(cli("esperar").status, 1);
});
