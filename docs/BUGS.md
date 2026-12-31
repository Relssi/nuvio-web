# Registro de bugs (web)

Todo bug corrigido entra aqui, com **sintoma**, **causa**, **correção** e **como verificar**.
Antes de qualquer mudança ou envio para o GitHub, rode:

```
node scripts/check-regressions.mjs
```

O script cobre automaticamente os itens marcados com **[auto]**. Os itens **[manual]** precisam ser conferidos no navegador quando a mudança mexer naquela parte.

---

## B332 — ElfHosted recusa o link aberto em uma conexão diferente

- **Sintoma:** no AIOStreams | ElfHosted, o player abre um vídeo curto com o aviso "Opened on a different connection" e informa erro de reprodução. O registro de problemas podia mostrar o início do vídeo curto sem registrar a falha apresentada.
- **Causa:** o ElfHosted vincula o link ao IP da consulta. Seu CORS permite `Content-Type, Range`, mas não `X-User-Agent`. A consulta com o cabeçalho opcional falhava e o proxy do Render a repetia pelo IP do servidor, enquanto o vídeo era aberto pelo aparelho.
- **Correção:** o cliente consulta o ElfHosted diretamente, sem esse cabeçalho. O proxy remoto não participa das solicitações desse domínio. O cache de reprodução descarta links vinculados à conexão; falhas temporárias não desqualificam novas URLs por três dias. Um novo registro explica o vídeo de aviso descartado. O botão **Escolher fonte** usa a rota de seleção manual com a posição de retomada.
- **Como verificar:** **[auto]** `nuvioClientHeaders.test.mjs`, `brokenStreamStore.test.mjs`, `playerHdrPresentation.test.mjs`, `playerCicloReproducao.test.mjs`, `detailMarkupEscaping.test.mjs`. Conferido também o CORS do manifesto público do ElfHosted. **[manual]** Abrir um episódio pelo AIOStreams, usar Escolher fonte e conferir a reprodução e a retomada.
- **Ainda não testado:** reprodução com a configuração particular do usuário e nos aparelhos reais.

## B331 — Busca mostrava filmes parecidos e sem relação primeiro, e o filtro "Nº de críticas" esvaziava a tela

- **Sintoma (21/12):** buscando "duna", depois dos filmes Duna vinham "A House of Dynamite", "The Danube", um "Duna" obscuro de 2021 e "Dunav most". Buscando "o rei leão", vinham filmes indianos sem relação. No Descobrir, "Nº de críticas 20+" deixava a tela em "Procurando títulos…" para sempre. O usuário pediu também filtro por serviço (Netflix, Apple, Prime…) e um "Ver mais" no fim da lista.
- **Causa:** a busca mostrava os resultados na ordem que o addon devolve, que mistura nomes parecidos sem olhar se o filme é conhecido. A tabela de notas só tem a contagem de críticas de 1.529 dos 10.832 títulos, e o filtro jogava fora todo título sem contagem. Não havia filtro por serviço nem botão para carregar mais.
- **Correção:**
  - `js/core/search/searchRanking.js` reordena cada linha da busca: primeiro o que o TMDB acha para a mesma busca (ele conhece os nomes em português), ou que tem o nome bem parecido, ou que o addon pôs entre os 3 primeiros; depois pela popularidade no TMDB (`tmdbSearchPopularity.js`, pedido junto com os addons e esperado no máximo 2,5 s), por estar na tabela de notas, pelo nome e pela posição original.
  - "Nº de críticas" agora tira só quem tem contagem conhecida abaixo do mínimo, e põe os com contagem primeiro.
  - Novo filtro **Serviço** no Descobrir (`js/core/discover/streamingServices.js`): lista do TMDB para o Brasil, mais populares primeiro, com gênero e ano pedidos ao próprio TMDB.
  - Botão **Ver mais** no fim da grade: carrega a próxima página com qualquer filtro (com filtros de nota, lê até 8 páginas por toque).
  - O filtro de ano também passou a buscar mais páginas quando sobram poucos títulos.
- **Verificar:** `node --test js/core/search/searchRanking.test.mjs js/core/rt/rtFilters.test.mjs`; no app, buscar "duna" (Duna 2021, Parte Dois e 1984 primeiro) e "o rei leão" (os três Rei Leão primeiro); no Descobrir, Serviço Netflix + Terror + Crítica 90%+ e tocar em Ver mais.
- **Não testado:** com os addons do usuário (o teste teve só o Cinemeta). Uma linha sem nenhum título com aquele nome (as séries de "o rei leão") fica na ordem do addon. O filtro por serviço usa a lista do TMDB, que pode atrasar uns dias em relação ao catálogo de verdade.

## B330 — Janela de fontes não abria na página do addon que está tocando

- **Sintoma (21/12):** ao abrir a janela de fontes ou trocar de fonte para outro addon, a janela não ficava na página daquele addon e a fonte tocando não aparecia destacada.
- **Causa:** a janela abria sempre na página "Todos" e só mostrava as 4 primeiras fontes, então a que tocava podia ficar de fora. Ao escolher uma fonte de outro addon, a página continuava a antiga, e o nome do addon era comparado com espaços e maiúsculas diferentes.
- **Correção:** `sourcesPanelPage.js` monta a página do addon e garante que a fonte tocando (ou a que está trocando) apareça. A janela abre na página do addon que toca e rola até a fonte destacada. Escolher uma fonte de outro addon muda para a página dele.
- **Verificar:** `node --test js/ui/screens/player/sourcesPanelPage.test.mjs`.
- **Não testado:** com os addons do usuário de verdade (testado no navegador com fontes falsas).

## B329 — Downloads: testar antes, assistir no app, temporada inteira, legenda, troca de fonte e nome do arquivo

- **Pedido (21/12):** dar play no vídeo antes de baixar; assistir no app; baixar a temporada; salvar a legenda PT-BR; apagar o que já foi assistido; testar o link e, se falhar, trocar por outra fonte do mesmo addon e depois de outro addon (dublado e na mesma resolução); salvar todos de uma vez; e o arquivo sair com o nome do filme.
- **Correção:**
  - **▶ Testar** em cada opção abre um preview antes de baixar.
  - **Assistir** no item baixado abre o vídeo com a legenda PT-BR.
  - **Temporada inteira** enfileira todos os episódios.
  - A legenda PT-BR é baixada junto (`downloadExtras.js`).
  - **Apagar sozinho o que já assisti** vem desligado; há também o botão "Apagar os já assistidos".
  - Antes de baixar, `checkFileStart` lê o começo do arquivo. Se o link falhar, `alternatives.js` troca a fonte: primeiro o mesmo addon, depois outro, sempre dublado e na mesma resolução.
  - **Salvar todos no aparelho (N)** salva todos de uma vez.
  - O arquivo é salvo como "Filme (2002)" ou "Série - S01E02 - Episódio" (`friendlyName`).
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs`.
- **Não testado:** com o TorBox e no iPhone/Android de verdade. O iPhone não salva sozinho numa pasta: use "Baixar pelo Safari" com a pasta escolhida em Ajustes > Safari > Downloads.

## B328 — Download parava com o app minimizado no iPhone, e o título do painel ficava por cima dos filtros

- **Sintoma (21/12, iPhone):** ao minimizar o site ou bloquear a tela, o download parava. Na aba de downloads, o nome do filme aparecia por cima dos botões Todos/4K (foto do usuário).
- **Causa:** o iPhone suspende uma página que sai da tela, a não ser que ela esteja tocando som. O cabeçalho do painel podia ser espremido quando a lista era longa (faltava `flex: none`).
- **Correção:** `backgroundKeepAlive.js` toca um som mudo em loop enquanto algo baixa (ligado por padrão no iPhone/iPad, chave "Continuar com o app minimizado" no rodapé), mostra o progresso na tela de bloqueio e aceita pausar/continuar por lá. Ele cede o som ao player quando o player abre. Cada opção ganhou "Baixar pelo Safari", que usa o download do próprio iPhone (segue com o app fechado). O cabeçalho e a alça do painel não encolhem mais, e a lista só é redesenhada quando algo muda.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs` (testes keep-alive).
- **Não testado:** num iPhone de verdade com a tela bloqueada. O iOS pode encerrar a página mesmo assim se ficar sem memória, e o som mudo pode pausar a música de outro app.

## B327 — Download salvo como .bin no iPhone, e Baixar só funcionava com o player aberto

- **Sintoma (21/12, iPhone):** o arquivo baixado apareceu em Arquivos como `Homem_Aranha_…4.bin` e dava "The operation couldn’t be completed. Inappropriate file type or format". Além disso o Baixar da página do filme abria o player e só depois baixava.
- **Causa:** o nome do arquivo vinha do TorBox/addon sem extensão de vídeo (terminava em "H264", por exemplo), então o iOS usou ".bin". E o fluxo de download morava dentro do player.
- **Correção:** `fileKind.js` lê os primeiros bytes (MP4, MKV, WebM, MOV, AVI, TS) e dá ao arquivo a extensão e o tipo certos antes de salvar. O Baixar da página do filme agora busca as fontes e confere os links sozinho (`downloadOptions.js`, `detailDownload.js`), sem abrir o player. Painel novo: lateral no computador/tablet/TV e folha de baixo no celular, com filtros, espaço livre e aviso de MKV no iPhone.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs`.
- **Não testado:** no iPhone de verdade depois da correção; um MKV continua sem abrir no iPhone sem um app como o VLC.

## B326 — Baixar era só um link: sem fila, sem progresso, sem retomar

- **Sintoma (21/12, celular):** o Baixar abria um link do TorBox no navegador. Não tinha fila, nem barra de progresso, nem como continuar um download que caiu; no iPhone, trocar de app ou bloquear a tela perdia tudo.
- **Causa:** o download era só um `<a href>`; o app não controlava nada depois do clique.
- **Correção:** fila de downloads (`js/core/downloads/`): baixa em partes de 8 MB, 4 ao mesmo tempo, guarda no armazenamento privado do navegador (OPFS), pede o link só na hora de cada download e renova se vencer, continua de onde parou depois de queda ou de fechar a página, mantém a tela ligada e avisa se não há espaço. Painel e botão "Downloads" em `downloadsPanel.js`. Se o servidor não deixar o app ler o arquivo (CORS), o item cai no download normal do navegador. O "Mais leve" agora evita Remux, áudio sem perda e HDR e prefere HEVC quando custa pouco mais (`lightDownload.js`).
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs js/core/streams/lightDownload.test.mjs`.
- **Não testado:** com o TorBox de verdade (o CDN precisa liberar CORS; senão cai no modo navegador) e no iPhone/Android de verdade. Testado no navegador com um servidor falso: 240 MB idênticos byte a byte, inclusive pausando, recarregando a página e retomando.

## B325 — Nivelado ainda dizia "o arquivo não está no TorBox"

- **Sintoma (20/12, depois do B323):** ao ligar Nivelado, continuava "Volume não ajustado: este arquivo não está no seu TorBox".
- **Causa:** links prontos de addon muitas vezes não trazem o `infoHash` separado, então `addToTorbox` não sabia qual torrent adicionar e devolvia a mesma mensagem.
- **Correção:** `hashInLink` tira o hash de 40 caracteres do próprio link do addon. Sem hash nenhum, a mensagem agora é outra ("esta fonte não diz qual é o torrent…"), para dar para distinguir.
- **Verificar:** `node --test js/core/debrid/addToTorbox.test.mjs`.
- **Não testado:** com o link real do addon; se ainda falhar, a linha "detalhe" embaixo do volume mostra o host da fonte.

## B324 — Com "Nivelado" a fala ainda ficava mais baixa que as explosões

- **Sintoma (20/12):** o volume nivelado mudava pouco: diálogo baixo, estrondos altos.
- **Causa:** o compressor de `soundLeveler.js` era suave demais (Nivelado: limiar -24 dB, razão 4) e não havia nada segurando o começo de uma explosão.
- **Correção:** Nivelado agora usa limiar -36 dB, razão 10, voz +5 dB e ganho final 2x; Noite usa -46 dB, razão 20, voz +7 dB. Um limitador no fim (-4 dB, ataque 1 ms) segura os picos.
- **Verificar:** `node --test js/ui/screens/player/soundLeveler.test.mjs`; num filme de ação com Nivelado, a fala deve ficar no mesmo nível ou acima das explosões.
- **Não testado:** medido só na conta (fala a -30 dB e explosão a -6 dB saem a cerca de -24 e -27 dB); falta ouvir num filme.

## B323 — Volume nivelado dava "este arquivo não está no seu TorBox"

- **Sintoma (20/12):** ao ligar "Nivelado" (ou "Noite") na engrenagem, o app mostrava "Volume não ajustado: este arquivo não está no seu TorBox".
- **Causa:** para mexer no som o app troca o vídeo pela versão convertida do TorBox, mas só procurava o arquivo na lista do TorBox da pessoa. Filme aberto por addon que não estava nessa lista fazia o nivelado desistir.
- **Correção:** só quando a pessoa clica num nível, `listenablePicture(..., { addIfMissing: true })` pede a `adoptTorboxStream` que adicione o torrent ao TorBox (`addToTorbox`, apenas se o TorBox já tiver o arquivo pronto, sem baixar nada) e siga com a versão convertida. Ao abrir o filme com o nível já salvo, nada é adicionado. Sem o arquivo pronto, a mensagem diz "o TorBox não tem este arquivo pronto, escolha outra fonte".
- **Verificar:** `node --test js/core/debrid/addToTorbox.test.mjs`; ligar Nivelado num filme de addon que não está no TorBox.
- **Não testado:** com o TorBox real no Render.

## B322 — Fonte "No releases were found" tocava propaganda e o episódio reiniciava

- **Sintoma (20/12 20:42, Bake Off Brasil):** ao dar play abria uma propaganda aleatória; o log mostrava "O vídeo deu erro código 4 · fonte: Meteor · No releases were found for this title yet.", seguido de novo "início do vídeo · Meteor". O episódio ficava reiniciando.
- **Causa:** o Meteor responde "nada encontrado" com uma entrada de fonte falsa (texto + link de um clipe curto). O app a tratava como fonte de verdade, a escolhia, tocava o clipe e, ao falhar, voltava a escolher entradas iguais.
- **Correção:** `placeholderStream.js` reconhece essas entradas ("no releases/results/streams found", "nenhum resultado encontrado") e `streamRepository.getStreamsFromAddon` as descarta antes de qualquer escolha. Entradas com `infoHash` nunca são descartadas.
- **Verificar:** `node --test js/core/streams/placeholderStream.test.mjs`; abrir um título que o Meteor não tem: não deve tocar clipe nenhum.
- **Não testado:** no Render com o Meteor real; se o clipe vier com outro texto, mande o log.

## B321 — Conexões com fontes, pôsteres e catálogo só abriam na hora de usar

- **Causa:** o navegador só descobria os hosts de fontes, TMDB e Cinemeta depois do script rodar, e cada um pagava DNS + TLS na hora.
- **Correção:** `<link rel="preconnect">` no `index.html` para esses hosts (pôster sem `crossorigin`, fontes e catálogo com).
- **Verificar:** `grep preconnect dist/index.html`; Network no navegador mostra a conexão aberta antes do primeiro pôster.

## B320 — Carregamento do site: arquivos revalidavam toda visita e a 1ª compressão travava o servidor

- **Sintoma:** no Render, cada imagem, fonte e biblioteca pedia confirmação ao servidor a cada visita; a primeira pessoa a abrir depois de um deploy esperava o servidor comprimir 4,7 MB de script.
- **Causa:** todo arquivo saía com `Cache-Control: no-cache` e a compressão brotli era síncrona (parava o servidor inteiro enquanto rodava).
- **Correção:** imagens, fontes, hls/dash e dados em `/assets/` ficam 1 h no cache do navegador (e aparecem na hora por mais 24 h enquanto ele confere). Bundle, CSS, HTML e `assets/runtime` continuam `no-cache` (o B217 depende disso). A compressão agora é assíncrona e os arquivos grandes são comprimidos na subida do servidor.
- **Medido local:** primeira pintura 644 ms, carga completa 1,1 s; bundle servido já comprimido em ~25 ms (1,1 MB).
- **Verificar:** `node scripts/check-regressions.mjs` (B320); `curl -I` num `/assets/libs/hls.min.js` mostra `max-age=3600`.

## B319 — Gravação de cinema: o som tratado mexia no ruído, mas o problema era a voz abafada

- **Sintoma:** depois do B318, o som das gravações de cinema continuava ruim. O que incomoda não é o barulho da sala, é a voz e os sons do filme saírem abafados, finos e longe.
- **Causa:** o tratamento do B318 tirava ruído (filtro forte de graves e redução de ruído) e não recuperava o timbre que o microfone da sala perde. Ele também entrava sozinho, sem a pessoa escolher.
- **Correção:** `remux.CINEMA_AUDIO` agora corta o "boom" da sala (220 e 480 Hz), dá presença à voz (2,8 e 5 kHz), devolve agudos (acima de 8 kHz) e graves (100 Hz), abre o som mono em estéreo (`extrastereo`) e iguala o volume com um limitador no fim. Não usa mais redução de ruído. O som tem uma chave própria na engrenagem, "Melhorar som da gravação", que vem **desligada**; a imagem ficou em "Melhorar imagem da gravação", que continua ligada.
- **Como verificar:** **[auto]** `check-regressions` B319, `node --test js/ui/screens/player/cinemaEnhance.test.mjs` (duas chaves, o som desligado de início) e `python -m unittest test_cinema` (um som abafado sem nada acima de 3 kHz sai com os agudos pelo menos 5 dB mais altos em relação ao corpo do som). **[manual]** Ligar a chave do som num filme HDCAM e ouvir.
- **Ainda não testado:** com uma gravação de verdade, no iPhone e na TV.

## B318 — Filme gravado no cinema: tela pequena, imagem apagada e som da sala

- **Sintoma:** em fontes CAM/HDCAM/TS/telesync o filme aparece pequeno no meio de bordas pretas (a parede do cinema), com imagem apagada e com ronco e eco da sala por cima das falas.
- **Causa:** o player tocava essas gravações como qualquer outro filme.
- **Correção:** com a chave "Melhorar gravação de cinema" ligada na engrenagem (vem ligada e só aparece nessas fontes), quando o filme começa:
  - o servidor (`/gradio_api/remux/screen`, `remux.find_screen`) lê 6 s em três lugares do filme com o `cropdetect` do ffmpeg e devolve onde está a tela do cinema; o app aumenta e centraliza o vídeo nessa área (no máximo 1,8×), e o ajuste de tela do player mantém esse zoom;
  - a imagem ganha um pouco mais de contraste, cor e brilho (filtro CSS no vídeo);
  - o som do próprio filme passa pelo servidor do mesmo jeito da dublagem, com `clean: true` em `/start`: corta o ronco grave e o chiado, tira ruído, realça as falas e iguala o volume (`remux.CINEMA_AUDIO`). Se a dublagem automática estiver ligada, o som tratado não entra, para não brigar com a voz.
    O código fica em `js/ui/screens/player/cinemaEnhance.js` e `startCinemaSound` em `playerDubAudio.js`.
- **Como verificar:** **[auto]** `check-regressions` B318, `node --test js/ui/screens/player/cinemaEnhance.test.mjs` (os nomes das fontes, a chave e o zoom) e `python -m unittest test_cinema` em `services/vipsclub` (acha a tela 480×200 dentro de um filme 640×360 com bordas pretas; o ronco de 50 Hz cai mais de 20 dB perto da voz). **[manual]** Abrir um filme HDCAM e ver o aviso, o zoom e o som.
- **Ainda não testado:** com um filme gravado de verdade; no iPhone e na TV.

## B316 — Série: dar play de novo pegava outro addon (inglês ou propaganda) no lugar do Fênix Flix

- **Sintoma:** assistindo Lucifer pelo Fênix Flix, ao dar play de novo o app abria uma fonte em inglês ou um vídeo falso (propaganda de 30 s ou de alguns minutos). Só depois de fechar e abrir o app ele voltava ao Fênix Flix.
- **Causa:** o play automático escolhia entre as fontes que já tinham chegado; quando o Fênix Flix demorava, um addon mais rápido entrava. E a corrida de fontes (B264) podia trocar a fonte do Fênix Flix por outra de outro addon que abrisse primeiro.
- **Correção:** numa série com addon lembrado (B91), o play automático espera até 8 s por esse addon enquanto os addons ainda respondem (`rememberedAddonMissing` em `seriesPreference.js`). Uma fonte desse addon não entra na corrida (`keepsRememberedAddon` em `sourceRace.js`).
- **Como verificar:** **[auto]** `check-regressions` B316 e `node --test js/core/streams/rememberedAddon.test.mjs`. **[manual]** Assistir Lucifer pelo Fênix Flix, sair e dar play de novo: deve voltar ao Fênix Flix.
- **Ainda não testado:** com o Fênix Flix de verdade. Uma propaganda de mais de 3 minutos ainda passa pelo detector de vídeo falso (B72) se o addon lembrado não responder em 8 s.

## B315 — Dublagem de outra versão: um trecho no som original parecia defeito

- **Sintoma:** numa dublagem de outra versão do filme (o mapa do B310, como o Tigre de Papel), onde a dublagem não tem a parte certa toca o som original por um momento. Quem assiste não sabia disso e achava que a dublagem tinha quebrado.
- **Causa:** a tela só dizia "Dublagem ligada", igual a uma dublagem da mesma versão.
- **Correção:** quando a dublagem entra com trechos de outra versão, um aviso aparece no alto da tela por 10 s no lugar do "Dublagem ligada": "A dublagem e o filme têm duração diferente. Em alguma parte do filme a dublagem pode falhar por um momento, mas volta ao normal sozinha." Ele não pega toques, some sozinho e sai junto se a dublagem for desligada. O aviso está em `js/ui/screens/player/dubCutNotice.js`.
- **Como verificar:** **[auto]** `check-regressions` B315 e `node --test js/ui/screens/player/dubCutNotice.test.mjs` (os textos, um aviso só, some em 10 s, sai quando a dublagem é desligada). Visto no navegador em 375×812, 844×390 e 1920×1080. **[manual]** No iPhone, ligar a dublagem do Tigre de Papel e ver o aviso.
- **Ainda não testado:** no iPhone de verdade.

## B314 — Círculo da janela da dublagem piscando, voz 64 ms adiantada e medida lenta de outra versão

- **Sintoma:**
  - O círculo que gira na janela "Configurando sua dublagem" piscava.
  - No Tigre de Papel (iPhone) a voz ficou 64 ms à frente da boca ("deriva 64ms").
  - O servidor levou 110 s para medir a dublagem, que é uma versão mais longa do filme.
- **Causa:**
  - **Pisca:** a janela é pintada de novo a cada segundo (para os segundos e o que o servidor conta). A lista inteira era refeita, então o círculo da etapa atual nascia de novo e voltava ao começo do giro. Medido no navegador: o tempo da animação voltava a 0 a cada segundo.
  - **Voz adiantada:** a imagem só era ajustada a partir de 70 ms de diferença, e uma voz adiantada já se nota por volta de 45 ms.
  - **Medida lenta:** a dublagem tem 3 cenas a mais (36 s, 43 s e 26 s). No primeiro ponto de conferência (23 min) ela já estava 79 s fora, e os pontos só eram procurados até 60 s de distância. Por isso todos falharam, o servidor repetia tudo com a busca larga (que falhava do mesmo jeito) e só então fazia o mapa. Cada falha ainda era conferida de novo na velocidade x1.0010, que num filme de 2 h muda os pontos em 7 s, menos que a folga de 12 s que eles já têm, e dava o mesmo resultado.
- **Correção:**
  - **Pisca:** cada linha da lista é feita uma vez e mudada no lugar (estado, texto, detalhe). Só sai do lugar se a ordem mudar.
  - **Voz adiantada:** a imagem é ajustada a partir de 40 ms, até a voz ficar a 15 ms (eram 70 e 25 ms).
  - **Medida lenta:**
    - Um ponto que não bate perto é procurado até 3 min longe, com prova maior (Z_LONGE). Com isso a busca estreita já vê os cortes e vai direto ao mapa.
    - A outra velocidade só é tentada quando ela muda os pontos mais do que a folga deles.
    - Nos filmes de teste, uma dublagem de outra versão passou de 131 para 67 a 78 leituras (a metade do áudio lido), com o mesmo atraso achado. A mesma versão, a PAL e a voz errada não mudaram.
- **Como verificar:** **[auto]** `check-regressions` B314. `node --test js/ui/screens/player/dubStages.test.mjs` (as linhas ficam as mesmas a cada pintura) e `dubAudioSync.test.mjs` (64 ms é ajustado). `python -m unittest test_dubmap` (outra montagem sem a busca larga). **[manual]** No iPhone, a janela da dublagem sem pisca.
- **Ainda não testado:** no iPhone de verdade e com o Tigre de Papel de verdade.

## B313 — Tablet: botões do player todos juntos no meio da barra

- **Sintoma:** no tablet (em pé ou deitado), os botões de legenda, download e "Qualidade e idioma" ficavam amontoados no meio da barra do player, e o Play ficava em cima do download.
- **Causa:** a regra do B273 que centraliza os botões valia para qualquer tela em pé ou com mais de 520 px de altura, e não só para o celular. No celular os botões têm uma fileira só deles, embaixo do Play. No tablet eles dividem a fileira com o Play, e centralizados ali ficavam debaixo dele. Espremidos, ainda ficavam com 26 px, ao lado de um Play de 52 px.
- **Correção:** `css/zz-responsive-player.css`: a regra do B273 vale só abaixo de 720 px de largura (celular). No tablet, o título fica à esquerda, o Play no meio e os botões à direita, no tamanho normal (44 px).
- **Como verificar:** **[auto]** `check-regressions` B313. Medido no navegador com o vídeo de teste e um título comprido:
  - **Tablet em pé (768×1024 e 820×1180) e deitado (1180×820):** nenhum botão fica em cima de outro, e o título termina antes do Play.
  - **Celular em pé (390×844) e deitado (844×390):** continua igual a antes.
- **Ainda não testado:** no tablet de verdade.

## B312 — Janela da dublagem parada em 0% enquanto o servidor media (iPhone)

- **Sintoma:** no iPhone, a janela "Configurando sua dublagem" ficava em 0% enquanto o servidor comparava a voz com o filme, de 30 s a mais de 3 min, e depois pulava para o fim. O Tigre de Papel "não saiu de 0%", e não dava para saber se a dublagem estava andando ou travada. Em outros lugares a porcentagem só subia sozinha, por estimativa.
- **Causa:** a janela não sabia o que o servidor fazia. No iPhone até quatro vozes são medidas ao mesmo tempo (B306), e a janela só recebia notícias depois que uma delas terminava. As porcentagens do TorBox (5→30%) e da medida (8→90%) eram contadores que subiam com o tempo, não com o trabalho. A janela também fechava depois de 2 min, antes de uma medida longa terminar.
- **Correção:**
  - **Servidor:** cada medida guarda a etapa em que está: abrindo o filme e a voz, comparando o começo, procurando mais longe (trecho 2 de 3), conferindo pontos (2 de 4) e, numa outra versão do filme, olhando o filme todo, achando os cortes (1 de 2) e conferindo os trechos. O site pergunta em `POST /gradio_api/remux/progress` pelo nome de cada medida (o mesmo do B309).
  - **App:** a janela no meio da tela virou uma lista de etapas: ligando o servidor (quando ele dormia), abrindo a dublagem no TorBox, conferindo a língua e a duração, encaixando a voz no filme (com o que o servidor diz, a cada 1,5 s), preparando o áudio dublado e carregando o áudio. A etapa feita fica com ✓, a atual com o círculo girando e os segundos que já levou. A janela mostra a voz que foi mais longe. Quando uma voz não serve, diz "tentando outra dublagem (2 de 4)". As porcentagens que subiam sozinhas saíram. A única porcentagem que ficou é a do áudio carregando, que é medida de verdade. A janela fica até a dublagem entrar ou desistir (até 6 min).
  - **Painel da dublagem:** a linha de status mostra a mesma etapa.
- **Como verificar:** **[auto]** `check-regressions` B312 e B41; `node --test js/ui/screens/player/dubStages.test.mjs` (as falas do servidor; a voz que foi mais longe; outra voz quando uma falha; a lista na janela); `python -m unittest test_dubsync test_dubmap` (as etapas de uma medida de outra montagem, em ordem: abrindo, comparando, pontos, mapa, pronto; "falhou" e "parou"; o nome que expira em 10 min). **[manual]** No iPhone, ligue a dublagem automática num filme e veja as etapas andarem até "Dublagem ligada".
- **Ainda não testado:** no iPhone de verdade.

## B311 — Tigre de Papel: o mapa da outra montagem desistia por "leitura demais"

- **Sintoma (registro do servidor, Tigre de Papel no iPhone):** as duas dublagens de outra versão (116:09 e 107:21, contra 114:25 do filme) chegaram ao mapa do B310. O mapa desistiu nas duas por "leitura demais", depois de 33 s e de 47 s. Foram quase 3 minutos de espera, e o filme ficou no áudio original.
- **Causa:**
  - **Lia a mesma coisa várias vezes:** um lugar que não batia em 20 s era procurado de novo em 40 s, e a busca larga (uns 12 min de voz) era lida inteira outra vez. Na dublagem de 116:09 foram 5.505 s de voz em 33 s, acima do limite de 5.400 s, antes de o mapa começar a procurar os cortes.
  - **Diálogo confundia o corte:** o Tigre de Papel é um drama. Um pedaço de 20 s só com diálogo não bate com nenhum atraso, e o mapa tomava isso como pista de que o corte estava ali. Errava o lugar, as conferências dos dois lados desmentiam, e na terceira vez ele desistia. As sondas seguintes também caíam logo ao lado da anterior, dentro da mesma cena de diálogo.
  - **Dublagem de 107:21:** nenhum lugar depois do começo bateu, com nenhum atraso. Pode ser outro filme com o mesmo nome, ou uma dublagem em outra velocidade (PAL) que a medida tomou como sendo a mesma.
- **Correção (servidor):**
  - **Cada segundo lido uma vez:** o mapa guarda o que já leu do filme e da voz, e uma leitura pede só o que falta. A voz pode ser lida inteira, uma vez. O filme, até 1.000 s (antes 720 s).
  - **Diálogo não move o corte:** só os lugares onde a voz bateu dizem onde o corte está. As sondas vão duas de cada vez, no meio do maior trecho ainda não olhado, longe das que caíram em diálogo. Até 4 delas também procuram um terceiro atraso.
  - **Batida fraca fora do lugar não conta:** uma batida a mais de 0,5 s do atraso esperado, com pontuação fraca, é descartada. Num teste, uma dessas, dentro de uma cena que a voz não tem, punha a voz 27 s adiantada.
  - **Sem desistir no fim:** quando o tempo aperta (70% do limite) ou as conferências se desmentem 3 vezes, o corte fica numa faixa com o som original do filme, e a voz só onde foi ouvida. Antes, o mapa inteiro falhava.
  - **Nenhum lugar achado:** se nenhum dos lugares conferidos ao longo do filme achou a voz, o mapa para logo, sem as buscas de 40 s.
  - **Outra velocidade:** se os pontos não batem na velocidade escolhida e o primeiro trecho também tinha batido em outra (PAL), os pontos são tentados nessa outra.
  - **Registro do servidor:** mostra as velocidades do primeiro trecho ("1º trecho: …") e o que o mapa ouviu em cada lugar ("mapa: atrasos … · censo …").
- **Como verificar:** **[auto]** `check-regressions` B311; `python -m unittest test_dubmap`, com testes novos: um drama com duas cenas que só a dublagem tem; uma leitura que pede só o que falta; uma leitura que falhou e é tentada de novo; uma dublagem PAL cujo primeiro minuto bate nas duas velocidades (sem a correção, esse teste falha).
  - **Reprodução do Tigre de Papel:** filme de 114:25 com cenas longas só de diálogo, dublagem com 79 s e 26 s a mais; e outra com 150 s e 270 s a menos. Antes, as 6 de 6 desistiam por leitura demais. Agora, 12 de 12 são mapeadas, sem nenhuma voz fora de lugar. O som original fica de 45 s a 7 min por filme, onde o corte cai no meio do diálogo.
  - **Estresse no limite de tempo do servidor:** 32 montagens sorteadas (1 a 4 cortes, PAL, metade delas dramas). 30 foram mapeadas, nenhuma passou do tempo, e no pior caso a voz ficou 0,9 s fora de lugar numa emenda. Nas 2 restantes (dramas), o servidor desistiu sem pôr a voz fora de lugar.
  - **Testes do servidor:** os 32 passam.
- **Ainda não testado:** com o Tigre de Papel de verdade, no iPhone de verdade.

## B310 — Dublagem de outra montagem do filme não sincronizava (iPhone e TV)

- **Sintoma:** com uma dublagem de outra versão do filme (uma cena a mais ou a menos, como no Tigre de Papel: 116 min e 107 min, contra 114 min do filme), o servidor dizia "não achou a sincronia" e a voz era descartada. Quando a medida achava um atraso só, a voz ficava certa até o primeiro corte e fora de lugar depois dele.
- **Causa:** a medida supõe um atraso só para o filme inteiro (com no máximo uma diferença de velocidade). Numa outra montagem, o atraso muda em cada corte, então os trechos conferidos discordam e a medida desiste.
- **Correção:**
  - **Mapa dos cortes (servidor, `dubmap.py`):** quando os trechos conferidos discordam, o servidor faz um mapa do filme.
    - Confere uns 6 a 8 lugares espalhados (e um perto do fim).
    - Entre dois lugares com atrasos diferentes, acha o corte por busca binária com pedaços de 20 s.
    - No fim, compara quadro a quadro qual dos dois atrasos se ouve. Onde o som não diz (só diálogo, ou uma cena que só um dos dois tem), o trecho fica com o som original do filme, em vez de arriscar a voz fora de lugar.
    - Um atraso só é aceito quando confere em pelo menos 2 lugares. O mapa precisa cobrir pelo menos 55% do filme.
    - O mapa tem limite de tempo (até 100 s, e a resposta inteira até 190 s) e de leitura. Quando não dá, a voz é descartada como antes.
  - **Voz em trechos (servidor, `remux.py`):** o áudio da dublagem é montado trecho por trecho no tempo do filme, com a voz acelerada ou atrasada conforme o trecho. Entre os trechos toca o som original do filme (no iPhone o vídeo fica mudo, então o buraco seria silêncio). As emendas caem na amostra certa.
  - **App:** recebe os trechos com a medida, guarda junto com o atraso (para a próxima vez não medir de novo) e manda ao servidor com o link do filme. Espera até 210 s pela medida, em vez de 110 s.
- **Como verificar:** **[auto]** `check-regressions` B310; testes "B310" em `remuxDubClient.test.mjs` e `dubOffsetMemory.test.mjs`; `python -m unittest test_dubmap` (filmes sintéticos com cenas a mais e a menos, PAL, diálogo no corte, outra dublagem que não é do filme) e `python -m unittest test_remux_pieces` (o áudio montado tem cada trecho no lugar, com erro abaixo de 0,5 ms entre os trechos). Num teste de estresse com 32 montagens sintéticas sorteadas (1 a 4 cortes, diálogo nos cortes, PAL), 27 foram mapeadas, com no máximo 0,7 s de voz fora de lugar numa emenda; nas outras 5 o servidor desistiu (leitura demais) em vez de errar. **[manual]** no registro do servidor aparece "mapa: …" com os trechos, e no sininho "outra montagem: …".
- **Ainda não testado:** com um filme de verdade de outra montagem, no iPhone de verdade.

## B309 — Medidas de reserva continuavam no servidor depois de a dublagem entrar

- **Sintoma (registro do servidor, teste do Cara-de-Barro):** a voz que entrou foi medida em 12,4 s. Mas as outras vozes medidas ao mesmo tempo continuaram: uma deu 403 no link do TorBox; outra ficou meio minuto lendo devagar (27,1 s, 14,6 s, 15,8 s, 20,0 s) até desistir por lentidão, com a dublagem já tocando.
- **Causa:** o app mede até 4 vozes ao mesmo tempo e usa a primeira pronta. As outras não tinham como ser paradas: o servidor seguia lendo até o fim ou até o limite de 95 s. No servidor grátis, isso ocupa vaga de medida e banda, inclusive enquanto ele prepara o áudio da voz que está tocando.
- **Correção:**
  - Cada medida leva um nome (`job`) no pedido `/sync`.
  - Quando a procura termina (uma voz entrou, todas falharam, ou a pessoa desligou a dublagem), o app manda `POST /gradio_api/remux/cancel` com os nomes das medidas.
  - O servidor guarda esses nomes por 10 min. A medida para na próxima leitura (antes de cada pedaço de áudio e antes de cada passada), com o motivo "cancelled", e o registro do servidor diz "parou: outra voz já entrou".
- **Como verificar:** **[auto]** `check-regressions` B309; teste "B309" em `remuxDubClient.test.mjs` e `playerDubAudio.test.mjs`; `python -m unittest test_dubsync` (teste "a measuring the site no longer needs stops at its next read"). **[manual]** no registro do servidor, depois de a dublagem entrar, as outras medidas aparecem como "parou".
- **Ainda não testado:** no iPhone de verdade.

## B308 — Dublagem automática que falha não dizia o que fazer; 3 testes de toque no vídeo falhando

- **Sintoma:** quando a dublagem automática de um filme não funcionava, a mensagem era técnica ("Não deu para carregar a dublagem (demorou demais)", "Este vídeo tem … e o dublado tem …"). Quando todas as rodadas de vozes falhavam, às vezes não aparecia nada. No registro do Cara-de-Barro, 23 s depois de a dublagem entrar, apareceu "O servidor não achou a sincronia": era uma voz medida ao lado da que já tocava, e parecia que a dublagem tinha falhado. Além disso, `npm test` parava em 3 testes de toque no vídeo ("picture click toggles pause").
- **Causa:** cada saída tinha a sua frase, e a saída "acabaram as rodadas" não tinha nenhuma. A medida que sobra continua no servidor e registrava a falha mesmo com outra voz tocando. Os 3 testes vieram do app original (atualização 1.5.5, 08/12) e não acompanham o site: desde 27/11 o clique no vídeo pausa **e mostra os controles**, e o teste esperava que os controles não aparecessem. O teste também não tinha as funções que o player chama, e o seu "filho do vídeo" respondia "sou o vídeo" a qualquer pergunta, até "você é um botão?". O app estava certo; o teste, desatualizado.
- **Correção:**
  - Em toda falha da dublagem automática de filme (nenhuma voz serviu, todas as rodadas tentadas, servidor dormindo, nenhuma fonte dublada, a dublagem parou no meio), aparece por 5 s: "Dublagem automática indisponível. Confira se há uma fonte com dublagem nativa". O motivo técnico continua no sininho.
  - A falha de uma voz medida ao lado de outra não é registrada quando a procura já acabou (a voz já entrou ou a procura desistiu).
  - Os 3 testes agora conferem o que o site faz: o clique pausa e mostra os controles, e o filho do vídeo é reconhecido como parte do vídeo, não como botão.
