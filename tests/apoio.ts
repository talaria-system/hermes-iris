// Utilitários compartilhados pelos testes. Nenhum teste acessa a rede.
import fs from "node:fs";

const EXEMPLO = fs.readFileSync(new URL("../exemplos/episodio-ficticio.json", import.meta.url), "utf8");
/** Uma cópia nova do episódio fictício, que cada teste pode alterar à vontade. */
export const exemplo = (): any => JSON.parse(EXEMPLO);
