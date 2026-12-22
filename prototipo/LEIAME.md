# Ouvir o episódio de teste

Protótipo descartável. Transforma um roteiro em áudio com as vozes do Gemini e as vinhetas, para decidir voz, ritmo e texto antes de construir o projeto. Requer Node 22 ou mais novo e não instala nada.

## Preparar

1. Em [Google AI Studio](https://aistudio.google.com/api-keys), crie uma chave de API.
2. Nesta pasta ou na raiz do projeto, crie um arquivo chamado `.env` com uma linha: `GEMINI_API_KEY=sua-chave`. Ele já é ignorado pelo Git. Não cole a chave em chats.

## Ouvir

No terminal do VS Code, dentro da pasta `prototipo`:

```
node ouvir.mjs            abertura e destaque 1, cerca de 5 minutos
node ouvir.mjs --tudo     episódio inteiro, cerca de 15 minutos
node ouvir.mjs --conferir confere o roteiro, a duração e o custo, sem gastar
```

O áudio sai em `saida/`, em MP3 se houver `ffmpeg` no computador, ou em WAV.

O programa encurta as pausas longas e iguala a velocidade das partes, sem mudar o tom. Para ajustar: `--ritmo 1.05` (mais rápido), `--ritmo 0.95` (mais lento) ou `--ritmo-original` (como veio do Gemini). Isso não gera a voz de novo.

Para trocar as vozes: `node ouvir.mjs --hermes Iapetus --iris Aoede`. Outras opções: Hermes com Charon, Iapetus, Sadaltager ou Algieba; Íris com Sulafat, Aoede, Leda ou Laomedeia.

As vinhetas são cortes da música `musica/Primary_Evidence.mp3`, gerada no Gemini. `vinhetas/gerar.py` refaz os cortes, e `vinhetas/mixagem.json` guarda volumes e encaixes. Para ouvir só as vozes, use `--sem-vinhetas`. Mexer nas vinhetas não gera a voz de novo.

Quem decide o som é o roteiro: `[vinheta: destaque]` toca uma vinheta naquele ponto, `[trilha: cama]` liga uma trilha sob as vozes e `[trilha: fim]` desliga.

Para comparar com o modelo mais caro: `--modelo gemini-3.8-flash-tts`.

## Custo

Sem créditos, o programa usa o nível gratuito, que tem limite de uso. Com créditos, o trecho sai por cerca de US$ 0,05 e o episódio inteiro por US$ 0,15 até 31/12/2026; em 2027, o dobro. O que já foi gerado fica guardado e não é cobrado de novo, a menos que mude o texto, a voz ou o modelo.

## O que observar

- Os dois soam brasileiros e naturais? Dá para distinguir um do outro?
- Alguma palavra sai errada? Anote para a lista de pronúncia.
- As vinhetas ajudam ou interrompem? A trilha da abertura atrapalha a voz?
- Em que minuto a atenção caiu?