- **Como verificar:** **[auto]** `check-regressions` B308; `npm test` inteiro passa; testes "B308" em `remuxDubClient.test.mjs` e `playerDubAudio.test.mjs`; `scripts/test-player-pointer-surface.mjs` 8 de 8. **[manual]** um filme sem dublagem que combine: a frase nova aparece no fim.
- **Ainda não testado:** no iPhone de verdade.

## B307 — Tigre de Papel: dublagem parada em 0%; o 4K dá erro no iPhone

- **Sintoma (registro de 20/12 03:30–03:36):** A Odisseia entrou em português (atraso −0,02 s, servidor 7 s, deriva −96 ms e −144 ms). No Tigre de Papel a dublagem ficou em 0% por 1,5 min e desistiu. Antes disso o filme em 4K não abriu: Torrentio e Meteor "sem resposta em 8s", FrostStream "sem imagem que o navegador toque", FenixFlix "erro de vídeo 4". Na segunda tentativa abriu outra versão.
- **Causa (dublagem):** nenhuma das vozes dubladas deste filme combina com esta versão do filme. Uma tem 116:09 e só 2 de 5 trechos bateram (outra montagem); outra tem 107:21, com 1 de 5; uma é francês e inglês; o link de outra deu 403. O servidor funcionou. Mas o tempo foi gasto à toa: a mesma voz veio de dois add-ons e foi medida duas vezes, uma pelo arquivo e outra pelo HLS do TorBox, porque os quatro pedidos do mesmo link ao TorBox ao mesmo tempo deixaram um sem link. E uma voz de outra montagem era conferida até o último trecho, mesmo quando já não dava para chegar a 3 trechos bons.
- **Causa (4K):** o TorBox diz que o arquivo toca direto no navegador, então o app não guardava a versão convertida (HLS). Quando o iPhone não abre o arquivo 4K, o app só podia tentar outra fonte ou dar erro.
- **Correção:**
  - Quando o TorBox manda tocar o arquivo direto, o app guarda também o HLS que ele fez. Se o arquivo não abre na corrida de fontes, a corrida usa o HLS do mesmo arquivo. Se der erro tocando, o player toca o HLS do mesmo arquivo do mesmo ponto (uma vez por arquivo), antes de dar erro ou trocar de fonte. No iPhone e no iPad um MKV vai sempre pelo HLS: eles nunca abrem MKV.
  - Dublagem: a mesma voz (o mesmo arquivo no TorBox) é medida uma vez só, venha de quantos add-ons vier ("a mesma voz de outra fonte"). Uma voz que falhou com este filme não é medida de novo ("já descartada antes"). Com outra versão do filme ela pode ser medida de novo. O link de um arquivo é pedido ao TorBox uma vez, e enquanto o TorBox prepara a voz, não depois.
  - Servidor: quando os trechos que faltam conferir já não dão 3 trechos bons, a conferência para. O resultado é o mesmo ("poucos trechos bateram"), mas sai antes e a próxima voz é medida mais cedo.
- **Como verificar:** **[auto]** `check-regressions` B307; testes "B307" em `sourceRace.test.mjs` (o arquivo que não abre vence pelo HLS), `torboxWebStream.test.mjs` (o HLS guardado; MKV no iPhone; um pedido de link para quatro vozes), `playerDubAudio.test.mjs` (a mesma voz uma vez; a voz descartada) e `test_dubsync` (16: a conferência para quando 3 trechos bons ficam impossíveis). **[manual]** iPhone, Tigre de Papel em 4K: abre pelo HLS do TorBox em vez de dar erro.
- **Ainda não testado:** no iPhone de verdade. O Tigre de Papel continua sem dublagem que combine com estas versões do filme.

## B306 — iPhone: a dublagem mede certo, entra, e fica em inglês; demora para entrar

- **Sintoma (registro de 20/12 02:54–03:02, Tigre de Papel e A Odisseia):** a medida deu certo nos dois filmes (atraso 0,01 s e −0,03 s, "filme arquivo · voz arquivo") e a voz entrou com 95 ms de diferença. Mesmo assim o filme ficou em inglês, sem nenhuma linha de "voz atrasada" nem de "pediu um toque". No Tigre de Papel a boa voz só foi medida 2 min depois de começar: duas vozes ruins (uma de outra versão, uma lenta) ocupavam as duas vagas do servidor.
- **Causa (inglês, a mais provável):** no B305, quando a voz parava (o filme engasgava, a voz parava de carregar), eu pausava a voz, devolvia o som original **sem registrar nada** e esperava a voz carregar parada um pouco à frente da imagem. Só que o iPhone **não carrega um vídeo pausado**: a voz nunca ficava pronta, nunca voltava, e o filme ficava em inglês. A única "amostra de sincronia" no registro (e nenhuma 1 min depois) mostra isso: a voz foi ouvida só no começo.
- **Causa (faixa, outra possível):** quando o TorBox não diz o idioma da faixa escolhida, o servidor lia a faixa pelo número do TorBox, mesmo que o arquivo tivesse uma faixa marcada como português. Testado com um arquivo de duas faixas (eng, por): pedindo a 0 sem idioma, ele lia a inglesa.
- **Causa (demora):** o servidor media duas vozes por vez, e o app usava as vozes na ordem da lista: uma voz boa medida esperava a anterior terminar de falhar (até 1,5 min). Os pontos de conferência da medida eram lidos um depois do outro (~2 s cada), e as medidas do mesmo filme liam os mesmos trechos do filme de novo.
- **Correção:**
  - iPhone: volta o jeito de antes do B304, que tocava em português. A voz fica sempre tocando e o filme sempre mudo; o app nunca pausa nem silencia a voz para dar o som original. Se a voz atrasar, ela é movida para onde a imagem está (a imagem não volta); o som original só toca enquanto a voz não tem som (parou de carregar por mais de 1,5 s, ou o servidor ainda não fez aquele trecho). Se o iPhone recusar tocar, um toque na tela começa a voz com som.
  - Faixa: o app manda "pt" quando o TorBox não diz o idioma; o servidor pega a faixa marcada como português, e nunca uma faixa marcada como inglês quando há uma sem marca. Uma voz cuja faixa escolhida é de outra língua (e o TorBox não tinha certeza) é descartada ("voz em outra língua").
  - Registro: a linha do atraso medido diz a faixa ("faixa 2 de 2 (eng, por)"); 6 s depois de a voz entrar, "Dublagem: como está tocando" diz se a voz toca, se está muda e se o filme está mudo; "a voz parou sozinha" aparece se o iPhone pausar a voz.
  - Velocidade: o servidor mede 4 vozes por vez e o app mede 4 por vez, usando **a primeira que ficar pronta**. Os pontos de conferência são lidos todos de uma vez, e um trecho do filme lido por uma medida serve às outras (por 5 min). No meu PC, com 1,5 s de espera por leitura: a mesma medida com o mesmo resultado em 3,6 s em vez de 8,8 s; 4 vozes juntas em 5–7 s cada (antes 2 eram recusadas com "busy"). A checagem espera no máximo 10 s pelo cabeçalho da voz.
- **Como verificar:** **[auto]** `check-regressions` B306; testes "B306" em `dubAudioSync.test.mjs` (a voz nunca pausada nem silenciada para o som original; recusa e toque) e `playerDubAudio.test.mjs` (a primeira voz pronta; faixa de outra língua); `test_dubsync` (15: faixa por nome de idioma, trecho cortado de uma leitura maior, trecho lido uma vez para duas medidas). **[manual]** iPhone, A Odisseia e Tigre de Papel: a voz em português entra mais rápido e fica; se ficar em inglês, a linha "como está tocando" diz por quê.
- **Ainda não testado:** no iPhone de verdade.

## B305 — iPhone: a dublagem entra certinha e 2 s depois volta para o inglês; loading sem fim

- **Sintoma (registro de 20/12 02:23–02:32):** Tigre de Papel medido perfeito (atraso 0,01 s, servidor 19 s, "filme arquivo · voz arquivo", servidor fazendo a voz a 75×). Às 02:24:51 a voz entrou ("deriva -48ms"), às 02:24:53 "a voz ficou para trás" e o filme ficou em inglês. Em Obsessão o loading não acabava.
- **Causa (iPhone):** no B304, para devolver o som original eu **silenciava a voz enquanto ela tocava**, e para trazê-la de volta tirava o mudo com ela tocando. O iPhone pausa um vídeo que perde o mudo sem um toque da pessoa. Por isso a voz parava no instante em que entrava, ficava para trás e o som voltava para o inglês, num ciclo. Antes do B304 a voz sempre perdia o mudo **parada** e só depois tocava, e isso funcionava. Achado pela hora das linhas: a "amostra de sincronia" só é registrada no primeiro instante em que a voz é ouvida.
- **Causa (loading):** vozes de addons (links diretos, não TorBox) lentas no servidor. Uma levou 42 s para ler 111 s de som, e a medida ia até o fim do prazo (~2 min por voz). Os "http-403" também são links de addon que só abrem no aparelho; esses são descartados em 1–2 s.
- **Correção:**
  - iPhone: o som original volta **pausando** a voz, nunca silenciando. A voz espera parada e carregada um pouco à frente da imagem (1 s; mais, se o iPhone demorou para carregar) e começa no instante em que a imagem chega lá. O app aprende quanto o iPhone demora para começar a tocar e começa esse tanto antes. O mudo da voz só muda com ela parada (ou num toque da pessoa). Se o iPhone recusar tocar, o som original fica e o botão "toque" aparece. Antes ele era apagado a cada 0,25 s no iPhone e nunca aparecia. O toque libera a voz.
  - Servidor: cada leitura da medida tem que ir pelo menos 4× mais rápido que o filme (mínimo de 20 s por leitura); a voz lenta é largada na primeira leitura lenta, em ~35 s, e não em 2 min.
  - App: depois de 3 min procurando, para e fica no som original ("Dublagem: parei de procurar"). Se o servidor responder com uma página em vez da resposta (reiniciando), pergunta de novo uma vez depois de 6 s.
- **Como verificar:** **[auto]** `check-regressions` B305; testes "B305" em `dubAudioSync.test.mjs` (a voz nunca perde o mudo tocando; espera à frente; recusa do iPhone e toque) e `remuxDubClient.test.mjs`; `test_dubsync` (12). **[manual]** iPhone, Tigre de Papel: a voz entra e fica; se travar, volta o original por um instante e a voz volta sozinha.
- **Ainda não testado:** no iPhone de verdade (não tenho um aqui).

## B304 — Dublagem do servidor: lenta, "slow-source", e sem som no iPhone

- **Sintoma (registro de 20/12, Tigre de Papel e Tudo Pode Ser Visto 720p 1,6 GB):** a medida demorava muito e dava "slow-source" ou "no-match"; o Tigre de Papel carregou mas ficou **sem som** ("deriva -14905ms" 15 s depois de começar); algumas vozes caíam em "unreadable · http-403".
- **Causa:** os dois links que o app mandava ao servidor eram o HLS que o TorBox converte na hora (a voz em 144p, o filme quando precisa converter). Esse HLS sai mais ou menos na velocidade do filme: ler 112 s de voz levava uns 100 s, e a voz alinhada saía do servidor no mesmo ritmo, ficando para trás da imagem. No iPhone (sem motor de áudio) o filme fica sempre mudo enquanto a dublagem toca, então quando a voz atrasava só restava silêncio, e o "pulo" puxava a imagem de volta para a voz. O tamanho do arquivo não muda nada disso. Também: o log do ffmpeg da voz alinhada ia para um cano que ninguém lia (64 KB cheios = ffmpeg parado).
- **Correção:**
  - App: pede ao TorBox o **link do arquivo** (requestdl) da dublagem e do filme e manda esse ao servidor, com o número da faixa de áudio e o idioma dela. Medido no Space: um arquivo público de 2,5 GB lido a uns 50 MB/s. Se o arquivo da dublagem não abrir no servidor, volta para o HLS como antes; se o do filme não abrir, usa o link que está tocando.
  - Servidor: lê a faixa pedida (`-map 0:a:N`) e confere pelo idioma escrito no arquivo; a checagem lê um pedaço só (outro só se o primeiro vier mudo); a medida rápida tenta só o primeiro lugar antes da busca larga; cada leitura é registrada e o erro diz qual leitura falhou ou demorou ("leituras: ..."); log do ffmpeg vai para arquivo; novo `/status/<id>` diz quanto da voz alinhada já foi feito e a que velocidade.
  - iPhone: na voz do servidor o **som original toca** até a voz estar no tempo, e volta sempre que ela parar de carregar ou atrasar. A imagem **nunca** é puxada para trás; só a voz pula, e só dentro do que o servidor já fez. Depois de 30 s sem alcançar, desiste. O mudo da pessoa é respeitado nas trocas.
- **Como verificar:** **[auto]** `check-regressions` B304; `python -m unittest test_dubsync` (10 testes, faixa por idioma, leitura que falhou); teste "B304" em `dubAudioSync.test.mjs`. **[manual]** no iPhone, Tigre de Papel: o sininho deve dizer "filme arquivo · voz arquivo" na linha "atraso"; se a voz atrasar, aparece "voz atrasada, som original de volta" com o que o servidor fez.
- **Medido no Space depois do envio (arquivo público 720p de 10 min, Big Buck Bunny):** medida com o mesmo arquivo dos dois lados deu atraso 0,00 s, confiança ALTA, em 37,9 s; a voz alinhada saiu a **46× a velocidade do filme** (536 s de áudio em 13 s). Nesse teste a checagem deu "slow-source" (16 s para o primeiro pedaço, por ser o primeiro acesso ao site): corrigido, a checagem agora passa com `"slow": true` quando o arquivo abriu e só está lento, e a medida decide. Um link recusado (403/404) continua recusado.
- **Ainda não testado:** com TorBox de verdade (não usei a chave da pessoa). Se o TorBox não der link de arquivo para algum filme, o app volta ao HLS e a lentidão continua nesse caso.

## B302 — Medida da dublagem: pedaços longos voltam a ser tentados quando os curtos não acham

- **Achado no registro (Tigre de Papel, Tudo Pode Ser Visto):** sem mais "429"; mas apareceu "no-match ... (tentei em 2:00, 34:19, 62:55)" e medidas que passaram de 90 s. A regra que eu pus no B300 ("se não achou em ±3 min com pedaços curtos, os longos também não acham") foi validada só com ruído sintético. Com vozes de verdade (dublagem contra o áudio original) o trecho de 30 s tem menos informação que o de 60 s, então a regra pode ter recusado dublagens que o método antigo achava.
- **Correção (servidor):** removida essa regra. Se os pedaços curtos não acham, os longos (60 s e 4×40 s) são tentados, desde que ainda haja tempo no orçamento.
- **Não resolvido:** o 403 ("access denied") numa dublagem do Tigre de Papel. Pode ser um link do TorBox que o servidor não consegue abrir; sem prova.
- **Para valer:** reenviar o servidor ao Space.

## B301 — Dublagens descartadas por "429 Too Many Requests", "403" e "other-cut"

- **Achado no registro (Tigre de Papel, Tudo Pode Ser Visto):**
  - "Server returned 429 Too Many Requests" e "403 Forbidden": as checagens e medidas em paralelo (B295, B296, B300) abriam dezenas de conexões ao mesmo tempo no link do TorBox e a CDN recusava.
  - "At least one output file must be specified" (2x): era só o fim da mensagem do ffmpeg; o motivo real é a dublagem sem duração no cabeçalho ("Duration: N/A").
  - "other-cut": a checagem recusava dublagens com duração mais de 25% diferente do filme, o que dispensava cortes de TV e versões longas que o EternalDub trata.
  - "no-match ... (tentei em 2:00, 34:19, 62:55)": pode ter sido consequência das leituras recusadas (trechos vazios).
- **Correção (servidor):** no máximo 4 leituras ao mesmo tempo nos links; quando a CDN responde 429 ou 503 o servidor espera e tenta de novo (até 3 vezes). A checagem só recusa uma dublagem com menos de 40% ou mais de 250% da duração do filme. "Duration: N/A" aparece como "duration-unknown" e a linha enganosa foi removida. Testado com um servidor de teste que responde 429 nas duas primeiras vezes: a checagem e a medida passam (mais lentas, ~5 s).
- **Correção (app):** o sininho mostra as duas durações quando descarta uma dublagem por corte.
- **Para valer:** reenviar o servidor ao Space.
- **Verificar:** [manual] Tigre de Papel e Tudo Pode Ser Visto: as dublagens devem passar na checagem; o sininho diz o motivo de qualquer descarte.

## B300 — Medida da dublagem lê um terço do filme (pedaços de 30 s e 20 s)

- **Achado:** teste no meu computador com um filme de 20 Mbps: o ffmpeg baixa ~180 MB para ler 60 s só do áudio, em .mkv e em .mp4, com ou sem `multiple_requests`/`short_seek_size`/`-c:a copy`. Ele lê o arquivo em sequência, junto com a imagem. A ideia de "puxar só os blocos de áudio" não funciona com o ffmpeg comum.
- **Correção (só servidor):** a medida começa com pedaços curtos (30 s no início + 3 pontos de 20 s, ~90 s de filme em vez de ~220 s) e só usa os pedaços longos (60 s e 4×40 s) se os curtos não fecharem a conta ("poucos trechos bateram"). Se a dublagem não for achada nem em ±3 min, não tenta de novo com pedaços longos. O cálculo do EternalDub é o mesmo.
- **Testado (som sintético):** atraso de 2 s, 100 s e velocidade 0,959 com +5 s deram o valor certo; outro conteúdo foi recusado.
- **Para valer:** reenviar o servidor ao Space.
- **Verificar:** [manual] "medido em Ns (servidor Ms)" do sininho deve cair bem em relação a 51 a 110 s.

## B299 — Registro: tipo de link e tempo da medida da dublagem

- **Motivo:** a medida lê o filme 4K inteiro misturado (imagem+som) e leva 50 a 110 s. Para saber se medir pelo HLS (som separado em pedaços) seria mais leve, o sininho agora diz qual tipo de link foi enviado ("link HLS" ou "link arquivo") e quanto o servidor gastou ("servidor Ns").
- **Verificar:** [manual] ligar a dublagem num filme sem atraso guardado e ler a linha "Dublagem pelo servidor: atraso medido".

## B298 — Dublagem iPhone/TV: demora para vir e fica ~0,1 s atrasada em relação à boca

- **Achado no registro (Queda 2, iPhone):**
  - Voz 1 gastou ~110 s e deu "slow-source"; as vozes 2 e 3 foram descartadas na checagem ("no-sound", "unreadable"); só a 4ª foi medida (51 s). Total ~2 min 45 s. A 4ª só começou a ser medida depois, porque a medida em paralelo valia para as 2 primeiras vozes da lista, mesmo que falhassem na checagem.
  - Depois de ligada, a deriva ficou em -4 ms, -115 ms e -2946 ms (esse último ao voltar o filme para antes do trecho gerado; o app pediu outro trecho e voltou a -115 ms). Nos testes anteriores a deriva também era sempre negativa entre -50 e -150 ms (voz atrasada), abaixo do limite de 0,12 s em que o app começava a corrigir.
- **Correção:**
  - A medida em paralelo vale para as 2 primeiras vozes que **passam** na checagem, não para as 2 primeiras da lista.
  - O app passa a corrigir a deriva a partir de 0,07 s (antes 0,12 s) e para em 0,025 s (antes 0,04 s), mexendo só na velocidade da imagem (até 3%), nunca no som.
- **Não resolvido:** a leitura do filme 4K no servidor ainda é a parte lenta (o áudio vem junto com o vídeo no arquivo); sem trocar a fonte da medida isso não encolhe mais.
- **Verificar:** [manual] iPhone: o tempo até a voz tocar e a deriva do sininho (deve ficar abaixo de ~0,05 s).

## B297 — Erro "n.hls.trigger" ao trocar/fechar um stream HLS

- **Achado no registro (Queda 2):** "Erro no app · TypeError: null is not an object (evaluating 'n.hls.trigger')" onze segundos depois do primeiro quadro. É o hls.js respondendo a uma carga depois de ter sido destruído.
- **Correção:** antes de destruir qualquer hls.js (player principal, dublagem preparada e dublagem tocando) o app para as cargas e solta o vídeo (`stopLoad`, `detachMedia`). Não achei prova de que isso seja a causa do carregamento que só solta com pause e play nem do filme voltando ao início: esses dois seguem em investigação.
- **Verificar:** [manual] iPhone: o erro não deve mais aparecer no sininho ao trocar de fonte.

## B296 — Dublagem iPhone/TV: as 2 primeiras vozes são medidas ao mesmo tempo

- **Causa:** a medida do atraso era uma voz de cada vez; uma que estourava os 100 s atrasava todas as seguintes (Queda 2: quase 2 minutos).
- **Correção:** as 2 primeiras vozes que passam na checagem começam a ser medidas juntas (o servidor aceita 2). Quando a primeira falha, a segunda já está medida ou quase. A ordem de preferência não muda; a medida é a mesma. Pares já medidos antes não são medidos de novo.
- **Verificar:** [manual] iPhone com servidor reenviado: filme com dublagens ruins deve chegar a uma boa em bem menos tempo.

## B295 — Dublagem no iPhone/TV: carregamento mais rápido e dublagem ruim descartada antes (checagem prévia)

- **Achado no registro:** muitas dublagens chegavam a 35% ou 90% e o filme voltava ao início: o servidor não conseguia abrir o arquivo ("no-duration" depois de esperar 30 s) ou a medida passava de 100 s, e o app só descobria depois de esperar tudo, uma dublagem por vez.
- **Correção (sem mudar a qualidade da medida):**
  - **Checagem prévia (`/check`, `check_dub`):** em poucos segundos o servidor lê a duração da dublagem e 6 s de som em três pontos (15%, 50%, 85%). Se não abre, se tem outra duração muito diferente do filme ou se está muda no meio, ela é descartada na hora e o motivo vai para o sininho ("Dublagem descartada na checagem"). As até 4 dublagens são abertas e checadas ao mesmo tempo, não uma depois da outra.
  - **Medida mais rápida:** a busca começa estreita (±30 s) e só abre para ±3 min se não achar; os trechos que o EternalDub vai pedir primeiro são lidos em paralelo. É o mesmo cálculo do EternalDub, só muda onde começa a procurar.
  - **Memória do atraso:** o atraso medido para o par filme+dublagem fica guardado; da segunda vez que se liga essa dublagem não há medida (carrega em poucos segundos).
  - **Motivo da falha:** "no-duration" agora diz qual arquivo (filme ou dublagem) e o erro do ffmpeg; o tempo de espera de cada arquivo caiu de 30 s para 14 s.
- **Para valer:** reenviar o servidor ao Space.
- **Verificar:** [manual] iPhone: ligar a dublagem duas vezes no mesmo filme; a segunda deve ser bem mais rápida. No sininho, as dublagens ruins aparecem como "descartada na checagem".

## B294 — Dublagem em iPhone/TV: o servidor entrega só a voz já no tempo do filme (troca do vídeo juntado)

- **Achado no registro do iPhone:** a voz era juntada com o vídeo 4K (2160p) no servidor; o stream grande passava pelo servidor gratuito e travava ("conexão 2.1 Mbps", buffering), a linha do tempo ficava limitada ao que já tinha sido gerado e o filme "voltava ao início" (o stream sempre começa no 0 e a posição de 3032 s nunca foi alcançada). A medida do atraso funcionou desta vez: 2,02 s.
- **Correção:** o vídeo volta a tocar direto da fonte, como sempre. O servidor só mede o atraso (EternalDub), cria o áudio da dublagem em AAC já deslocado para o tempo do filme (`audio_only` em `remux.py`, do ponto onde a pessoa está menos 8 s) e o app o toca no segundo elemento com o mesmo controle de deriva de antes (`DubAudioSync`, atraso interno `-começo`, sem checar a duração). Isso também resolve "dub video error (4)": o iPhone não abria o arquivo original da dublagem. Se a pessoa pular para fora do trecho gerado, o app pede outro trecho do servidor a partir do novo ponto e reaproveita o mesmo elemento de áudio (necessário no iPhone). O atraso não é guardado na memória (seria o do trecho, não o do filme).
- **Medido sem ouvir:** `services/vipsclub/lab/medir_sincronia.py` e a prova com bipes: a voz sai a 0 a 20 ms do tempo certo, com começo em 0 e no meio, atraso negativo e velocidade 0,96.
- **Como o vídeo juntado ficou:** o código (`tryServerRemuxDub`) continua no arquivo, sem uso.
- **Para valer:** reenviar o servidor ao Space.
- **Verificar:** [manual] iPhone: ligar a dublagem em qualquer ponto; o vídeo não deve travar nem voltar ao início, e a voz deve encaixar; pular alguns minutos e voltar.

## B293 — Servidor de medida recusava o pedido por falta de duração ("no-duration")

- **Achado no registro do iPhone (O Expresso Polar):** "O servidor não achou a sincronia · no-duration" em toda tentativa do caminho do servidor; a voz era descartada ou, no teste anterior, juntada com atraso 0, o que explica a dublagem atrasada. No caminho antigo o registro mostrava "atraso 0.00s" e "O servidor de sincronia não respondeu · demorou demais" (limite de 45 s curto demais) e "dub video error (4)" (o iPhone não abre o arquivo da dublagem).
- **Causa:** o servidor exigia a duração do filme e da dublagem, e o app mandava a da dublagem como 0 (o iPhone não consegue ler). Nunca houve medida.
- **Correção:** o servidor agora lê as durações dos próprios arquivos quando não vêm do app (`probe_duration` em `dubsync.py`). Os limites de espera da medida subiram para 100 s no app. Nada mais mudou.
- **Para valer:** reenviar o servidor ao Space.
- **Verificar:** [manual] iPhone: o registro deve mostrar "Dublagem pelo servidor: ligada" com um atraso diferente de 0.

## B292 — Dublagem pelo servidor ligada no iPhone e nas TVs sem escuta de som, sem "LIVE"

- **Pedido:** usar o caminho que funcione melhor para a dublagem encaixar no iPhone; no teste anterior o player mostrava "LIVE" com um número, travava e atrasava.
- **Causa do "LIVE":** o servidor gera o stream enquanto ele toca, e o player tratava isso como transmissão ao vivo (sem barra, sem duração). O travamento tinha como provável causa o formato (corrigido em B291).
- **Correção:** `REMUX_DUB_EXPERIMENT` ligado. Vale só para aparelhos que não conseguem escutar o som (iPhone, iPad e TVs sem esse recurso); computador e Android continuam no método de escuta. O stream agora sempre começa no 0 do filme, então relógio, legendas e posição salva continuam os do filme. Enquanto o stream é gerado, o player conta como filme (não "LIVE") e usa a duração do filme original (`remuxDub.duration`). Se a pessoa estava no meio do filme, o app volta a esse ponto quando o servidor já gerou aquela parte (espera até 2 min). Sem medida de atraso, a voz é descartada em vez de juntar com atraso 0. Desligar volta ao arquivo original no mesmo ponto.
- **Limite:** só dá para pular até onde o servidor já gerou (ele gera bem mais rápido que a reprodução).
- **Para valer:** reenviar o servidor ao Space (`enviar-para-o-space.ps1`).
- **Verificar:** [manual] iPhone: ligar a dublagem no começo do filme: sem "LIVE", barra com a duração do filme, voz encaixada; copiar o registro do sininho.

## B291 — Servidor da dublagem junta vídeo e voz no formato do iPhone e começa no ponto certo

- **Pedido:** a dublagem do iPhone continuava atrasada; achar uma solução que encaixe sempre, testando de verdade.
- **O que foi achado e corrigido no servidor (`remux.py`):** (1) o stream era TS; o iPhone só toca HEVC (H.265) em pedaços fMP4 marcados `hvc1`, o que explica o travamento do teste B287. Agora o servidor gera fMP4 e marca `hvc1` quando o filme é HEVC. (2) Ao começar no meio do filme, a cópia do vídeo só pode começar num quadro-chave anterior, e a voz começava no ponto exato, ficando segundos fora. Agora o servidor descobre o ponto real do primeiro quadro e começa a voz ali; devolve `video_start` e o app posiciona o filme no ponto onde a pessoa estava.
- **Como foi medido (sem ouvir):** `services/vipsclub/lab/medir_sincronia.py` cria um filme HEVC de teste com clarões de tela e uma dublagem com bipes em tempos conhecidos, passa pelo servidor e mede o tempo de cada clarão e de cada bipe na saída. Resultado: diferença entre 0 e 43 ms em início do zero, início no meio, quadros-chave de 10 s, atraso negativo e velocidade 0,96. Antes da correção, começar no meio dava 7 a 10 s de erro.
- **Não verificado:** a reprodução do HLS no iPhone real e o desempenho do Space com filme de verdade. A chave `REMUX_DUB_EXPERIMENT` continua desligada.
- **Para valer:** reenviar o servidor ao Space (`services/vipsclub/enviar-para-o-space.ps1`).

## B290 — Registro dos recursos do aparelho na dublagem (TV e iPhone)

- **Pedido:** saber se as TVs conseguem escutar o som para sincronizar a dublagem, e achar o motivo de a dublagem do iPhone continuar atrasada.
- **O que foi feito:** ao ligar a dublagem automática, o sininho registra "Dublagem: recursos do aparelho" com o caminho usado (escuta do som ou servidor), se existe `captureStream`, `AudioContext` e o motor do navegador. Nenhuma mudança de comportamento.
- **Por quê:** a lista oficial da Samsung só dá a versão do Chromium de cada TV; se o som capturado funciona na TV só se descobre no aparelho. O registro mostra isso e a deriva real.
- **Verificar:** [manual] ligar a dublagem na TV e no iPhone e copiar o registro.

## B289 — Dublagem no iPhone/TV só é ouvida depois que o servidor mede o atraso

- **Pedido:** aplicar o atraso medido pelo EternalDub no método normal da dublagem.
- **Situação:** o método normal já usa o atraso e a velocidade do EternalDub, mas só depois que o servidor responde. Até lá a voz tocava com atraso 0 e depois pulava para o lugar certo.
- **Correção:** em aparelhos que não conseguem escutar o som (iPhone, iPad, maioria das TVs) no filme automático, a voz fica muda e o áudio original continua tocando até o servidor responder; então a voz entra já no ponto certo. Se o servidor não responde, o comportamento de B282 continua (volta ao original e tenta a próxima fonte). Código: `waitingForServerDelay()` em `dubAudioSync.js`.
- **Verificar:** [manual] iPhone: ligar a dublagem; o áudio original toca por alguns segundos e a voz entra sem pular. Copiar o registro do sininho.

## B288 — Dublagem pelo servidor travava no iPhone: teste desligado e texto do aviso simplificado

- **Pedido:** o teste do B287 travou no iPhone e o botão β da dublagem sumiu; voltar ao método de antes, sem mandar para o servidor, e deixar no aviso do meio só algo como "Configurando sua dublagem, aguarde…".
- **Causa:** no teste, o vídeo era trocado por um stream juntado no servidor. Nesse modo não existe a segunda voz, e o botão β só aparece quando ela existe ou está carregando, por isso sumiu. O stream também travava.
- **Correção:** a chave `REMUX_DUB_EXPERIMENT` em `remuxDubExperiment.js` foi para `false`, então o iPhone volta ao método normal (voz em segundo vídeo, com a sincronia pelo servidor de medida). O código do teste fica guardado para outra tentativa. O aviso do meio passou a dizer só "Configurando sua dublagem, aguarde…" (e "pode levar até 1 minuto" quando o servidor está acordando); nenhuma menção a servidor.
- **Verificar:** [manual] iPhone: ligar a dublagem automática; o aviso aparece com o texto novo e o botão β fica embaixo, sem o girador.

## B287 — Experimento: dublagem pelo servidor (vídeo + voz juntos) no iPhone

- **Pedido:** voltar, só como teste no iPhone, o método antigo em que o nosso servidor junta o vídeo e a dublagem em um único stream já sincronizado; o resto fica igual.
- **O que foi feito:** `services/vipsclub/remux.py` + rotas `/start`, `/hls`, `/stop` em `app.py`. Diferente da versão aberta que foi removida (commit `ea8130c` do Space): só aceita pedidos do endereço do site (Origin), só links públicos (`dubsync.check_url`), no máximo 3 sessões, 6 inícios por minuto por cliente, vida curta e id secreto. O servidor aplica o atraso e a velocidade medidos pelo EternalDub (`atempo`). No site, `remuxDubExperiment.js` roda só em iPhone/iPad (`REMUX_DUB_EXPERIMENT`): resolve a voz, mede o atraso, pede o stream ao servidor e abre no player; qualquer falha cai no método atual sem mudar nada. Desligar a chave volta ao arquivo original no mesmo ponto.
- **Para valer:** o servidor precisa ser enviado ao Space (`services/vipsclub/enviar-para-o-space.ps1`). Sem isso o pedido recebe 404 e o app usa o método atual.
- **Limites conhecidos:** o contador de tempo do vídeo com dublagem começa em 0 no ponto onde a dublagem foi ligada; fontes que bloqueiam o servidor (403) não funcionam.
- **Verificar:** [manual] iPhone: ligar a dublagem no começo do filme e conferir a sincronia; copiar o registro do sininho.

## B286 — Sincronia da dublagem passa a deixar medidas no registro

- **Pedido:** a sincronia no iPhone ficou ruim; a base é a mesma em todos os aparelhos.
- **O que foi feito:** não dá para melhorar o que não se mede. A dublagem agora grava no sininho (Problemas registrados) uma linha ao definir o atraso ("servidor", "escuta do som" ou "manual", com atraso, velocidade e tipo de aparelho) e uma amostra por minuto com a deriva em ms. `dubAudioSync.js` (`logDriftSample`), `movieDubSync.js`, `playerDubAudio.js`.
- **Verificar:** [manual] ligar a dublagem no iPhone, deixar uns 3 minutos, copiar o registro e comparar atraso medido e deriva.

## B285 — Porcentagem da dublagem no aviso do meio da tela, não no botão β

- **Pedido:** spinner com a porcentagem ao lado do aviso "Ligando a dublagem"; tirar o spinner e a porcentagem do botão do player.
- **Correção:** `dubStartNotice.js` ganhou a linha spinner + porcentagem (`__percent`), alimentada por `progress` em `playerDubAudio.js`; o botão β (`playerScreenMethods-28-…js`) voltou a ser só a letra β.
- **Verificar:** [manual] ligar a dublagem: a porcentagem sobe no aviso do meio e o botão β não gira.

## B284 — Servidor de sincronia acordado ao abrir o site

- **Pedido:** acordar o servidor assim que a pessoa entra no app, antes de ligar a dublagem.
- **Correção:** `app.js` chama `wakeRemuxServer()` 2,5s após abrir e toda vez que a aba volta a ficar visível (em todos os aparelhos, TVs incluídas); o intervalo mínimo entre chamadas é 4 min (`remuxDubClient.js`).
- **Verificar:** [manual] abrir o site no iPhone, esperar um minuto e ligar a dublagem: sem "Acordando o servidor".

## B283 — Ligar a dublagem: aviso no meio da tela e espera pelo servidor

- **Pedido:** saber se o servidor de sincronia está ligando e pedir para aguardar; ao ligar a dublagem, fechar a janela e mostrar "ligando, aguarde" no meio da tela.
- **Correção:** `remuxDubClient.js` ganhou `isRemuxServerUp` e `waitForRemuxServer` (pergunta a cada 3s por até 75s; servidor dormindo falha sem cabeçalhos CORS, então "falhou" = ainda dormindo). `movieAutoDub.js` (`startAutoDubNow`) fecha a janela, mostra o aviso (`dubStartNotice.js` + CSS em `player-quality-menu.css`) e, onde o servidor é necessário (iPhone), troca o texto para "Acordando o servidor… pode levar até 1 minuto" e só liga a dublagem quando ele responde; se não acordar, avisa e desliga o botão.
- **Verificar:** [manual] iPhone com o servidor dormindo: aparece "Acordando o servidor…", depois "Ligando…", e a dublagem liga.

## B282 — Dublagem sem som no iPhone: tenta a próxima fonte

- **Sintoma:** log "O servidor de sincronia não respondeu · Load failed" e filme mudo (áudio original silenciado, dublagem sem sair).
- **Causa:** sem a resposta do servidor, a dublagem ficava tocando sem sincronia ("ajuste manual") com o áudio original mudo.
- **Correção:** `dubAudioSync.js` (`requireServer`) tenta o servidor de novo uma vez após 2,5s; se ainda falhar na dublagem automática do filme, marca "unsure" e o fluxo existente (`giveUpDub`) devolve o áudio original e tenta a próxima fonte. `playerDubAudio.js` liga a opção. Sem som decodificado já caía no mesmo fluxo (B206).
- **Verificar:** [manual] iPhone com servidor fora: volta o som original e tenta a próxima dublagem.

## B281 — Sininho: só os 2 últimos problemas, com "Ver mais"

- **Pedido:** a lista de problemas era longa demais para rolar.
- **Correção:** `whatsNewBell.js` mostra os 2 mais recentes e o botão "Ver mais" abre mais 10 por vez; "Copiar tudo" continua copiando o registro inteiro.
- **Verificar:** [manual] abrir o sininho > Problemas registrados.

## B280 — Dublagem automática busca por ordem de addon

- **Pedido:** procurar primeiro no FenixFlix, depois FrostStream, Meteor, Torrentio e os demais.
- **Correção:** `findDubSources` em `playerDubAudio.js` ordena pelo nome do addon (`DUB_ADDON_ORDER`) antes da pontuação; teste novo em `dubDirectSource.test.mjs`. Uma voz já preparada pela página do filme continua indo primeiro.
- **Verificar:** [manual] com os addons reais, a dublagem tenta o FenixFlix antes dos outros.

## B279 — Aviso da dublagem mandava "escolher outra fonte"

- **Pedido:** como a troca é automática, a frase mandando escolher podia confundir.
- **Correção:** `mismatchMessage` em `playerDubAudio.js` agora só diz que parece ser outro filme ou versão; o teste foi ajustado.
- **Verificar:** [manual] dublagem de duração diferente: o aviso não pede para escolher fonte.

## B278 — Botão de legendas sumia quando o vídeo não trazia faixas

