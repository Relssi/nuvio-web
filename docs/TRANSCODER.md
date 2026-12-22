# Conversor de áudio (som em qualquer aparelho)

## B336 — áudio no Render, imagem diretamente da fonte

O player começa a abrir a URL original imediatamente. Em paralelo, chama `/__nuvio_media/start` no Render. Se a fonte estiver vinculada ao IP do dispositivo, a consulta do addon é repetida pelo servidor e o mesmo arquivo é identificado pelo hash/índice ou pelo nome exato do arquivo. A URL da imagem original continua sendo usada pelo player.

O servidor usa um pedido HTTP Range de um byte para verificar se o arquivo aceita sondagem parcial. O `ffprobe` recebe um limite de análise de 4 MiB, 3 segundos de mídia e 10 segundos de tempo de execução. Métodos, headers e resultados ficam em `transcoder/server.mjs` e `transcoder/audioProbe.mjs`. O cache em memória usa o hash do torrent e a identidade do arquivo, com validade de 24 horas. Sondagens simultâneas compartilham a mesma promessa. Sem identificação do arquivo, usa-se a URL e os headers.

A resposta contém todas as trilhas de áudio, seus índices absolutos e relativos, codecs, canais, perfil AAC e idioma etiquetado. Uma etiqueta `pt-BR`/`pob` tem prioridade, seguida do português genérico. Etiquetas ausentes, contraditórias ou sondagens incompletas aparecem como idioma não confirmado. Uma etiqueta pode estar errada e o `ffprobe` não identifica o idioma da fala. Por isso a propriedade `languageVerified` permanece falsa. O player permite selecionar manualmente as faixas encontradas. Uma verificação semântica futura exigiria reconhecimento de fala de amostras.

Quando a faixa escolhida já está disponível em AAC-LC estéreo no player, nenhuma sessão de conversão é iniciada. Se for Dolby ou outra faixa que o aparelho não consegue selecionar diretamente, o Render extrai só essa trilha e entrega HLS de áudio AAC, com fragmentos de aproximadamente dois segundos. A sincronização usa a posição, pausa e velocidade do vídeo original. O player conserva o som disponível enquanto a preparação ocorre. A imagem não aguarda a sondagem.

Em arquivos intercalados, o FFmpeg ainda precisa ler os dados da fonte para extrair a trilha. A saída do streaming de áudio é de 192 kb/s (cerca de 86 MB por hora, mais overhead de HLS). A opção de downloads compatíveis usa MP4 fragmentado, vídeo em stream copy e áudio AAC, preservando as faixas. Esse download recebe a imagem pelo servidor porque o arquivo final precisa conter ambos; a conversão sequencial não permite retomar um arquivo parcial por intervalo.

### Medições locais e implantação

Com um vídeo sintético de 12 segundos 720p contendo E-AC-3 5.1, a sondagem HTTP local levou 134 ms, a primeira mídia HLS de áudio ficou disponível em 415 ms e a conversão de toda a faixa levou 446 ms. Os hashes dos pacotes H.264 do arquivo exportado em MP4 foram idênticos aos da fonte. O teste `node --test transcoder/audioIntegration.test.mjs` valida o fluxo real FFmpeg/ffprobe e imprime as medições. A latência, CPU e tráfego com fontes reais e a instância Render ainda precisam ser medidos.

Em produção o Render habilita esse fluxo com `NUVIO_SERVER_MEDIA=1` e usa FFmpeg e ffprobe disponíveis no runtime nativo. Em teste local, a mesma variável habilita o fluxo no servidor web. `NUVIO_SERVER_MEDIA=0` desliga a integração. O endpoint usa a autenticação existente do site e as sessões saem automaticamente após inatividade.

## Projeto anterior de conversão de vídeo completo

## Por que existe

Quase todo filme do TorBox vem com áudio Dolby (AC-3/E-AC-3), DTS ou TrueHD.
Chrome, Brave e Firefox mostram a imagem e jogam esse áudio fora (fica mudo);
o iPhone nem abre arquivos MKV. O Edge no Windows e os apps de TV tocam.

O conversor (`transcoder/server.mjs`) recebe o link direto do filme, **mantém
a imagem como está** e converte **só o áudio** para AAC estéreo, entregando o
filme em pedaços de 6 segundos (HLS). Isso toca em qualquer navegador,
celular e TV.

- Pular para outro ponto do filme reinicia a conversão naquele ponto.
- Só aceita links assinados pelo site (segredo `TRANSCODER_SECRET`), então
  estranhos não conseguem usar o servidor.
- Para não lotar o disco, a conversão fica no máximo ~2 minutos à frente de
  quem assiste e apaga os pedaços já vistos.
- No máximo 4 filmes ao mesmo tempo (`TRANSCODER_MAX_SESSIONS`).
- Legendas embutidas no MKV não passam pelo conversor; as legendas dos
  addons continuam funcionando.

Roda num servidor grátis da Oracle Cloud (o Render grátis é fraco demais e tem
pouco tráfego por mês).

## Testado

Localmente com ffmpeg 9: filme de teste de 40 min com áudio E-AC-3 5.1 em MKV
tocando com som no Chrome (hls.js), pulando para 25 e 35 min; link
falsificado recusado (403). Ainda não testado na Oracle nem com filme real.

## Passo 1 — criar a conta na Oracle (você faz)

1. Abra **cloud.oracle.com** e clique em **Start for free** / "Comece
   gratuitamente".
2. Preencha nome, e-mail e país (Brasil).
3. **Home Region:** escolha **Brazil East (São Paulo)**. Não dá para trocar
   depois.
4. Confirme o e-mail e crie a senha da conta.
5. Cadastre o cartão. É só verificação: a Oracle pode reservar um valor
   pequeno e devolve. Os recursos "Always Free" não cobram.
6. Espere o e-mail dizendo que a conta está pronta (pode levar de minutos a
   algumas horas).

Não mande a senha nem dados do cartão no chat. Quando a conta estiver pronta,
avise e seguimos para o passo 2.

## Passo 2 — criar o servidor (faremos juntos)

Máquina **VM.Standard.A1.Flex** (ARM, Always Free), Ubuntu 22.04,
2 OCPU / 12 GB, porta 8090 liberada. Eu gero a chave SSH no seu computador e
passo os cliques um por um.

## Passo 3 — instalar o conversor (eu faço pelo SSH)

```
sudo apt-get update && sudo apt-get install -y docker.io git
git clone <repositório> && cd nuvio-web
sudo docker build -t nuvio-transcoder transcoder
sudo docker run -d --restart unless-stopped --name nuvio-transcoder \
  -p 8090:8090 -e TRANSCODER_SECRET=<segredo> nuvio-transcoder
```

Depois um endereço HTTPS na frente (os navegadores exigem HTTPS numa página
HTTPS) e, no Render, `NUVIO_TRANSCODER_URL` e `NUVIO_TRANSCODER_SECRET`.

## Passo 4 — ligar ao player (eu faço)

O site toca o link direto primeiro. Se o navegador não tocar o áudio (fica
mudo) ou não abrir o arquivo (iPhone), o player troca para o link do
conversor e continua do mesmo ponto. TV e Edge seguem tocando direto.
