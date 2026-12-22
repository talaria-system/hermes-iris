// Onde os arquivos do site ficam: uma pasta local (ensaio) ou um bucket S3 (produção).
import fs from "node:fs";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export interface Armazenamento {
  /** Devolve null só quando o arquivo não existe; qualquer outro erro é repassado. */
  ler(caminho: string): Promise<Buffer | null>;
  enviar(caminho: string, conteudo: Buffer, tipo: string, cache: string): Promise<void>;
  remover(caminho: string): Promise<void>;
}

export function emPasta(raiz: string): Armazenamento {
  const base = path.resolve(raiz);
  const destino = (caminho: string): string => {
    const arquivo = path.resolve(base, caminho);
    if (arquivo !== base && !arquivo.startsWith(base + path.sep)) throw new Error(`caminho fora da pasta: ${caminho}`);
    return arquivo;
  };
  return {
    async ler(caminho) {
      try { return await fs.promises.readFile(destino(caminho)); } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw e;
      }
    },
    async enviar(caminho, conteudo) {
      const arquivo = destino(caminho);
      await fs.promises.mkdir(path.dirname(arquivo), { recursive: true });
      await fs.promises.writeFile(arquivo, conteudo);
    },
    async remover(caminho) {
      await fs.promises.rm(destino(caminho), { force: true });
    },
  };
}

export function emS3(bucket: string, cliente: S3Client = new S3Client({ region: process.env.AWS_REGION || "us-east-1" })): Armazenamento {
  return {
    async ler(caminho) {
      try {
        const r = await cliente.send(new GetObjectCommand({ Bucket: bucket, Key: caminho }));
        return Buffer.from(await r.Body!.transformToByteArray());
      } catch (e) {
        const erro = e as { name?: string; $metadata?: { httpStatusCode?: number } };
        if (erro.name === "NoSuchKey" || erro.$metadata?.httpStatusCode === 404) return null;
        throw e;
      }
    },
    async enviar(caminho, conteudo, tipo, cache) {
      await cliente.send(new PutObjectCommand({ Bucket: bucket, Key: caminho, Body: conteudo, ContentType: tipo, CacheControl: cache }));
    },
    async remover(caminho) {
      await cliente.send(new DeleteObjectCommand({ Bucket: bucket, Key: caminho }));
    },
  };
}