- **Sintoma:** em alguns aparelhos/vídeos não havia botão de legendas na barra do player.
- **Causa:** o botão só era criado se o vídeo já tivesse faixas (`hasSubtitleTracksAvailable()`); legendas de addon não contavam. Não foi removido por mim; era condição antiga.
- **Correção:** `playerScreenMethods-28-…js` mostra o botão sempre, em todos os aparelhos. A janela abre vazia (só "Desativar" e tamanho) se não houver legendas.
- **Verificar:** [manual] vídeo sem faixas: o botão aparece e abre a janela de Legendas.

## B277 — Player: "?" fora, botões de TV, pular abertura no tema, girar o celular, slide de dublagem

- **Pedido:** tirar o "?" do topo; na TV tirar volume, tela cheia e download; botão "Pular abertura" no tema do app; corrigir o player quebrar ao girar o celular com a engrenagem aberta; tour com slide da dublagem automática; checar o ícone β de dublagem no celular.
- **Causas e correções:** (1) "?" removido (`playerScreenMethods-15`). (2) TV detectada pelo user agent (Tizen/WebOS/BRAVIA/Fire TV/Android TV…) em `playerScreenMethods-28`: sem volume, tela cheia e download. (3) `syncSkipIntroButtonTheme` pintava cinza por cima do tema com `!important`; no site agora limpa os estilos inline e deixa o tema obsidian valer (`…-08`). (4) Ao virar a orientação o player agora fecha engrenagem/legendas e zera a rolagem (`…-27`); no Chrome emulado girar já funcionava, o quebra do iPhone não foi reproduzido. (5) Slide "Dublagem automática" em `playerCoachTour.js`. (6) O botão β aparece normalmente no celular quando a dublagem está ativa (conferido injetando o botão); a causa provável de não ser visto era o HUD deslocado do B275.
- **Verificar:** [manual] iPhone: abrir a engrenagem, girar, a engrenagem fecha e reabre certa; TV: sem volume/tela cheia/download; episódio com abertura: botão com o vidro do tema.

## B276 — Botões e textos a menos no player e no detalhe

- **Pedido:** tirar o botão "Janela flutuante" (PiP) do player; no celular tirar também volume e tela cheia; tirar do detalhe do filme o texto sob as qualidades ("Procurando…", "Sem português confirmado…") e do painel de qualidade as linhas "Procurando áudio em português…".
- **Correção:** `playerScreenMethods-28-…js` (sem PiP; sem volume/tela cheia quando `data-layout="mobile"`), `smartPlayDetail.js` (`message()` vazio), `playerScreenMethods-63-…js` (linhas removidas; a busca de português continua rodando em segundo plano).
- **Verificar:** [auto] medido em emulação: celular só tem Play, Download e Qualidade; computador mantém volume e tela cheia. [manual] ver o detalhe do filme sem a linha de texto.

## B275 — iPhone: HUD do player deslocado para a esquerda e cortado

- **Sintoma:** no iPhone (deitado e em pé) a barra de controles e os painéis (Qualidade e idioma, Legendas) apareciam empurrados para a esquerda, cortados na borda, com o vídeo no lugar certo.
- **Causa (provável):** `#player` tem `overflow: hidden`, que ainda pode ser rolado por código. Um foco/`scrollIntoView` em algo dentro dos painéis (que ficam fora da tela quando fechados) rolava a caixa para o lado. Não reproduzi no iPhone; só confirmei que `overflow: clip` bloqueia essa rolagem.
- **Correção:** `#player { overflow: clip }` (css/zz-responsive-player.css) e, para iOS antigo, um ouvinte em `js/app.js` que devolve `scrollLeft/scrollTop` a 0.
- **Verificar:** [manual] no iPhone, abrir Qualidade e idioma e Legendas, fechar, e ver a barra e os painéis no lugar.

## B274 — Trocar de fonte no player demorava sem avisar

- **Sintoma:** ao tocar numa fonte (addon) em "Qualidade e idioma", nada mudava na tela por vários segundos; a pessoa não sabia se tinha pegado e tocava de novo.
- **Causa:** `activateSourcesFocus` chamava `playStreamCandidate` (resolve o link, pode demorar) sem nenhum sinal visual e sem barrar toques repetidos.
- **Correção:** o cartão mostra "Trocando…" no mesmo instante (classe `is-switching`) e um segundo toque no mesmo cartão é ignorado enquanto a troca carrega.
- **Verificar:** [manual] abrir Qualidade e idioma, tocar numa fonte e ver "Trocando…" de imediato; tocar várias vezes não reinicia a troca.

## B273 — Barra do player no celular, códigos no painel e tela de QR

- **Sintoma:** no celular a barra do player ficava gigante e bagunçada (botões em duas linhas, título cortado; deitado, os botões passavam por cima do Play). O painel "Qualidade e idioma" mostrava códigos e endereços ("Details", "Resolver status", URL). A tela "Entrar com QR Code" abria no primeiro acesso.
- **Causa:** com 7 botões de ferramenta a fileira não cabia na coluna da direita e quebrava; o Play centralizado (B272) ficava por cima. No site, `formatPlaybackErrorForSources` anexava as linhas técnicas à mensagem. O início do app mandava visitantes para a tela de QR.
- **Correção:** `css/zz-responsive-player.css` (botões encolhem para caber numa linha; menores quando o celular está deitado), `playerScreenMethods-17-...message.js` (no site só a frase simples), `js/app.js` (a tela de QR não abre mais na entrada; o login continua em Ajustes).
- **Verificar:** [manual] player no celular em pé e deitado (360×640, 390×844, 430×932, 667×375, 740×342); abrir Qualidade e idioma com uma fonte vencida e conferir que só aparece a frase; abrir o site sem conta e ir direto aos perfis.

## B271 — Painéis do player quebrados no tablet e no celular; falhas de teste deixadas pelo Codex

- **Complemento (B271b):** no celular o "Tamanho P M G" das Legendas ainda ficava espalhado de ponta a ponta, porque a regra `#player.player-side-panel-open #playerSubtitleDialog …` (mais específica) vencia a correção. A regra nova usa a mesma especificidade e fica depois no CSS. Conferido no celular (390×844), no tablet em pé e na TV.

- **Sintoma:** no tablet (em pé) o painel de Legendas virava uma coluna de ~160 px: nomes de idioma cortados ("Chi…", "Esl…"), título quebrado e "Tamanho P M G" em duas linhas. A engrenagem (Qualidade e idioma) tinha o mesmo problema. No celular o painel ocupava 43% da tela.
- **Causa:** `--side-panel-width` (components-70.css) vale 320 px para telas normais, mas no layout mobile a interface do player é desenhada em tamanho dobrado e exibida com zoom 0,5. Os 320 px viravam 160 px na tela. As regras de painel para mobile (`zz-responsive-player.css`) perdiam para a regra com 3 ids de components-70.
- **Correção:** `zz-responsive-player.css` redefine `--side-panel-gap/-width/-space` no layout mobile em unidades do zoom (painel de 400 px na tela). Até 600 px de largura (celular) o painel vira uma folha sobre o vídeo e os controles não encolhem. O rodapé "Tamanho P M G" fica alinhado à esquerda no celular.
- **Conferido:** tablet em pé e deitado, celular, painéis de Legendas e de Qualidade/idioma, com player local.
- **NOTA (Codex): tudo o que o Codex deixou quebrado foi resolvido neste commit.**
  - B47 (`check-regressions`): o botão Auto do painel de dublagem agora é o último da fila (`adjustment.append(minus, offset, plus, autoButton)`), então esconder/mostrar não desloca os botões; a verificação aceita esse layout.
  - `seriesPreference.test`: o Smart Play liga por padrão desde `4864f140`; o teste da ordem clássica desliga o Smart Play.
  - `dubAudioRegressions.test`: o stub de `autoDubEnabled.js` não exportava `movieDubEnabledFor`; faltava `classList.toggle`/`add` nos elementos falsos; o teste das setas da janela de áudio usa agora elementos visíveis.
  - Testes de player antigos (`playerHdrPresentation`, `playerHiddenExit…`, `playerPartyModalLifecycle`, `playerScreenLifecycleGuards`, `…41-avplay-track-number`, `…41-manifest-audio-metadata`): stubs dos ajudantes novos, nomes de idioma em português, `rejectFakeVideo`, apresentação do carregamento síncrona nos casos de HDR, e saída limpa do processo.
  - Nenhuma mudança de comportamento do app foi necessária para esses testes.
- **TV:** o CSS novo só vale para `data-layout="mobile"`; a TV (layout desktop) não é afetada.

## B270 — Investigação das travadas da Home (medido localmente, sem correção ainda)

- **Como medi:** app local com o painel do navegador VISÍVEL (com o painel oculto o Chrome limita a 1 quadro por segundo e as medidas ficam falsas), API Long Animation Frames, build sem minificar (`NUVIO_DEBUG_BUNDLE=1 npm run build`).
- **Achados (Home com 14 linhas, ~2.800 elementos, ~470 imagens):**
  - O código roda pouco; o tempo vai para **layout forçado**: leituras de medida logo depois de alterações. Por 40 teclas: 360 a 570 ms de layout forçado, 7 a 14 quadros de 60 a 290 ms.
  - Maiores fontes: abrir/fechar a barra lateral (ajuste de texto `fitRootSidebarText`, ~60 ms cada, mas é só o primeiro a ler depois do layout sujo), alinhamento horizontal da linha (`getModernTrackAlignedScrollTarget`, ~50 ms) e `focusEngine.handleKey` (~20 ms por tecla).
  - Carga da Home: quadros de 365 a 657 ms ao montar linhas e capas; boot: `app.bundle.js` 442 ms e `dash.all.min.js` 208 ms.
  - Tela de detalhes: `.detail-glass-art` cobre a tela com `filter: blur(54px)`; trailer do YouTube de 1024x768 em iframe por trás. Não consegui medir o custo (painel oculto na hora).
- **Descartado (testado, sem ganho confiável):** pular o ajuste de texto da barra durante a animação; `content-visibility: auto` nas linhas (863 ms contra 876 e 1.416 ms, variação maior que o efeito); tirar o blur do véu `#nvSheetScrim`.
- **Medidor:** "Travada" no log agora usa Long Animation Frames quando o navegador tem (arquivo, função, layout forçado, pintura).
- **Próximo passo possível:** agrupar leituras e escritas de layout em `handleKey` e no alinhamento da linha; medir o blur de `.detail-glass-art` com o painel visível.

## B269 — Travadas diziam "tela home" mesmo no player [diagnóstico]

- **Achado no log:** as linhas "Travada" vinham sempre com "tela home" e sem pista do que a Home fazia. A tela era lida do endereço da página, que o app não usa, e a pista da Home só existia em TV. Várias travadas (331, 655, 749, 1135 ms) caíram cerca de 10 s depois do "Tempo de início do vídeo", ou seja, provavelmente no player.
- **Correção:** a tela vem do Router; na Home, a pista do que ela fazia (linhas, capas, fila) agora vale também no desktop; no player, a linha diz o estado da dublagem e o segundo do filme.
- **Ainda não corrige as travadas:** só diz onde estão.
- **Verificar:** `jankLog.test.mjs`.

## B268 — Filme 3D lado a lado, "fonte" de aviso e dublagem quebrada [auto]

- **3D (print do usuário):** "O Expresso Polar [3D HSBS]" ganhou a corrida e tocou com a imagem duplicada (um quadro por olho). Agora arquivos 3D (3D, HSBS, SBS, H-OU...) não são oferecidos se o mesmo addon tem outro arquivo; se só houver 3D, ele continua na lista.
- **Aviso virou fonte:** "Ratings Addon not configured" aparecia como fonte e entrou no fallback (Dia Ruim: 64 s). Avisos ("not configured", "⚠️") são sempre removidos.
- **Dublagem 22x "movieAuto is not defined":** o commit cc66de62 (Codex) usava `movieAuto` dentro de `tryDubSource` sem receber o valor. Agora é passado como parâmetro.
- **Verificar:** `adClipFilter.test.mjs` (B268).
- **Falhas que já existiam:** `seriesPreference.test.mjs` e `dubAudioRegressions.test.mjs`.

## B267 — Fontes com link direto pulavam a corrida; travadas dizem o que a Home fazia [auto]

- **Sintoma (log):** "Format error" aparecia 7 a 13 s antes da linha "Corrida de fontes"; "Futuro Futuro" levou 24 s (FrostStream, arquivo direto) sem corrida.
- **Causa:** fonte com link direto começava no `mount` do player direto no vídeo e só caía na corrida depois de falhar, pelo caminho de fallback.
- **Correção:** a corrida roda antes do primeiro início também para fontes diretas (só Play automático, sem link reaproveitado). Se outra fonte vence, ela toca pelo mesmo caminho das resolvidas.
- **Medidor:** a linha "Travada"/"Toque lento" agora diz o que a Home fazia (montando linhas, carregando capas, fila de capas). Dados do log: travadas de 366 a 457 ms na Home.
- **Verificar:** `jankLog.test.mjs`, `sourceRace.test.mjs`; ler "Corrida de fontes" sem "Format error" antes.

## B266 — Medidor de travadas e toques lentos no log [diagnóstico]

- **Sintoma:** "travadinhas na Home e ter que apertar botões duas vezes", sem dado de qual tela/botão.
- **Feito:** o app grava no log (sino > Problemas registrados) "Toque lento" (clique/tecla acima de 200 ms, com o elemento tocado, quanto esperou/rodou/pintou e a tela) e "Travada" (página parada mais de 300 ms). No máximo 1 linha a cada 1,5 s.
- **Verificar:** `jankLog.test.mjs`; usar a Home/botões e ler as linhas no log.
- **Ainda não corrige nada:** só mede, para achar a causa real.

## B265 — Corrida de fontes dava vitória sem provar o arquivo [auto]

- **Sintoma (log do usuário):** "Corrida de fontes · venceu FrostStream · FrostStream: pronta 0.0s | FenixFlix: pronta 0.0s" seguido de "Format error". Arquivos diretos eram dados como prontos sem teste; o filme "começava" e falhava (O Grinch 34,9 s).
- **Correção:** arquivo direto agora é aberto num vídeo escondido até ler a duração (recusa erro de formato, sem imagem e vídeo curto demais). Se uma rodada inteira falha, até 3 rodadas com as próximas fontes que o Play automático escolheria. O log mostra cada rodada.
- **Verificar:** `sourceRace.test.mjs`.

## B264 — Corrida de fontes no início automático [auto + a testar ao vivo]

- **Pedido:** carregar 3 fontes ao mesmo tempo e tocar a primeira que ficar pronta, cancelando as outras, em vez de tentar uma por vez (fonte que falha custava 12 a 25 s).
- **Feito:** no primeiro início automático do filme (nunca em fonte escolhida à mão, nem em link reaproveitado), até 3 fontes iguais em tamanho de imagem e tipo de som, de addons diferentes, resolvem o link e leem a lista do vídeo ao mesmo tempo. A primeira pronta toca; as outras são canceladas. Fontes cujo codec o navegador não toca (por exemplo HEVC ou Dolby) são recusadas antes. Só pedidos leves; o vídeo em si não é baixado pelas perdedoras. Se ninguém ficar pronto em 12 s, o início normal segue como antes. Cada corrida grava uma linha "Corrida de fontes" no log com quem venceu e o tempo de cada uma.
- **Desligar:** `localStorage.setItem("nuvioSourceRace","0")` no console do navegador (para comparar); apagar a chave liga de novo.
- **Verificar:** `sourceRace.test.mjs`; abrir filmes e ler "Corrida de fontes" e "Tempo de início do vídeo" no log.
- **Testes que já falhavam antes (não são deste):** 20 testes do player (HDR, `dubAudioRegressions`, etc.).

## B263 — Erro de vídeo diz qual fonte falhou [auto]

- **Pedido:** fontes com "Format error" custavam de 12 a 25 s (a primeira falha e o app tenta outra), mas o log não dizia qual fonte era.
- **Feito:** a linha "O vídeo deu erro" agora termina com "fonte: addon · qualidade · nome do arquivo · servidor". Nunca inclui o link nem chaves.
- **Verificar:** `playingSource.test.mjs`; quando um vídeo der erro, a linha no sino traz a fonte.

## B262 — Medidor de início separa servidor e player [auto]

- **Pedido:** na primeira medida (5,3 s), 4,5 s foram entre "link pronto" e "duração lida", sem saber se era o servidor ou o player.
- **Feito:** a linha "Tempo de início do vídeo" agora traz, para vídeos HLS, o tempo da lista, da faixa e do primeiro pedaço, cada um com o tempo de espera do servidor e o tamanho do pedaço. Só mede.
- **Verificar:** `startupTiming.test.mjs`; abrir um filme HLS e ler a linha no sino, em "Problemas registrados".

## B261 — Cronômetro do início do vídeo no log de problemas [auto]

- **Pedido:** o vídeo demora para começar depois do Play e não se sabia em qual etapa.
- **Feito:** o app mede do clique no Play até o primeiro quadro e grava uma linha "Tempo de início do vídeo" no log de problemas: total, abrir o player, link pronto, duração lida, 1º quadro, addon e motor. Não muda o comportamento; só mede.
- **Verificar:** `startupTiming.test.mjs`; abrir um filme e ver a linha no log (engrenagem, problemas).

## B260 — Dublagem automática manual por filme, com "Sempre" e chave ON/OFF [auto + visual]

- **Pedido:** a dublagem automática deve ficar desligada e só carregar quando a pessoa ativa na engrenagem; opção de deixar ligada em todos os filmes; chave no estilo ON/OFF.
- **Antes:** a escolha ficava salva no navegador (`nuvioAutoDubMovies`), então ligar uma vez deixava ligada em todo filme.
- **Feito:** a chave vale só para o filme aberto e volta a "desligada" a cada filme novo. A caixinha "Sempre" ao lado guarda a escolha para todos os filmes (`nuvioAutoDubAlways`); desligar a chave também desmarca "Sempre". A chave virou uma pílula ON/OFF na cor do tema. A escolha antiga salva é ignorada.
- **Verificar:** `autoDubSwitch.test.mjs`; na engrenagem de um filme, ligar, sair e abrir outro: deve vir desligada, e com "Sempre" marcada vir ligada.

## B259 — Propagandas curtas apareciam como se fossem o filme [auto]

- **Sintoma:** alguns addons listam propaganda ou teaser como fonte do filme, e dava para tocar.
- **Causa:** nenhuma checagem do tamanho; o clipe aparecia ao lado das fontes reais.
- **Correção:** filtro oculto na entrada das fontes (`adClipFilter.js`, em `streamRepository.js`): se o tamanho é conhecido e menor que 120 MB (filme) ou 20 MB (episódio), a fonte some da lista e da escolha automática. Fonte sem tamanho conhecido fica.
- **Verificar:** `adClipFilter.test.mjs`; no site, abrir um filme e conferir que nenhuma fonte de poucos MB aparece.

## B258 — Filme volta mudo depois de recarregar [auto]

- **Sintoma:** depois de uma trava e recarga o filme voltava sem som.
- **Causa:** a dublagem silencia o áudio original do filme. Na recarga, o novo sincronizador lia esse mudo (ou o mudo temporário da abertura) como "o usuário silenciou" e mantinha o filme mudo.
- **Correção:** o app lembra o que ele mesmo silenciou (`mutedByDub`) e o estado da abertura (portão de áudio, capa), e só trata como escolha do usuário o mudo que não veio dele.
- **Verificar:** filme com dublagem, forçar recarga por trava: o som deve voltar. O teste `dubAudioRegressions.test.mjs` já falhava antes (stub sem `movieDubEnabledFor`), vem do Codex.

## B257 — Vídeo trava e volta ao início [auto]

- **Sintoma:** durante o filme ele travava várias vezes e voltava ao início; numa dessas voltou sem som.
- **Causa provável (sem o log do usuário ainda):** quando uma trava recarrega a fonte, a posição a retomar era lida do vídeo naquele instante; se o vídeo travado devolvia 0, o filme reabria no começo.
- **Correção:** o player guarda a última posição realmente tocada (`lastGoodPlaybackSeconds`) e a usa quando a leitura vem 0, na recarga por trava e na recarga por erro de mídia.
- **Verificar:** `node scripts/check-regressions.mjs` e, no filme, forçar uma recarga (trocar fonte/áudio) depois dos 5 min: deve continuar do mesmo ponto. A volta sem som ainda precisa do log de problemas (engrenagem > problemas) para achar a causa.

## B249 — Resposta da Home e controles do player [auto + visual]

- **Sintoma:** a câmera da Home atrasava a seleção, a consulta de progresso podia atrasar o vídeo e os painéis deslocavam controles ou exibiam fundo escuro na transição.
- **Correção:** a câmera acompanha a entrada mais cedo, a retomada remota deixa de bloquear a abertura e os painéis permanecem sobre o vídeo. Legendas e volume recebem controles de foco atualizados.
- **Verificar:** navegar rapidamente na Home, iniciar um vídeo com progresso remoto, abrir legendas e engrenagem e alternar o painel de episódios.

## B248 — Filme não inicia após falha da fonte [auto]

- **Sintoma:** uma fonte escolhida manualmente podia falhar sem tentar outro fornecedor.
- **Correção:** a abertura de filmes tenta fontes alternativas, priorizando outros fornecedores e encerrando após o limite configurado.
- **Verificar:** abrir um filme com a primeira fonte indisponível e confirmar que a próxima inicia sem sair do player.

## B244 — Volume sobreposto à barra de progresso [auto + visual]

- **Sintoma:** o ajuste de volume flutuava sobre o progresso e podia receber a interação incorretamente.
- **Correção:** o volume ocupa espaço próprio na barra, recebe eventos diretamente e acompanha o estado de áudio. O painel de legendas também ganhou busca e navegação lateral.
- **Verificar:** abrir legendas, percorrer idiomas com as setas e arrastar o volume durante a reprodução.

## B243 — A faixa de episódios prendia a navegação [auto + visual]

- **Sintoma:** pressionar para baixo nos episódios mantinha a faixa aberta. Alguns contornos continuavam brancos ao mudar o tema.
- **Correção:** a seta para baixo devolve o foco aos controles, e os contornos do player usam a cor de foco do tema.
- **Verificar:** `node --test js/ui/screens/player/episodeRail.test.mjs`; navegar com as setas em um tema colorido.

## B242 — Foco e troca de temporada pouco claros [auto + visual]

- **Sintoma:** a opção de temporada não indicava claramente a seleção e a navegação por setas podia perder o foco entre os botões.
- **Causa:** o foco da faixa e a seleção de temporada eram tratados de forma inconsistente, inclusive ao passar o mouse.
- **Correção:** o menu distingue foco e seleção, as teclas de navegação e de confirmação compartilham o tratamento do controle remoto e a troca anima o nome e as miniaturas.
- **Verificar:** `node --test js/ui/screens/player/episodeRail.test.mjs`; conferir também com um controle de TV.

## B01 — Addons e plugins bloqueados no navegador (CORS) [auto]

- **Sintoma:** addons não carregam ou não instalam no navegador; plugins dão "Plugin execution is TV-only".
- **Causa:** o app foi feito para TV, onde as requisições saem por um serviço Node sem CORS. No navegador, a maioria dos sites bloqueia por CORS, e os plugins estavam desativados de propósito no modo browser.
- **Correção:** proxy em `scripts/serve.mjs` (`/__nuvio_proxy?url=...`) e `js/core/network/browserProxy.js`. O `httpClient` tenta direto e cai no proxy se for bloqueado; os plugins usam sempre o proxy. O `nuvio.env.js` servido pelo `serve` liga `__NUVIO_WEB_PROXY__` e `__NUVIO_ALLOW_BROWSER_PLUGIN_RUNTIME__`.
- **Verificar:** o proxy busca um site sem CORS; o `nuvio.env.js` contém as duas flags.

## B02 — Proxy podia ser usado para acessar a própria máquina [auto]

- **Sintoma (risco):** qualquer pessoa com acesso ao site poderia pedir ao proxy `localhost`/`127.x`/`169.254.x`.
- **Correção:** `isBlockedProxyHost` em `scripts/serve.mjs` responde 403 para esses destinos.
- **Verificar:** o proxy recusa `http://127.0.0.1/...` com 403.

## B03 — Login do TorBox/Real-Debrid falhava no navegador (CORS) [auto]

- **Sintoma:** não dava para conectar o debrid no navegador.
- **Causa:** `js/data/remote/api/debridApi.js` usava `fetch` direto; as APIs do TorBox e do Real-Debrid não liberam CORS.
- **Correção:** `debridApi.js` usa `fetchWithBrowserCorsFallback`.
- **Verificar:** o bundle contém a chamada com fallback no `debridApi`.

## B04 — "Could not resolve this Debrid stream": formulário chegava ilegível [auto]

- **Sintoma:** ao dar Play com TorBox, erro `stream-resolve`.
- **Causa:** o TorBox recebe o torrent como `FormData`. O navegador põe o `Content-Type` (com o `boundary`) no pedido ao proxy, mas o proxy só repassava os cabeçalhos codificados, e o TorBox recebia um corpo que não conseguia ler.
- **Correção:** o proxy copia o `content-type` do pedido quando a página não definiu um.
- **Verificar:** um POST multipart pelo proxy chega ao destino com os campos e o `boundary` certos.

## B05 — "Login required" ao conectar o TorBox no site com senha [auto]

- **Sintoma:** no Render, com `NUVIO_PASSWORD` ativo, a conexão do TorBox e as chamadas de addons pelo proxy davam "Login required".
- **Causa:** `fetchViaBrowserProxy` usava `credentials: "omit"`, então o cookie de sessão do login não ia junto.
- **Correção:** `credentials: "same-origin"` em `browserProxy.js`.
- **Verificar:** com senha ativa, o proxy responde 401 sem cookie e 200 com o cookie de sessão; o bundle não tem `credentials:"omit"` no `fetchViaBrowserProxy`.

## B06 — Site público sem senha [auto]

- **Sintoma (risco):** sem senha, qualquer pessoa usaria o site e o proxy.
- **Correção:** `scripts/serveAuth.mjs`; com `NUVIO_PASSWORD` definido, tudo exige login (página `/__login`), com limite de tentativas.
- **Verificar:** sem cookie, `/` redireciona para `/__login` e o proxy responde 401; com a senha certa, tudo libera.

## B07 — Grade de avatares vazia, sem como pôr foto de perfil [manual]

- **Sintoma:** não dava para escolher foto no editor de perfil.
- **Causa:** o catálogo de avatares vem do servidor Supabase oficial do Nuvio, que não está configurado.
- **Correção:** botões "Enviar foto", "Trocar foto" e "Remover foto" (`js/core/profile/profileAvatarUpload.js`). A imagem é cortada em quadrado, reduzida para JPEG de 256 px e salva no `avatarUrl` do perfil.
- **Verificar (manual):** Settings → Profiles → Manage Profiles → editar ou criar perfil → Enviar foto → salvar; a foto aparece na tela de perfis e na barra lateral.

## B08 — Configurações e addons diferentes em cada perfil [auto]

- **Sintoma:** cada perfil tinha os próprios addons e configurações.
- **Pedido:** configurações gerais, iguais para todos os perfis.
- **Correção:** `js/core/profile/sharedProfileData.js`. `profileScopedStore`, `addonRepository` e `pluginStore` sempre usam o perfil "1". Apagar um perfil secundário não apaga as configurações compartilhadas. Histórico e biblioteca continuam por perfil.
- **Verificar:** `scripts/test-profile-scoped-store-cache.mjs`.

## B09 — Correção "não funcionou", mas era o servidor antigo rodando [manual]

- **Sintoma:** o erro persistia depois da correção.
- **Causa:** o `npm run serve` não tinha sido reiniciado e continuava rodando o código antigo.
- **Como evitar:** depois de mudar `scripts/serve.mjs` ou `scripts/serveAuth.mjs`, reinicie o servidor (Ctrl+C e rode de novo). Depois de mudar arquivos em `js/` ou `css/`, rode `npm.cmd run build`. No Render, confira em **Events** se o último deploy está "Live".

## B10 — `npm` bloqueado no PowerShell [manual]

- **Sintoma:** `npm.ps1 cannot be loaded because running scripts is disabled`.
- **Causa:** política de execução de scripts do Windows.
- **Como evitar:** use `npm.cmd` no lugar de `npm` (ex.: `npm.cmd run serve`).

## B11 — Login sem e-mail (entrada automática na conta da casa) [auto]

- **Pedido:** entrar só com a senha do site e escolher o perfil, sem digitar e-mail.
- **Como funciona:** `scripts/householdSession.mjs`. Depois da senha do site, o `nuvio.env.js` pede `/__auto_session` uma única vez por navegador; o servidor entra numa conta única do Supabase (`nuvio-household@example.com`) usando a chave `SUPABASE_SERVICE_ROLE_KEY`, que fica só no servidor, e devolve uma sessão normal.
- **Cuidados:** a `service_role` nunca pode aparecer no `nuvio.env.js` (o script verifica). `/__auto_session` exige o cookie da senha do site.
- **Verificar:** sem cookie, `/__auto_session` responde 401; com cookie, devolve tokens; o `nuvio.env.js` tem o trecho de login automático e não contém a chave secreta.

## B12 — Diagnóstico sem acesso aos logs: página `/__status` [auto]

- **Motivo:** amigos não viam os perfis uns dos outros, e não havia como saber se o problema era a configuração do Supabase, as chaves ou o navegador logado em outra conta.
- **O que faz:** `scripts/statusPage.mjs` mostra se a senha e as chaves estão configuradas (só o tipo da chave, nunca o valor), se o servidor consegue entrar na conta da casa, quais perfis existem no Supabase e em qual conta **aquele navegador** está logado.
- **Também mostra:** addons salvos no Supabase e se o TorBox/debrid está conectado (só o nome do serviço).
- **Verificar:** sem a senha do site, responde 401; com a senha, lista perfis, addons e TorBox e não contém nenhuma chave nem a credencial do TorBox.

## B13 — Navegador do amigo "não logado" mesmo com o servidor certo [resolvido]

- **Sintoma:** `/__status` mostrava o servidor todo ✅, mas "Logado no Supabase: não" no navegador do amigo, com perfis só locais (Profile 1, Luska). Por isso ninguém via o perfil do outro.
- **O que foi adicionado para descobrir a causa:** o `nuvio.env.js` agora guarda no navegador um histórico do login (`__nuvioAuthDebugLog`): login automático ok/falhou e **quando o app apaga a sessão e de onde** (qual código chamou). O `/__status` mostra esse histórico e tem o botão "Conectar este navegador à conta da casa".
- **Atenção:** ao conectar, o app baixa os perfis do Supabase e substitui os perfis locais daquele navegador; um perfil criado só localmente (ex.: Luska) precisa ser criado de novo depois de conectar.
- **Resultado:** com o botão "Conectar este navegador" funcionou. Causa provável: o navegador já estava aberto antes do login automático ser ativado no Render, então não pediu a sessão.
- **Verificar:** `nuvio.env.js` contém `__nuvioAuthDebugLog`.

## B14 — Addons/configurações salvos "no perfil" em vez de gerais (na nuvem) [auto]

- **Sintoma:** os addons e as configurações não eram iguais para todos; cada aparelho/perfil tinha os seus.
- **Causa:** a sincronização nativa do Nuvio é por perfil (`p_profile_id`). Com o perfil Luska ativo, o app buscaria "os addons do Luska" (vazio) e não enviaria mudanças feitas nele.
- **Correção:** `librarySyncService.js` sempre usa o perfil compartilhado ("1") e envia a lista a partir de qualquer perfil. No banco (`docs/supabase/02-shared-addons-settings.sql`), as funções de configurações, credenciais (TorBox) e plugins ignoram o perfil e guardam uma cópia única; addons e plugins gravados direto na tabela são forçados para o perfil 1 por um trigger.
- **Verificar:** checagens B14 no `check-regressions.mjs`.

## B15 — Configurações gerais só no perfil principal; pessoais por perfil [auto]

- **Pedido:** o perfil principal cuida de streaming, conexões e configurações gerais (valem para todos); os outros perfis só usam e mantêm apenas configurações pessoais.
- **Como:** `js/core/profile/sharedProfileData.js` define o que é geral (addons, plugins, TorBox/debrid, torrent, TMDB, MDBList, AnimeSkip, selos de stream, catálogos, coleções, servidores de mídia) e o que é pessoal (tema, layout, modo ambiente, modo Essencial/Avançado, player/legendas/áudio, trailers, Trakt). `profileScopedStore` só compartilha as gerais. Outros perfis: addons somente leitura (com aviso), seções Content & Discovery/Integrations/Plugins/selos escondidas, e não enviam addons/plugins à nuvem. No banco (`03-general-vs-personal.sql`): configurações por perfil, com a parte geral sempre vinda do perfil 1; credenciais só aceitas do perfil 1.
- **Verificar:** checagens B15 e `scripts/test-general-settings-store.mjs`; o teste original `test-profile-scoped-store-cache.mjs` voltou a valer para as configurações pessoais.

## B16 — Build travado para sempre ao reescrever vw/vh [auto]

- **Sintoma:** `npm run build` nunca terminava depois de adicionar a escala do navegador.
- **Causa:** a regra do build troca `12vw` por `calc(12 * var(--nuvio-vw, 1vw))`. O PostCSS visita a declaração de novo quando o valor muda, e o `1vw` do próprio resultado era reescrito outra vez, sem fim.
- **Correção:** `rewriteViewportUnits` ignora valores que já têm `var(--nuvio-vw/vh)`, e a troca roda numa única passada no fim (`OnceExit`), o que também cobre os blocos `:root` que outras etapas do build criam.
- **Verificar:** o bundle não tem nenhum `vw`/`vh` sem reescrever e o build mantém a proteção.

## B17 — Escala proporcional no navegador (fase 1 do responsivo) [auto + manual]

- **O que faz:** `assets/runtime/browser-viewport-scale.js` trata a página como uma tela virtual de 1920×1080 e aplica `zoom` para caber na janela (notebook 1366×768 = 0,71×; 4K = 2×). Não age em TV (Tizen/webOS) nem em telas menores que 1000×560 (celular e tablet em pé ficam para a fase 2).
- **Cuidados testados:** clique com mouse e foco por setas continuam alinhados; imagens carregam; sem rolagem lateral.
- **Verificar (manual):** abrir em 1366×768 e em 4K, clicar no menu e andar pelas fileiras com as setas.

## B18 — Addons no Supabase, mas não carregavam no navegador dos amigos [auto]

- **Sintoma:** os addons apareciam no Supabase e no `/__status`, mas os navegadores dos amigos (conta da casa certa) continuavam sem addons.
- **Causa provável:** o app lê os addons **direto da tabela** `addons`; projetos novos do Supabase podem não liberar tabelas para a API, e a leitura volta "permission denied" (403/42501). O app tratava isso como erro e mantinha a lista local vazia. O `/__status` funcionava porque usa a função `sync_pull_addons`, que não depende dessa liberação.
- **Correção:** `librarySyncService.js` tenta `sync_pull_addons` quando a leitura da tabela é negada; `docs/supabase/04-table-access.sql` libera as tabelas `addons`, `plugins` e `profiles` para usuários logados (a segurança por linha continua valendo). O `/__status` ganhou a linha "App consegue ler a tabela de addons".
- **Verificar:** checagem B18; teste local com o Supabase simulado negando a tabela: o perfil secundário recebeu os addons pela função.

## B19 — Layout de celular (fase 2 do responsivo) [auto + manual]

- **O que faz:** `css/mobile.css`, ativado por `html[data-layout="mobile"]` (o script de escala marca a página assim quando a tela é menor que 1000×560). Menu vira barra embaixo; Início com destaque em cima e pôsteres menores; tela do filme em uma coluna; lista de fontes em largura total; tela de perfis com dois por linha.
- **Cuidados:** todas as regras ficam dentro de `html[data-layout="mobile"]`, então computador e TV não mudam. Os tamanhos de pôster das configurações de Layout são escritos direto no elemento da tela, por isso são sobrescritos num elemento interno (`.home-main`).
- **Verificar (auto):** checagem B19 garante que nenhuma regra do arquivo escapa do escopo de celular.
- **Verificar (manual):** em 375×812, nenhuma tela passa da largura (Início, filme, fontes, perfis); tocar num pôster abre o filme; a barra de baixo troca de tela.
- **Nota de teste:** o navegador embutido do Claude Code corta a lateral direita das capturas em tamanho de celular; a largura foi conferida medindo os elementos.

## B20 — Início no celular grande demais e ruim de navegar [auto + manual]

- **Sintoma:** no celular, o destaque ocupava metade da tela e as fileiras ficavam numa janela pequena embaixo (só 1–2 visíveis); a primeira fileira às vezes abria já rolada, com o primeiro pôster cortado.
- **Causa:** o layout "moderno" da TV prende as fileiras numa área fixa sob o destaque. O app também rola as fileiras sozinho (câmera que segue o foco, expansão do card com trailer, foco ao passar o mouse/dedo), o que faz sentido com controle remoto, mas não com o dedo.
- **Correção:** no celular, a página inteira rola (destaque de ~44% da altura que sai de cena ao rolar), pôsteres de 100 px e menos espaço entre fileiras. Em JS: `animateScroll` não rola fileiras na horizontal no celular, a não ser logo após uma tecla de seta; o foco por "hover" fica desligado no celular; os alinhamentos automáticos de foco só rodam com tecla.
- **Limitação conhecida:** usando setas do teclado no layout de celular, o card focado pode não aparecer inteiro (as contas de margem são da TV). Com o dedo não acontece.
- **Verificar:** checagem B20; no simulador 375×812, 2 fileiras inteiras visíveis, fileiras começam no início após recarregar, rolar a página carrega as imagens de baixo.

## B21 — Início do celular no estilo do CineRotten [auto + manual]

- **Pedido:** o Início do celular ainda estava ruim; fazer algo inspirado no CineRotten (`rt-api/docs/index.html`, bloco `@media(max-width:700px)`).
- **O que mudou (`css/mobile.css`):** barra de baixo com nome embaixo do ícone, aba ativa com ícone e linha vermelhos; destaque em forma de cartão arredondado (≈58% da altura) com "Em destaque", descrição de 4 linhas e botão vermelho "Ver detalhes"; pôsteres de 118 px com o título escrito na parte de baixo do pôster (via `attr(data-item-title)`); cores do CineRotten (#e50914, fundo #0a0a0d).
- **Toque no destaque:** `browser-viewport-scale.js` encaminha o toque no cartão de destaque para o pôster em foco (o que o destaque mostra), abrindo o filme.
- **Verificar:** checagem B21; no simulador, tocar no destaque abre o filme certo; nada passa da largura na Início.
- **Ainda não feito:** Busca, Biblioteca e Configurações passam da largura no celular (próxima parte).

## B24 — Vídeo do player pequeno e encostado à esquerda no computador [auto + manual]

- **Sintoma:** no computador o vídeo aparecia menor que a tela e deslocado para a esquerda (faixa preta grande à direita).
- **Causa:** o site é ampliado/reduzido para caber na janela (`html.style.zoom`, B13/B14), mas o player calculava a posição do vídeo em pixels da janela. Com zoom 0,71 o vídeo ficava 71% do tamanho e puxado para a esquerda.
- **Correção (`playerScreenMethods-64`, `applyAspectMode`):** no navegador o vídeo ocupa a tela virtual inteira (`calc(100 * var(--nuvio-vw, 1vw))`, idem altura) e o `object-fit` do modo de tela centraliza a imagem. TVs não mudam.
- **Verificar:** checagem B24; em janelas 1366×768 e 1600×700 o vídeo cobre a janela inteira, com faixas pretas iguais dos dois lados.

## B25 — Som (Dolby/DTS) e iPhone: usar o stream convertido do TorBox [auto + manual]

- **Problema:** Chrome, Brave e celulares tocam a imagem mas não o áudio Dolby/DTS dos filmes do TorBox; o iPhone nem abre MKV. Edge e apps de TV tocam.
- **Correção:** no navegador, ao resolver um filme do TorBox, o site pede `GET /v1/api/stream/createstream` (`DebridApi.torboxCreateStream`, `requestTorboxWebStream` em `directDebridResolver.js`). Se o TorBox devolver `hls_url` e `needs_transcoding` não for `false`, o player toca esse HLS (marcado com `mimeType` HLS para não ser tratado como MKV). Senão, usa o link direto como antes.
- **Plano:** essa função do TorBox é só do plano **Pro**. Sem Pro, o TorBox responde 403/`PLAN_RESTRICTED_FEATURE`; o site para de pedir até recarregar a página e segue com o link direto.
- **TVs:** não muda nada (só vale no navegador).
- **Verificar:** checagem B25 e `torboxWebStream.test.mjs`; manualmente, com TorBox Pro, um filme DDP/DTS toca com som no Chrome e no iPhone.
- **Não testado:** com conta Pro de verdade (formato real do `hls_url`, CORS dos pedaços).

## B26 — Idioma do áudio: português selecionado, mas toca em outro idioma [auto + manual]

- **Causa:** o navegador só toca a primeira faixa de áudio de um MKV e não consegue trocar (o Chrome não expõe as outras). O idioma escolhido no app não tinha efeito.
- **Correção:** com a conversão do TorBox (B25), o site lê a lista de faixas que o TorBox devolve (`metadata.audios`), escolhe a do idioma preferido (Configurações > Reprodução > idioma do áudio; "sistema" usa o idioma do navegador) e pede o stream de novo com `chosen_audio_index`. Prefere português do Brasil ao de Portugal e pula faixas de comentário. Código: `js/core/debrid/torboxAudioChoice.js` e `requestTorboxWebStream`.
- **Verificar:** checagem B26, `torboxAudioChoice.test.mjs` e `torboxWebStream.test.mjs`; manualmente, um filme com faixa PT-BR que não é a primeira toca em português no Chrome.
- **Limite:** só vale para filmes que passam pela conversão do TorBox (Pro, link resolvido pelo próprio site). Trocar a faixa no meio do filme pelo menu de áudio ainda não usa o TorBox.

## B27 — Celular: telas e janelas em tamanho de TV, filme sem tela cheia [auto + manual]

- **Sintoma:** no celular, Busca, Biblioteca, Configurações, Addons, Descobrir e o player apareciam com texto e botões de TV (caixa de busca saindo da tela, menu de Configurações cortado, controles do player desproporcionais); não havia como deixar o filme em tela cheia para virar o celular.
- **Correção (`css/mobile.css`):** as telas sem layout próprio de celular são reduzidas à metade (`zoom: var(--mobile-ui-zoom)`), com `--nuvio-vw/vh` dobrados para `100vw` continuar sendo a largura real. Configurações viram uma fileira de seções em cima e o conteúdo embaixo. A camada do player (`#playerUiRoot`) também é reduzida, com botões de 42px. Ajustes no celular deitado (Início e detalhes), no elenco da tela do filme e nos filtros da Biblioteca/Descobrir.
- **Build:** o plugin que reescreve vw/vh não mexe mais nas próprias variáveis `--nuvio-vw/--nuvio-vh` (senão elas apontavam para si mesmas e ficavam vazias).
- **Tela cheia:** novo botão ⛶ no player do navegador (`browserFullscreen.js`): Android/computador entram em tela cheia e o celular trava deitado; no iPhone abre o player do sistema, que gira com o aparelho.
- **Verificar:** checagem B27; no simulador 375×812 e 812×375, nenhuma das 13 telas abertas tem texto saindo da tela; botões do player com 42px.

## B28 — Toque no celular: player não reagia, rolagem dava pulos [auto + manual]

- **Causa 1:** a camada de controles cobre o vídeo, mas o player só tratava toques no próprio `<video>`; com os controles escondidos, tocar na tela não fazia nada. A barra de progresso não recebia toques (`pointer-events: none`, 2px de altura).
- **Causa 2:** arrastar o dedo gera `pointermove`, que o app tratava como mouse passando: focava o item sob o dedo e rolava a lista até ele.
- **Correção:** `onPointerSurfaceActivate` aceita toques em qualquer parte do player que não seja botão/painel e alterna os controles (mostra/esconde). A barra de progresso recebe toques no celular, com área de ~26px. `FocusEngine.handlePointerMove` ignora `pointerType` "touch"/"pen". A Início não rola sozinha na vertical no celular (só com setas do teclado).
- **Verificar:** checagem B28; no simulador, tocar na imagem mostra/esconde os controles e o botão de pausar responde ao toque.

## B29 — Celular: não dava para trocar o filme do destaque [auto + manual]

- **Sintoma:** na Início do celular, o destaque ficava parado num filme; não havia como "passar para o lado" como no CineRotten.
- **Correção:** deslizar o destaque para a esquerda/direita (`assets/runtime/browser-viewport-scale.js`) dispara `nuvio:phone-hero-swipe`; a Início (`moveFocusFromHeroSwipe` em `homeScreenMethods-19`) move o foco para o próximo/anterior filme da fileira com `focusNode` (o destaque sempre segue o foco) e rola a fileira até ele. `touch-action: pan-y` no destaque mantém a rolagem vertical da página.
- **Teste:** no simulador o painel do navegador estava escondido, o que pausa `requestAnimationFrame`; para testar foi preciso trocá-lo por um timer. Em celular de verdade isso não acontece.
- **Verificar:** checagem B29; deslizar o destaque troca o filme e a fileira acompanha.

## B30 — Áudio em português do Brasil por padrão [auto]

- **Pedido:** o player deve tocar em PT-BR sempre que houver.
- **Correção:** o idioma de áudio padrão (`playerSettingsStore.js`) passou de "sistema" para `pt-br`. Quem já escolheu outro idioma continua com a escolha. No navegador, a troca de faixa vale para filmes convertidos pelo TorBox (B26); nas TVs o app já escolhe a faixa.
- **Verificar:** checagem B30.

## B31 — Celular: tela de série gigante [auto + manual]

- **Sintoma:** em séries, os botões de temporada, os cartões de episódio (560px) e o elenco (300px) apareciam em tamanho de TV.
- **Correção (`css/mobile.css`):** temporadas e episódios em meia escala (como as outras telas de TV); o elenco de séries (`.series-cast-track`) usa os mesmos tamanhos do elenco de filmes.
- **Verificar:** checagem B31; no simulador 375px, temporada 110×45, episódio 280×179, elenco 96px.

## B32 — Fileiras não arrastavam para o lado (carrossel) [auto + manual]

- **Sintoma:** no celular (e com o mouse no computador) não dava para arrastar as fileiras de filmes para o lado.
- **Correção:** `assets/runtime/browser-viewport-scale.js` faz o arraste ele mesmo: com o dedo (celular) ou com o botão do mouse segurado, a fileira acompanha e continua deslizando ao soltar. Vale para fileiras da Início, episódios e elenco. Um arraste não abre o pôster (o clique logo depois é ignorado). No celular essas fileiras têm `touch-action: pan-y` (o navegador cuida só da rolagem vertical).
- **Verificar:** checagem B32; no simulador, arrastar 200px move a fileira 200px, ela desliza até ~490px e o filme não abre.

## B33 — Parte de baixo das telas de filme/série e Descobrir ainda grandes [auto + manual]

- **Correção:** tudo abaixo do topo da tela do filme/série (temporadas, episódios, abas Elenco/Avaliações/Trailer) fica em meia escala, substituindo os ajustes peça por peça de B27/B31. Descobrir e "Ver tudo" mostram 3 pôsteres por linha no celular, e os filtros quebram linha se precisar.
- **Verificar:** checagens B31 e B33; no simulador nenhuma das três abas tem texto saindo da tela; Descobrir com cartões de 102px, 3 por linha.

## B34 — Janela "Escolha o áudio" (removida em B35)

- Uma janela pedia o idioma antes do filme quando o site não tinha certeza da faixa dublada. O usuário achou manual demais; substituída pelo fluxo automático de B35.

## B35 — Fontes dubladas primeiro, confirmadas no TorBox, áudio automático [auto + manual]

- **Pedido:** sem passos manuais; as fontes com dublagem brasileira devem ficar sempre em primeiro.
- **Ordem (`preferDubbedStreams` em `streamOrdering.js`, só quando o áudio preferido é português):** 0 confirmada pelo TorBox com português → 1 nome diz 🇧🇷/PT-BR/Dublado/Nacional → 2 nome diz só "Dual" → 3 nada → 4 confirmada sem português. Dentro de cada grupo mantém a ordem anterior (tamanho). Vale na tela de fontes (Todas e aba 🇧🇷 PT-BR), painel de fontes e episódios do player e seletor da tela de detalhes.
- **Pré-carregamento (`checkDubbedSourcesInBackground`, tela de fontes, só navegador):** quando a lista termina de carregar, o site pergunta ao TorBox (`DirectDebridResolver.probePreferredAudio`) as faixas reais das fontes prováveis, da melhor para a pior, até confirmar uma com português (no máximo 5). Só fontes já prontas no TorBox ("Ready"/cached; o TorBox só adiciona se estiver em cache), então nunca inicia download. Resultado guardado por 30 dias (`torboxDubProbeStore.js`, chave = infoHash + arquivo).
- **Áudio automático:** sem janela; `decideTorboxAudio` usa a faixa que diz ser a preferida, senão o palpite (Dual: segunda faixa sem idioma depois de inglês), senão a primeira. O menu de áudio do player (Kiid) continua para trocar.
- **Efeito colateral:** as fontes verificadas aparecem na lista de torrents da conta TorBox (como quando se assiste).
- **Verificar:** checagem B35, `dubbedStreamOrdering.test.mjs`, `torboxAudioChoice.test.mjs`.

## B36 — Dentro do idioma, a maior resolução primeiro [auto]

- **Pedido:** ordenar primeiro pelo idioma e depois pela resolução mais alta, para o topo ser a fonte em português de melhor qualidade.
- **Correção:** `preferDubbedStreams` (`streamOrdering.js`) ordena por grupo de idioma (B35), depois por `streamResolutionScore` (2160/4K/UHD, 1440/QHD, 1080/FHD, 720/HD, 576, 480/SD; sem resolução = 0, por último), depois pela ordem anterior (tamanho).
- **Verificar:** checagem B36 e `dubbedStreamOrdering.test.mjs` (dublado 4K → 1080p → 720p → sem resolução → inglês).

## B37 — Beta: imagem de uma fonte com o áudio dublado de outra [auto + manual]

- **Pedido:** tocar a fonte de melhor qualidade (mesmo sem dublagem) com o áudio dublado de outra fonte.
- **Como funciona:** botão "Dub β" no player (só navegador, quando a fonte tocando não é dublada e há fonte dublada na lista). `findDubSource` (`playerDubAudio.js`) escolhe a fonte dublada, preferindo o mesmo tipo de lançamento (WEB-DL com WEB-DL). `DirectDebridResolver.resolveDubbedAudioSource` pede ao TorBox essa fonte em 144p (`chosen_resolution_index=0`) com a faixa PT-BR. `DubAudioSync` (`dubAudioSync.js`) toca o som dela num segundo `<video>` escondido, com o vídeo principal mudo, e a cada 250 ms acerta: tempo_dub = tempo_principal × razão + atraso. A razão corrige 25 × 23,976 fps (durações 0,4%–6% diferentes); o atraso é ajustado no painel (−0,5s / +0,5s, Desligar), que aparece junto com os controles. Diferenças pequenas são corrigidas mudando a velocidade; grandes (pulo, travada), pulando.
- **Teste:** filme de teste 23,976 fps + dublagem HLS 25 fps: razão 0,959 detectada, diferença caiu de 0,17 s para ~0,005 s em 8 s; pausa/volta, atraso +1 s e desligar funcionaram. `dubAudioSync.test.mjs`.
- **Limites (beta):** só funciona bem quando as duas versões têm o mesmo corte (ex.: WEB-DL do mesmo serviço); versões com cenas diferentes saem de sincronia. Gasta a internet de duas transmissões (a dublada em 144p). Pode não funcionar no iPhone (dois áudios ao mesmo tempo). O botão de mudo age sobre a dublagem enquanto ela está ligada. Não testado com TorBox de verdade (qualidade do áudio em 144p ainda a medir).

## B38 — Dub β: áudio dublado cortando [auto + manual]

- **Sintoma:** com a dublagem ligada, o som picotava.
- **Causa:** a sincronia de B37 mudava a velocidade do áudio a cada 250 ms (~80 mudanças em 20 s) e pulava o áudio sempre que a diferença passava de 0,35 s — inclusive enquanto a dublagem (convertida na hora pelo TorBox) ainda carregava.
- **Correção (`dubAudioSync.js`, `planDubCorrection`):** diferença medida com média; velocidade só muda acima de 0,12 s, no máximo 1×/s e até 3%, e volta ao normal abaixo de 0,04 s; pulo só acima de 1 s, seguido de 2 s sem medir; nada é corrigido enquanto a dublagem carrega; buffer de 90 s.
- **Teste:** 20 s de reprodução (23,976 × 25 fps): 4 mudanças de velocidade, 2 pulos só no início, diferença máxima 0,118 s, dublagem nunca parou. `dubAudioSync.test.mjs`.
- **Não testado:** com TorBox real (onde a conversão em tempo real pode travar a dublagem).

## B39 — Dub β: sincronia automática, som sem cortes e pré-carregamento [auto + manual]

- **Pedido:** sincronia o mais automática possível e sem as "cortadinhas" restantes.
- **Atraso e velocidade automáticos (`dubOffsetEstimator.js`):** o site "ouve" os dois áudios pelo motor de áudio do navegador (o som da imagem vai só para um analisador, não para o alto-falante), guarda o volume dos dois a cada 50 ms e, a cada 5 s, compara os aumentos de volume (falas, música, efeitos) em atrasos de −8 a +8 s e nas velocidades comuns (1; 25↔23,976; 25↔24; 24↔23,976; e o palpite pela duração). Só aceita quando o encaixe é claramente melhor que qualquer outro. Depois de sincronizado, continua conferindo (±2 s) para cortes diferentes no meio do filme. Os botões −/+ passam para ajuste manual; "Auto" volta ao automático.
- **Som sem cortes (`dubAudioSync.js`):** a dublagem toca sempre na mesma velocidade; as correções mudam a velocidade da imagem (até 3%, imperceptível) ou movem a imagem — nunca o som. Se a imagem não conseguir pular (3 falhas em 15 s), passa a mover o som.
- **Pré-carregamento:** antes de trocar o som, carrega ~15 s da dublagem (até 25 s de espera) com o áudio original tocando.
- **Segurança:** só "ouve" a imagem quando o navegador permite (HLS do TorBox via hls.js, blob:); senão usa ajuste manual. Ao desligar, o som da imagem volta para o alto-falante. Volume e mudo continuam funcionando (testado: o volume do elemento é aplicado antes do motor de áudio).
- **Teste:** filme de teste HLS 23,976 + dublagem 25 fps com 1,2 s de atraso e som diferente (outra "língua"); começou com palpite errado (0,969, 0 s), em ~25 s achou 0,959 e 1,20 s; erro real 0,035 s estável, sem pular o som. `dubOffsetEstimator.test.mjs`, `dubAudioSync.test.mjs`.
- **Limites:** nos primeiros ~20–25 s ainda pode estar fora até achar o atraso; filmes com trechos muito silenciosos demoram mais; não testado com filme real do TorBox.

## B40 — Dub β: filme congelado ao ligar a dublagem [auto + manual]

- **Sintoma:** ao ligar a dublagem, o filme parava e não voltava nem apertando play.
- **Causa (reproduzida):** para achar o atraso sozinho (B39), o som do filme passa pelo motor de áudio do navegador (`createMediaElementSource`). Se esse motor fica suspenso (navegador sem toque recente, ligação no celular...), o filme congela — a imagem segue o relógio do áudio — e o play não adianta. A ligação é permanente, então continuava travado mesmo depois de desligar a dublagem. No teste: com o motor suspenso o filme avançou 0 s em 3 s; play não destravou; reativar o motor destravou.
- **Correção (`dubAudioSync.js`):** (1) só liga o som do filme ao motor se ele estiver realmente rodando (`ensureRunning`); senão usa ajuste manual; no iPhone/iPad sempre manual. (2) Qualquer toque, clique ou tecla reativa o motor (`installContextKeeper`). (3) Vigia no `tick`: motor suspenso → tenta reativar e o painel mostra "toque na tela para continuar".
- **Verificar:** checagem B40; no player, suspender o motor com a dublagem ligada: o filme seguiu (2 s em 2,5 s); depois de desligar, suspender + um toque: voltou a andar.

## B41 — Dub β: progresso do carregamento [auto + manual]

- **Pedido:** mostrar % e tempo restante enquanto a dublagem carrega.
- **Como (`playerDubAudio.js`, `dubAudioSync.js`):** o painel aparece assim que se aperta "Dub β" e fica visível durante o carregamento: 5→30% enquanto o TorBox prepara a fonte (sem progresso próprio, sobe devagar), 35% ao abrir, 40% com os dados do vídeo, 40→100% conforme carrega os ~15 s da dublagem (`preloadProgress`). O tempo restante (" · ~6s") vem da velocidade de carregamento medida, limitado aos 25 s máximos. Apertar "Dub β" ou "Desligar" durante o carregamento cancela ("Dublagem cancelada").
- **Verificar:** checagem B41 e `dubAudioSync.test.mjs`; no player, com o TorBox simulado (2 s): 5%→13%→35%→40%→100%→"sincronizando…"; cancelar no meio não deixa dublagem nem vídeo extra.

## B42 — Dub β muito fora de sincronia em versões com durações diferentes (ex.: Wicker) [auto + manual]

- **Sintoma:** em Wicker (2026) a dublagem ficava muito fora, piorando com o tempo.
- **Causas:** (1) a velocidade era chutada pela diferença de duração entre as versões; uma diferença de corte (créditos, cena a mais) virava uma velocidade errada e o áudio se afastava cada vez mais. (2) A conferência depois de sincronizado procurava ±2 s em volta de **zero**, não do atraso em uso, então nunca confirmava um atraso grande e chegava a aceitar um falso. (3) Mudanças no meio do filme demoravam a ser vistas (comparava os últimos 45 s). (4) Na lista do Wicker as primeiras fontes dubladas eram "A Ladra Solitária" (outro título/edição) e seriam escolhidas.
- **Correção:** `durationRatio` só aceita a diferença de duração quando bate com 25/24/23,976 fps (±0,15%); `estimateDubOffset` busca em volta do atraso atual (`center`); depois de sincronizado confere os últimos 20 s, e após 3 falhas faz busca larga (±20 s, todas as velocidades) nos últimos 30 s; mudança grande no meio do filme pula o som da dublagem (o filme não repete nem pula cena); sem encaixe por 1 min o painel avisa "versões diferentes?". `findDubSource` prefere fonte dublada com o mesmo nome do filme, depois o mesmo tipo de lançamento.
- **Teste:** filme 150 s + dublagem com 8 s a mais aos 50 s (158 s): velocidade ficou 1 (antes chutaria 1,053), sincronizou antes do corte (erro 0,01 s), depois do corte achou 8,00 s e ficou estável (erro 0,08 s). `dubOffsetEstimator.test.mjs`, `dubAudioSync.test.mjs`, `playerDubAudio.test.mjs`.
- **Limite:** depois de uma mudança de corte leva ~30 s para reencontrar o atraso.

## B43 — Dub β no Wicker usava o áudio de outro filme [auto + manual]

- **Sintoma:** mesmo depois do B42, a dublagem do Wicker continuava muito fora e o painel mostrava "não achei o atraso".
- **Causa (medida no site):** as únicas fontes "dubladas" do Wicker na lista eram "A.Ladra.Solitária.2026…DUAL" (TorBox). Esse arquivo tem 5765 s (96 min); o Wicker tem 6350 s (106 min). Pela duração e pelo nome, é outro filme (provavelmente _The Isolate Thief_, 95 min) listado errado pelo addon. Nenhum atraso sincroniza isso. O B42 só preferia o mesmo nome; quando nenhuma fonte tinha o nome, usava a primeira mesmo assim.
- **Correção (ideia do João: comparar a duração):** `dubDurationMatches` (`dubAudioSync.js`) aceita a dublagem só se a duração, nas velocidades conhecidas (25/24/23,976 fps), ficar a até 3 min (ou 3%) do filme; senão `start` recusa (`DubDurationMismatch`). `toggleDubAudio` tenta até 4 fontes dubladas em ordem (`findDubSources`) e marca as recusadas, que não aparecem mais (o botão some se não sobrar nenhuma). Se todas forem de outra versão, avisa "As fontes dubladas da lista são de outra versão do filme".
- **Teste:** `dubAudioSync.test.mjs` (6350 × 5765 recusado; créditos +2 min e PAL aceitos), `playerDubAudio.test.mjs` (lista e fontes recusadas).
- **Limite:** a duração só é conhecida depois de pedir a fonte ao TorBox (alguns segundos por fonte). A lista de fontes ainda mostra "A Ladra Solitária" no topo como dublada.

## B44 — Interface quebrada no iPhone (todas as telas e o player) [auto + manual]

- **Pedido:** "conserte toda a UI no iPhone, toda a interface sem exceção, até o player". Revisão tela por tela com a skill design-critique, com fotos em tamanho de iPhone (390×664 em pé e 844×390 deitado).
- **Achados e correções:**
  - **Destaque da home invisível no celular:** a regra de computador do Kiid (destaque só aparece ao passar o mouse, `.desktop-web`) também valia no celular, onde não há mouse. Agora `desktop-web` só fica ligado fora do layout de celular (`app.js` marca `data-desktop-web`; `browser-viewport-scale.js` liga/desliga junto com o layout).
  - **Primeira visita:** a janela "App Update" e a tela de login apareciam no tamanho de TV (uma palavra por linha). Janelas (`NuvioDialog`) agora em meio tamanho, com a largura certa e rolagem; login em uma coluna.
  - **Telas sem barra de baixo** (Addons, Discover, páginas de ajuste): no celular não há botão Voltar do controle, a pessoa ficava presa. Botão flutuante "← Voltar" nessas telas.
  - **Detalhes:** separadores "|" soltos e linhas com 40px de altura nas informações; elenco/episódios fora da margem; título em texto (sem logo) com 64px; "Read more" maior que a sinopse; aviso "Press back…" de TV.
  - **Home deitado:** a página abria rolada (o `focus()` do primeiro cartaz rola a página; agora `focusWithoutScroll` no celular), o cartão do destaque tinha altura mínima de 400px (texto e botão caíam fora) e a descrição tinha 4 linhas fixadas por script.
  - **Player:** barra de volume por cima do botão de legenda, "…" por cima do tempo e tela cheia fora da tela em pé; ícones SVG com metade do tamanho; título, relógio e textos com 4–10px; aviso de classificação por cima de "Voltar/Início". Agora: sem barra de volume (o iPhone usa os botões do aparelho), botões quebram em 2 linhas em pé, tempo acima dos botões, tamanhos fixos.
  - **Menus do player:** legendas/áudio com texto de 5–7px e 3ª coluna cortada; faixa de áudio escolhida com texto escuro em fundo escuro; menus de áudio e velocidade sem como fechar no celular. Agora ocupam a tela, legendas em 3 colunas deitado e 2 + estilo embaixo em pé, e áudio/velocidade ganharam "✕".
  - Discover deitado com 5 pôsteres por linha.
- **Verificar:** checagem B44; fotos de todas as telas em pé e deitado no Edge com perfil de iPhone (Playwright).
- **Limite:** testado com o motor do Chrome/Edge no tamanho do iPhone, não no Safari de um iPhone de verdade.

## B45 — Notas do Rotten Tomatoes (CineRotten) no Nuvio [auto + manual]

- **Pedido:** trazer as notas e os filtros do CineRotten para o Nuvio: nota nos pôsteres, as duas notas com contagens nos detalhes e filtros no Discover.
- **Como funciona:**
- `scripts/buildRtScores.mjs` lê `rt-api/docs/data` (enrich_core + scores_bulk**) e grava `assets/data/rt-scores.json` no formato `{ imdb: [crítica, público, nº críticas, nº notas] }`. O site do CineRotten na Vercel pede login, então o Nuvio não busca de lá: usa esta cópia.
  \-`js/core/rt/rtScores.js`: carrega o arquivo no início (`app.js`), guarda no `localStorage` por 1 dia, acha o IMDb do item (`id`, `imdb_id`, `externalIds`…) e desenha os selos. Se a tela desenhar antes do arquivo chegar, fica um espaço vazio (`data-rt-slot`) que é preenchido quando as notas chegam.
- `js/core/rt/rtFilters.js`: filtros e ordenação (funções puras, com testes). O Discover filtra os itens já carregados do catálogo e, com filtro de nota, carrega até 8 páginas a mais para achar títulos.
- Pôsteres: Popcornmeter; sem ele, Tomatometer. Fresh/Hot = 60% ou mais.`- **Limites:** só ~1.400 títulos têm o número de críticas; títulos sem IMDb (só TMDB) não têm nota.
- **Verificar:** checagem B45 (arquivo existe, tem mais de 1.000 títulos, menos de 600 KB; Discover tem os 5 filtros; `app.js`carrega as notas); testes`js/core/rt/_.test.mjs`. Manual: no iPhone, Discover → Crítica mín. 80% → aparece "1 filtro ativo · Limpar".

## B46 — Tela de perfis quebrada no iPhone [auto + manual]

- **Sintoma:** em "Who's watching?" o círculo do perfil escolhido ficava com 220px e cobria "Add Profile", o subtítulo era maior que o título, o nome quebrava em duas linhas e, com o celular deitado, título e subtítulo sumiam (altura zero) por cima dos perfis.
- **Causa:** o visual compacto dessa tela vinha das regras de computador (`.desktop-web .profile-grid-compact`), que desde o B44 não valem mais no celular; sobraram os tamanhos de TV. Deitado, a coluna era mais alta que a tela e o flex encolhia título e subtítulo.
- **Correção (`css/mobile.css`):** tamanhos próprios de celular para título, subtítulo, círculos (104px, também no escolhido), nome, selo e botão de editar; perfis lado a lado quebrando linha; a página rola em vez de encolher (`flex-shrink: 0`).
- **Verificar:** checagem B46; fotos 390×664 e 844×390.

## B47 — Dub β: botões −0,5s / +0,5s não faziam nada [auto + manual]

- **Sintoma:** o ajuste manual da dublagem não funcionava; num filme 1080p a dublagem ficou fora de sincronia.
- **Causa (reproduzida no navegador):** o FocusEngine captura todo clique da página e entrega botões ao `onPointerActivate` da tela. No player esse método é `async`, então sempre devolve uma Promise e o FocusEngine cancela o clique, qualquer que seja a resposta. Os botões do painel (fora do player) nunca recebiam o toque. Sem os botões, quando o ajuste automático não é possível (arquivo direto em vez de HLS, iPhone), não havia como acertar o atraso, e a dublagem ficava fora.
- **Também:** ao virar "manual" aparecia o botão "Auto" e os outros mudavam de lugar (o 2º toque caía no "Auto" e voltava ao automático); o painel sumia junto com os controles ~3 s depois e cobria "Voltar / Início" e o relógio.
- **Correção:** o painel tem `data-native-click` e o FocusEngine deixa esses cliques passarem; o "Auto" só fica invisível (não muda o lugar dos outros) e o texto de estado tem largura fixa; cada toque mantém o painel por 8 s e reinicia o tempo dos controles; o painel fica abaixo da linha de cima do player.
- **Verificar:** checagem B47; no player com TorBox simulado, 4 toques em "+0,5s" levaram o atraso a +2,0 s e a dublagem acompanhou (diferença medida 1,98 s).

## B48 — Listas do Rotten Tomatoes como fileiras da Home [auto + manual]

- **Pedido:** "na aba home onde ficam os catálogos dos filmes coloque listas recomendadas do rotten tomatoes por gênero ou recomendação da semana".
- **Como funciona:**
  - `scripts/buildRtLists.mjs` lê do CineRotten `rt_lists.json` (16 listas de filmes do RT), `rt_lists_serie.json` (12 de séries) e `hype.json` (populares nos cinemas) e grava `assets/data/rt-lists.json`. Só entram listas que o CineRotten realmente tem e títulos com IMDb.
  - `js/core/rt/rtLists.js` transforma as listas num addon interno só de catálogo (`baseUrl nuvio-rt://lists`). O `addonRepository` o acrescenta junto com os servidores de mídia (`includeMediaServers`), e a Home também no caminho de cache. O `catalogRepository` responde a esses catálogos localmente, sem rede.
  - 10 listas têm `showInHome`; as outras ficam só no Discover. Não é salvo na conta (não aparece em Addons).
- **Verificar:** checagem B48; testes `js/core/rt/rtLists.test.mjs`. Manual: no iPhone, a Home mostra "RT · Certified Fresh · os mais populares" e as outras 9 fileiras com selos 🍿; abrir um título abre os detalhes normais.

## B49 — Fontes sem som no navegador (FrostStream e outros links diretos com áudio Dolby) [auto + manual]

- **Sintoma:** fontes do addon FrostStream tocavam a imagem sem som (ou nem abriam) no Chrome.
- **Causa (testada):** o FrostStream entrega links diretos de arquivo (`notWebReady`). As versões 4K HDR / 1080p têm áudio Dolby (E-AC-3), que Chrome, Brave e Opera jogam fora: no teste, um vídeo com E-AC-3 tocou com **0 bytes de áudio decodificado**, enquanto um com AAC decodificou normalmente (mesmo no mudo). O site do FrostStream fica atrás do Cloudflare e recusa servidores (página "Just a moment…" para o proxy do Render), então não dá para converter o áudio no servidor nem mandar para o TorBox.
- **Correção (`silentAudioWatch.js`):** em cada fonte, o player mede o áudio decodificado (`webkitAudioDecodedByteCount`, Chrome/Edge). Se o filme anda 6 s e nenhum byte de áudio foi decodificado, aparece "Fonte sem som neste navegador (áudio Dolby). Trocando para outra…" e o player passa para a próxima fonte da lista, no mesmo ponto do filme (até 4 trocas; fontes já sem som não voltam). Sem outra fonte, avisa para escolher outra, usar o Dub β ou abrir no Edge. Safari e Firefox não informam isso, então lá nada muda (o Safari toca Dolby). Com o Dub β ligado, não troca.
- **Verificar:** checagem B49 e `silentAudioWatch.test.mjs`; no player, fonte com E-AC-3 + fonte com AAC: depois de ~6 s trocou sozinho para a com AAC, que tocou com som.
- **Limite:** no Edge as fontes Dolby tocam com som e ficam (é o desejado). Uma fonte que realmente não tem áudio também seria trocada.

## B50 — "Pular abertura" nunca aparecia no site; botões de pular e de próximo episódio minúsculos no celular [auto + manual]

- **Pedido:** botão para tocar o próximo episódio e para pular a abertura ("acho que já tem addons pra isso").
- **O que já existia:** o Nuvio já tem as duas coisas embutidas (não precisa de addon; addons do Stremio nem conseguem pôr botões no player). "Pular abertura/recap/créditos" usa os bancos IntroDB e AnimeSkip/AniSkip; o cartão "Próximo episódio" aparece quando começam os créditos (ou no último 1% se não houver dado de créditos).
- **Causa:** no navegador, o IntroDB só libera o próprio site (`Access-Control-Allow-Origin: https://introdb.app`), então a busca era bloqueada (CORS), os tempos de abertura/créditos nunca chegavam e nem o "Pular abertura" nem o cartão nos créditos apareciam. No celular, botão e cartão estavam em tamanho de TV (texto de ~5–10px).
- **Correção:** `skipIntroRepository.js` passa essas buscas pelo proxy do site (`fetchViaBrowserProxy`) quando existe (só no navegador; TV continua direto). `css/mobile.css`: botão de pular com ~44px de altura e texto de 15px, cartão de próximo episódio 1,6× maior, e o "Pular" sobe quando o cartão aparece.
- **Verificar:** checagem B50; no player com Breaking Bad S1E2 chegaram os tempos reais (abertura 314,5–331 s, créditos 2843–2901 s); com abertura de teste o "Skip Intro" apareceu e o toque pulou para o fim dela; com créditos de teste num vídeo de 400 s apareceu "Next Episode S1E3 ▶ Play".
- **Obs.:** tocar o próximo episódio **sozinho** é a opção "Autoplay next episode" nos ajustes do player (vem desligada).

## B51 — Próximo episódio toca sozinho para todos [auto + manual]

- **Pedido:** ligar para todos o "tocar o próximo episódio sozinho".
- **Como:** o padrão de `autoplayNextEpisode` passou a ser ligado. Os perfis já tinham "desligado" salvo (no aparelho e na nuvem), mas era o padrão antigo, não uma escolha. Por isso um valor só vale se vier marcado como escolha (`autoplayNextEpisodeChosen` / `stream_auto_play_next_episode_chosen`), o que acontece quando alguém muda a opção nos ajustes. Quem desligar na mão continua desligado, inclusive nos outros aparelhos.
- **Verificar:** checagem B51 e `autoplayNextDefault.test.mjs`.

## B52 — Celular: difícil levar o vídeo ao ponto certo pela barra (ir para o fim quase nunca dava) [auto + manual]

- **Sintoma:** no celular, a barra de progresso só reagia a um toque certeiro na linha fina; não dava para arrastar, e levar o vídeo ao fim quase nunca funcionava.
- **Causa:** a barra só tratava clique (e arrasto só com mouse, pulando a cada movimento). Com o dedo não havia arrasto; a área de toque era pequena; e a posição era calculada com o retângulo da barra sem considerar o zoom de metade do player no celular (em alguns navegadores esse retângulo vem em pixels sem zoom).
- **Correção (`js/ui/screens/player/progressScrub.js`):** arrasto igual ao YouTube, com dedo e mouse: encosta em qualquer ponto da área da barra, desliza vendo o tempo em cima do dedo (barra mais grossa), e o vídeo pula uma vez ao soltar. O dedo pode sair da barra (pointer capture): passar da ponta direita leva ao fim. Segurar o dedo parado não deixa os controles sumirem. Se o retângulo da barra vier maior que a tela, ele é reduzido pelo zoom. Área de toque no celular maior, crescendo para cima (embaixo ficam os botões, que continuam livres). O clique no computador continua igual; `data-native-click` evita pular duas vezes.
- **Verificar:** checagem B52 e `progressScrub.test.mjs`. Manual (testado em 844×390, 390×844 e computador com vídeo de 6:39): arrastar até 3/4 mostrou "4:59" e pulou para 5:00 ao soltar; arrastar além da ponta levou ao fim; segurar 6 s manteve os controles; todos os botões do player continuam tocáveis.
- **Limite:** testado com o motor do Chrome/Edge; não num iPhone de verdade.

## B53 — Tutorial na primeira visita (novidade) [auto + manual]

- **Pedido:** quando uma pessoa nova entra no site, mostrar um tutorial animado de como funciona, sem termos técnicos, com o que fazer se der problema, e só uma vez.
- **Como funciona:** `js/ui/onboarding/` (`onboardingTour.js`, `onboardingSteps.js`) e `css/onboarding.css`. Passa a vigiar a Home (`watchForFirstVisit` em `app.js`): quando a Home está na tela, sem avisos abertos (nem na escolha de perfil), abre um cartão com 8 passos: boas-vindas, perfil, achar o que assistir, Play e lista de versões (dubladas no topo), controlar o vídeo (arrastar a barra, pular abertura, próximo episódio), áudio/legenda/Dub β, "Algo deu errado?" (5 problemas com a solução) e "Tudo pronto". As cenas são desenhos animados das telas reais (não fotos), então não ficam velhas. Marca `nuvioTutorialSeen` no navegador ao terminar, pular ou apertar Esc; não volta mais naquele navegador. Não aparece em TV. Para rever: botão **"Ver tutorial"** na tela de perfis ("Quem está assistindo?") ou Ajustes → Sobre → "Ver tutorial". Aparece para todos, inclusive quem já tem conta: a regra é só "ainda não foi visto neste navegador". Teclado: setas, Esc; no celular, deslizar para os lados.
- **Verificar:** checagem B53 e `onboardingTour.test.mjs` (inclui um teste que proíbe palavras técnicas como TorBox, addon e torrent). Manual: testado em computador, celular em pé (390×844) e deitado (844×390): cartão cabe, botões com 42–44 px, a lista de problemas rola dentro do cartão; recarregar depois de fechar não mostra de novo.
- **Limite:** é por navegador (limpar os dados do navegador mostra de novo); não testado num iPhone de verdade.

## B54 — Computador: passar o mouse no pôster cobria os títulos da Home [auto + manual] (cartão pequeno; refeito no B56)

- **Sintoma:** no site, ao parar o mouse num pôster por um instante, aparecia um destaque enorme (imagem, logo, descrição) fixo na metade de cima da tela. Ele ficava por cima do título da fileira e das fileiras de cima, e o visual parecia quebrado.
- **Causa:** no computador a Home esconde o destaque, mas `scheduleHoverHeroVisible` o mostrava depois de 0,7 s de mouse parado (`is-hover-hero-visible`, `position: fixed`, `z-index` acima das fileiras).
- **Correção:** o destaque não aparece mais ao passar o mouse. No lugar, o pôster cresce num cartão pequeno ali mesmo, estilo Netflix (`js/ui/screens/home/homeHoverCard.js`, `css/home-hover-card.css`): imagem larga com logo ou título, e embaixo a nota do Rotten Tomatoes, o ano e o botão "Ver detalhes". Aparece depois de uma pausa curta (só se o mouse se mexeu de verdade, para não abrir com a fileira rolando sob o mouse parado), flutua por cima sem mexer em nada, fica dentro da fileira e da janela (altura medida de verdade), some quando o mouse sai, e o clique abre o título como o pôster. Só pôsteres e só mouse no layout de computador: celular, TV e "Continuar assistindo" não mudam; o teclado continua com a moldura de foco.
- **Verificar:** checagem B54 e `homeHoverCard.test.mjs`. Manual (testado no navegador, layout moderno): o cartão abre com título, ano e nota; os pôsteres da ponta e da fileira de baixo ficam inteiros na tela; sair do pôster fecha; clicar abre os detalhes.
- **Limite:** não mostra gêneros nem sinopse (o pôster não traz isso); o "Ver detalhes" abre a página do título, não já toca.

## B55 — Computador: destaque grande no topo da Home, estilo Netflix, com Play [auto + manual] (a parte "clicar rola a página" foi desfeita no B56)

- **Pedido:** "algo estilo Netflix": destaque no topo que some ao rolar, carrega suave quando o mouse para ou ao clicar no filme, e que tenha o Play ali mesmo (sem uma segunda tela para apertar Play).
- **Antes (B54):** o destaque era fixo e cobria o topo da tela ao parar o mouse (o B54 trocou por um cartão pequeno; este B55 o substitui, o cartão foi removido).
- **Como ficou:**
  - O destaque agora faz parte da página, no topo (`css/home-hero-desktop.css`): logo, nota, descrição e os botões **Play** e **Mais informações**. As fileiras começam por cima da borda de baixo dele. Rolando a página para baixo ele sai da tela e as fileiras ficam com o espaço todo.
  - Ele segue o filme sob o mouse depois de uma pausa de 450 ms (`HERO_DWELL_MS`), com a troca suave que a Home de TV já tinha. O pôster não cresce mais na fileira com o mouse parado (isso empurrava os vizinhos).
  - Clicar num pôster: se o destaque não está na tela ou mostra outro filme, ele volta ao topo (rolagem suave) já com esse filme e o Play; se já está mostrando esse filme, o clique abre a página dele (`homeHeroActions.js`, `clickShouldShowHero`).
  - **Play** abre o filme e já começa (a página do título abre com `playOnLoad` e vai direto para a lista de versões); **Mais informações** abre a página. Em "Continuar assistindo" o Play retoma de onde parou.
  - Só no computador: celular e TV não mostram os botões nem mudam; o teclado continua como antes.
- **Verificar:** checagem B55 e `homeHeroActions.test.mjs`. Manual (navegador, layout moderno): destaque no topo, parar o mouse troca o filme em ~2 s, rolar esconde, clicar com a página rolada volta ao topo com o filme, Play abre a lista de versões.
- **Limite:** a troca do destaque demora cerca de 2 s porque carrega a imagem grande; depois do primeiro carregamento é mais rápida. Não testado no site de vocês com o TorBox.

## B56 — Computador: informação do filme no próprio filme, sem rolar a página [auto + manual]

- **Pedido:** "não está legal porque você está subindo a página toda quando eu aperto; o ideal é que aconteça logo quando o mouse para em cima ou quando seleciono o vídeo, dependendo da plataforma. Senão fica complicado ficar descendo a todo momento".
- **Causa:** no B55 o destaque grande ficava só no topo da página: para ler a sinopse de um filme lá embaixo era preciso subir a página (o clique rolava tudo para o topo) e depois descer de novo.
- **Correção:** o cartão no lugar do B54 voltou, agora completo (`homeHoverCard.js`): ao parar o mouse num pôster (450 ms) abre ali mesmo, sem rolar nada, um cartão com a imagem larga e o logo, a nota do Rotten Tomatoes, o tipo/gênero/duração/ano/IMDb, a **sinopse** (3 linhas) e os botões **Play** e **Mais informações**. Os dados são os que a Home já tem do título (os mesmos do destaque do topo, `buildModernHeroPresentation`), sem chamadas extras. Play abre a página do título já começando (`playOnLoad`) e vai para a lista de versões; Mais informações e o resto do cartão abrem a página. Clicar num pôster volta a abrir a página do título como antes (o clique não rola mais a página). O destaque do topo continua na página (com Play e Mais informações), some ao rolar, e o pôster não cresce mais na fileira com o mouse.
- **Por plataforma:** computador (mouse): cartão ao parar o mouse; celular: toque abre o título (e o destaque acompanha o foco, como antes); TV: o destaque acompanha o foco, como antes. Só o computador mudou.
- **Verificar:** checagem B56 e `homeHoverCard.test.mjs`. Manual (navegador, layout moderno, página rolada): parar o mouse abre o cartão com sinopse; Play abre a lista de versões; a página não se mexe.
- **Limite:** a sinopse vem do catálogo (alguns títulos não trazem); o destaque do topo ainda troca de filme junto com o foco, em segundo plano.

## B57 — Filtro de ano: "2010" mostrava só os anos 2010 a 2019 [auto]

- **Pedido:** o filtro só separava por décadas; queria "2010+", de 2010 até o ano atual.
- **Correção:** o filtro de ano (Descobrir, filtros de Rotten Tomatoes) agora é "a partir de": 2020+, 2010+, 2000+, 1990+, 1980+, 1970+ (mostra tudo daquele ano até hoje). "Antes de 1970" continua. O nome do filtro mudou de "Década" para "Ano" (`js/core/rt/rtFilters.js`).
- **Verificar:** `rtFilters.test.mjs` (2010+ inclui 2020+). Filtros já salvos continuam valendo, agora como "a partir de".

## B58 — Sinopses em inglês: traduzir para português do Brasil [auto]

- **Sintoma:** sinopses (e títulos/logos) apareciam em inglês, porque o catálogo (Cinemeta) só vem em inglês.
- **Causa:** a tradução do app é pelo TMDB, que vinha desligado (`enabled: false`) com idioma "en" e sem chave de API no servidor.
- **Correção:** com a chave `TMDB_API_KEY` no servidor, o padrão passa a ser TMDB ligado em **pt-BR** (`tmdbSettingsStore.js`), e uma migração única por navegador (`applyPortugueseTmdbDefaultOnce`, chamada em `app.js`) liga o mesmo nos perfis que já tinham salvo o padrão antigo. Depois disso, mudar em Ajustes vale. O cartão de prévia da Home também busca a sinopse traduzida depois de abrir (`homeHoverCard.js`, com cache). Sem a chave nada muda.
- **Precisa fazer:** criar a chave grátis no themoviedb.org (conta → Configurações → API) e colocar em `TMDB_API_KEY` no painel do Render (já está no `render.yaml`).
- **Verificar:** manual no site, depois de colocar a chave: sinopse na página do filme e no cartão em português.
- **Limite:** títulos sem tradução no TMDB continuam em inglês; a lista de filmes de cada fileira (nomes) pode continuar no idioma do catálogo.

## B59 — Filmes do TorBox sem som mesmo no plano Pro [auto]

- **Sintoma:** vários filmes tocam sem som, com TorBox no plano mais caro.
- **Causas possíveis (lidas no código, não confirmadas com um filme real):** se o TorBox respondia `needs_transcoding: false`, o site tocava o original mesmo com áudio Dolby/DTS; se o pedido de conversão falhava uma vez, caía no original sem aviso.
- **Correção (`directDebridResolver.js`):** converte mesmo assim quando o primeiro áudio é DTS/TrueHD, ou Dolby que o navegador não toca (`hasUnplayableAudio`); tenta o pedido de conversão uma segunda vez (menos quando o plano recusa).
- **Verificar:** `torboxWebStream.test.mjs`. Manual: um filme que ficava mudo deve ter som.
- **Limite:** não cobre fontes que já chegam como link pronto do addon (não passam pelo TorBox do site). O nome do campo de codec na resposta do TorBox não foi conferido com uma resposta real.

## B60 — Links quebrados continuavam aparecendo na lista de fontes [auto + manual]

- **Pedido:** esconder os links quando estiverem quebrados.
- **Correção (`js/core/streams/brokenStreamStore.js`):** quando uma fonte falha ao tocar (`markPlaybackSourceFailed`), ela é lembrada neste navegador por 3 dias e sai das listas de fontes (tela de fontes e player). Se voltar a tocar, é esquecida. Se todas as fontes do título falharam, todas voltam a aparecer. Sem internet nada é lembrado.
- **Verificar:** `brokenStreamStore.test.mjs`. Manual: abrir uma fonte quebrada, voltar à lista e conferir que ela sumiu.
- **Limite:** o link só some depois de falhar uma vez; não é testado antes. Vale por navegador. Fonte sem som não conta como quebrada.

## B61 — Lista de fontes por qualidade e dublagem, em vez de por addon [auto]

- **Pedido:** em vez de um monte de addons na tela, mostrar 4K, 4K + dublagem, PT-BR 1080p.
- **Correção (`streamCategories.js`, tela de fontes):** os botões do topo agora são "Todas", "4K Dublado", "1080p Dublado", "4K", "1080p", "Outras dubladas" e "Outras" (só os que têm fontes). Em "Todas" a lista vem agrupada nessa ordem, com o nome do grupo como título.
- **Verificar:** `streamCategories.test.mjs`. Manual: abrir um filme com TorBox e trocar entre os botões.
- **Limite:** a classificação vem do nome da fonte (e da checagem do TorBox quando existe). O painel de fontes dentro do player não mudou.

## B62 — Dub β: sincronia mais estável e lembrada [auto]

- **Pedido:** melhorar a dublagem com o que já temos (sem servidor novo).
- **Correção (`dubOffsetMemory.js`):** o atraso que funcionou (automático ou pelos botões) é lembrado por filme + fonte dublada neste navegador, e a próxima vez começa nele. Uma mudança grande (0,3 s ou mais) só é aceita quando duas conferências seguidas concordam, para um palpite errado não desfazer uma sincronia boa.
- **Efeito colateral:** a primeira sincronia de um atraso grande, e a reação a um corte diferente, levam uns 5 s a mais.
- **Verificar:** `dubOffsetMemory.test.mjs`. Não testado com filme real.

## B63 — Desligar um addon não adiantava: ele voltava [auto + manual]

- **Sintoma:** ativar ou desativar addons não mudava nada; eles continuavam aparecendo.
- **Causa:** o botão (`toggleInstalledAddon`) gravava só no navegador e não avisava a mudança (adicionar, remover e reordenar avisavam). Nada era enviado à conta, e a sincronização seguinte trazia o addon ligado de novo.
- **Correção:** o botão chama `addonRepository.notifyAddonsChanged("toggle")`, que dispara o envio para a conta e atualiza a Home.
- **Verificar:** checagem B63. Manual: no perfil principal, desligar um addon, esperar alguns segundos, recarregar o site e conferir que continua desligado.
- **Limite:** só o perfil principal altera os addons (valem para todos os perfis).

## B64 — Teste automático dos links antes de escolher [auto]

- **Pedido:** testar os links antes de mostrar.
- **Como (`linkCheck.js`):** depois que as fontes carregam, o site testa, uma de cada vez, as 2 primeiras de cada grupo (no máximo 8). Link direto: pede só o começo do arquivo pelo proxy. Torrent já pronto no TorBox: pede o link ao TorBox e testa. Some só o que é certamente quebrado (arquivo não existe mais, "não encontrado" ou página no lugar do vídeo); bloqueio, demora ou TorBox ocupado deixam a fonte na lista. A quebrada é lembrada por 3 dias (B60). Falha passageira do TorBox (sem resposta, 429, 5xx) agora é "erro", não "arquivo sumiu".
- **Efeito colateral:** os torrents testados entram na lista da conta TorBox.
- **Verificar:** `linkCheck.test.mjs`. Manual no site: abrir um filme e ver fontes sumirem em alguns segundos. Não testado com TorBox real.
- **Limite:** só no navegador e na tela de fontes; um link pode passar no teste e travar ou vir sem som.

## B65 — Play em um clique, sem escolher fonte [auto]

- **Pedido:** apertar no filme e dar play, o mais simples possível.
- **Correção:** a reprodução automática passa a vir ligada (`playerSettingsStore.js`), com uma migração única por navegador (`applyOneClickPlayDefaultOnce`), e a troca automática quando uma fonte falha também. A fonte escolhida é 1080p dublado; depois 4K dublado, outras dubladas, 1080p, 4K (`orderStreamsForAutoPlay`). "Voltar" no player mostra a lista de fontes para escolher na mão.
- **Verificar:** `streamCategories.test.mjs`. Manual: abrir um filme, apertar Play e ele começar sozinho.
- **Limite:** a lista aparece por alguns segundos enquanto as fontes carregam. Quem prefere escolher muda em Ajustes > Reprodução.

## B66 — Sem tela de addons: resolução e idioma escolhidos no player [auto]

- **Pedido:** deixar tudo no player: escolher a resolução disponível e depois o idioma disponível, sem a tela de addons.
- **Correção:** quando o filme começa sozinho, a lista de fontes fica coberta por "Procurando fonte" e não entra no histórico: "Voltar" leva à página do filme. O painel de fontes do player virou "Qualidade e idioma" (`playerQualityMenu.js`): botões das resoluções que existem e, abaixo, "Dublado (Português)" e/ou "Original (sem dublagem)".
- **Verificar:** `playerQualityMenu.test.mjs`. Manual no site: Play, abrir o painel, trocar resolução e idioma, voltar.
- **Limite:** o idioma vem do nome da fonte (e da checagem do TorBox). Se nenhuma fonte puder começar sozinha, a lista antiga aparece. Não foi visto na tela com fontes reais.

## B67 — Engrenagem no player: resolução de um lado, idioma do outro [auto + manual]

- **Pedido:** abrir na engrenagem e ter a resolução lá, e logo do lado o idioma para selecionar.
- **Correção:** o botão de fontes do player virou uma engrenagem (`ic_player_quality.svg`) e, no computador e no celular, o painel é uma caixa com duas colunas (`css/player-quality-menu.css`): resoluções à esquerda, idiomas à direita. TVs continuam com o painel lateral.
- **Verificar:** visto numa página de teste no Edge; falta ver no player com fontes reais.

## B68 — Atualização para o Nuvio oficial 1.5.5 [auto + manual]

- **Pedido:** atualizar o Nuvio.
- **Como:** junção do projeto oficial (NuvioMedia/NuvioTVSmart, 1.4.9 → 1.5.5) com as mudanças deste site. O ponto de partida da nossa cópia é o commit oficial `dcf165db`; foi publicada como um commit único (o acesso ao GitHub não permite enviar os arquivos de automação do projeto oficial, mantidos como estavam). Para a próxima atualização: `git replace --graft <esse commit> <pai> 66214886` e depois `git merge origin/main`. 12 conflitos resolvidos mantendo as duas funções.
- **Verificar:** 62 checagens e build; a Home carregou sem erros no Edge. Manual: tocar um filme, abrir a engrenagem, pular a abertura, arrastar a barra.
- **Testes oficiais que falham aqui:** 8 por causa de acréscimos nossos (dublagem no fechamento do player, clique/toque na imagem, barra de progresso sempre clicável), além dos que já falham no projeto oficial puro.
- **Não testado:** reprodução com TorBox; TVs.

## B69 — Play ainda pedia para escolher a fonte; dublagem automática na engrenagem [auto + manual]

- **Sintoma:** o Play continuava parando na lista de fontes.
- **Causa (reproduzida no navegador):** o B65 ligava a reprodução automática no navegador, mas essa opção é sincronizada com a conta, que guardava "manual" e sobrescrevia. Foi publicado sem apertar Play numa tela com fontes.
- **Correção (`oneClickPlay.js`):** no site, o Play sempre começa sozinho, sem depender da opção sincronizada; TVs continuam como estavam.
- **Novidade:** na engrenagem, resolução sem áudio em português mostra "Dublagem automática (β)" (`playerAutoDub.js`): toca a imagem dessa resolução e pega a voz de uma fonte dublada pelo TorBox.
- **Verificar:** `oneClickPlay.test.mjs`. Testado no navegador com um addon de teste e a opção em "manual": Play abriu o player em 1080p dublado; a engrenagem trocou para 720p no mesmo ponto. O botão de dublagem automática não foi testado com o TorBox.

## B70 — Tela "Finding stream source" no lugar da tela de carregamento do Nuvio [auto + manual]

- **Pedido:** ao abrir um filme, mostrar a tela de carregamento padrão do Nuvio.
- **Correção:** enquanto as fontes são procuradas, a tela usa o mesmo visual do carregamento do player (fundo do filme e logo), com o botão "Voltar".
- **Verificar:** visto no navegador com um addon de teste lento.

## B71 — "Playback Error" depois de trocar a qualidade [auto + manual]

- **Sintoma (iPhone):** ao trocar a qualidade, tela "Playback Error" com um link do pixeldrain que o aparelho não abre.
- **Causa:** a troca automática de fonte só valia para a fonte escolhida pelo app; a escolhida na engrenagem mostrava o erro.
- **Correção:** no site, fonte que falha pula para outra sozinha (até 8), inclusive depois de uma escolha na engrenagem. A engrenagem só lista link direto que o aparelho conseguiu abrir (`playableSources.js`) e esconde as que já falharam. Se nada abrir, aparece uma frase simples, sem endereços nem códigos.
- **Verificar:** `playableSources.test.mjs` e navegador com um addon de teste que tem um link quebrado. Não testado no iPhone nem com TorBox.
- **Limite:** torrents do TorBox só se sabe se tocam ao tentar; nesse caso o app pula para a próxima.

## B72 — Fonte tocava uma vinheta de 15 s no lugar do filme; engrenagem virava bola branca [auto + manual]

- **Sintoma (iPhone, Norbit):** tocou um vídeo de 15 s ("Lapumia Filmes") em vez do filme.
- **Correção (`fakeVideo.js`):** no site, arquivo direto curto demais (filme com menos de 10 min, episódio com menos de 3 min) é tratado como falso: é pausado, lembrado como ruim e o app passa para a próxima fonte; a engrenagem não o oferece.
- **Engrenagem:** o ícone era branco e ficava invisível no botão em foco; agora é preto como os outros (o app o inverte).
- **Também:** a fonte seguinte, depois de um pulo automático, carregava pausada; agora começa tocando.
- **Posição:** a engrenagem passou a ficar ao lado do botão de tela cheia.
- **Verificar:** `fakeVideo.test.mjs` e navegador com uma fonte de 15 s. Não testado no iPhone.
- **Limite:** streams convertidos (HLS) não são avaliados; um filme falso longo não é detectado.

## B73 — Engrenagem avisa quando não há áudio em português [auto + manual]

- **Pedido:** sem áudio PT-BR, mostrar a mensagem e, se der para dublar, o botão de dublagem automática.
- **Correção:** resolução sem português mostra "Áudio PT-BR não disponível"; o botão "Dublagem automática (β)" aparece embaixo quando existe uma fonte dublada no TorBox para emprestar a voz.
- **Verificar:** `playerQualityMenu.test.mjs`; aviso visto no navegador. O botão não foi testado com o TorBox.
- **Limite:** o idioma vem do nome da fonte.

## B74 — Botão "Dub β" fora da engrenagem removido [auto]

- **Pedido:** remover o botão de dublagem de fora da engrenagem.
- **Correção:** o "Dub β" saiu da barra do player; a dublagem se liga em "Dublagem automática (β)", dentro da engrenagem. Os ajustes e o "Desligar" continuam no painel que aparece com a dublagem ligada.

## B75 — Dublagem automática travava em 35% [auto + manual]

- **Sintoma:** o carregamento da dublagem ficava parado em 35%.
- **Causas prováveis (lidas no código, não reproduzidas com o TorBox):** o vídeo escondido da dublagem não era iniciado, e no iPhone ele não carrega sozinho; um erro do hls.js era ignorado e a tela esperava até 45 s.
- **Correção (`dubAudioSync.js`):** o vídeo da dublagem começa mudo para o navegador carregá-lo; erro fatal é tentado de novo 2 vezes e depois desiste, passando para a próxima fonte dublada; limite de 30 s.
- **Verificar:** `dubAudioSync.test.mjs` e um teste com HLS local no navegador. Não testado com TorBox nem iPhone.
- **Limite:** no iPhone, mesmo carregando, o sistema pode não deixar a dublagem tocar junto com o filme.

## B76 — "Áudio PT-BR não disponível" em série que tem português [auto]

- **Sintoma:** The Hunting Wives mostrava que não havia PT-BR.
- **Causa:** o idioma era decidido só pelo nome da fonte; lançamentos de streaming costumam trazer várias faixas sem dizer nada no nome.
- **Correção (`portugueseSearch.js`):** quando a resolução escolhida parece não ter português, a engrenagem mostra "Procurando áudio em português…" e pergunta ao TorBox as faixas reais de até 8 fontes prontas (as "MULTi", "DUAL" e de streaming primeiro). Achando, a fonte passa a aparecer como "Dublado (Português)".
- **Efeito colateral:** as fontes verificadas entram na lista da conta TorBox.
- **Verificar:** `portugueseSearch.test.mjs`. Não testado com o TorBox.
- **Limite:** links diretos de addons não podem ser verificados.

## B77 — Série americana tocando em japonês [auto]

- **Sintoma:** The Hunting Wives tocou com áudio japonês.
- **Causa (lida no código):** sem faixa em português, o site pedia ao TorBox a **primeira** faixa do arquivo, que em lançamentos com vários áudios pode ser uma dublagem estrangeira.
- **Correção:** a ordem agora é português, idioma original do título, inglês e só então a primeira faixa. Fonte cujo nome anuncia só um idioma estrangeiro vira a última opção.
- **Verificar:** `torboxAudioChoice.test.mjs` e `streamCategories.test.mjs`. Não testado com o TorBox.
- **Limite:** vale para o áudio convertido pelo TorBox. Num link direto o navegador toca a primeira faixa do arquivo e não deixa trocar. Faixas sem idioma identificado não dão para escolher.

## B78 — Menu dizia "Dublado (Português)" e o áudio era outro [auto]

- **Sintoma:** o player mostrava dublagem em PT-BR, mas as falas eram em outra língua.
- **Causa:** o rótulo vinha do nome da fonte, que pode estar errado.
- **Correção:** "Dublado (Português)" só aparece quando o TorBox confirma a faixa. Pelo nome vira "Dublado? (pelo nome)" ou "Dual (a conferir)". Ao abrir um arquivo, as faixas reais são guardadas e corrigem o rótulo e a ordem; arquivo sem português perde a prioridade.
- **Verificar:** `playerQualityMenu.test.mjs`. Não testado com o TorBox.
- **Limite:** link direto de addon não informa as faixas, então continua "pelo nome". Faixa com idioma marcado errado no próprio arquivo não dá para detectar.

## B79 — Botão de dublagem automática sempre na engrenagem [auto + manual]

- **Pedido:** deixar o botão de dublagem automática na engrenagem por precaução.
- **Correção:** o botão aparece sempre (no site). Usa o que está tocando; sem fonte dublada para emprestar a voz, fica apagado com "sem fonte dublada"; com a dublagem ligada, vira "Desligar dublagem automática".
- **Verificar:** `playerQualityMenu.test.mjs`; visto no navegador (apagado, sem TorBox).

## B80 — Engrenagem: vídeo e áudio escolhidos separados [auto + manual]

- **Pedido:** escolher a qualidade e, separadamente, a faixa de áudio, sincronizando como a dublagem automática.
- **Como (`playerAudioMenu.js`):** à esquerda, "Vídeo" (resoluções; tocar já troca a imagem). À direita, "Áudio": as faixas do próprio arquivo e a voz de até 4 outras fontes dubladas, sincronizada sobre a imagem. Uma voz emprestada continua ao trocar a resolução. Substitui a lista de idiomas e o botão de dublagem automática; TVs como antes.
- **Verificar:** `playerAudioMenu.test.mjs`; menu visto no navegador. A voz emprestada não foi testada com o TorBox.
- **Limite:** link direto de addon só mostra "Áudio do vídeo" quando o navegador não informa as faixas; no iPhone a voz emprestada pode não funcionar.

## B81 — Sincronia da dublagem um pouco mais rápida [auto]

- **Pedido:** sincronizar mais rápido sem perder qualidade.
- **Como (`dubAudioSync.js`):** até a primeira sincronia, confere a cada 3 s (era 5), o que também adianta a confirmação; pré-carrega 10 s da dublagem (era 15).
- **O que não mudou:** os 20 s de som antes da primeira tentativa. Com 12 s, a medição em som artificial deu mais falsos acertos (98/200 contra 83/200).
- **Estimativa:** alguns segundos mais rápido; não medido com filme real.
- **Risco:** com internet lenta, 10 s de folga podem engasgar mais.

## B82 — Algumas dublagens da lista davam erro ao carregar [auto]

- **Sintoma:** algumas opções de áudio falhavam ao carregar e continuavam na lista.
- **Correção:** a que falha sai da lista enquanto o player está aberto e o app tenta a próxima sozinho.
- **Verificar:** `playerAudioMenu.test.mjs`. Não testado com o TorBox.
- **Limite:** só se sabe que falha depois de tentar uma vez.

## B83 — Original no topo da lista; dublado como padrão, menos em anime [auto]

- **Pedido:** faixa original no topo e dublagem em seguida; dublado sempre como padrão, exceto animes.
- **Como (`audioDefault.js`):** na coluna de áudio, a faixa no idioma original vem primeiro, depois português, depois as outras, depois as dublagens de outras fontes. No site, todo título começa dublado (não depende da configuração sincronizada); anime começa em japonês, preferindo versões sem dublagem. Anime = id kitsu/mal/anilist, gênero "Anime", ou animação feita no Japão.
- **Verificar:** `audioDefault.test.mjs` e `playerAudioMenu.test.mjs`. Não testado com o TorBox.
- **Limite:** sem nenhuma fonte dublada o filme abre no original (não liga dublagem emprestada sozinho). TVs como antes.

## B84 — Procurar áudio em português já no Play [auto]

- **Pedido:** procurar desde o início, sem abrir a engrenagem; só parar se sair.
- **Como (`portugueseSearch.js`):** quando o vídeo começa a tocar, o site pergunta ao TorBox os áudios das fontes prontas da resolução em uso; sem achar, passa às outras. Para ao achar ou ao sair do player.
- **Efeito colateral:** cada Play pode adicionar várias fontes à lista da conta TorBox (até 8 por resolução).
- **Verificar:** `portugueseSearch.test.mjs`. Não testado com o TorBox.

## B85 — Trocar a qualidade não pode mudar o áudio [auto]

- **Sintoma:** com o áudio certo em PT-BR, trocar a qualidade obrigava a escolher o áudio de novo.
- **Causa:** a qualidade escolhia uma fonte nova e o áudio voltava ao que ela trazia.
- **Correção (`playerAudioMenu.js`):** o app guarda o que você escolheu ou está ouvindo (português, original ou voz emprestada). Ao trocar a qualidade, usa a fonte da nova resolução que tem esse áudio; se não tiver português, toca a imagem dela e empresta a voz de uma fonte dublada. Trocar o áudio não mexe na qualidade.
- **Verificar:** `playerAudioMenu.test.mjs`. Não testado com o TorBox.
- **Limite:** a voz emprestada leva uns segundos para sincronizar depois da troca.

## B86 — 4K aparecia em todo filme; só o que existe pode ser oferecido [auto]

- **Pedido:** não mostrar 4K (nem outra resolução) que não esteja disponível; a qualidade pode ser de outra língua, porque a dublagem entra sincronizada.
- **Causas prováveis (lidas no código):** a resolução vinha de qualquer "4K"/"UHD" no texto, mesmo quando o arquivo dizia "1080p"; e torrents que o TorBox não confirmou entravam na lista.
- **Correção:** número com "p" (2160p, 1080p…) vale mais que a palavra "4K"; a engrenagem só oferece torrent que o TorBox tem pronto e link direto que abriu (se nada passar, mostra tudo para o menu não ficar vazio). As qualidades listadas são só as que sobram.
- **Qualidade x idioma:** qualquer fonte conta como qualidade, em qualquer língua; sem português na resolução escolhida, a imagem dela toca com a voz emprestada (B85).
- **Verificar:** `playerQualityMenu.test.mjs`, `playableSources.test.mjs`. Não testado com o TorBox.
- **Limite:** o tamanho vem do nome; o app não mede o arquivo.

## B87 — Dublagem emprestada tocava fora de sincronia e com som ruim [auto + manual]

- **Sintoma:** em _As Ovelhas Detetives_ o áudio ficou "todo zoado" e não sincronizava nunca.
- **Causas (lidas no código e reproduzidas no navegador com som de teste):**
  - a dublagem começava a tocar com atraso zero e ficava assim enquanto procurava o atraso certo, às vezes para sempre;
  - quando o TorBox entrega o filme como arquivo direto (não convertido), o navegador não deixa a página ouvir o som do filme, então a sincronia automática nem começava e a dublagem tocava fora de sincronia;
  - no iPhone a sincronia automática nunca funcionou, e a dublagem tocava igual;
  - uma dublagem de outra versão do filme nunca era descartada.
- **Correção:**
  - `dubAudioSync.js`: o som original continua até a dublagem estar alinhada; só então troca (com uma transição curta). Se perde a sincronia, volta ao original enquanto procura de novo. Depois de ~75 s ouvindo sem achar, desiste;
  - `playerDubAudio.js`: onde não dá para sincronizar sozinho (iPhone, som do filme inacessível), não liga a dublagem e avisa; ao desistir, descarta essa fonte e tenta a próxima;
  - `playerAudioMenu.js`: filme em arquivo direto do TorBox passa para a versão convertida do TorBox (mesmo arquivo, mesmo ponto) antes de pegar a dublagem, para a sincronia poder ouvir os dois sons;
  - ao achar o atraso, quem se move é a dublagem (muda); a imagem não pula mais.
- **Verificar:** `dubAudioSync.test.mjs`, checagem B87. No navegador (Edge mudo), com som de teste: dublagem igual com 3 s de atraso → original até ~25 s, atraso achado 3,05 s, depois só a dublagem e a imagem sem pulos; dublagem sem relação → nunca tocou, desistiu aos 80 s. Não testado com o TorBox nem no iPhone.
- **Limite:** a dublagem demora uns 20 a 30 s para entrar (antes entrava na hora, mas errada). No iPhone não há dublagem emprestada.

## B88 — Faixa dublada difícil de achar ou de sincronizar [auto + manual]

- **Pedido:** deixar todas as faixas de áudio disponíveis, com português sempre primeiro.
- **Causa:** a engrenagem só mostrava as faixas do vídeo atual e até 4 vozes emprestadas, todas dependentes de sincronia; uma voz que falhava sumia; o arquivo dublado em si não era uma opção de áudio.
- **Correção (`playerAudioMenu.js`):** a coluna de áudio lista, nesta ordem: faixas em português do vídeo; **cada arquivo dublado** (troca o arquivo, no mesmo ponto, sem precisar sincronizar); cada voz dublada sobre a imagem atual (sincroniza, B87), sem limite e sem sumir quando falha; as outras faixas do vídeo.
- **Verificar:** `playerAudioMenu.test.mjs`, checagem B88. Não testado com o TorBox.
- **Limite:** trocar o arquivo pode mudar a qualidade. Só aparece o que o TorBox tem pronto. "Dublado? (pelo nome)" e "Dual" não são confirmados.

## B89 — Arquivo dublado primeiro; baixar o que o TorBox não tem [auto + manual]

- **Pedido:** resolver de vez o áudio: dubbed de verdade como padrão e um botão para baixar a versão dublada.
- **Causas (lidas no código):** um torrent que o TorBox não tinha pronto era descartado antes de chegar ao player; um "Dual" sem certeza podia tocar antes de um dublado certo; trocar a qualidade emprestava uma voz sozinho, dependendo de sincronia.
- **Correção:** `torboxDubDownload.js` guarda os dublados não prontos e pede o download ao TorBox (lembrado no aparelho, com progresso na engrenagem; pronto, vira arquivo dublado normal). No play, dublado certo vem antes de "Dual". Trocar a qualidade não empresta mais voz sozinho.
- **Verificar:** `torboxDubDownload.test.mjs`, `playerAudioMenu.test.mjs`, checagem B89. Testado no navegador com um TorBox simulado; **não testado com o TorBox de verdade**.
- **Limite:** o download depende de quantas pessoas compartilham; só aparecem fontes cujo nome indica português; o progresso só é acompanhado com o filme aberto (o download continua no TorBox).

## B90 — Duas fontes marcadas ao mesmo tempo na engrenagem [auto]

- **Sintoma:** duas linhas "Dublado (Português)" (Meteor e Torrentio) ficavam selecionadas juntas.
- **Causa:** os dois addons listavam o mesmo arquivo.
- **Correção (`playerAudioMenu.js`):** cada arquivo aparece uma vez.
- **Verificar:** `playerAudioMenu.test.mjs`, checagem B90.

## B91 — Série: a configuração voltava a cada episódio [auto + manual]

- **Pedido:** repetir qualidade e áudio nos próximos episódios e preparar o próximo episódio enquanto se assiste.
- **Causas (lidas no código):** nada guardava a escolha feita na engrenagem; o próximo episódio seguia a configuração da conta e podia pegar a primeira fonte do addon, sem olhar se era dublada, e antes de todos os addons responderem.
- **Correção:** `seriesPreference.js` guarda por série o tipo de áudio, a qualidade e o addon; o próximo episódio (e o Play na tela da série) segue essa ordem, com dublado como padrão; o áudio escolhido é aplicado ao começar. `nextEpisodePreload.js`: faltando 10 min, procura as fontes do próximo episódio e já abre o link no TorBox.
- **Verificar:** `seriesPreference.test.mjs`, checagem B91. Não testado com o TorBox nem numa série de verdade.
- **Limite:** a escolha fica neste aparelho. O vídeo do próximo episódio não é baixado adiantado, só as fontes e o link. Voz emprestada precisa sincronizar de novo a cada episódio.

## B92 — Link direto ficaria mudo depois de usar o motor de áudio [auto]

- **Sintoma possível:** depois de usar uma voz emprestada (ou o nivelador de volume), o filme seguinte em link direto tocaria sem som até recarregar a página.
- **Causa (lida no código, não reproduzida):** o elemento de vídeo fica preso ao motor de áudio, e o navegador entrega silêncio para um vídeo de outro site.
- **Correção (`playerSoundLevel.js`):** ao começar a tocar, um link direto do TorBox é trocado pela versão convertida; sem ela, o app avisa para recarregar.
- **Verificar:** checagem B92. Não testado com o TorBox.

## B93 — Volume das cenas: "não funciona neste vídeo" [auto + manual]

- **Sintoma:** no filme Fall, ao escolher o volume, o app dizia que o nivelador não funciona.
- **Causa provável (lida no código; não confirmada na conta):** só havia versão convertida para torrents que o próprio Nuvio abria no TorBox. Link pronto entregue pelo add-on ficava de fora.
- **Correção:** o arquivo é procurado na lista do TorBox (nome ou tamanho) e convertido. Se não der, a mensagem diz o motivo.
- **Verificar:** `findTorboxFile.test.mjs`, checagem B93; testado com TorBox simulado, não com o real.

## B94 — Fall: sem som no começo e volume não ajustava [auto + manual]

- **Sintoma:** no filme Fall, o nivelador dizia que o navegador não deixa mexer no som; testando, o app trocava de fonte por "sem som".
- **Causa (reproduzida com o TorBox real):** a faixa em português do arquivo começa aos 34 s; a conversão do TorBox sai sem áudio nesse trecho e o hls.js quebra (`bufferAppendError`). O player próprio do navegador toca, mas sem permissão o app não lia o som.
- **Correção (`torboxStreamAccess.js`):** a versão convertida usa o player do navegador com `crossorigin` (o CDN do TorBox permite).
- **Verificar:** `torboxStreamAccess.test.mjs`, checagem B94. Testado no Brave com o Fall real.
- **Ainda aberto:** a voz emprestada ("só o áudio") continua no hls.js e pode falhar nesses arquivos.

## B95 — Menu marcava uma escolha que não estava tocando [auto + manual]

- **Sintoma:** depois de trocar a faixa de áudio (ou, nos testes, a qualidade) e reabrir o mesmo vídeo, o menu marcava a escolha, mas tocava o arquivo sem ela.
- **Causa:** a escolha era gravada no registro que o resolvedor guarda em memória para a próxima abertura.
- **Correção:** cada troca trabalha numa cópia (`torboxExtras.js`, `playerScreenMethods-61`).
- **Verificar:** checagem B95; testado no Brave com um episódio real.

## B96 — Era preciso apertar Reload na engrenagem; não dava para escolher o stream [auto + manual]

- **Sintoma:** a engrenagem abria com a lista desatualizada e só mudava depois do Reload. No site não havia como escolher um stream específico.
- **Causa (lida no código):** a busca não era refeita depois da primeira, e os links que chegavam numa nova busca não eram testados, então ficavam escondidos. A lista de fontes tinha saído da engrenagem em B80.
- **Correção:** no site, abrir a engrenagem busca de novo e testa o que chegou; o botão **Escolher stream** (`playerStreamList.js`) lista todos.
- **Verificar:** `playerStreamList.test.mjs`, checagem B96.

## B97 — Download do player não funcionava direito [auto + manual]

- **Sintoma:** relatado como "o download do player não está funcionando direito".
- **Causas (lidas no código, não reproduzidas na conta):** o link era aberto pelo próprio app depois de esperar o TorBox, o que o navegador pode bloquear como popup sem avisar; tocando a versão convertida, o app dizia que não havia download; link pronto do add-on só abria o vídeo.
- **Correção:** o app pega o arquivo original no TorBox (`torboxOriginalLink`) e mostra o botão **Baixar arquivo** para clicar.
- **Verificar:** `torboxOriginalLink.test.mjs`, checagem B97.

## B98 — No celular, a tela do filme ficava só com o nome pequeno [auto + manual]

- **Sintoma:** ao abrir um filme no celular, sumiam os botões e o texto; sobrava um logo minúsculo no meio da tela.
- **Causa (reproduzida no Brave simulando celular):** o trailer automático entrava em modo de tela cheia e escondia a página.
- **Correção:** no celular e no tablet o trailer só toca quando se aperta **Trailer**.
- **Verificar:** checagem B98.

## B99 — A janela de streams pedia Reload toda hora, e havia duas listas diferentes [auto + manual]

- **Sintoma:** a janela aberta por **Episódios** mostrava a lista antiga e só completava depois do Reload. O botão de stream do player abria outra lista, que o usuário achou pior.
- **Causa (lida no código):** a janela reaproveitava a resposta guardada da primeira busca.
- **Correção:** ela mostra o que já tem e busca de novo a cada abertura; o botão do player abre essa mesma janela, também em filmes. A outra lista foi removida e os filtros vieram para esta.
- **Verificar:** checagem B99.

## B100 — Próximo episódio trocava de addon [auto]

- **Sintoma:** ao passar de episódio, o link vinha de outro addon.
- **Causa (lida no código):** o addon só era guardado quando o link era escolhido na mão, e valia menos que a qualidade.
- **Correção:** o addon que está tocando é guardado a cada episódio e vale mais que a qualidade. Dublado continua na frente; se o addon não tiver o episódio, usa outro.
- **Verificar:** `seriesPreference.test.mjs`.

## B101 — Play dos episódios aparecia como emoji no iPhone [manual]

- **Sintoma:** cada episódio na tela da série tinha um play em forma de emoji.
- **Causa:** o desenho era o caractere ▶, que o iPhone troca por emoji.
- **Correção:** ícone desenhado (SVG) nos episódios e no botão Trailer; nos outros lugares o caractere pede a forma de texto.
- **Verificar:** abrir uma série no iPhone.

## B102 — Próximo episódio só aparecia nos últimos segundos [auto + manual]

- **Sintoma:** para pular de episódio era preciso apertar o botão do player.
- **Causa (lida no código):** o cartão esperava 99% do vídeo, depois dos créditos já terem passado quase todos.
- **Correção (site):** aparece no último minuto (ou no começo dos créditos, quando conhecido), conta 10 segundos e passa sozinho. Tocar no cartão passa na hora; **Ver créditos** cancela.
- **Verificar:** `oneClickPlay.test.mjs`.

## B103 — PC e celular não mostravam o mesmo histórico [manual]

- **Sintoma:** o que era assistido num aparelho não aparecia no outro, no mesmo perfil.
- **Causa:** os scripts do Supabase nunca criaram as funções de progresso, assistidos e Minha lista que o app chama.
- **Correção:** `docs/supabase/05-history-library-sync.sql` (precisa ser rodado no Supabase). Assistidos já marcados no aparelho não são descartados na primeira sincronização.
- **Verificar:** depois de rodar o SQL, assistir um trecho no PC e abrir o celular. O SQL não foi testado num banco de verdade.

## B104 — Na TV o player era outro [auto + manual]

- **Sintoma:** o site aberto no navegador da TV mostrava o player antigo, diferente do PC e do celular.
- **Causa:** o navegador de TV LG/Samsung era tratado como app instalado.
- **Correção:** o site (`serve.mjs`) trata todo navegador da mesma forma. Os cartões sobre o vídeo ganharam o mesmo visual da barra de controles.
- **Verificar:** `check-regressions` B104; na TV, OK pausa e as setas andam pelos botões.

## B105 — Próximo episódio ainda trocava de addon [auto + manual]

- **Sintoma:** ao pular de episódio o addon mudava.
- **Causa:** outro addon com dublagem valia mais que o addon escolhido; e um addon usado só porque um link falhou passava a ser o lembrado.
- **Correção:** o addon escolhido vem primeiro (depois som, depois qualidade); só escolha feita à mão troca o addon lembrado; a troca por link quebrado tenta o mesmo addon antes.
- **Verificar:** `seriesPreference.test.mjs`, `check-regressions` B105; no site, pular episódios de uma série.

## B106 — Download lento e pesado [auto + manual]

- **Sintoma:** o botão Baixar entregava um arquivo enorme, que demorava muito.
- **Causa:** baixava a mesma fonte que estava tocando (às vezes 4K).
- **Correção:** no site, baixa a menor versão 720p/1080p com o mesmo tipo de som (`lightDownload.js`), de preferência MP4; o botão mostra o tamanho.
- **Verificar:** `lightDownload.test.mjs`, `check-regressions` B106; no celular, tocar em Baixar e conferir o tamanho.

## B109 — Filmes e séries começavam sem passar pela tela de detalhes [manual]

- **Sintoma:** o botão Play do destaque da home e os cartões de "Continuar assistindo" abriam o player direto, sem a tela com Retomar / Começar do início / Baixar.
- **Causa:** a tela de detalhes abria o player sozinha (`playOnLoad` e `autoOpenContinueWatching`).
- **Correção:** no site, a tela de detalhes nunca inicia sozinha (`detailsFirst()`); Continuar assistindo abre os detalhes direto.
- **Verificar:** na home, tocar em Play no destaque e em um cartão de Continuar assistindo; deve abrir os detalhes, e o player só começa no botão Retomar/Play.

## B111 — Site parecia travado e sem movimento [manual]

- **Sintoma:** ao tocar num título nada acontecia por cerca de meio segundo, e as transições eram curtas demais para notar.
- **Causa:** a tela só mudava depois de carregar; as animações de B109 eram de 0,4 s e discretas.
- **Correção:** véu de resposta imediata (`#nvVeil`) e animações mais longas e mais fortes.
- **Verificar:** tocar num filme na tela inicial: a tela borra na hora e a página chega deslizando.

## B112 — Sem logo nos cantos e cantos quadrados no tablet [manual]

- **Sintoma:** nenhuma tela tinha logo no canto; no tablet/Safari cartões, foto do filme e barra de baixo ficavam quadrados.
- **Causa:** o logo só aparecia em telas de entrada; o CSS do celular usava raios pequenos (4 a 6 px) e barra colada nas bordas.
- **Correção:** `css/round.css` e logo nas telas inicial, perfil e menu do PC.
- **Verificar:** abrir no tablet: "V" no topo da tela inicial, barra de baixo arredondada, foto do filme com cantos redondos.

## B113 — Aviso de atualização, tela de escolha em inglês e fundo cinza [manual]

- **Sintoma:** pop-up "App Update" sobre a tela, texto em inglês com "Nuvio" na escolha de modo, fundo cinza escuro (#0d0d0d) sem ser OLED.
- **Causa:** o aviso lia as versões do Nuvio original; textos vinham de arquivos de idioma; tema base não era preto puro.
- **Correção:** sininho com lista própria, tela reescrita em português, `--bg-color` #000 na web.
- **Verificar:** abrir o site: sem pop-up, sininho com bolinha, fundo preto puro.

## B114 — Tela piscando ao abrir perfil/filme e seta para baixo não rolava a Home [manual]

- **Sintoma:** ao clicar no perfil ou num filme a tela "carregava 2x" (piscava e voltava ao normal); na Home do PC a seta ↓ movia o foco mas a página não descia.
- **Causa:** a camada de movimento animava duas vezes (tela + conteúdo), re-fazia o fade das imagens e usava um véu com desfoque. Na Home do site quem rola é o `.home-main`, mas o código de seguir o foco rolava a faixa de fileiras, que não rola.
- **Correção:** uma única transição por tela, véu sem desfoque, imagens com fade só uma vez; a faixa de fileiras repassa a rolagem ao `.home-main` e um reforço mantém o card focado visível.
- **Verificar:** abrir um perfil/filme sem piscar; na Home apertar ↓ e ↑: a página acompanha o foco.

## B115 — Botão "Voltar" desalinhado do conteúdo [manual]

- **Sintoma:** na página do filme o "Voltar" ficava mais para a esquerda que o título, os botões e o texto.
- **Causa:** posição fixa a 32px da borda, sem relação com a margem do conteúdo.
- **Correção:** no PC alinhado à margem do conteúdo; no celular/tablet 16px, igual nas duas regras.
- **Verificar:** abrir um filme: a borda esquerda do "Voltar" coincide com a do título.

## B116 — Espelhamento: QR da TV não fechava e o celular ficava na lista de fontes [manual]

**Sintoma:** depois de conectar o celular, a janela do QR continuava aberta na TV/PC até apertar X. No celular, ao escolher um filme aparecia a lista de fontes com a barrinha do controle por cima, tudo bagunçado.

**Causa:** o modal do QR só fechava manualmente. O celular mandava o filme para a TV mas continuava na tela de fontes, com só uma barra pequena de controle.

**Correção:** o QR fecha sozinho assim que o celular conecta. Com o celular em modo controle, o Play manda a primeira fonte direto para a TV, o celular sai da lista de fontes e mostra um controle remoto em tela cheia (play/pausa, ±15s, barra de progresso, volume, parar). Dá para minimizar para uma barra pequena e abrir de novo.

**Não testado:** fluxo real celular + TV.

## B117 — Lista de fontes aparecia no celular ao dar Play como controle remoto [manual]

**Sintoma:** com o celular conectado à TV, ao dar Play a lista de fontes aparecia por alguns segundos, antes de ir para a TV. Os botões do controle usavam emojis.

**Causa:** a tela de fontes é montada normalmente e o autoplay só escolhe depois que as fontes carregam.

**Correção:** em modo controle, uma capa "Enviando para a TV" cobre a tela de fontes até a fonte ser enviada (com "Escolher fonte" e "Cancelar"; some sozinha em 30s). Emojis trocados por ícones.

**Não testado:** fluxo real celular + TV.

## B118 — Celular controle remoto não tinha lista de fontes própria [manual]

**Sintoma:** para escolher outra fonte o celular abria a tela de fontes comum, bagunçada.

**Correção:** lista de fontes dentro do controle (lê as fontes da tela que carrega por trás e usa o mesmo envio). Se nada for enviado em 30s, a lista aparece sozinha.

**Não testado:** fluxo real celular + TV.

## B119 — Espelhamento pedia pareamento toda vez e a lista de fontes não era a do player [manual]

**Sintoma:** para usar o celular como controle era preciso ligar o Modo TV na TV/PC e conectar de novo pelo celular. A lista de fontes do controle era diferente da do player.

**Correção:** o aparelho que já foi TV liga o Modo TV sozinho ao abrir o site; o celular que já usou uma TV reconecta sozinho assim que ela fica online (checa a cada 15s e ao voltar para a aba) e tenta de novo se a conexão cair. "Desativar/Desconectar" manual desliga o automático até conectar de novo. A lista de fontes do controle agora é o mesmo painel "Qualidade e idioma" do player (resolução + um idioma por resolução).

**Não testado:** fluxo real celular + TV.

## B120 — Lista de fontes do controle quebrada, "Trocar fonte" sem efeito e tela de fontes ainda aparecia [manual]

**Sintoma:** no celular, "Trocar fonte" não fazia nada ou abria uma tela vazia, e a tela de fontes comum ainda aparecia em alguns casos.

**Causa:** (1) a lista nova usava funções cujo import não entrou (`availableResolutions` não definido), então a lista dava erro e ficava em branco; (2) "Trocar fonte" dependia de o celular já ter aberto a tela de fontes antes; (3) a capa só era ligada em quem chamava a navegação, não quando a tela de fontes aparecia por outros caminhos (voltar, carregamento lento).

**Correção:** import corrigido (e o eslint passou a ser rodado); "Trocar fonte" monta a rota a partir do que está tocando; um vigia a cada 250ms cobre a tela de fontes com a capa/lista do controle sempre que o celular é controle. O controle agora é montado uma vez e atualizado no lugar (o toque em play não se perde mais), a aba pequena substitui a barra, e há animações suaves.

**Não testado:** fluxo real celular + TV.

## B121 — "Voltar" no PC/TV depois de um filme enviado pelo celular caía na tela de fontes; aba do controle por cima da barra de baixo [manual]

**Sintoma:** no PC que recebe o filme, o "Voltar" do player levava para a tela de fontes. No celular, a aba do controle ficava em cima da barra Home/Library.

**Causa:** o player sempre volta para a tela de fontes, mas um filme enviado pelo celular nunca passou por ela naquele aparelho. A aba usava uma posição fixa no rodapé.

**Correção:** filme que veio do celular (`fromCast`) volta para a página do filme (ou Home). A aba mede a barra de baixo e sobe acima dela. A lista de fontes do controle ganhou reservas: nunca fica vazia se existem fontes e escolhe 1080p por padrão.

**Não testado:** fluxo real celular + TV.

## B122 — Parear toda hora: PC não ficava em Modo TV e faltava espelhar na página do filme [manual]

**Sintoma:** era preciso ligar o Modo TV no PC e conectar o celular manualmente, e não havia atalho na página do filme.

**Correção:** PC/TV (qualquer aparelho que não seja celular) fica em Modo TV por padrão ao abrir o site; só deixa de ser se você desativar. O celular conecta sozinho à TV usada antes ou à única TV online da conta. Na página do filme, ao lado do Play, há um botão só com o ícone de espelhar: um toque conecta (ou abre a lista se houver mais de uma TV); verde quando conectado. "Desconectar" desliga o automático até conectar de novo.

**Não testado:** fluxo real celular + TV.

## B123 — PC/TV pedia escolher perfil e o vídeo enviado pelo celular travava [manual]

**Sintoma:** com o PC na tela de escolher perfil, o filme enviado pelo celular não carregava (sem perfil não há chave do TorBox). Mesmo com perfil, era preciso escolhê-lo no PC apesar de o celular já estar no certo.

**Correção:** o celular manda o perfil dele junto (ao conectar e ao enviar o filme). O PC/TV adota esse perfil sozinho: troca, puxa as configurações dele (chave do TorBox) e sai da tela de escolher perfil. Além disso, PC/TV que já tinha um perfil não mostra mais a tela de escolha ao abrir (exceto perfil com PIN).

**Não testado:** fluxo real celular + TV.

## B124 — Lista de fontes do controle ficava vazia sem explicar [manual]

**Sintoma:** no celular a lista ficava em "Buscando fontes…" sem sair.

**Correção:** a lista usa as fontes brutas da tela de busca se a lista filtrada (em cache) vier vazia; mostra o estado de cada addon (ok / falhou / buscando); busca de novo sozinha uma vez se nada voltar (ou após 20s) e tem o botão "Tentar de novo".

**Não testado:** fluxo real celular + TV; a causa exata do caso reportado não foi reproduzida.

## B125 — Botão de espelhar flutuava com texto e borda [manual]

**Sintoma:** o botão "Espelhar / TV · código" ficava flutuando sobre o conteúdo, com texto e contorno.

**Correção:** só o ícone, sem texto, fundo nem contorno (o estado fica na cor: verde quando conectado, e no texto ao passar o mouse). Na Home do celular ele fica dentro do cabeçalho, ao lado do sininho e do perfil. Nas outras telas fica no canto superior direito da página (no PC, ao lado do sininho) e não aparece no player.

**Não testado:** em celular e PC reais.

## B126 — Lista de fontes do celular ficava vazia mesmo com as fontes buscadas [manual]

- **Sintoma:** no celular como controle, todas as fontes apareciam como "ok" mas nenhuma opção (FenixFlix etc.) para escolher.
- **Causa:** a lista só mostrava uma fonte por idioma da qualidade escolhida; se o filtro não devolvia nada, ficava vazia.
- **Correção:** se o filtro não achar nada, mostra todas as fontes; novo botão "Todas (n)" lista cada fonte de todos os addons.

## B127 — Tela "Enviando" do celular demorava sem mostrar nada [manual]

- **Sintoma:** o celular ficava até 30 s em "Enviando para a TV" sem saber o que acontecia.
- **Correção:** mostra quantas fontes já foram consultadas e, após 8 s sem enviar, abre a lista de fontes para escolher.

## B128 — Lista de fontes do celular vazia sem explicação [manual]

- **Sintoma:** no PC o player lista ~300 fontes do mesmo episódio; o controle do celular não mostrava nenhuma.
- **Passo dado:** a tela vazia agora mostra quantas fontes chegaram, quantas estão na lista e o erro, para achar a causa. Causa ainda não confirmada.

## B129 — Aba do controle cobria os botões da barra de baixo [manual]

- **Sintoma:** no celular a aba "Breaking Bad · S1E1" ficava por cima de Home/Settings.
- **Correção:** com a barra de baixo presente, a aba vira um ícone redondo no meio dela; ao tocar, o controle se abre como uma gota que cresce do ícone (e volta ao minimizar).

## B130 — Lista de fontes do celular sem filtro por addon nem detalhes [manual]

- **Sintoma:** com 299+ fontes, a lista do controle era só um bloco de títulos, sem tamanho, qualidade nem filtro por addon.
- **Correção:** cada fonte mostra nome, descrição, qualidade, tamanho e addon (com logo); chips de qualidade e de addon filtram a lista.

## B131 — Lista de fontes do controle sem os filtros do player [manual]

- **Sintoma:** o player do PC tem "Filtros" (idioma, tamanho, imagem, som, formato, origem, TorBox, ordem); a lista do controle não.
- **Correção:** botão "Filtros" abre os mesmos grupos e a ordem; contador "X de Y" e "Limpar". Os chips por addon já existiam.

## B132 — Janela de Streams do player com textos sobrepostos em tablet/celular [manual]

- **Sintoma:** no iPad, o título, os botões Voltar/Recarregar, os nomes dos filtros e as linhas dos cards ficavam um por cima do outro.
- **Causa:** alturas e `line-height` fixos em px, feitos para o texto no tamanho previsto; no aparelho o texto saía maior.
- **Correção:** linhas sem altura fixa, cabeçalho e botões que quebram de linha, nome do filtro acima das opções e selos de tamanho que não cortam. Vale para todas as telas.

## B133 — PC ainda precisava do Modo TV ligado à mão para receber do celular [manual]

- **Sintoma:** o celular só enviava depois de abrir o PC e ativar o Modo TV.
- **Causa:** um "desligado" antigo ficava gravado para sempre no PC; se o registro falhasse ou o servidor reiniciasse, ninguém tentava de novo; com mais de uma TV/PC online o celular não escolhia nenhum.
- **Correção:** computador é receptor em toda visita (desligar à mão vale só até fechar a página); tenta de novo a cada 20 s se cair; o celular conecta ao aparelho visto mais recentemente.

## B134 — Aba do controle ainda cobria os botões da barra flutuante [manual]

- **Sintoma:** no celular a aba "Conectado em TV / Laptop" continuava larga, por cima de Home e Settings.
- **Causa:** o ícone redondo só aparecia se a barra de baixo encostasse nas bordas da tela; a barra do site é flutuante, com margens.
- **Correção:** a barra é reconhecida pela posição (parte de baixo, larga) e o ícone se centraliza na altura dos botões dela.

## B135 — Controle não se integrava à barra de baixo do celular [manual]

- **Pedido:** ao conectar, o ícone do controle deve virar parte da barra (Home | Controle | Settings), com efeito líquido, em vez de flutuar por cima.
- **Feito:** botão "Controle" inserido na própria barra: os outros abrem espaço e o ícone brota como uma gota; o controle aberto cresce a partir dele. Sai com animação ao desconectar.

## B136 — Filtros do celular sobrepostos, espelhar sobre o perfil e reconexão que não pegava [manual]

- **Filtros:** as linhas do painel de filtros encolhiam (flex) e se pisavam; agora cada linha mantém sua altura.
- **Perfil:** o botão de espelhar ficava por cima da tela de escolher perfil; some nessa tela.
- **Reconexão:** "desconectar" no celular ficava gravado para sempre e travava a conexão automática; agora vale só até fechar a página.

## B137 — Controle do celular sem pular abertura, resumo, créditos e próximo episódio [manual]

- **Pedido:** ter no controle os botões de pular, no mesmo momento em que aparecem na TV.
- **Feito:** a TV/PC informa ao celular o intervalo ativo (abertura, resumo, créditos) e se o cartão de próximo episódio está na tela; o controle mostra "Pular abertura/resumo/créditos" e "Próximo episódio" só enquanto aparecem na TV, e o toque executa a mesma ação do player.

## B138 — Títulos em inglês no controle e sem botões de episódio anterior/próximo [manual]

- **Títulos:** o controle mostrava o título e o nome do episódio como vieram do catálogo (inglês). Agora busca no TMDB (pt-BR, a língua das configurações) e mostra em português; sem TMDB, mostra o original.
- **Episódios:** botões "Ep. anterior" e "Próximo ep." no controle, sempre que existirem, não só no fim do episódio.

## B139 — Emparelhamento só funcionava apertando na TV (id da conta nunca existia) [manual]

- **Sintoma:** o PC/TV só recebia depois de apertar o botão nele; nada era automático.
- **Causa:** o espelhamento pedia o id da conta a uma função que não existe (`AuthState.getUserId`); o id vinha sempre vazio, então a ligação automática esperava para sempre e desistia, e o PC e o celular nunca se reconheciam como da mesma conta.
- **Correção:** o id vem do login real (`AuthManager.getEffectiveUserId`). Sem conta, o PC liga o Modo TV mesmo assim após ~1 min (só pela mesma rede).

## B140 — Controle sem troca de faixa de áudio; títulos da tela de fontes em inglês [manual]

- **Áudio:** botão "Áudio" no controle abre a lista de faixas do player (as do arquivo e as dubladas de outros arquivos/vozes), na mesma ordem e com "Tocando" na ativa; tocar numa troca na TV/PC.
- **Títulos:** a tela de fontes e a de "Enviando" também usam o título em português (TMDB), como o controle.

## B141 — Controle do celular sem legendas e velocidade [manual]

- **Pedido:** ter no celular as opções do player.
- **Feito:** linha de atalhos no controle com Áudio, Legendas (por idioma, incluindo "Sem legenda") e Velocidade; as listas vêm do player do PC/TV e a escolha é aplicada lá. As listas grandes só viajam enquanto o menu está aberto no celular.

## B231 — a janela mostrava só 2 fontes por qualidade; faltava a foto do addon

- **Sintoma:** poucas fontes apareciam em cada qualidade, mesmo havendo muitas.
- **Causa:** a janela usava `languageChoices`, que devolve no máximo uma fonte dublada e uma não dublada por qualidade (pensado para escolher o vídeo, não para listar).
- **Correção:** na janela, a lista é toda a qualidade (dubladas primeiro, resto na ordem de sempre). Cada cartão ganhou o círculo do addon (logo, ou a inicial sobre a cor do addon).
- **Verificar:** abrir a engrenagem: a contagem dos chips de addon bate com os cartões e há mais de 2 fontes quando existirem.
- **Teste:** `soundNav.test.mjs` (ligação); não visto com addons reais.

## B230 — janela de qualidade encolhia conforme a quantidade de fontes

- **Sintoma:** ao trocar 4K/1080p/720p a janela mudava de altura, pulando na tela.
- **Causa:** altura `fit-content`: acompanhava o conteúdo.
- **Correção:** altura fixa (a máxima: 94% da tela, até 1000px); a lista rola por dentro quando precisa.
- **Verificar:** trocar de qualidade: a moldura não muda de tamanho.
- **Teste:** só leitura de CSS; não visto numa tela real.

## B229 — janela ainda piscava ao trocar de qualidade e o anel de foco era ruim

- **Sintoma:** ao trocar a qualidade a janela inteira piscava; o anel flutuante ficava "pessimo e horrivel".
- **Causa:** o painel inteiro era reescrito (`innerHTML`) a cada troca ou resposta de addon: todos os elementos eram destruídos e recriados. O anel flutuante dependia de contas de posição sobre um palco escalado e nunca ficou confiável.
- **Correção:** `domMorph.js` atualiza o painel no lugar, tocando só no que mudou (abas, chips e cartões mantêm seus elementos). O seletor de qualidade desliza por transição. O anel flutuante foi removido: o foco é um destaque no próprio botão (`.kb-focus`), na cor do tema (`--focus-color`), com transição suave.
- **Verificar:** trocar a qualidade com as setas e deixar os addons responderem: nada pisca, a rolagem não volta ao topo.
- **Teste:** `domMorph.test.mjs`; o morph também foi conferido num navegador de verdade (elementos preservados). Não testado com a janela real e addons reais.

## B228 — contorno de foco fora do lugar e puxando da esquerda

- **Sintoma:** o contorno aparecia deslocado (acima e ao lado do botão) e, ao trocar a qualidade com a seta, vinha deslizando do início da tela.
- **Causa:** o player é desenhado num palco escalado (`browser-viewport-scale`): `getBoundingClientRect` devolve pixels da tela e o anel usa pixels do palco, então a posição saía errada. Além disso o anel era destruído e recriado a cada redesenho da janela, recomeçando do canto.
- **Correção:** a posição é dividida pela escala (`rect.width / offsetWidth` do painel) e descontada a borda; o mesmo elemento do anel é mantido ao redesenhar a janela, então só desliza.
- **Verificar:** conferido numa prévia com o palco escalado em 0,8: o anel envolve o botão. Setas esquerda/direita nas qualidades: o anel acompanha sem voltar ao início.
- **Teste:** `soundNav.test.mjs` (ligação); o deslize em si não foi visto ao vivo.

## B227 — setas pulavam os addons e o contorno era feio

- **Sintoma:** com as setas para cima/baixo a seleção pulava a linha dos addons; o contorno branco fino aparecia no lugar sem transição e não seguia o tema.
- **Causa:** a navegação escolhia o controle pelo menor desvio horizontal, e um cartão largo "ganhava" da linha de chips; o contorno era um `outline` fixo.
- **Correção:** cima/baixo percorrem as linhas uma a uma (na linha seguinte vai para o controle mais perto do ponto atual); esquerda/direita ficam na mesma linha. Um único anel (`.qs-ring`) desliza entre os controles, com a cor do tema (`--focus-color`) e um brilho suave; o outro realce de foco da janela foi desligado. Respeita "reduzir movimento".
- **Verificar:** setas para baixo a partir das qualidades passam por Addon/fonte, fontes, volume e faixas, sem pular nada; o anel acompanha com um deslize.
- **Teste:** `soundNav.test.mjs` confere a ligação; o deslize em si só foi lido no código, não visto num navegador.

## B226 — janela de qualidade piscando a cada atualização dos addons

- **Sintoma:** a janela de qualidade piscava sem parar enquanto os addons respondiam.
- **Causa:** a cada chegada de fontes o painel é redesenhado por inteiro; a animação de abertura estava ligada a `:has(.is-sound)`, então recomeçava a cada redesenho (o conteúdo some e volta), e a posição da rolagem se perdia. O deslizar do seletor também tocava a cada redesenho.
- **Correção:** a abertura só toca quando a janela realmente abre (classe `qs-opening`, 0,6 s); a rolagem é guardada e devolvida ao redesenhar; o deslizar do seletor só toca quando a qualidade muda (`data-seg-moved`).
- **Verificar:** abrir a engrenagem e deixar os addons responderem: sem piscar, sem a lista voltar ao topo.
- **Teste:** `soundNav.test.mjs`. Não testado ao vivo com addons de verdade.

## B225 — trocar de qualidade só desenhava um contorno e o Enter fechava a janela

- **Sintoma:** com as setas, 4K/1080p/720p só ganhavam um contorno; a lista de fontes não mudava. Com Enter a janela fechava e era preciso abrir de novo.
- **Causa:** a seta só movia o anel de foco; o Enter chamava `choosePicture`, que troca o vídeo que está tocando e fecha a janela.
- **Correção:** esquerda/direita entre as qualidades já mostram aquela qualidade (`setSourceFilter` + redesenho). Escolher uma qualidade (Enter ou clique) só navega: o Enter leva o foco para a primeira fonte; apenas um cartão de fonte toca o vídeo.
- **Verificar:** abrir a engrenagem, usar seta direita nas qualidades: a lista de fontes e os addons mudam; Enter vai para a primeira fonte; Enter na fonte toca.
- **Teste:** `soundNav.test.mjs`. Navegação em si conferida só por leitura de código, não por teclado real.

## B224 — addons só com 2+, janela parada e Play da série que não abria

- **Sintoma:** a linha de addons sumia quando a qualidade tinha só um addon (ex.: 1080p); a janela de qualidade não tinha movimento; na página da série (Dexter) o botão Retomar/Reproduzir não abria mesmo com vários cliques, só saindo e entrando de novo.
- **Causa:** `addonChipsMarkup` escondia a linha com menos de 2 addons. Sobre o Play: não reproduzido aqui; a chamada que para o trailer antes de navegar não tinha proteção, então um erro ali interrompia a navegação em silêncio, e nada era registrado.
- **Correção:** a linha de addons aparece com 1 ou mais e é recalculada a cada qualidade (o addon escolhido volta para "Todos" se não existir na nova qualidade). Movimento: abertura da janela, pílula branca deslizando no seletor, fontes entrando em cascata só quando a qualidade/addon muda, toque com pequena resposta; respeita "reduzir movimento". Play: `stopTrailerPlaybackForNavigation` e `playDefaultFromHero` agora capturam erros e gravam no registro de problemas ("O trailer atrapalhou o Play", "O Play da página não abriu", "O Play não achou o episódio").
- **Verificar:** trocar 4K/1080p/720p e ver os addons mudarem; no Dexter, tocar em Retomar várias vezes. Se não abrir, o motivo aparece no sino, no registro de problemas.
- **Teste:** prévia local da janela; testes do player passam. O bug do Play **não foi reproduzido nem confirmado como corrigido**.

## B223 — janela de qualidade igual ao desenho aprovado

- **Sintoma:** a janela não tinha filtro por addon e os cartões, botões e rótulos não seguiam o desenho aprovado (segunda imagem).
- **Causa:** a janela só filtrava por qualidade; o visual foi montado em camadas (B218–B222) com regras que brigavam entre si.
- **Correção:** linha "Addon / fonte" (Todos e cada addon com contagem; ✓ no escolhido, bolinha colorida nos outros) que filtra a lista (`soundAddon`, `getResolutionSources`/`getFilteredSources`); cartão com qualidade, dublagem, etiqueta do addon, tamanho/origem, chips de áudio e detalhes; qualidade e volume em segmentos; títulos de seção em maiúsculas pequenas; um só scroll; tudo escalado por `--qs` (1,5 no celular). As setas também andam pelos chips de addon.
- **Verificar:** abrir a engrenagem de um filme/episódio com vários addons: tocar num addon filtra as fontes; setas e Enter funcionam.
- **Teste:** conferido numa prévia local do mesmo HTML/CSS (computador e celular); `soundNav` e demais testes do player passam. Não conferido no iPad nem com o controle de TV. A bolinha de cada addon é uma cor gerada pelo nome, não o logo do addon.

## B222 — barras feias e janela de qualidade sem setas

- **Sintoma:** barras de rolagem grossas e cinzas na janela de qualidade; o visual não seguia o vidro do player; as setas do teclado/controle só andavam pelas faixas de áudio.
- **Causa:** a janela usava fundo mais opaco e a barra padrão do navegador; a navegação por teclado (`handleSoundRowsKey`) só conhecia as linhas de áudio.
- **Correção:** vidro igual ao da barra do player (`rgba(24,24,28,.62)`, blur 30px), cartões e botões em vidro, barras finas de 8px translúcidas. Nova navegação `handleSoundNavKey`: as setas andam por todos os controles da janela pela posição na tela (topo, qualidades, fontes, volume, chave, faixas); OK ativa; o foco aparece com um anel branco (`.kb-focus`) que se mantém quando a janela se redesenha.
- **Verificar:** abrir a engrenagem e usar só as setas e Enter/OK.
- **Teste:** `soundNav.test.mjs` (confere a ligação); a navegação em si precisa de teste manual no teclado e no controle de TV.

## B221 — janela de qualidade quebrada no computador

- **Sintoma:** no PC os botões 4K/1080p/720p sumiam (só uma ponta aparecia) e o texto das fontes ficava minúsculo.
- **Causa:** as regras de TV (`components-37.css`) davam 88px de altura, 40px de margem lateral e 32px de espaço entre os botões; em linha única eles estouravam a janela. O texto dos cartões usava o tamanho do painel lateral.
- **Correção:** só para a janela nova (`:has(.is-sound)`): botões de 54px, margem 12px, espaço 12px, borda fina; textos dos cartões a 16px e título a 22px.
- **Verificar:** prévia local do mesmo HTML e CSS no navegador: botões em fila, janela centralizada, cartões legíveis. Ainda não conferido no site publicado nem no iPad.
- **Teste:** visual.

## B220 — janela de qualidade cobria a lateral inteira

- **Sintoma:** depois do B218 a janela da engrenagem ficava colada à direita, ocupando toda a altura.
- **Causa:** o painel manteve a posição de coluna lateral e, com as fontes dentro, o conteúdo chegava ao `max-height`.
- **Correção:** com `.is-sound` o painel é centralizado (`inset:0; margin:auto; height:fit-content`), largura até 920px, linha separando o cabeçalho, volume em 3 colunas, faixas como botões em fila e as fontes rolam num bloco de até 36vh (`.player-sound-sources`).
- **Verificar:** abrir a engrenagem: janela no centro, do tamanho do conteúdo, igual à referência.
- **Teste:** só visual; não conferido em iPad de verdade.

## B219 — "Procurando..." longo e Play lento nos filmes

- **Sintoma:** na página do filme o aviso "Procurando..." ficava até o último addon responder; o Play demorava.
- **Causa:** `smartPlayDetail.search` só mostrava resultado no fim de `getStreamsFromAllAddons` (cada addon pode levar até 60 s). Na tela de fontes, o Play automático ainda esperava 3 s (`streamAutoPlayTimeoutSeconds`) por uma fonte melhor.
- **Correção:** `onChunk` atualiza qualidades e fontes a cada addon, com aviso "Procurando mais fontes… N já encontradas" e mini spinner (altura fixa, sem pulo de layout). No site, a espera do Play automático passa de 3 s para no máximo 1 s (TV e "sem limite" não mudam).
- **Verificar:** abrir um filme: as qualidades se preenchem aos poucos; tocar Reproduzir começa em cerca de 1 s depois de haver fonte.
- **Teste:** `smartPlayDetail.test.mjs` segue passando; ganho de tempo real não medido no site.

## B218 — fontes jogadas em outra aba; filme demorava a começar

- **Sintoma:** as fontes ficavam numa aba separada ("Escolher stream"), longe da qualidade e do áudio. Filmes demoravam para abrir.
- **Causa:** o painel do site só listava qualidades e faixas de áudio. Na escolha automática, quando a qualidade preferida ainda não tinha chegado, o Play esperava 4 s fixos.
- **Correção:** com a engrenagem do site, as qualidades ficam numa linha, abaixo vêm as fontes da qualidade escolhida (cartão com origem, áudio, tamanho e chips de áudio; um toque abre) e depois o Áudio. A espera da qualidade preferida caiu de 4 s para 1,5 s (`CHOSEN_QUALITY_WAIT_MS`).
- **Verificar:** abrir a engrenagem num filme: 4K/1080p/720p em fila, cartões de fonte, depois Áudio. Medir o tempo do Play.
- **Teste:** `friendlySourceCard.test.mjs` e `playerAudioMenu.test.mjs` seguem passando. Layout não conferido em iPad de verdade. O teste `streamFilterAndScrollRaf` já falhava antes.

## B217 — iPad só mostrava as novidades depois de fechar e abrir o app

- **Sintoma:** as mudanças publicadas (chave da dublagem, correção das travadas) não apareciam no iPad; só depois de fechar o app por completo e abrir de novo. Nas séries, a chave não aparecia na engrenagem e não havia explicação.
- **Causa:** o site fica como app na tela inicial (`apple-mobile-web-app-capable`) e continua rodando o código com que abriu; o servidor já revalida o arquivo (`no-cache` + ETag), mas nada pedia a página de novo. A chave só era montada para filmes.
- **Correção:** cada build grava `dist/build-id.json` e leva o mesmo id dentro do bundle (`__NUVIO_BUILD_ID__`). `js/bootstrap/webAutoUpdate.js` pergunta ao servidor ao voltar para o app e a cada 5 min; se há build mais novo, recarrega a página, uma vez por build e nunca com o player aberto (tenta de novo a cada 30 s). Nas séries a engrenagem mostra "Dublagem automática: só em filmes".
- **Verificar:** publicar um build novo com o iPad aberto na home: ao voltar para o app, ele recarrega sozinho. A primeira atualização depois deste envio ainda precisa de um fechar/abrir, porque o código antigo não sabe se atualizar.
- **Teste:** `webAutoUpdate.test.mjs` e a checagem B217 do `check-regressions.mjs`.

## B216 — Série travando: tela de loading do episódio e engrenagem abrindo sozinha

- **Sintoma:** assistindo uma série (From), o episódio mostrava de novo a tela de loading, o vídeo travava e a engrenagem abria sozinha, várias vezes.
- **Causa:** no site, uma travada (rebuffer) de mais de 9 s era tratada como fonte morta: o player recarregava o episódio (`recoverValidatedPlaybackOnStall` → `playStreamByUrl`, daí o loading) e, esgotadas as tentativas, pausava e abria o painel "Qualidade e idioma" com "Choose another source manually" (`openSourcesPanel` em `schedulePlaybackStallGuard`). Com conexão lenta ou fonte pesada, isso se repetia e piorava a travada.
- **Correção:** no site (`Environment.isBrowser()`), `getPlaybackStallTimeoutMs` espera 45 s numa travada no meio do filme antes de recuperar. TVs (Tizen/webOS) ficam como estavam.
- **Verificar:** assistir uma série numa conexão fraca: a travada passa sem recarregar nem abrir a engrenagem; o registro de problemas (sino) mostra "Reprodução travou" com conexão e bitrate quando passa de 45 s.
- **Teste:** `playerPlaybackBugs.test.mjs` (B216). Se continuar, a causa é a fonte pesada demais para a conexão: o registro de problemas diz qual.

## B215 — Dublagem automática não fazia nada no iPhone e no iPad

- **Sintoma:** depois do B213/B214, nada mudou em celulares e tablets: a chave e o servidor novo não tinham efeito.
- **Causa:** a dublagem de filmes só abria onde a página consegue ouvir o som (`canSyncMovieDub`: `captureStream` e motor de áudio). No Safari do iPhone/iPad isso não existe, então `startMovieDub` e o botão "Dublar em português" desistiam logo, e o caminho com servidor de sincronia (B204) só rodava no modo antigo, que está pausado. Nas TVs (Tizen/webOS) o código não roda: não é navegador.
- **Correção:** `toggleDubAudio` ganhou o modo `serverMovieMode`: sem motor de áudio, o filme abre a dublagem pelas mesmas fontes de filmes e o atraso vem do servidor (EternalDub, B213). `startMovieDub` e o botão deixaram de exigir `canSyncMovieDub`.
- **Verificar:** no iPhone/iPad, ligar a chave na engrenagem de um filme com imagem sem faixa em português: a dublagem entra e acerta o atraso sozinha; sem resposta do servidor, fica o ajuste manual.
- **Teste:** `autoDubSwitch.test.mjs` (B215). Não testado em iPhone de verdade.

## B214 — Dublagem automática ligava sozinha

- **Sintoma:** em filmes, a voz em português entrava sem a pessoa pedir, e a escolha da faixa de áudio ficava em segundo plano.
- **Causa:** `startMovieDub` rodava sempre que o filme começava a tocar, sem nenhuma opção para desligar.
- **Correção:** chave "Dublagem automática" no topo da engrenagem (`autoDubSwitch.js`), desligada por padrão e guardada no navegador (`nuvioAutoDubMovies`). Desligada, `startMovieDub` só roda pelo botão manual "Dublar em português" e toda faixa de áudio do arquivo segue escolhível no menu. Ligada, a dublagem entra sozinha em filmes, e uma faixa escolhida à mão continua valendo.
- **Verificar:** abrir um filme, engrenagem: a chave aparece "Desligada" e nada é dublado sozinho; ligar e ver a dublagem entrar; trocar de faixa pelo menu.
- **Teste:** `autoDubSwitch.test.mjs` (B214).

## B213 — Sincronia automática da dublagem trocada pelo EternalDub

- **Sintoma:** a sincronia própria (comparar subidas de volume em dois pontos) falhava em muitos filmes e a dublagem ficava fora do tempo; o problema voltava a cada ajuste.
- **Causa:** o método era simples demais: não olhava a forma do som por faixa de frequência, não confirmava com vários pontos do filme e só conhecia poucas velocidades.
- **Correção:** o Space `Relssi/VipsClub` agora mede com o `detectar_atraso.py` do **EternalDub** (MIT, copiado sem alterações em `services/vipsclub/eternaldub_detect.py`): 1 minuto do filme contra a dublagem, atraso e velocidade (PAL 25 fps, 24 fps...), e 4 pontos de confirmação. A resposta `/gradio_api/remux/sync` continua `{ok, offset, ratio}`, então o site não mudou. `dubsync.py` converte `atraso` (filme = r·dub + atraso) para `offset` (dub = ratio·filme + offset).
- **Verificar:** com dois áudios sintéticos de 40 min, dublagem 2,5s atrasada → `offset` 2,501 (confiança ALTA); dublagem mais rápida (PAL) → `ratio` 0,959. No site: abrir um filme dublado e conferir que a voz entra no tempo sem ajuste manual.
- **Teste:** `check-regressions.mjs` confere que `services/vipsclub/dubsync.py` usa o EternalDub e que a licença está junto.

## B212 — A dublagem ainda carregava depois do Play, com a barra aparecendo

- **Sintoma:** depois de tocar em Assistir, de 25s a 45s de espera dentro do player, com "Dublado β carregando 35%", botão Desligar e controles por cima da capa.
- **Causa:** a página do filme preparava uma fonte, mas o Play escolhia de novo (outra imagem ou outra dublagem). No iPhone nada era carregado antes, então uma dublagem morta só era descoberta depois do Play (30s por tentativa).
- **Correção:** a preparação testa as dublagens uma a uma (também no iPhone) e só libera o Play com uma que abriu; `playTicket.js` faz o Play abrir a mesma imagem e a mesma dublagem, e o player adota o elemento já carregado. Enquanto a capa está na tela (`html.nv-art-wait`), painel da dublagem, controles e avisos ficam escondidos.
- **Teste:** `dubWarmup.test.mjs` (B212).

## B211 — dublagem abria muda, filme aparecia antes do português, tela preta com spinner

- **Sintoma:** no iPhone o filme abria no original, a dublagem carregava depois e às vezes ficava muda; esperas apareciam como spinner no preto.
- **Causa do mudo:** o player põe o `<video>` no mudo enquanto abre (`setStartupPresentationAudioMuted`). A dublagem lia `main.muted` nessa hora como escolha da pessoa e nascia muda.
- **Correção:** `systemMuted` separa o mudo do player do mudo da pessoa; no Safari, arquivo com `audioTracks` vazio conta como sem som; `dubStartCover.js` mantém a capa até a voz estar tocando (teto de 45 s); no navegador, espera longa mostra a capa em vez do spinner. `zz-motion-fx-playopen.css` escondia capa e logo da tela de carregamento e punha um spinner no preto: regra removida.
- **Teste:** `dubStartCover.test.mjs`.

## B210 — achados provocando erros no site

- **Sintoma 1:** `Cannot read properties of null (reading title)` toda vez que a página do filme tentava adiantar a dublagem (apareceu no registro do B209).
- **Causa 1:** `findDubSources(null, ...)` chamava `releaseFamily(null)`.
- **Sintoma 2:** com o servidor de sincronia sem responder, o Play ficava travado 1 minuto mesmo com a dublagem carregada aos 12 s.
- **Correção 2:** com a voz carregada, `prepareTitle` espera o servidor por no máximo 20 s.
- **Teste:** `dubWarmup.test.mjs` (B210).

## B209 — não havia como saber o que deu errado no aparelho da pessoa

- **Pedido:** registrar os erros do app sempre que acontecerem.
- **Correção:** `core/diagnostics/problemLog.js` guarda até 300 problemas no aparelho (sem links nem chaves); aparecem no sininho, em "Problemas registrados", com Copiar e Limpar.
- **Teste:** `problemLog.test.mjs`.

## B208 — apertar o Play antes de ficar pronto não fazia nada

- **Pedido:** o toque no Play travado deve ficar guardado e abrir o filme quando a preparação terminar.
- **Correção:** `holdPlay` em `smartPlayDetail.js` guarda o toque e o executa ao liberar, só se a página do filme continua aberta.
- **Teste:** `smartPlayQueued.test.mjs`.

## B207 — a dublagem só começava a carregar depois do Play

- **Sintoma:** 40–60 s de áudio original até o português entrar.
- **Causa:** tudo em fila: achar a fonte, abrir a dublagem, carregar 10 s, e só então pedir o atraso ao servidor. O episódio seguinte só era procurado nos últimos 10 min e sem dublagem.
- **Correção:** a página do filme prepara atraso + dublagem carregada (`dubPrepared.js`, `prepareTitle`) e o Play espera isso por no máximo 60 s, com tempo estimado; o pedido ao servidor corre junto com o carregamento; o próximo episódio é preparado aos 25 s do atual.
- **Teste:** `dubWarmup.test.mjs` (B207), `nextEpisodePreload.test.mjs` (B207).

## B206 — filme mudo depois de uma dublagem automática

- **Sintoma:** o filme toca e não sai som nenhum, sem erro; volta ao recarregar a página.
- **Causa:** a sincronia ligava o `#videoPlayer` ao Web Audio com `createMediaElementSource`, e um elemento ligado fica ligado para sempre. O próximo vídeo nele vindo de link direto sem CORS sai em silêncio (medido: áudio decodificado, saída 0).
- **Correção:** a sincronia ouve uma cópia (`captureStream`) e quem é ouvido se decide com `muted`. Dublagem sem nenhum áudio decodificado devolve o som original.
- **Teste:** `dubAudioRegressions.test.mjs` (o mock falha se `createMediaElementSource` for chamado), `dubAudioSync.test.mjs`.

## B205 — 4K abria em inglês; dublagem só começava a sincronizar depois do play

- **Sintoma:** escolher 4K (na página ou na engrenagem) deixava o áudio original; a sincronia só começava com o filme já rodando.
- **Causa:** `orderSmart` punha qualquer dublado antes do 4K e `planPicture` nunca emprestava voz sozinho (B89, de quando a sincronia levava minutos); `startSmartDub` não rodava no iPhone; no computador o servidor do B204 não era usado.
- **Correção:** 4K escolhido toca o 4K pronto; sem faixa em português a melhor voz entra sozinha (faixa PT do arquivo tem prioridade, "Desligar" é respeitado); o servidor responde também no computador; `dubWarmup.js` calcula o atraso com a pessoa parada no card ou na página do filme.
- **Teste:** `dubWarmup.test.mjs`, `smartPlay.test.mjs`, `playerAudioMenu.test.mjs` (B205).

## B204 — Dublagem no iPhone só sincronizava na mão

- **Sintoma:** no iPhone o atraso da dublagem tinha que ser acertado no −0,5s / +0,5s.
- **Causa:** o Safari não deixa a página ouvir o áudio do vídeo, então a comparação dos dois áudios não roda.
- **Correção:** sem o motor de áudio, `DubAudioSync.findOffsetOnServer` pede o atraso ao Space `Relssi/VipsClub` (`/gradio_api/remux/sync`, `dubsync.py` no repositório do Space), que ouve dois trechos dos dois arquivos e só responde se concordarem. Sem resposta, fica o ajuste manual.
- **Teste:** `dubDirectSource.test.mjs` (B204).

## B203 — Dublagem carregava e ficava tudo mudo (iPhone)

- **Sintoma:** a dublagem emprestada carregava e não saía som nenhum, nem dela nem do filme.
- **Causa:** sem o motor de áudio, o player mutava o filme antes de a dublagem começar. O Safari pode recusar o `play()` com som (`NotAllowedError`); o filme continuava mutado e a dublagem parada. O único jeito de liberar era um `pointerdown`/`click`, e no toque do iPhone isso nem sempre vale.
- **Correção:** `DubAudioSync.playDub` só deixa o filme mudo quando a dublagem está tocando; recusada, o som original volta e o painel mostra o botão "Ouvir em português". `touchend` também libera.
- **Teste:** `dubDirectSource.test.mjs` (B203).

## B202 — Dublagem emprestada nunca ligava com fonte FenixFlix/FrostStream (17/12/2026) [auto]

- **Sintoma:** "Não deu para carregar a dublagem", ou o carregamento sumia sem dublar; depois as opções de dublagem desapareciam do menu. Caso de teste: Durante a Tormenta.
- **Causas:**
  1. O MP4 dublado do addon era carregado sem `crossOrigin`, então o motor de sincronia não podia ler o som e desistia (`cannot-sync`), em todas as fontes diretas.
  2. No iPhone, da segunda tentativa em diante era criado um `<video>` novo, que o Safari não deixa tocar com som (só o que recebeu o toque).
  3. Uma fonte que falhava sumia do menu até fechar o player, inclusive quando o culpado era o vídeo (outro filme).
  4. O único "4K" desse filme era outro filme (1h35 contra 2h09) e o aviso não dizia isso.
  5. Os vários servidores do FenixFlix têm o mesmo nome e viravam uma fonte só: com o primeiro fora do ar, os outros nunca eram tentados.
- **Correção:** `withMirrors` tenta os outros servidores da mesma fonte; `dubAudioSync.js` pede o arquivo com `crossOrigin="anonymous"` e, se o servidor recusar, recarrega sem; `playerDubAudio.js`/`playerAudioMenu.js` reusam o elemento do toque sem motor de áudio, mantêm as opções que falharam e mostram as duas durações; trocar de fonte esquece as recusas por duração.
- **Teste:** `js/ui/screens/player/dubDirectSource.test.mjs`, `playerAudioMenu.test.mjs` (B88).

## B201 — Caça a bugs: dublagem, troca de áudio, play automático e travamentos (16/12/2026)

Achados por agentes de estresse (testes com rede e vídeo simulados; nada testado em TV ou iPhone de verdade).

- **Dublagem:** filme voltava pro 0:00 se o áudio emprestado acabava antes; cancelar durante o carregamento deixava o filme mudo; áudio doador caindo deixava o filme sem som; dublava por cima de faixa PT; próxima doadora não era tentada; atraso manual vazava entre episódios; dublagem tirava o mudo sozinha.
- **Troca de áudio:** escolha desfeita no pause/seek; escolha velha vencia durante o buffer; trocas rápidas marcavam uma faixa e tocavam outra; controle da TV não alcançava as faixas; atalho T não desligava a dublagem; escolha de série vazava entre perfis.
- **Play automático:** abria 4K em inglês com 1080p dublado pronto; dublada sem resolução no nome ia pro fim; fonte que o TorBox não tem cancelava a espera pela PT-BR; fonte que falhou num episódio sumia do seguinte; chips de qualidade inalcançáveis no controle.
- **Travamentos:** logo cobria o filme após queda de rede; fonte lenta do filme A abria dentro do filme B; trocar de fonte pausado dava play sozinho; retomar em fonte sem seek carregava pra sempre; autoplay bloqueado no iPhone ficava no logo; spinner não aparecia na TV; prévia de frames abria no passar do mouse; toque duplo desfazia o Pausar no iPad.
- **Testes:** `dubAudioRegressions.test.mjs`, `playerPlaybackBugs.test.mjs`, `smartPlayDpad.test.mjs` e testes ajustados.

## B200 — Áudio dublado baixando MUITO devagar (16/12/2026)

- **Sintoma:** depois do B199 o download saía do 0%, mas ficava em 1% por muito tempo.
- **Causa:** o plano B do B199 só entrava com o download parado (5 min se já tinha 1%); um torrent mal compartilhado andando devagar nunca era trocado.
- **Correção:** após 30 s, se falta mais de 3 min (ou está abaixo de 15% sem previsão), outra versão dublada corre junto (até 3 ao mesmo tempo, 4 no total). Primeiro as que o TorBox já tem, depois arquivo pequeno com muita gente compartilhando. A primeira que termina é usada.
- **Testes:** `js/ui/screens/player/dubDownloadSimulation.test.mjs` roda o acompanhamento real do player contra um TorBox simulado (0%, 1%, lento, fila, erro, tudo morto). Não testado contra o TorBox real.

## B199 — Áudio dublado travado em 0% (16/12/2026)

- **Sintoma:** filme em 4K com dublagem só "pra emprestar"; o download da versão dublada no TorBox ficava em 0% para sempre.
- **Causas:** (1) torrent sem ninguém compartilhando ficava em 0% sem plano B; (2) o magnet ia com poucos ou nenhum tracker; (3) um download na fila repetia `createtorrent` a cada 1,5 s e gastava o limite por hora do TorBox; (4) abrir a página de um filme iniciava 2 downloads sozinho e enchia a fila.
- **Correção:** `torboxDubDownload.js` soma trackers públicos, pergunta por download na fila no máximo 1x/min e, após 1 min em 0% (5 min parado no meio), `rescueDubDownload` pede a próxima versão dublada mais compartilhada (máx. 4 por filme). `smartPlayDetail.js` não inicia mais downloads ao abrir a página.
- **Testes:** `js/core/debrid/torboxDubDownload.test.mjs`. Não testado contra o TorBox real.

## B198 — Toque duplo pra pular e frames na barra do player [manual]

- **Pedido:** 2 toques na lateral pulam 10 s e acumulam (só celular e tablet); ver o frame do vídeo ao avançar na barra (PC, tablet, celular e TV).
- **Código:** `doubleTapSeek.js`, `seekFramePreview.js`, `player-seek-extras.css`, ligados em `playerScreen.js`. O toque duplo desliga no botão `±10` em Mais opções.
- **Verificar:** `playerSeekExtras.test.mjs`. No Chrome com um MP4 local: frame no hover e segurando a seta; com UA de iPhone, +10/+20/-10; no PC o toque duplo não age.
- **Limites:** sem frame em DASH e em arquivo que um segundo `<video>` não abre (mostra só o tempo). Não testado em iPhone real nem TV.

## B197 — Caça aos bugs no player: 5 agentes tentando quebrar [manual]

Achados e corrigidos (cada área tem teste de regressão). Nada testado em TV nem iPhone.

**Reprodução** (`playerCicloReproducao.test.mjs`)

- Fallback automático antigo trocava a fonte escolhida na mão; a renovação de link expirado também.
- Queda de rede no meio do filme congelava e o Play não fazia nada; agora avisa e o Play recarrega no mesmo ponto (hls.js não coberto).
- A mesma queda escondia a fonte boa por 3 dias.
- Travada de 9 s abria Fontes sem pausar o vídeo.
- Duas trocas de fonte em menos de 900 ms misturavam as duas.
- Segundo erro de mídia recuperável no hls.js era fatal.

**Controles e séries** (`playerControlesNavegacao.test.mjs`)

- S/T/C abriam menu por cima do painel de Episódios.
- "Você ainda está aí?": clique fora dava play e o player fechava 60 s depois.
- Watch party: barra, capítulos e controle pelo celular ignoravam a trava do anfitrião.
- Segurar a seta e mexer o mouse congelava a barra.
- "Episódio anterior" recusado no celular deixava o autoplay andando pra trás.
- Sair do player mantinha tela cheia e rotação travada.
- Voltar depois de passar de episódio caía nas fontes do E1.
- Trocar de episódio começava em 0:00 e apagava o progresso salvo.
- A contagem do próximo episódio corria com o vídeo pausado; Enter não adiantava.
- Passar pelo card dos créditos não marcava o episódio; arrastar além de 90% sem querer parava de salvar o progresso.

**Legendas** (`subtitleBugHunt.test.mjs`)

- Acentos errados em latin-1 (`pob`, `charset=utf-8` mentindo, um byte inválido em UTF-8).
- Atraso salvo zerava ao reabrir; pt-BR perdia pra pt-PT.
- SRT servido como VTT não aparecia; SRT com espaço na linha separadora virava uma fala só.
- Legenda da fonte anterior montava por cima da nova; `id` repetido entre addons.
- Auto-sync falhava com fala duplicada.

**Play automático (B196)**

- Abrir a página do filme criava até 6 torrents no TorBox; agora a sonda é só depois do Play, no máximo 2.
- Dublagem ligava com "Original" escolhido e voltava depois de desligada.
- Anime em hindi/ITA na frente da dublada; uma 480p derrubava a qualidade automática.
- Qualidade escolhida vazava pra séries e outros perfis, e era ignorada com link lembrado.

**Pendente:** mudo do controle pelo celular não silencia a dublagem (área de áudio); legenda sem idioma informado ainda pode sair com acento errado; colisão de `id` entre legenda do próprio stream e addon; `audioIntent` não zera entre títulos.

- **Voltar atrás:** tag `checkpoint-antes-caca-bugs`.

## B196 — Play automático, em teste (desligado por padrão) [manual]

- **Pedido:** escolher só a qualidade e apertar Assistir; o app decide fonte e dublagem.
- **Liga/desliga por aparelho:** abrir o site com `?teste=1` liga, `?teste=0` desliga. Desligado, o comportamento é o anterior.
- **O que faz ligado:** qualidades embaixo do Play (filmes); procura as fontes e confere o áudio PT no TorBox já na página do filme; ordena por qualidade escolhida e depois por português; sem português, aciona a dublagem automática que já existe; fonte que falha só some naquele filme/episódio e só depois de falhar duas vezes (antes sumia por 3 dias em qualquer título com a mesma chave).
- **Código:** `js/core/streams/smartPlay.js`, `smartPlayDetail.js`, `smartPlayDub.js`, `brokenStreamStore.js`.
- **Voltar atrás:** `?teste=0` desfaz só isso, sem mexer no resto. Ponto no git: `checkpoint-antes-play-automatico`.
- **Verificar:** `smartPlay.test.mjs`. No Chrome com um addon de teste: 4K escolhido abriu a fonte 4K, 720p abriu a 720p dublada, desligado abriu a de antes. Não testado com TorBox, iPhone nem TV.

## B187 — Spinner preso ao pular e pausar em seguida [manual]

- **Causa:** no navegador o fim do carregamento do salto depende de `timeupdate`, que não vem com o filme pausado.
- **Correção:** `onPause` e `finalizePendingPlaybackRestore` chamam `completeSeekLoadingIfReady`.
- **Verificar:** pular 10s, pausar na hora: o spinner some quando a imagem chega.

## B188 — Spinner continuava na tela ao pausar durante o buffering [manual]

- **Causa:** `bufferingActive` só era limpo por progresso da reprodução.
- **Correção:** `onPause` e `onPlayable` limpam o estado se o vídeo está pausado e com imagem.

## B189 — "Ver créditos" depois do fim deixava o player congelado [manual]

- **Causa:** `dismissNextEpisodeCard` não tratava o vídeo já terminado.
- **Correção:** se o vídeo acabou, marca pausado e mostra os controles.

## B190 — Trailer do fim recomeçava ao mover o foco entre os botões [manual]

- **Causa:** o botão em foco fazia parte da assinatura de render; cada mudança recriava o HTML e o iframe.
- **Correção:** o foco só troca a classe `focused`.

## B191 — Próximo episódio podia ser um Especial [manual]

- **Causa:** o episódio seguinte era calculado pelo índice bruto da lista, que inclui a temporada 0.
- **Correção:** usa `getNextEpisodeInSequence`. Teste em `playerBrowserFixes.test.mjs`.

## B192 — Info do stream ficava por cima da tela de erro [manual]

- **Correção:** `showStartupError` fecha a info antes de mostrar o erro.

## B193 — Controle remoto do celular dessincronizava o player [manual]

- **Causa:** play, pausa e saltos mexiam direto no `<video>`.
- **Correção:** `executeTvCommand` usa `togglePause` e `seekPlaybackSeconds` da tela do player.

## B194 — "Sync Line" não achava falas em legenda ASS/SSA [manual]

- **Correção:** converte com `convertAssBodyToVtt` antes de ler as falas.

## B195 — SRT com milissegundos curtos não aparecia, e horários dentro da fala eram reescritos [manual]

- **Causa:** a conversão só aceitava 3 dígitos e rodava no arquivo inteiro.
- **Correção:** normaliza só as linhas com `-->`, aceitando 1 a 3 dígitos. Teste em `playerBrowserFixes.test.mjs`.

## B176 a B186 — Bugs do player achados pelos agentes do Antigravity [manual]

Os agentes do Antigravity acharam e o Claude conferiu e corrigiu:

- **B176** Espaço, F e M não faziam nada no PC (`internals.Platform` não existe); Ctrl/Cmd+C, S, P abriam menus do player. `playerScreenMethods-71`.
- **B177** Botões e barra invisíveis recebiam clique (voltava ou pulava o filme sem querer). `components-31.css`, `mobile.css`.
- **B178** No celular, tocar para ver os controles fazia eles piscarem e sumirem (mousemove falso antes do click). `playerScreenMethods-69`.
- **B179** Celular ficava preso deitado ao sair da tela cheia pelo Voltar/Esc. `browserFullscreen.js`.
- **B180** O aviso "Você ainda está aí?" sumia na hora e o player fechava sozinho 60 s depois. `playerVideoLifecycleHandlers.js`.
- **B181** O tutorial do player ficava por cima do app ao sair sem fechar. `playerCoachTour.js`, `playerScreenMethods-73`.
- **B182** Transmitir: "Parar" só escondia os controles e o filme seguia na TV. `castManager.js`.
- **B183** Clicar em duas fontes seguidas: a lenta atropelava a última escolhida. `playerScreenMethods-35`.
- **B184** Sair enquanto o próximo episódio procurava fontes puxava a pessoa de volta pro player. `playerScreenMethods-67`.
- **B185** Legenda ASS: 59,9999 s virava 00:00:59.000 (1 s atrasada). `assSubtitleHelpers-01`.
- **B186** Menores: slider de volume sumia no meio do arraste; "Desligar legendas" não desligava em HLS/DASH; Enter na sinopse do fim do filme voltava pro topo; transmitir outro filme com o player aberto fazia o Voltar reabrir o anterior; timer vazando ao sair arrastando a barra.
- **Verificado:** testes automáticos comparados antes e depois (nenhuma falha nova) e, no Chrome, os cliques dos controles escondidos. Não testado com filme real nem em iPhone/TV.
- **Ainda abertos:** ver `docs/BUGS-PENDENTES.md`.

## B175 — Rolagem e carrosséis travando (feito pelo Gemini/Antigravity, commit 4501b751)

- Carrossel no toque passou a usar a rolagem nativa; listeners de roda/toque viraram passivos; menos trabalho por quadro.

## B174 — Botão Início não subia a página [manual]

- **Problema:** com a Home rolada, tocar em Início não voltava ao topo com animação.
- **Feito:** `sidebarNavigationHelpers-03`: já no Início e rolado, o botão faz `scrollTo` suave até o topo.
- **Verificado:** no Chrome, de 1500 px até 0 em cerca de 1 s.

## B173 — Desfoque da pílula estava embaixo dela, devia ser no topo [manual]

- **Problema:** a faixa desfocada ficava logo abaixo da pílula; o pedido era no topo da página.
- **Feito:** `css/zz-motion-fx-scroll.css`: a faixa desfocada agora começa em 0 (atrás da barra de status) e some para baixo até a pílula; nada embaixo.
- **Verificado:** no Chrome só os valores calculados (faixa em 0 px, pílula sem desfoque); o recuo do iPhone não aparece no PC. No iPhone ainda não.

## B172 — Pílula: logo menor e centralizada, desfoque só por baixo [manual]

- **Feito:** `css/round.css`: logo 44 → 38 px, sem margens negativas. `css/zz-motion-fx-scroll.css`: pílula sem desfoque (cor quase opaca) e sombra só para baixo; faixa desfocada separada (`::after`) que começa onde a pílula termina e some para baixo.
- **Verificado:** no Chrome em moldura de celular, logo, ícones e avatar têm o mesmo centro (30 px) e a pílula também. No iPhone ainda não.

## B171 — Logo sobreposta ao título na tela de perfis [manual]

- **Problema:** no celular, o "CLUB" da logo ficava por cima de "Quem está assistindo?".
- **Feito:** `css/round.css`: o conteúdo da tela de perfis começa abaixo da logo (topo + altura dela + 14 px, com o recuo da tela do iPhone).
- **Verificado:** no Chrome em moldura de celular, logo termina em 83 px e o título começa em 97 px. No iPhone ainda não (recuo maior).

## B170 — Cartão de detalhes não abria em janela estreita [manual]

- **Problema:** o cartão só valia no layout de PC; com a janela do navegador estreita o site usa o layout de celular e o cartão nunca abria.
- **Feito:** `homeHoverCard.js` e `home-hover-card.css`: vale em qualquer tamanho de janela quando há mouse (`hover: hover` e `pointer: fine`); celular de toque e TV seguem sem ele. Passou a valer também em "Continuar assistindo". O cartão se encolhe para caber na janela e os botões quebram linha.
- **Verificado:** no Chrome em janela de 414 px com mouse real, abriu após o 1 s com texto em português e coube na tela.

## B169 — Barra do topo vira pílula flutuante ao rolar [manual]

- **Pedido:** a barra do cabeçalho flutuar, como a pílula de referência, quando se desce a tela.
- **Feito:** `css/zz-motion-fx-scroll.css`: o fundo da barra agora é uma pílula arredondada solta das bordas e do topo (vidro escuro desfocado, borda fina, sombra), com a logo e os ícones dentro; entra com fade e desce 8 px. Substitui a faixa desfocada e a máscara do B168.
- **Verificado:** no Chrome em moldura de celular (pílula de 56 px, raio 28 px). No iPhone ainda não (recuo da tela do iPhone entra na altura por `env(safe-area-inset-top)`).

## B168 — Barra do topo da Home: tamanho, botões e desfoque [manual]

- **Problema:** (1) a barra desfocada acabava cortando o "CLUB" da logo; (2) ao subir de repente, Séries/Filmes/Categorias reapareciam sobre os filmes; (3) havia desfoque atrás da logo e dos ícones.
- **Feito:** (1) `css/zz-motion-fx-scroll.css`: barra com altura certa (recorte de 12 px, não 50); (2) `fx-scroll.js`: os botões só aparecem no topo, rolou eles somem e não voltam ao subir; (3) máscara: sem desfoque atrás da logo e dos ícones (considera o recuo da tela do iPhone), desfoque só logo abaixo deles.
- **Verificado:** no Chrome em moldura de celular (alturas medidas, subida abrupta mantém os botões escondidos). No iPhone ainda não.

## B167 — Site lento: rolagem e carregamento [manual]

- **Achado (auditoria medida):** (1) a rolagem escrevia 3 variáveis CSS no bloco inteiro da Home, e o navegador reestilizava ~2700 elementos por quadro (~16 ms por escrita); (2) o servidor mandava ~6 MB de scripts sem compressão e com `no-store`, a cada visita.
- **Feito:** (1) `fx-scroll.js`: variáveis só no banner (quem as usa mora dentro dele) e altura do cabeçalho medida uma vez; (2) `scripts/serve.mjs`: brotli/gzip em cache de memória e `ETag` com revalidação (304).
- **Verificado:** `app.bundle.js` 4,5 MB → 1,0 MB com brotli, 304 ao revalidar; no Chrome em moldura de celular, variáveis no banner e animações de rolagem iguais. Ganho de fluidez no iPhone não medido.
- **Não feito (menor):** observadores de mutação amplos, `getBoundingClientRect` na hidratação de imagens, `wheel` não passivo.

## B166 — Cartão de detalhes ao parar em cima do filme (PC) [manual]

- **Pedido:** parar 1 s em cima do pôster abre um cartão grande com detalhes, em português; ao sair, encolhe.
- **Feito:** `homeHoverCard.js` e `css/home-hover-card.css`: espera 1 s (era 0,45), cartão maior, botões "Assistir", "+ Minha lista" (salva de verdade) e "Mais informações", gêneros em português, some em ~30 ms ao sair, com animação de encolher.
- **Verificado:** no Chrome de PC, abriu em português com sinopse e gêneros traduzidos e sumiu ao tirar o mouse. Só no PC (mouse); celular e TV mantêm o comportamento atual.

## B165 — Fim do banner do início cortava seco [manual]

- **Problema:** o degradê do banner terminava em `#0a0a0d`, mas o fundo da página é preto puro: aparecia uma linha no fim.
- **Feito:** `css/zz-motion-fx-scroll.css`: degradê mais longo, em várias etapas, terminando em preto; fundo do banner preto.
- **Verificado:** cores medidas no Chrome em moldura de celular. No iPhone ainda não.

## B164 — Cabeçalho do início passava por baixo das fileiras [manual]

- **Problema:** o cabeçalho fixo mora dentro do destaque, que cria a própria camada; as fileiras de filmes passavam por cima dele.
- **Feito:** `css/zz-motion-fx-scroll.css`: o destaque ganha `z-index: 40`.
- **Verificado:** no Chrome em moldura de celular, rolado a 1100 px, o elemento no ponto do cabeçalho é o próprio cabeçalho. No iPhone ainda não.

## B163 — Vibração e som de toque [manual]

- **Feito:** `js/ui/motion/fx-feedback.js`. Sensações diferentes para toque comum, capa de filme, Assistir, voltar e chaves. Android vibra; iPhone usa o tique da chave "switch" (Safari 17.4+). Som feito no navegador, sem arquivos; sem som dentro do filme; desligado na TV.
- **Verificado:** os cinco tipos disparam padrões diferentes no Chrome. Som e vibração no iPhone não foram testados.

## B162 — Seta de voltar descentralizada no detalhe do celular [manual]

- **Problema:** a seta do botão redondo de voltar (topo do título) era o caractere "←", que fica deslocado na fonte do iPhone.
- **Feito:** ícone próprio `assets/icons/back-arrow.svg`, desenhado no centro do círculo (`css/phone-detail.css`).
- **Verificado:** no Chrome em moldura de celular, ícone 20x20 centralizado no botão 36x36. No iPhone ainda não.

## B161 — Guia das fontes aparecia antes do player [manual]

- **Problema:** ao abrir a lista de fontes pela primeira vez, aparecia um guia que repetia o tutorial do player logo depois.
- **Feito:** tirado o aviso automático (`streamScreenMethods-03-mount.js`). O guia continua no código e pode ser chamado de novo.

## B160 — Guia das fontes repetido dentro do tutorial do player [manual]

- **Problema:** na parada "Fontes" o tutorial do player abria a lista e rodava o guia "Estas são as fontes", que logo depois era seguido de outro tutorial: repetido e inútil.
- **Feito:** tirado o guia extra (`playerCoachTour.js`, `onboarding.css`); a parada "Fontes" voltou a ser só uma dica com o botão Próximo.

## B159 — App em inglês no celular [manual]

- **Problema:** sem idioma escolhido nos ajustes, o app seguia o idioma do aparelho; com o iPhone em inglês, mostrava "Resume", "Play from Beginning", "Director" etc., mesmo com a tradução pt-BR pronta.
- **Feito:** `js/i18n/index.js`: sem escolha, o padrão agora é português do Brasil. Quem escolheu outro idioma, ou "Sistema", mantém.
- **Não resolvido por código:** títulos e sinopses em inglês vêm do catálogo; a tradução automática precisa da chave gratuita do TMDB (`TMDB_API_KEY` no Render, que só o dono coloca).

## B158 — Desfoque do cabeçalho aparecia cedo demais [manual]

- **Problema:** o fundo desfocado da barra do topo (B153) aparecia logo nos primeiros 80 px de rolagem, ainda sobre o destaque.
- **Feito:** `fx-scroll.js` agora só liga o desfoque quando as fileiras de filmes chegam na altura do cabeçalho (começa 30 px antes, cheio em 60 px). Sobre o destaque o cabeçalho fica limpo.
- **Verificado:** no Chrome em moldura de celular: desfoque 0 até ~500 px, 0,9 em 560 px, 1 em 620 px (destaque de 636 px).

## B157 — Destaque da Home sem imagem e com título "tt32558705" [manual]

- **Problema:** a Home do celular mostrou um destaque vazio, com o código do filme no lugar do nome. O destaque era o primeiro item de um catálogo, mesmo sem nome nem imagem.
- **Feito:** `collectHeroCandidates` (`homeScreenMethods-27-enrich-continue-watching.js`) agora pula itens sem nome (só o código `tt…`) ou sem imagem; só usa esses se nenhum outro servir.
- **Não verificado:** o item exato do print (não tenho acesso à conta); a causa é a mais provável pelo print.

## B156 — Depois de escolher modo e visual ia direto para a Home [manual]

- **Problema:** ao escolher Essencial/Avançado e o visual do catálogo, o app mandava para a Home, sem passar pela escolha de perfil.
- **Feito:** agora vai para "Quem está assistindo?" (`experienceModeSelectionScreen.js`; o "Continuar por enquanto" do `essentialAddonSetupScreen.js` também). Teste do fluxo atualizado.
- **Não verificado:** rodando no navegador.

## B155 — Dois tutoriais no player, básico demais, faixa preta no topo [manual]

- **Problema:** (1) o tutorial geral tinha passos "Controle o vídeo" e "Áudio" que repetiam o tutorial do player; (2) o tutorial do player explicava o básico (voltar, início, relógio, play, volume, tela cheia); (3) na Home do iPhone aparecia uma faixa preta acima do cabeçalho.
- **Feito:** tirados os passos repetidos do tutorial geral (`onboardingSteps.js`); o do player ficou com barra do tempo, legendas, áudio, capítulos, fontes, episódios, assistir junto, baixar e mais opções (`playerCoachTour.js`). Na parada "Fontes" o botão "Ver como funciona" abre a janela de fontes de verdade, roda o guia das fontes e volta ao tutorial (`onClose` novo em `onboardingTour.js`). Sem "elástico" no topo da Home no celular (`mobile.css`).
- **Verificado:** o fluxo das fontes num player simulado no Chrome (abre a lista, mostra o guia, fecha e continua). Testes de tutorial passam.
- **Não verificado:** a faixa preta (palpite: elástico do iOS; não consegui reproduzir fora do iPhone) e o tutorial dentro de um vídeo real.

## B154 — Celular/tablet forte ainda marcado como "fraco" [manual]

- **Problema:** o Safari do iPhone/iPad informa 2 núcleos mesmo em aparelho forte, então a regra de núcleos (B152) ainda desligava as animações.
- **Feito:** `isLowEndDevice` (`js/app.js`) não usa mais núcleos; só memória informada de 2 GB ou menos.
- **Não verificado:** em iPhone/iPad reais.

## B153 — Cabeçalho do topo rolava junto com a página [manual]

- **Problema:** na Home do celular a barra do topo (logo, sino, perfil, abas) saía da tela ao rolar; na Netflix ela fica fixa com fundo desfocado. A regra nova só valia se a barra fosse filha direta da tela, mas ela fica dentro do destaque, e o CSS do celular (`mobile.css`) ainda forçava `position: absolute`.
- **Feito:** `css/zz-motion-fx-scroll.css` agora vale para a barra em qualquer nível e usa `position: fixed !important`.
- **Verificado:** no Chrome com o app em moldura de celular (414 px): a barra fica em `top: 0` com `position: fixed` depois de rolar 300 px. Também conferido ao vivo: fade do perfil para a Home, troca de abas, abertura de título e variáveis de rolagem.
- **Não verificado:** abrir o player e os controles (precisam de um stream real).

## B152 — Animações novas não apareciam (só a intro) [manual]

- **Problema:** o app marca como "aparelho fraco" (`performance-constrained`) qualquer celular/tablet com até 4 núcleos, e esse modo desliga as animações e zera as durações em CSS. Os módulos novos respeitam isso, então no celular só a intro (que ignora o modo) aparecia; o fade ao escolher o perfil também sumia.
- **Feito:** `isLowEndDevice` (`js/app.js`) agora só considera fraco com até 2 núcleos ou 2 GB de memória. Celulares e tablets atuais (4 núcleos) passam a ter as animações.
- **Não confirmado:** a causa é a mais provável pelo comportamento descrito; sem navegador para ver rodando.

## B151 — Animações do app diferentes das do app de referência (Netflix) [manual]

- **Pedido:** animações iguais às de um vídeo de referência (app da Netflix no iPad), com a logo animada separada.
- **Feito:** 10 módulos novos em `js/ui/motion/fx-*.js` + `css/zz-motion-fx-*.css`, medidos frame a frame: logo (ícone e logo revelados), entrada dos perfis, escolha do perfil até a Home, entrada da Home (só fade), cartaz que cresce até o detalhe, blocos de carregamento e cartazes do detalhe, tela preta com X e círculo de 8 traços ao abrir o player, controles do player, troca de abas/busca, rolagem da Home (cabeçalho translúcido, filtros somem ao descer) e painel de Novidades. Ligados em `js/app.js`; cada um roda dentro de try/catch. Nenhum roda na TV, com "reduzir movimento" ou no modo leve (exceto o círculo do player).
- **Limites:** sem navegador para ver rodando; o fundo atrás do detalhe é camada escura com desfoque (a Home é apagada pelo roteador); o cabeçalho fixo da rolagem precisa de ajuste no HTML da Home e ficou de fora.

## B150 — Tutorial do player pouco didático [manual]

- **Problema:** o tutorial só mostrava desenhos num cartão, sem apontar os botões de verdade do player.
- **Feito:** novo tutorial guiado em tela cheia (`playerCoachTour.js`): a tela escurece, um anel pulsante acende um botão por vez e um aviso explica o que faz e como usar, "viajando" de botão em botão (voltar, início, barra do tempo, play, próximo episódio, volume, legendas, áudio, capítulos, qualidade, fontes, episódios, mais, tela cheia). Botão que não existe no vídeo é pulado. Abre sozinho na primeira vez que o player toca; o "?" no topo do player mostra de novo. O vídeo pausa durante o tutorial e volta no fim. Na TV não aparece.

## B149 — Home do celular demorava a carregar os pôsteres (cards vazios) [manual]

- **Problema:** a linha vermelha da barra de baixo (B143) observava toda mudança da página e a cada uma recalculava a posição, forçando layout. Com a Home montando milhares de cards, isso segurava o carregamento e os pôsteres ficavam vazios.
- **Feito:** o observador agora só reage a mudanças dentro da barra de baixo (`webMotion.js`, `installNavPill`).

## B148 — Bola vermelha atrás do ícone Controle na barra de baixo [manual]

- **Problema:** o botão Controle tinha uma bola vermelha atrás do ícone, destoando dos outros.
- **Feito:** tirei o fundo e o contorno; o ícone da TV fica igual aos demais (cinza, branco quando ativo). A animação de entrada continua.

## B147 — Lista de áudio/legendas/velocidade do controle ficava carregando para sempre, com o círculo parado [manual]

- **Problema:** ao abrir Áudio, Legendas ou Velocidade no controle do celular, ficava só o círculo de carregando, sem girar. Duas causas: (1) se qualquer leitura na TV desse erro (ex.: próximo episódio), o estado inteiro saía vazio e a lista nunca chegava; (2) o modo leve (`performance-constrained`) congela toda animação (0,01 ms), então o círculo parava e a tela parecia travada.
- **Feito:** na TV cada parte (áudio, legendas, velocidade, nivelar) é lida separada, uma falha não derruba as outras. No celular, o pedido é repetido a cada 2 s enquanto a lista não chega e, depois de ~8 s, aparece "A TV não respondeu" com botão "Tentar de novo"; a lista também é renovada enquanto fica aberta. O círculo agora gira mesmo no modo leve.

## B146 — Controle do celular não tinha como nivelar o volume [manual]

- **Problema:** o player do site tem "Volume das cenas" (Normal, Nivelado, Noite: fala alta, explosão baixa), mas o controle do celular só mexia em faixa de áudio, legendas e velocidade.
- **Feito:** botão novo "Nivelar" na linha de ferramentas do controle (castOverlay.js). Ele abre a lista Normal / Nivelado / Noite, mostra qual está ligado e manda o comando `soundLevel` para a TV/PC (castManager.js), que usa a mesma função do player (`chooseSoundLevel`). Se a tela não suporta (ex.: iPhone/iPad como tela), a lista avisa em vez de fingir.

## B145 — Fontes fora de ordem: inglês em 4K vinha antes de dublado em 720p [manual]

- **Problema:** a tela de fontes só separava 4K/1080p/outras, então um 4K em inglês aparecia antes de um dublado 720p; fontes só em outro idioma (japonês, russo...) se misturavam com as demais, e no controle do celular também.
- **Feito:** nova ordem: dublado (4K, 1080p, 720p, outras), depois original/inglês (4K, 1080p, 720p, outras), por último "Outros idiomas". Dentro de cada grupo a maior qualidade vem primeiro. Vale na tela de fontes (grupos com título), no controle do celular e na escolha automática.

## B144 — Controle do celular soltava a TV sozinho [manual]

- **Problema:** desconectar a TV pelo celular só valia até fechar a página (sessionStorage), e se a TV voltasse com outro código o controle ficava preso no código antigo.
- **Feito:** o celular continua pareado a cada visita até você desconectar à mão; a escolha de desconectar agora fica guardada (localStorage, chave nova) até você conectar de novo à mão. Se o link cair por mais de ~30 s, ele procura de novo a mesma TV (pelo código ou pelo nome) e reconecta.

## B143 — Barra de baixo do celular: sem linha deslizante, quadrado branco no toque e troca de página travada [manual]

- **Problema:** a linha vermelha da aba ativa só aparecia parada (cada tela redesenha a barra, então ela piscava); tocar numa aba mostrava um quadrado branco em volta; a troca de página dava zoom (scale) na tela inteira e um véu preto de 55% piscava, o que parecia travado.
- **Feito:** uma linha vermelha única fica fora da barra e desliza (com leve mola) até a aba selecionada, acompanhando a barra enquanto o botão Controle entra; o realce de toque e todo contorno/fundo de foco nas abas foram desligados; no celular a troca de página agora é só fade + subida de 14px (volta: 20px de lado), sem zoom, e o véu ficou bem mais leve. Ícones da barra ganham transição de cor e um pulinho ao tocar.

## B142 — Filtros do celular lentos e com aviso errado [manual]

- **Problema:** ao filtrar e sobrar 0 fontes, aparecia a lista de status dos addons, "recebidas N · na lista M" e "Tentar de novo"; além disso o timer refazia a busca nas fontes toda vez que o filtro zerava a lista, e a ordenação das ~400 fontes era recalculada a cada toque e a cada 500 ms.
- **Feito:** com filtro zerando a lista aparece só "Nenhuma fonte com esses filtros" e o botão "Limpar filtros"; a nova busca automática só acontece se não há fonte nenhuma; a lista mesclada e a ordenação ficam em cache, e só o filtro é recalculado.

## Teste que já falhava

- `js/ui/screens/home/homeHeroBackdropBitmap.test.mjs` (2 testes de troca suave da imagem do destaque) falha também na versão do GitHub antes destas mudanças. Não investigado.

## Não são bugs do código (para não perder tempo de novo)

- **"No streams found" com Torrentio sem debrid:** o navegador não toca torrent; é preciso um debrid conectado.
- **TorBox `PLAN_RESTRICTED_FEATURE`:** o plano grátis do TorBox não libera a API para apps; precisa do plano pago.
- **"FrostStream - Não autenticado":** é um aviso do addon, não um vídeo; faça login no site do addon ou ignore.
- **`Media code 4 / source not supported`:** o arquivo não é vídeo ou o formato (MKV com AC3/DTS/HEVC) não toca no navegador; escolha outra fonte.
- **Requisições `/rest/v1/rpc/...` com 401/404:** o app tentando falar com o backend Nuvio, que ainda não está configurado. Não quebram nada.

## B232 — A escolha manual escondia fontes pendentes e fontes de outras qualidades [auto + manual]

- **Sintoma:** a lista na engrenagem podia apresentar menos resultados que a aba de episódios.
- **Causa:** a lista descartava fontes sem teste de reprodução concluído e, nas TVs, reduzia cada resolução a uma fonte por idioma.
- **Correção:** a engrenagem começa em Todas, lista cada fonte elegível e exibe o total. O avatar circular aparece junto ao addon.
- **Verificar:** `node --test js/ui/screens/player/soundNav.test.mjs`; comparar a contagem das duas listas com os addons reais.

## B233 — A engrenagem ficava lenta e um addon podia sumir da lista [auto + manual]

- **Sintoma:** centenas de cards prejudicavam o desempenho e a troca de áudio; um addon podia desaparecer após tentativas com erro.
- **Causa:** a janela desenhava todas as fontes simultaneamente e a filtragem de falhas removia opções manuais.
- **Correção:** Todos mostra uma fonte por addon. Cada addon abre quatro fontes por vez, com expansão, espaço limitado e atalho para áudio. Fontes elegíveis com falha anterior continuam disponíveis para tentativa manual.
- **Verificar:** `node --test js/ui/screens/player/soundNav.test.mjs`; conferir o FenixFlix na série informada e os controles de áudio.

## B234 — Hosters cortados e barra nativa na engrenagem [manual]

- **Sintoma:** hosters escondidos na horizontal, barras de rolagem fora do estilo e bordas de cards cortadas.
- **Causa:** faixa sem quebra de linha, barra nativa e aumento de escala no card focado dentro de uma área limitada.
- **Correção:** hosters quebram em linhas completas; a rolagem de fontes usa indicador próprio fora dos cards; o foco mantém o tamanho do card.
- **Verificar:** abrir a engrenagem com muitos hosters, percorrer fontes com teclado e mouse e conferir os controles de áudio abaixo da lista.

## B235 — Foco sumia ao sair dos hosters e X aparecia sobre a arte do player [auto + manual]

- **Sintoma:** a seta para baixo na última linha de hosters podia selecionar uma fonte fora da área visível. As mudanças de foco eram bruscas e havia um X no canto superior esquerdo do carregamento.
- **Causa:** a navegação dependia da posição visual dos cards rolados e a animação de abertura injetava um botão de fechar redundante sobre a arte.
- **Correção:** a entrada na lista vai diretamente à primeira fonte, com identidade de foco preservada e rolagem suave. O botão injetado foi removido.
- **Verificar:** `node --test js/ui/screens/player/soundNav.test.mjs js/ui/motion/fx-playopen.test.mjs`.

## B236 — A aba de episódios exigia selecionar o addon novamente [auto + manual]

- **Sintoma:** escolher outro episódio podia abrir a janela de fontes, interrompendo a sequência.
- **Correção:** a aba horizontal inicia diretamente com o fornecedor que está em reprodução, incluindo a ação de próximo episódio. A escolha só usa fontes desse fornecedor; se nenhuma responder, o episódio atual é mantido.
- **Verificar:** `node --test js/ui/screens/player/episodeRail.test.mjs`; abrir a aba, mudar temporada, percorrer os cards e selecionar outro episódio.

## B237 — Controles ocultos na aba de episódios [auto + manual]

- **Sintoma:** a barra do player desaparecia ao abrir episódios e o contorno mudava abruptamente.
- **Causa:** o bloqueio visual dos diálogos também ocultava os controles na faixa de episódios.
- **Correção:** a faixa mantém os controles visíveis e o contorno interpola sua cor e sombra ao mudar o foco.
- **Verificar:** `node --test js/ui/screens/player/episodeRail.test.mjs`; navegar com mouse e controle.

## B238 — Título sobreposto pela faixa de episódios [auto + manual]

- **Sintoma:** a faixa podia cobrir o título e os controles tinham superfícies visuais separadas.
- **Correção:** título e controles compartilham a superfície de vidro. A posição da faixa acompanha o tamanho dos controles e o botão de episódios verifica o tipo de conteúdo.
- **Verificar:** `node --test js/ui/screens/player/episodeRail.test.mjs`; redimensionar a janela com a faixa aberta.

## B240 — Faixa de episódios cobria o título [auto + visual]

- **Causa:** a faixa era posicionada com medidas de tela convertidas diretamente em pixels CSS.
- **Correção:** faixa e controles compartilham uma coluna de layout. O título e os controles ocupam a mesma linha da barra inferior.
- **Verificar:** abrir episódios, redimensionar a janela e conferir a separação entre a faixa e a barra.

## B245 — Contorno e rolagem do player [auto + visual]

- **Sintoma:** o foco da temporada ficava invisível, a rolagem podia repintar a tela e a borda da raiz aparecia ao ocultar controles.
- **Correção:** restaurado o contorno temático nos controles, removido o contorno da raiz e evitada a filtragem do vídeo atrás da faixa. A rolagem manual não é reposicionada por atualizações.
- **Verificar:** navegar com setas, rolar com toque e aguardar os controles desaparecerem.

## B246 — Desativar legendas em diferentes motores [auto + manual]

- **Sintoma:** uma seleção pendente podia reativar legendas ou deixar o motor anterior ativo.
- **Correção:** Desativar cancela a seleção pendente e desliga as faixas e sobreposições dos motores ativos. O webOS ignora seleções atrasadas.
- **Verificar:** `node --test js/ui/screens/player/playerMobileControls.test.mjs`; testar faixas nativas e de addons em dispositivos reais.

## B247 — Tela de carregamento reaparecia durante a reprodução [auto + visual]

- **Sintoma:** a abertura podia piscar ao trocar fonte, áudio ou durante a partida.
- **Correção:** a apresentação aguarda a estabilização inicial e reserva a arte para a abertura. Esperas posteriores mostram um indicador discreto após um intervalo.
- **Verificar:** `node --test js/ui/screens/player/loadingPresentation.test.mjs`; alternar fontes e faixas durante a reprodução.

## B337 — A página da TV caía com o celular como controle [auto + manual na TV]

- **Sintoma:** a aba do navegador da TV fechava/recarregava durante o filme.
- **Causa (suspeita, sem registro da TV):** extras que um navegador de TV não aguenta, em especial o segundo `<video>` da miniatura aberto a cada avanço pelo controle, além de filtro sobre a imagem, fontes testadas em paralelo e buffers longos.
- **Correção:** modo leve (`js/core/diagnostics/liteMode.js`).
- **Verificar:** avançar e voltar várias vezes pelo celular com o filme na TV; se cair, abrir `/logs` e olhar o arquivo terminado em `-queda`.

## B343 — A TV não entrava em tela cheia sozinha [auto]

- **Causa:** o navegador só permite tela cheia a partir de uma tecla ou clique na própria TV.
- **Correção:** `armTvBrowserFullscreen`: a primeira tecla (menos Voltar) no navegador da TV já entra em tela cheia.
- **Verificar:** abrir o site na TV, apertar qualquer botão do controle.

## B342 — Tela cheia pelo celular não fazia nada na TV [auto]

- **Causa:** o navegador da TV (Chrome 63) recusa a tela cheia sem avisar; o site contava como feito e não mostrava o botão de confirmação.
- **Correção:** `castFullscreen.js` confere se a tela ficou cheia antes de responder.
- **Verificar:** apertar tela cheia no celular; na TV aparece "Pressione OK para tela cheia"; OK no controle da TV ativa.

## B341 — Na TV, o próximo episódio enviado pelo celular não tocava [auto]

- **Sintoma:** no fim do episódio a TV mostrava a indicação de outro programa.
- **Causa:** o celular mandava só os 60 primeiros episódios da série e a TV confiava nessa lista.
- **Correção:** a TV recarrega a série inteira; o celular manda os episódios em volta do atual (`castManager.js`).
- **Verificar:** mandar um episódio de série longa para a TV e deixar acabar: o próximo deve começar.

## B340 — Telas mal dimensionadas no navegador da TV [auto]

- **Causa:** o navegador da TV Samsung se diz "tizen" e era tratado como app instalado; a janela real é 3840x1870 e nada era ajustado. Também faltava `replaceChildren` (erro ao tocar o trailer do pós-episódio).
- **Correção:** `browser-viewport-scale.js` aplica o zoom no navegador da TV; `legacy-features.js` supre `replaceChildren`.
- **Verificar:** na TV, início e player ocupam a tela como no computador.

## B339 — Log do servidor só existia no painel do Render [auto]

- **Correção:** `scripts/logServer.mjs` grava as mensagens, erros 500, pedidos lentos, reinícios e quedas do servidor junto dos registros dos aparelhos (arquivos `servidor-*`).
- **Verificar:** `node --test js/core/diagnostics/remoteLog.test.mjs`; abrir `/logs`.

## B338 — Problemas só podiam ser enviados copiando e colando [auto]

- **Correção:** `remoteLog.js` envia sozinho (erro, a cada minuto de filme e na visita seguinte a uma queda); `scripts/logServer.mjs` recebe em `/api/log` e mostra em `/logs`.
- **Verificar:** `node --test js/core/diagnostics/remoteLog.test.mjs`.

## B349 — Janela "Qualidade e idioma" quebrada na TV [auto + manual na TV]

- **Causa:** o visual da janela usava `:has()` e `:is()`; o navegador da TV (Chrome 63) descarta essas regras inteiras.
- **Correção:** classe `has-sound` no painel e seletores escritos por extenso.
- **Verificar:** `node scripts/check-regressions.mjs`; na TV, abrir Qualidade e idioma.

## B347 — Player torto na TV: barra curta e botões no lugar errado [auto + manual na TV]

- **Causa:** o navegador da TV (Chrome 63) não tem `display: contents`, usado pela grade do player.
- **Correção:** `css/zz-tv-old-player.css`, ligado pela classe `no-display-contents`.
- **Verificar:** `node scripts/check-regressions.mjs`; na TV, abrir um vídeo.

## B348 — Controle pelo celular desconectava sozinho [auto + manual]

- **Causa (provável):** ligação morta que o celular ainda julgava aberta (tela bloqueada) e reinício do servidor, que esquece a TV e mantinha as ligações antigas presas no servidor velho (registro da TV: "TV desconectada ou código inválido" logo após um reinício).
- **Correção:** `castManager.js` reabre ao voltar para a tela ou após 50 s de silêncio, repete o toque perdido e só mostra queda depois de 4 s; o servidor encerra as ligações ao reiniciar.
- **Verificar:** `node --test js/core/cast/castReconnect.test.mjs`.

## B344 — Episódio travava minutos antes do fim e não passava para o próximo [auto + manual na TV]

- **Sintoma:** na TV a imagem parava com cerca de 2 minutos restantes e nada acontecia.
- **Causa (provável):** o arquivo acaba antes da duração informada; o vídeo nunca avisa que terminou.
- **Correção:** `frozenEnding.js`: relógio parado por 10 s nos últimos 4 minutos (a partir de 94%) conta como fim.
- **Verificar:** `node --test js/ui/screens/player/frozenEnding.test.mjs`; na TV, deixar um episódio terminar sozinho.

## B345 — Vídeo que não abria mostrava erro na primeira tentativa [auto]

- **Correção:** antes da tela de erro, a mesma fonte é tentada mais uma vez sozinha.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B346 — Catálogo sumia quando o addon respondia 502/504 [auto]

- **Correção:** `scripts/proxyCache.mjs` guarda a última resposta boa de catálogos e manifestos e usa quando o addon falha. A cópia se perde quando o servidor reinicia.
- **Verificar:** `node --test scripts/proxyCache.test.mjs`.

## B350 — Controle do celular não tinha todas as opções da TV [auto]

- **Causa:** o controle só mandava play, avanço, volume, áudio, legenda, velocidade e fonte.
- **Correção:** `playerRemoteOptions.js` (lado da TV) e botões novos em `castOverlay.js`: dublagem automática e "Sempre", ajuste da legenda, imagem, capítulos e episódios.
- **Verificar:** `node --test js/ui/screens/player/playerRemoteOptions.test.mjs`.

## B351 — Dublagem automática na TV não carregava e não mostrava nada [auto]

- **Causa:** o navegador da TV (Chrome 63) não tem `AbortController`; a dublagem quebrava na primeira consulta ao servidor e o aviso fechava sozinho (log: `AbortController is not defined`).
- **Correção:** `assets/runtime/legacy-features.js` cria o `AbortController` quando falta; falha da dublagem agora aparece na tela.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B352 — Episódio pausava 90 s antes do fim na TV e não passava [auto]

- **Causa:** `nextEpisodePreload.js` abria um segundo `<video>` escondido 90 s antes do fim; o navegador da TV pausava o episódio (logs: Bake Off parado em 4404/4494, outro em 2549/2639). Pausado, a proteção B344 não agia.
- **Correção:** na TV o vídeo escondido não é mais criado.
- **Verificar:** `node --test js/ui/screens/player/nextEpisodePreload.test.mjs`.

## B353 — Botão Downloads flutuava por cima das telas [auto]

- **Correção:** com fila, "Downloads" entra na barra de navegação (anel de progresso); em tela sem barra, a pílula aparece só enquanto baixa.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B354 — Barra do celular cheia e texto de Downloads na borda [auto]

- **Correção:** no celular a barra fica com Início, controle (no centro, vermelho quando conectado) e Buscar; Biblioteca, Downloads, Ajustes e Addons vão para o menu do avatar; "Minha lista" vira carrossel na Home.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B355 — Dublagem desistia sem dizer [auto]

- **Correção:** todo pedido manual termina dizendo que entrou ou por que não entrou; a chave volta para desligada (menos com "Sempre").
- **Verificar:** `node scripts/check-regressions.mjs`.

## B356 — Controle do celular: botões confusos e dublagem sumida [auto]

- **Correção:** ajustes de legenda dentro de "Legendas"; "Imagem" virou "Formato"; a chave de dublagem aparece sempre, com o motivo quando a TV não informa. O botão do meio voltou a receber o toque (a lupa ficava por cima) e se chama "Controle".
- **Verificar:** `node scripts/check-regressions.mjs`.

## B357 — Botão do controle pulava para a borda depois de tocado [auto]

- **Correção:** a posição central vale também quando o botão fica marcado.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B358 — Downloads voltou para a barra do celular [auto]

- **Pedido:** Downloads fica na barra, não no menu do perfil; o controle continua no centro.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B359 — Controle sem a chave de conversão de áudio [auto]

- **Correção:** "Converter áudio (Dolby, DTS)" no controle liga a mesma opção dos Ajustes e já aplica no vídeo tocando.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B360 — Celular pegava sozinho a TV de outra casa [auto]

- **Correção:** a conexão automática só usa TV no mesmo Wi-Fi; as outras continuam na lista.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B361 — Legenda começava em inglês [auto]

- **Correção:** o padrão é pt-BR, inclusive para quem tinha o "en" antigo salvo sem escolher. Textos sem tradução e tutorial atualizados.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B362 — Autoplay ignorava os Ajustes no site [auto]

- **Correção:** o que a pessoa escolheu em Ajustes vale; sem escolha, continua ligado a 1 minuto do fim.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B363 — Aparelhos sem como renomear [auto]

- **Correção:** botão "Renomear" em cada TV da lista, na TV conectada e no próprio aparelho.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B364 — Controle não mostrava o tempo ao arrastar nem o volume [auto]

- **Correção:** o tempo aparece grande acima da bolinha enquanto arrasta, e o volume mostra a porcentagem.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B365 — Ajustes e Biblioteca voltavam a aparecer na barra do celular [auto]

- **Causa:** só sumiam depois que a tela inicial marcava o menu do perfil, o que não acontecia em todas as telas ou estilos.
- **Correção:** sempre escondidos no celular, e a tela inicial do celular usa sempre o estilo com o ícone do perfil.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B366 — Áudio Dolby ficava mudo no Chrome, Brave e Android [auto + manual]

- **Causa:** o app pulava a conversão do TorBox sempre que o primeiro áudio era Dolby.
- **Correção:** converte quando o navegador diz que não toca. Na TV nada muda.
- **Verificar:** `node scripts/check-regressions.mjs`; tocar um filme Dolby no Chrome.

## B367 — Barras do controle piscavam ao soltar [auto + manual]

- **Causa:** a barra voltava à posição antiga da TV antes de ir à nova, e o preenchimento atrasava 1 segundo.
- **Correção:** a barra fica onde o dedo soltou até a TV chegar lá; a página não rouba o arraste.
- **Verificar:** `node scripts/check-regressions.mjs`; arrastar no iPhone.

## B368 — Dublagem e conversão como botões quadrados [auto]

- **Correção:** botões na grade, vermelhos quando ligados.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B369 — Controle com botões demais e largos [auto]

- **Correção:** sem "Parar"; "Trocar fonte" é um botão quadrado; minimizar e desconectar são ícones redondos.
- **Verificar:** `node scripts/check-regressions.mjs`.

## B370 — Nome novo da TV não aparecia e botão Renomear sobreposto [auto + manual]

- **Correção:** o celular guarda o nome escolhido e mostra na hora; "Renomear" virou um lápis redondo.
- **Verificar:** `node scripts/check-regressions.mjs`; renomear com a TV ligada.

## B371 — Botão Converter sempre cinza [auto + manual]

- **Causa:** dependia de um servidor de conversão que nunca foi ligado.
- **Correção:** pede ao TorBox o mesmo vídeo com o áudio convertido; toque de novo para voltar ao original. Nada muda sozinho.
- **Verificar:** `node scripts/check-regressions.mjs`; apertar Converter num filme Dolby na TV.

## B372 — Tela de recomendação cobria o filme antes de acabar [auto + manual]

- **Causa:** sem marcação de créditos, ela entrava aos 90% do filme (12 minutos antes num filme de 2 horas).
- **Correção:** nunca antes do último minuto.
- **Verificar:** `node scripts/check-regressions.mjs`; ver o fim de um filme na TV.

## B373 — Celular perdia a TV ao sair do app e voltar [auto + manual]

- **Causa provável:** o celular só reconectava sozinho se a TV tivesse o mesmo endereço de rede; em IPv6 cada aparelho tem o seu.
- **Correção:** volta para a TV usada nas últimas 12 horas, sem trocar o perfil dela; compara a rede em IPv6 pelo começo do endereço.
- **Verificar:** `node scripts/check-regressions.mjs`; sair do app no iPhone e voltar.

## B374 — Banners passando no celular parado [auto + manual]

- **Causa:** o modo de descanso (feito para TV) também ligava no celular.
- **Correção:** não roda na tela de celular.
- **Verificar:** `node scripts/check-regressions.mjs`; deixar o iPhone parado na tela inicial.

## B375 — Barras do controle sem preenchimento vermelho [auto + manual]

- **Causa:** `@property --pct` com `inherits: false` impedia o trilho da barra de ler o progresso.
- **Correção:** regra removida.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir o controle no iPhone.

## B376 — Nivelar preso em "Ligando…" [auto + manual]

- **Causa:** "Ligando…" era o texto de qualquer caso sem recusa registrada, mesmo sem nada em andamento. Fontes de fora do TorBox (ex.: FenixFlix no Tizen 5) não deixam o navegador mexer no som.
- **Correção:** "Ligando…" só enquanto tenta; senão mostra o motivo. Teclas ativas em vermelho.
- **Verificar:** `node scripts/check-regressions.mjs`; na TV, escolher Nivelado numa fonte sem torrent.

## B377 — Legendas no celular: ajustes sobrepostos e lista enorme [auto + manual]

- **Causa:** os blocos de ajuste encolhiam dentro da lista rolável; a TV mandava até 160 legendas.
- **Correção:** blocos não encolhem; até 6 em português e 3 em inglês, mais a ativa.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir Legendas no controle.

## B378 — Botão de espelhar descia a tela no celular [auto + manual]

- **Causa provável:** a janela dava foco ao último botão ao abrir, e o iPhone rolava até ele.
- **Correção:** sem foco automático no celular.
- **Verificar:** `node scripts/check-regressions.mjs`; tocar em espelhar na tela inicial do iPhone.

## B380 — Trocar fonte fechava o controle e voltava para a tela inicial [auto + manual]

- **Causa:** "Trocar fonte" minimiza o controle para mostrar a lista, e nada o reabria depois do envio.
- **Correção:** o controle reabre depois que o filme vai para a TV.
- **Verificar:** `node scripts/check-regressions.mjs`; trocar a fonte pelo controle.

## B381 — Tudo pequeno na TV [auto + manual]

- **Causa:** a TV usa a base de 1920, pequena para ver do sofá.
- **Correção:** base de 1600 no navegador da TV.
- **Verificar:** abrir a tela inicial, um filme, o player e os ajustes na TV.

## B382 — A TV oferecia virar controle [auto + manual]

- **Causa:** a janela de espelhar era a mesma do celular.
- **Correção:** na TV mostra só o código; ela não conecta em outro aparelho.
- **Verificar:** `node scripts/check-regressions.mjs`; tocar em espelhar na TV.

## B383 — Nivelar só funcionava com TorBox [auto + manual]

- **Causa:** o navegador não pode mexer no som de um arquivo de outro site, e o único caminho era o TorBox, que precisa de torrent.
- **Correção:** quando o TorBox não serve, o servidor do site converte só o áudio e ele passa pelo nivelador. A checagem de "range" do conversor recusava fontes que respondem 200.
- **Verificar:** `node scripts/check-regressions.mjs`; num filme da FenixFlix, escolher Nivelado e pular no filme.

## B384 — Controle redesenhado [manual]

- **Pedido:** ficar como o desenho enviado.
- **Verificar:** abrir o controle num celular de 390x750 e 390x844; os botões cabem em 3 colunas.

## B385 — Controle com movimento [manual]

- **Pedido:** experiência mais fluida.
- **Verificar:** abrir o controle, tocar nos botões, pausar e tocar.

## B386 — Controle mostrava texto em vez da resolução [auto + manual]

- **Pedido:** tirar "Transmitindo para TV" e mostrar a resolução.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir o controle com um filme na TV.

## B387 — Tela do filme: olho, espelhar no meio e trailer sozinho [auto + manual]

- **Pedido:** tirar o botão de marcar como visto, espelhar à direita, trailer só pelo botão.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir um filme e esperar 20 segundos.

## B388 — Controle sumia ao voltar para o app; lista de aparelhos cheia [auto + manual]

- **Causa provável:** o iPhone recarrega a página e a volta esperava a conta e um intervalo de 15s. Não reproduzido aqui.
- **Correção:** tenta a última TV na hora, por até 12s; registro "controle-volta" no log.
- **Verificar:** `node scripts/check-regressions.mjs`; no iPhone, sair do app por alguns minutos e voltar.

## B389 — Controle perdeu o banner do filme no fundo [auto + manual]

- **Causa:** o visual novo (B384) cobriu o banner com um fundo liso.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir o controle com um filme tocando.

## B390 — TV travava com a dublagem e não despausava [auto + manual]

- **Visto no log:** voz do servidor parou de carregar aos 8s; filme ficou parado em 62s (vídeo 4K).
- **Causa provável:** a TV não aguenta carregar o filme e a voz juntos. Não reproduzido aqui.
- **Correção:** na TV, filme 8s sem andar com a dublagem: desliga a voz e dá play.
- **Verificar:** `node scripts/check-regressions.mjs`; dublar um filme na TV.

## B391 — Dublagem na TV parava aos segundos (segundo <video>) [auto + manual]

- **Visto no log:** "a voz parou sozinha" e "a voz parou de carregar" aos 8s, com 932s prontos no servidor.
- **Causa provável:** a TV tem um só tocador de vídeo; a voz era um segundo <video>. Não reproduzido aqui.
- **Correção:** na TV a voz usa <audio>.
- **Verificar:** `node scripts/check-regressions.mjs`; dublar um filme na TV.

## B392 — TV trava com a voz ou o volume num segundo elemento [auto + manual]

- **Visto no log:** já no código do B391, a voz parou em 8.0s e o filme congelou; o play seguinte deu TypeError em playAskedAt; nivelar na TV não ligou.
- **Causa provável:** a TV não toca dois mídias juntas. Não reproduzido aqui.
- **Correção:** na TV a dublagem troca a fonte para a dublada; nivelar pelo servidor não é tentado; erro do playAskedAt corrigido.
- **Verificar:** `node scripts/check-regressions.mjs`; dublar um filme na TV.

## B393 — O celular podia virar a tela que reproduz [auto + manual]

- **Pedido:** o celular é apenas controle; tablet e computador podem reproduzir.
- **Correção:** `isPhoneBrowser()` bloqueia o Modo TV no celular e esconde o botão.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir Espelhar no celular.

## B394 — TV: dublagem com um arquivo só, juntado no servidor [auto + manual]

- **Pedido:** juntar vídeo e som no servidor, porque a TV não toca duas mídias.
- **Correção:** na TV, `joinDubForTv` mede o atraso e pede o stream junto (imagem 1080p); se falhar, usa a versão dublada (B392).
- **Risco conhecido:** o mesmo caminho travou no iPhone com 4K (B294).
- **Verificar:** `node scripts/check-regressions.mjs`; dublar um filme na TV e ler o registro ("Dublagem pelo servidor: ligada").

## B395 — Dublagem na TV baixava a imagem para 1080p [auto + manual]

- **Pedido:** a imagem precisa continuar em 4K.
- **Correção:** removida a troca para 1080p; num filme 4K a versão dublada precisa ser 4K; havendo fonte 4K, a imagem usada é ela.
- **Verificar:** `node scripts/check-regressions.mjs`; dublar um filme 4K na TV.

## B396 — Addon sumia das fontes depois de uma falha [auto + manual]

- **Sintoma:** Bake Off T12E6 sem fontes, mesmo com o FrostStream ligado e com link.
- **Causa:** uma falha de CORS marcava o endereço para ir sempre pelo proxy, que o FrostStream bloqueia (403).
- **Correção:** `fetchWithBrowserCorsFallback` só fixa o proxy quando ele responde; se o proxy falhar, tenta direto.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir as fontes do episódio.

## B397 — FrostStream sem fontes no site [auto + manual]

- **Sintoma:** depois do B396 o episódio continuava sem fontes.
- **Causa:** o cabeçalho `X-User-Agent` fazia o FrostStream recusar o pedido; a repetição sem ele nunca acontecia porque o proxy devolvia 403 em vez de erro de rede.
- **Correção:** no site (com proxy) o cabeçalho não é enviado.
- **Verificar:** `node scripts/check-regressions.mjs`; abrir as fontes do episódio.

## B398 — Download falhava no iPad e a tela de downloads quebrada no tablet [auto + manual]

- **Sintoma (31/12, iPad):** o download falhava. Na tela de downloads, os botões Todos/4K/1080p viravam pílulas gigantes e os outros filtros ficavam escondidos para o lado. Pedido junto: tirar da lista o que já baixou sem apagar o vídeo.
- **Causas encontradas (o motivo exato no iPad do usuário não foi confirmado: downloads não iam para os registros):**
  1. O servidor do FenixFlix não deixa a página ler o arquivo (CORS). O item caía em "Baixe pelo navegador", e no iPad esse link pode só abrir o vídeo. Reproduzido no site ao vivo.
  2. Se o aparelho fecha o arquivo que está sendo gravado (app em segundo plano), fechar de novo esse arquivo dava erro e ele nunca mais abria: toda tentativa falhava até recarregar. Achado no código, não reproduzido num iPad.
  3. Os grupos de filtros ficavam todos na mesma linha e não tinham CSS.
- **Correção:** fonte bloqueada é trocada sozinha por outro addon (mesma resolução, dublada se a primeira era); sem outra, volta a oferecer o navegador. Falha de gravação reabre o arquivo até 3 vezes e continua do que está mesmo gravado, sem deixar buraco. A volta da internet retoma o download. Toda falha vai para os registros ("Download falhou", com código e detalhe). Filtros em linhas, os extras em "Mais filtros e ordem", painel mais largo no tablet deitado. "Tirar da lista" / "Tirar os baixados da lista" só marcam `hidden`; o arquivo fica.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs` (testes B398). [manual] no iPad: baixar, minimizar, voltar; tirar da lista e abrir "Mostrar os que tirei da lista".

## B399 — Apagar os vídeos baixados [auto + manual]

- **Pedido (31/12):** um botão para apagar os filmes baixados. Só havia "Apagar" / "Liberar espaço" em cada item, pouco claro, e nada na página offline.
- **Feito:** "Apagar vídeo" em cada item e na página offline, e "Apagar os vídeos baixados (N · tamanho)" para todos os que aparecem na lista. Sempre pede confirmação. O que foi tirado da lista só entra se estiver sendo mostrado. A página offline avisa o app aberto em outra aba (`nuvio.downloads.deleted`), que senão gravaria a lista antiga de volta.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs`. [manual] no iPad: apagar um e apagar todos.

## B400 — iPad: "Salvar no aparelho" só pisca [auto + manual]

- **Sintoma (31/12, iPad):** tocar em "Salvar no aparelho" pisca e nada é salvo.
- **Causa provável (não confirmada no iPad; os registros existiam, mas foram lidos antes de a página `/logs` carregar):** o botão usava o download comum do navegador com um arquivo guardado no app, que é pouco confiável em app instalado na tela de início. A tela ainda marcava como salvo sem saber se salvou.
- **Limite do iOS:** a folha de compartilhar carrega o arquivo inteiro na memória (WebKit, `ShareDataReader.cpp`), então não serve para filme de GB. E o Safari não enxerga os arquivos guardados no app instalado.
- **Correção:** em iPhone/iPad, até 200 MB abre a folha de compartilhar (Salvar em Arquivos). Acima disso aparece uma caixa com "Baixar pelo Safari" (link novo do mesmo arquivo; baixa de novo) e "Tentar direto do app" (o jeito antigo). Só marca como salvo quando a folha confirma. O ZIP fica escondido no app instalado, pelo mesmo motivo. Cada tentativa vai para os registros ("Salvar no aparelho"). Computador e Android não mudam.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs`. [manual] no iPad: salvar um filme pelo Safari e uma legenda.

## B401 — iPad: Safari em loading infinito e gravação recusada [auto + manual]

- **Sintoma:** o filme grande não salva direto do app, e "Baixar pelo Safari" fica carregando sem fim.
- **Causa provável do loading (não reproduzida num iPad):** no app instalado, um link comum abre uma janela de navegador dentro do app, e não o Safari.
- **Registros do iPad:** "O Grande Truque" falhou 3 vezes em 436.207.616 de 2.434.307.986 bytes e "Medo da Verdade" em 110.592, com `InvalidStateError: Failed to write to file`. No WebKit (`FileSystemSyncAccessHandle.cpp`) esse texto é o sistema recusando a gravação, depois de a cota passar; arquivo fechado tem outro texto. Aponta para aparelho cheio (não confirmado). O número "livres" da tela era a cota do site, não o espaço do aparelho.
- **Correção:** no app instalado o link usa `x-safari-https://` (iOS 17+; a Apple não documenta). Mais duas saídas: "Baixar no VLC" e "Copiar link". "Tentar direto do app" saiu. A gravação recusada vira aviso de falta de espaço, depois de 3 tentativas de reabrir. No iPhone/iPad a tela mostra quanto está guardado no app, sem prometer espaço livre.
- **Complemento:** "Baixar pelo navegador", nas fontes que só baixam pelo Safari, ainda abria o navegador de dentro do app. Agora usa o mesmo endereço.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs`. [manual] no iPad: os três botões e "Baixar pelo navegador".

## B402 — "Baixar no VLC" baixou um aviso do ElfHosted em vez do filme [auto + manual]

- **Sintoma (31/12, iPhone):** o VLC recebeu um vídeo com "Opened on a different connection" no lugar do filme.
- **Causa:** o ElfHosted prende o link à internet que o pediu (B332). `linkToSave` dizia pedir um link novo, mas em fonte com link pronto devolvia o endereço salvo no download. Se a conexão mudou (Wi-Fi, 4G, VPN), o servidor responde com um vídeo de aviso, sem erro. Retomar um download dentro do app tinha o mesmo risco.
- **Correção:** `js/core/downloads/boundLink.js`. Para Safari, VLC e Copiar link, o app sempre consulta o addon de novo (sem o cache de 15 minutos) e acha o mesmo arquivo. No download pelo app, renova se o tamanho mostrar que é o aviso. Se ainda vier o aviso, não entrega o link: procura fonte de outro addon ou explica.
- **Limite:** se o app e o VLC saírem por conexões diferentes (VPN só em um deles), o link ainda pode ser recusado.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs`. [manual] no iPhone: apagar o aviso no VLC e tocar em "Baixar no VLC" de novo.

## B403 — FrostStream abre o player e FenixFlix mostra o FenixShield ao baixar [auto + manual]

- **Sintoma (31/12, iPhone):** o link do FrostStream abre o vídeo no Safari, sem opção de baixar. O do FenixFlix para na página do FenixShield.
- **Causa provável (servidores não consultados):** o FrostStream entrega o arquivo como vídeo para tocar, e o Safari toca. A lista de fontes só oferecia o Safari, e a dica de tocar e segurar não serve para o endereço `x-safari-https://`. O FenixShield é a proteção do próprio FenixFlix.
- **Correção:** "Baixar no VLC" e "Copiar link" também na lista de fontes e em "Esta fonte não baixa pelo app". O FenixFlix aparece com aviso, sem link para o Safari; "Baixar" procura outra fonte (B398). A proteção não é contornada.
- **Verificar:** `node --test js/core/downloads/downloads.test.mjs`. [manual] no iPhone: baixar uma fonte do FrostStream no VLC.
