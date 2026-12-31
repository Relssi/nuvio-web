# Mudanças no site

Uma entrada por envio ao GitHub (cada envio vira um deploy no Render).
A mais recente fica no topo. Cada entrada diz **o que mudou para quem usa**,
**como foi feito**, **o que alguém precisa fazer** e **o que ainda não foi testado**.

Detalhes de bugs (causa e correção) ficam em [`BUGS.md`](BUGS.md).

---

## 31/12/2026 — Botão "Mandar pro Drive"

- **O que mudou para quem usa:** nada até a preparação ser feita. Depois, as fontes do TorBox ganham "Mandar pro Drive": o TorBox envia só aquele arquivo, com o app fechado, e o VLC baixa do Drive.
- **Como foi feito:** `scripts/driveServer.mjs` conecta o Google e `js/core/downloads/driveSend.js` pede o envio ao TorBox e acompanha.
- **O que alguém precisa fazer:** o dono segue `docs/GOOGLE-DRIVE.md` uma vez (cadastro no Google e duas variáveis no Render). Depois de testar, pôr o aviso nas novidades.
- **O que ainda não foi testado:** nada com Google e TorBox de verdade; só com respostas simuladas. Falta também o login do Google dentro do app instalado no iPhone.

## 31/12/2026 — Baixar FrostStream pelo VLC e aviso no FenixFlix (B403)

- **O que mudou para quem usa:** no iPhone e no iPad, cada fonte da lista também tem "Baixar no VLC" e "Copiar link". O FenixFlix avisa que bloqueia downloads.
- **Como foi feito:** as mesmas saídas de "Salvar no aparelho" foram para a lista de fontes.
- **O que alguém precisa fazer:** fechar o app e abrir de novo; ter o VLC instalado.
- **O que ainda não foi testado:** num iPhone de verdade, com uma fonte do FrostStream.

## 31/12/2026 — "Baixar no VLC" baixava um aviso em vez do filme (B402)

- **O que mudou para quem usa:** Safari, VLC e Copiar link recebem um link pedido na hora, na internet que você está usando. Se a fonte não aceitar, o app avisa em vez de entregar um vídeo de aviso.
- **Como foi feito:** o app consulta o addon de novo e confere o tamanho antes de entregar o link. Detalhes no B402.
- **O que alguém precisa fazer:** fechar o app e abrir de novo; apagar o vídeo de aviso no VLC e baixar outra vez.
- **O que ainda não foi testado:** num iPhone de verdade.

## 31/12/2026 — "Baixar pelo navegador" abre o Safari no iPad (B401)

- **O que mudou para quem usa:** no app instalado no iPad e no iPhone, as fontes que só baixam pelo Safari agora abrem o Safari de verdade.
- **Como foi feito:** o botão usa o mesmo endereço de "Baixar pelo Safari".
- **O que alguém precisa fazer:** fechar o app e abrir de novo.
- **O que ainda não foi testado:** num iPad de verdade.

## 31/12/2026 — Guia do projeto para a IA na nuvem

- **O que mudou para quem usa:** nada no site.
- **Como foi feito:** o arquivo `CLAUDE.md` reúne regras, funcionamento, trabalho recente, assuntos abertos e armadilhas.
- **O que alguém precisa fazer:** nada. O Claude lê o arquivo ao abrir o projeto.
- **O que ainda não foi testado:** a instalação numa máquina Linux.

## 31/12/2026 — Filmes grandes no iPad e iPhone (B401)

- **O que mudou para quem usa:** "Salvar no aparelho" em filmes grandes agora abre o Safari de verdade e oferece também "Baixar no VLC" e "Copiar link". Quando o aparelho recusa a gravação, o app avisa que provavelmente falta espaço.
- **Como foi feito:** o link abre fora do app instalado, e o erro de gravação do Safari passou a ser reconhecido.
- **O que alguém precisa fazer:** fechar o app e abrir de novo; deixar livre o tamanho do filme.
- **O que ainda não foi testado:** num iPad de verdade.

## 31/12/2026 — Salvar no aparelho no iPad e iPhone (B400)

- **O que mudou para quem usa:** no iPad e no iPhone, "Salvar no aparelho" abre a folha de compartilhar em arquivos de até 200 MB. Em filmes maiores, aparece "Baixar pelo Safari", que baixa o vídeo de novo e guarda em Arquivos. O botão de ZIP some no app instalado.
- **Como foi feito:** o iOS não deixa um app da tela de início entregar arquivos de GB, então o Safari recebe um link novo do mesmo vídeo.
- **O que alguém precisa fazer:** fechar o app e abrir de novo.
- **O que ainda não foi testado:** num iPad de verdade.

## 31/12/2026 — Botão para apagar os vídeos baixados (B399)

- **O que mudou para quem usa:** cada vídeo baixado tem "Apagar vídeo", e há um botão para apagar todos os da lista. Também dá para apagar na página de downloads offline. O app sempre pergunta antes.
- **Como foi feito:** apaga a cópia guardada no app e a legenda. O que foi salvo em Arquivos continua lá.
- **O que alguém precisa fazer:** fechar o app e abrir de novo.
- **O que ainda não foi testado:** num iPad de verdade.

## 31/12/2026 — Downloads no iPad e lista mais organizada (B398)

- **O que mudou para quem usa:** se a fonte não deixa baixar pelo app (caso do FenixFlix), o app procura outra sozinho, na mesma resolução. Um download interrompido ao minimizar o app continua de onde parou. A tela de downloads foi arrumada no tablet. Cada vídeo baixado tem "Tirar da lista", e há um botão para tirar todos de uma vez: o vídeo continua no aparelho e dá para mostrar de novo.
- **Como foi feito:** troca de fonte quando o servidor bloqueia, arquivo reaberto quando o aparelho o fecha, e filtros em linhas.
- **O que alguém precisa fazer:** fechar o app no iPad e abrir de novo.
- **O que ainda não foi testado:** num iPad de verdade. Se falhar de novo, o motivo agora aparece nos registros.

## 29/12/2026 — FrostStream responde no site (B397)

- **O que mudou para quem usa:** as fontes do FrostStream passam a aparecer.
- **Como foi feito:** o site parou de mandar um cabeçalho extra nos pedidos aos addons.
- **O que alguém precisa fazer:** recarregar o site.
- **O que ainda não foi testado:** na TV.

## 29/12/2026 — FrostStream volta a mostrar fontes (B396)

- **O que mudou para quem usa:** um pedido que falha não deixa mais o addon sem responder até recarregar o site.
- **Como foi feito:** o site só manda um addon pelo nosso servidor se o servidor conseguir falar com ele.
- **O que alguém precisa fazer:** recarregar o site. O FrostStream foi ligado no perfil.
- **O que ainda não foi testado:** na TV.

## 27/12/2026 — Dublagem na TV mantém o 4K (B395)

- **O que mudou para quem usa:** a dublagem na TV não passa mais para 1080p, e se o filme estiver abaixo de 4K e houver fonte 4K, abre a 4K. Se a junção falhar, só abre uma versão dublada em 4K; se não houver, o filme segue como está.
- **Como foi feito:** o servidor junta a imagem original com a voz.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** 4K passando pelo servidor gratuito (no iPhone travou, B294). Filme que não tem 4K é dublado na qualidade que está.

## 27/12/2026 — Dublagem na TV: o servidor junta o filme e a voz (B394)

- **O que mudou para quem usa:** na TV, pedir dublagem tenta mostrar o filme com o áudio em português num vídeo só. Filme em 4K passa para 1080p. Pode levar de 1 a 2 minutos para começar. Se não der, abre a versão dublada como antes.
- **Como foi feito:** usa a junção que já existia no servidor do Hugging Face (B287–B292), abandonada no iPhone porque travava em 4K.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV e com um filme de verdade. No meio do filme, pode demorar mais para chegar ao ponto. O Hugging Face pode limitar um servidor que repassa vídeo.

## 27/12/2026 — Celular vira só controle (B393)

- **O que mudou para quem usa:** o celular não tem mais o botão "Usar este aparelho como TV". Tablet e computador continuam podendo receber o filme.
- **Como foi feito:** o site reconhece o celular e não liga o Modo TV nele, mesmo que já tenha sido ligado antes.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** em um iPhone e um tablet de verdade.

## 27/12/2026 — Na TV, dublagem troca para a versão dublada do filme (B392)

- **O que mudou para quem usa:** na TV, pedir dublagem abre a versão em português do filme, do mesmo ponto. Pedir de novo volta para a anterior. A qualidade da imagem pode mudar. O nivelamento pelo servidor não é mais tentado na TV.
- **Como foi feito:** a TV trava com um segundo áudio ao lado do filme, então agora toca um arquivo só.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV de verdade. Se a versão dublada tiver dois áudios, pode tocar em inglês.

## 27/12/2026 — Voz em português na TV como som, não como segundo vídeo (B391)

- **O que mudou para quem usa:** a dublagem na TV não deve mais parar aos poucos segundos nem travar o filme.
- **Como foi feito:** a voz era carregada num segundo vídeo escondido; TV costuma ter um só tocador de vídeo. Agora é um elemento de áudio.
- **O que alguém precisa fazer:** recarregar o site na TV e testar a dublagem.
- **O que ainda não foi testado:** na TV de verdade.

## 27/12/2026 — TV não fica travada com a dublagem (B390)

- **O que mudou para quem usa:** se o filme congelar na TV com a dublagem ligada, em 8 segundos a voz é desligada, o som original volta e o filme continua.
- **Como foi feito:** uma vigia na TV percebe o filme parado.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV de verdade. Isso destrava o filme, não faz a dublagem funcionar nesse vídeo.

## 27/12/2026 — Banner do filme de volta no controle (B389)

- **O que mudou para quem usa:** o fundo do controle voltou a ser o banner do filme desfocado.
- **Como foi feito:** removido o fundo liso com brilho vermelho.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade.

## 27/12/2026 — Volta ao controle e lista de aparelhos (B388)

- **O que mudou para quem usa:** ao voltar para o app, o celular retorna direto para a última TV; a lista de espelhar mostra essa TV e recolhe as outras; a tela abre com animação.
- **Como foi feito:** o celular tenta a última TV assim que abre, por alguns segundos, sem esperar a conta.
- **O que alguém precisa fazer:** recarregar o site no celular e conectar uma vez.
- **O que ainda não foi testado:** no iPhone de verdade. Não consegui reproduzir a queda aqui, então a causa não está confirmada.

## 27/12/2026 — Tela do filme mais limpa (B387)

- **O que mudou para quem usa:** saiu o botão do olho (marcar como visto); o de espelhar é o último, ao lado dos outros ícones; o trailer só toca ao apertar o botão dele.
- **Como foi feito:** o trailer automático foi desligado na tela do filme. A opção de trailer automático nos Ajustes não vale mais para essa tela.
- **O que alguém precisa fazer:** recarregar o site.
- **O que ainda não foi testado:** na TV e no iPhone de verdade.

## 27/12/2026 — Resolução no controle (B386)

- **O que mudou para quem usa:** abaixo do título aparece a resolução que a TV está tocando (ex.: 1080p), no lugar de "Transmitindo para TV".
- **Como foi feito:** a TV informa o tamanho da imagem ao celular.
- **O que alguém precisa fazer:** recarregar o site na TV e no celular.
- **O que ainda não foi testado:** no iPhone e na TV de verdade. HDR não é mostrado, o navegador não informa.

## 27/12/2026 — Controle animado (B385)

- **O que mudou para quem usa:** os botões entram em sequência, respondem ao toque com um "pulo", o play pulsa enquanto o filme roda.
- **Como foi feito:** animações leves; respeitam a opção "reduzir movimento" do celular.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade.

## 27/12/2026 — Controle com visual novo (B384)

- **O que mudou para quem usa:** o controle do celular segue o desenho enviado: botões em 3 colunas, barras mais grossas, nome da TV no topo.
- **Como foi feito:** só o visual mudou; os botões fazem o mesmo de antes.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade. O "4K HDR" do desenho não entrou porque o app não sabe a qualidade do que está na TV.

## 27/12/2026 — Nivelar sem TorBox (B383)

- **O que mudou para quem usa:** Nivelar e Noite passam a funcionar também em fontes que o TorBox não converte. Leva alguns segundos para ligar.
- **Como foi feito:** o servidor do site converte só o som; a imagem continua vindo direto da fonte.
- **O que alguém precisa fazer:** recarregar o site e escolher o nível de novo em cada filme.
- **O que ainda não foi testado:** na TV de verdade, um filme inteiro e o consumo de banda do plano grátis do Render. Nem toda fonte funciona.

## 27/12/2026 — TV maior e só como receptora (B381, B382)

- **O que mudou para quem usa:** no navegador da TV tudo aparece 20% maior. O botão de espelhar na TV mostra só o código dela; a TV não vira mais controle.
- **Como foi feito:** a TV desenha a tela numa base menor; o Modo TV fica sempre ligado nela.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV de verdade, inclusive as telas de filme, player e ajustes no tamanho novo.

## 27/12/2026 — Trocar fonte volta para o controle (B380)

- **O que mudou para quem usa:** depois de escolher outra fonte, o celular volta para o controle aberto, não para a tela inicial.
- **Como foi feito:** o controle reabre quando o filme é enviado à TV.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone e na TV de verdade.

## 27/12/2026 — Tela de espelhar nova (B379)

- **O que mudou para quem usa:** a janela de espelhar segue o desenho enviado: aparelhos em cartões, código em quatro caixas e o Modo TV embaixo. No celular sobe de baixo; no computador e na TV fica centralizada.
- **Como foi feito:** janela redesenhada. O campo de nome saiu do Modo TV; o nome se troca em "Renomear".
- **O que alguém precisa fazer:** recarregar o site.
- **O que ainda não foi testado:** no iPhone e na TV de verdade, e conectar por código.

## 27/12/2026 — Botão de espelhar abre no lugar certo (B378)

- **O que mudou para quem usa:** no celular, a janela de espelhar abre no topo, sem descer sozinha.
- **Como foi feito:** o foco automático (usado pelas setas da TV) não roda mais no celular.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade; a causa é provável.

## 27/12/2026 — Tela de Legendas no celular (B377)

- **O que mudou para quem usa:** os ajustes de sincronia e tamanho não ficam mais um em cima do outro, e a lista mostra só algumas legendas em português e inglês (mais a que estiver em uso).
- **Como foi feito:** a TV manda ao celular uma lista curta.
- **O que alguém precisa fazer:** recarregar o site na TV e no celular.
- **O que ainda não foi testado:** na TV e no iPhone de verdade.

## 27/12/2026 — Botões ligados em vermelho e "Ligando" corrigido (B376)

- **O que mudou para quem usa:** no controle, fica vermelho o que está ligado no filme (legenda, formato, nivelar, velocidade, tela cheia, dublar, converter). O "Nivelar" não fica mais preso em "Ligando…": quando não dá, aparece o motivo.
- **Como foi feito:** a TV passa a informar ao celular o que está ligado de verdade.
- **O que alguém precisa fazer:** recarregar o site na TV e no celular.
- **O que ainda não foi testado:** na TV e no iPhone de verdade.

## 27/12/2026 — Barras do controle preenchidas em vermelho (B375)

- **O que mudou para quem usa:** nas barras de tempo e volume, a parte já percorrida aparece em vermelho.
- **Como foi feito:** corrigida uma regra que impedia a barra de receber o valor do progresso.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade.

## 27/12/2026 — Sem banner de descanso no celular (B374)

- **O que mudou para quem usa:** parado no celular, o app não passa mais banners de filmes na tela. Na TV continua igual.
- **Como foi feito:** o modo de descanso é ignorado na tela de celular.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade.

## 27/12/2026 — Controle volta sozinho (B373)

- **O que mudou para quem usa:** ao sair do app e voltar, o celular reconecta à TV que estava usando e reabre o controle.
- **Como foi feito:** o celular lembra a última TV por 12 horas.
- **O que alguém precisa fazer:** recarregar o site no celular e na TV.
- **O que ainda não foi testado:** no iPhone e na TV de verdade.

## 27/12/2026 — Fim do filme sem interrupção (B372)

- **O que mudou para quem usa:** a tela que encolhe o filme e sugere outro só aparece no último minuto.
- **Como foi feito:** um limite no cálculo do momento de entrada.
- **O que alguém precisa fazer:** recarregar o site na TV e no celular.
- **O que ainda não foi testado:** assistindo ao fim de um filme na TV.

## 26/12/2026 — Ícones de Dublar e Converter

- **O que mudou para quem usa:** "Converter" (alto-falante com setas de troca) e "Dublar" (balão de fala) têm desenho próprio.
- **Como foi feito:** dois ícones novos no controle.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade.

## 26/12/2026 — Botão Converter funciona (B371)

- **O que mudou para quem usa:** se o vídeo estiver mudo, até na TV, toque em "Converter".
- **Como foi feito:** o mesmo arquivo passa a vir do TorBox com o som convertido, do mesmo ponto.
- **O que alguém precisa fazer:** recarregar o site no celular e na TV. Precisa do plano Pro do TorBox.
- **O que ainda não foi testado:** na TV com um filme Dolby real.

## 26/12/2026 — Controle mais suave e botões novos (B367–B368)

- **O que mudou para quem usa:** as barras de tempo e volume não piscam mais; "Dublar", "Converter" e "Trocar fonte" são botões quadrados (vermelho = ligado); o botão "Parar" saiu; minimizar e desconectar viraram ícones. O nome novo da TV aparece na hora e o "Renomear" virou um lápis (B370).
- **Como foi feito:** o controle segura a posição escolhida até a TV confirmar.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade.

## 26/12/2026 — Som Dolby no computador e Android (B366)

- **O que mudou para quem usa:** filmes com som Dolby voltam a ter som no Chrome, Brave e Android. Na TV nada muda.
- **Como foi feito:** o site pede ao TorBox o áudio convertido quando o navegador não toca Dolby.
- **O que alguém precisa fazer:** recarregar o site. Precisa do plano Pro do TorBox.
- **O que ainda não foi testado:** com um filme Dolby real na sua conta.

## 26/12/2026 — Tempo e volume no controle (B364)

- **O que mudou para quem usa:** ao arrastar a barra aparece o tempo acima da bolinha; o volume mostra a porcentagem; "Tela cheia" virou um botão quadrado junto dos outros. Ajustes e Biblioteca saíram de vez da barra de baixo (B365); ficam no perfil.
- **Como foi feito:** o controle atualiza o número a cada movimento do dedo.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** no iPhone de verdade.

## 26/12/2026 — Renomear aparelhos (B363)

- **O que mudou para quem usa:** dá para renomear as TVs e o próprio aparelho na janela de Controle.
- **Como foi feito:** o nome fica salvo na TV, então todos os celulares veem o mesmo.
- **O que alguém precisa fazer:** recarregar o site no celular e na TV. A TV precisa estar com o site aberto para ser renomeada.
- **O que ainda não foi testado:** em aparelhos de verdade.

## 26/12/2026 — Mesmo Wi-Fi, legenda em português, textos e autoplay (B360–B362)

- **O que mudou para quem usa:** o celular só conecta sozinho na TV do mesmo Wi-Fi; a legenda começa em português; textos em inglês traduzidos e tutorial atualizado; o autoplay obedece aos Ajustes. A chave "Converter áudio" do controle continua desativada: o conversor do servidor não está ligado.
- **Como foi feito:** o servidor compara o endereço de internet da TV e do celular.
- **O que alguém precisa fazer:** recarregar o site no celular e na TV. Quem usa o Retransmissor Privado do iCloud pode precisar escolher a TV na lista.
- **O que ainda não foi testado:** em aparelhos de verdade.

## 26/12/2026 — Conversão de áudio no controle (B359)

- **O que mudou para quem usa:** o controle do celular tem a chave "Converter áudio (Dolby, DTS)".
- **Como foi feito:** liga a opção já existente dos Ajustes e pede o áudio convertido ao servidor para o vídeo que está tocando.
- **O que alguém precisa fazer:** recarregar o site no celular e na TV.
- **O que ainda não foi testado:** com a TV e um vídeo Dolby de verdade.

## 26/12/2026 — Downloads de volta à barra (B358)

- **O que mudou para quem usa:** no celular, Downloads é um botão fixo da barra de baixo e saiu do menu do perfil.
- **Como foi feito:** o controle continua no centro, com o mesmo espaço dos dois lados.
- **O que alguém precisa fazer:** recarregar o site.
- **O que ainda não foi testado:** num celular de verdade.

## 26/12/2026 — Controle do celular mais claro (B356)

- **O que mudou para quem usa:** o ajuste de legenda fica dentro de "Legendas"; "Imagem" agora se chama "Formato"; a chave de dublagem aparece sempre; tocar no botão do meio da barra abre o controle (antes abria a busca), agora chamado "Controle".
- **Como foi feito:** a lista de legendas pede também os ajustes à TV.
- **O que alguém precisa fazer:** recarregar o site no celular e na TV.
- **O que ainda não foi testado:** com a TV de verdade.

## 26/12/2026 — Dublagem sempre avisa o resultado (B355)

- **O que mudou para quem usa:** se a dublagem não entrar, aparece "A dublagem não entrou" com o motivo e como tentar de novo; no celular tem um botão, e o controle remoto também mostra.
- **Como foi feito:** ao fim de cada pedido o player confere se a voz ligou.
- **O que alguém precisa fazer:** recarregar o site.
- **O que ainda não foi testado:** na TV e no celular de verdade.

## 26/12/2026 — Barra do celular e menu do perfil (B354)

- **O que mudou para quem usa:** a barra de baixo tem Início, o controle no centro (vermelho quando conectado) e Buscar. Tocar no avatar abre Trocar de perfil, Minha biblioteca, Downloads, Addons (só João) e Ajustes. A Home ganhou o carrossel "Minha lista".
- **Como foi feito:** os botões saem da barra só quando a Home tem o avatar; em outros formatos de Home a barra continua como antes.
- **O que alguém precisa fazer:** recarregar o site no celular.
- **O que ainda não foi testado:** num celular de verdade.

## 26/12/2026 — Downloads na barra de navegação (B353)

- **O que mudou para quem usa:** o botão Downloads deixou de flutuar: entra na barra de baixo (ou no menu lateral), com um anel que mostra o progresso.
- **Como foi feito:** o botão é colocado na barra que estiver na tela; em telas sem barra, aparece um aviso pequeno só enquanto está baixando.
- **O que alguém precisa fazer:** recarregar o site.
- **O que ainda não foi testado:** num celular de verdade.

## 26/12/2026 — Episódio parava antes do fim na TV (B352)

- **O que mudou para quem usa:** na TV o episódio não pausa mais 1 minuto e meio antes de acabar, então o próximo pode começar.
- **Como foi feito:** o site deixou de abrir, na TV, um segundo vídeo escondido para adiantar o episódio seguinte.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV de verdade.

## 26/12/2026 — Dublagem automática na TV (B351)

- **O que mudou para quem usa:** na TV a dublagem automática volta a carregar, mostra o aviso de carregamento e, se não der, diz que não deu.
- **Como foi feito:** o navegador da TV não tinha um recurso que o site usa para limitar o tempo das consultas; o site agora traz esse recurso.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV de verdade.

## 26/12/2026 — Controle do celular com as opções da TV (B350)

- **O que mudou para quem usa:** no celular dá para ligar a dublagem automática (e deixar sempre ligada), acertar a sincronia e o tamanho da legenda, mudar o formato da imagem, melhorar gravação de cinema, pular para um capítulo e escolher o episódio.
- **Como foi feito:** o controle pede essas listas para a TV e manda a escolha de volta; os botões ficam numa grade e a tela rola quando não cabe.
- **O que alguém precisa fazer:** recarregar o site na TV **e** no celular.
- **O que ainda não foi testado:** com TV e celular de verdade. Assistir junto ainda só se abre pela TV.

## 26/12/2026 — Janela Qualidade e idioma na TV (B349)

- **O que mudou para quem usa:** na TV a janela volta a ficar organizada.
- **Como foi feito:** o visual deixou de depender de recursos que o navegador da TV não entende.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV de verdade.

## 26/12/2026 — Player na TV e controle pelo celular (B347, B348)

- **O que mudou para quem usa:** na TV, a barra de progresso ocupa a largura toda e os botões ficam no lugar; o controle pelo celular reconecta sozinho e não perde o toque quando o servidor reinicia.
- **Como foi feito:** o navegador da TV (Chrome 63) não entende um recurso de layout, então ele ganhou um layout próprio; o celular percebe quando a ligação morreu e abre outra.
- **O que alguém precisa fazer:** recarregar o site na TV **e** no celular.
- **O que ainda não foi testado:** na TV e no celular de verdade.

## 26/12/2026 — Fim de episódio, vídeo que não abre e catálogo (B344, B345, B346)

- **O que mudou para quem usa:** episódio que trava nos minutos finais passa para o próximo depois de 10 segundos; vídeo que não abre é tentado de novo antes de mostrar erro; catálogo aparece com a última lista boa quando o addon falha.
- **Como foi feito:** o player percebe o relógio parado perto do fim; o servidor guarda os catálogos na memória.
- **O que alguém precisa fazer:** recarregar o site.
- **O que ainda não foi testado:** na TV de verdade.

## 25/12/2026 — Tela cheia na TV (B342, B343)

- **O que mudou para quem usa:** a TV entra em tela cheia no primeiro botão apertado no controle dela. Se ainda não entrou, ao apertar tela cheia no celular, a TV mostra "Pressione OK para tela cheia"; é preciso apertar OK no controle da TV.
- **Como foi feito:** o site confere se a tela cheia realmente entrou.
- **O que alguém precisa fazer:** recarregar o site na TV.
- **O que ainda não foi testado:** na TV de verdade.

## 25/12/2026 — Tamanho da tela e próximo episódio na TV (B340, B341)

- **O que mudou para quem usa:** no navegador da TV as telas e o player passam a caber na tela, e o próximo episódio começa sozinho quando o filme veio do celular.
- **Como foi feito:** o zoom do computador agora vale para o navegador da TV; a TV carrega a lista completa de episódios.
- **O que alguém precisa fazer:** recarregar o site na TV e no celular.
- **O que ainda não foi testado:** na TV de verdade.

## 25/12/2026 — Log do servidor também online (B339)

- **O que mudou para quem usa:** nada na tela. Os registros em `/logs` agora incluem os do servidor.
- **Como foi feito:** `logServer.mjs` copia o que o servidor imprime, além de erros, pedidos lentos, reinícios e quedas.
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** no Render. O log de compilação do Render e o encerramento por falta de memória não são capturados por dentro.

## 25/12/2026 — Modo leve na TV e registro automático (B337, B338)

- **O que mudou para quem usa:** na TV, o player desliga os extras pesados. Erros e quedas de qualquer aparelho vão sozinhos para o servidor, e a página `/logs` (atrás da senha do site) mostra cada um.
- **Como foi feito:** `liteMode.js` vale em navegador de TV, na tela controlada por celular e por 7 dias num aparelho cuja página caiu. `remoteLog.js` junta telas, comandos do controle, eventos do vídeo, erros, travadas e amostras de memória. `logServer.mjs` guarda no Supabase Storage (bucket privado `diagnostico`, criado sozinho) por 30 dias.
- **O que alguém precisa fazer:** recarregar o site na TV e no celular. Nada no Render, desde que `NUVIO_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `NUVIO_PASSWORD` já estejam lá. Quem tem a senha do site consegue ler os registros, que incluem o título do que foi visto.
- **O que ainda não foi testado:** a TV de verdade e a gravação no Supabase. A causa da queda é uma suspeita, sem registro da TV que a confirme.

## 22/12/2026 — Verificação das faixas e áudio AAC no Render (B336)

- O site verifica as etiquetas das trilhas reais com ffprobe e lista codec, idioma e canais. Ao precisar de conversão, recebe apenas o áudio AAC sincronizado com o vídeo da fonte. A sondagem roda em paralelo, com cache por arquivo do torrent.
- Downloads solicitados ao conversor recebem MP4 com vídeo copiado e trilhas de áudio compatíveis. A confirmação da fala e do sotaque exige análise semântica, portanto etiquetas sem confirmação ou contraditórias ficam sinalizadas.
- Testes locais conferem a faixa AAC, os fragmentos HLS somente de áudio, o vídeo copiado sem alteração de pacotes e a reutilização da sondagem. Ainda falta validar com fontes reais no Render e nos navegadores físicos.

## 22/12/2026 — Biblioteca de downloads offline (B335)

- **O que mudou para quem usa:** o PWA abre os vídeos baixados no próprio app mesmo sem conexão. A biblioteca mostra os arquivos concluídos que estão disponíveis, permite assistir e salvar no aparelho com o título da mídia e a extensão correta.
- **Como foi feito:** o service worker guarda a interface offline, os vídeos permanecem no OPFS e o índice conserva todos os downloads. Fontes que permitem leitura sem suporte a intervalos também podem ser baixadas para o armazenamento do app.
- **O que alguém precisa fazer:** abrir o site atualizado pelo menos uma vez com internet para instalar a interface offline.
- **Ainda não testado:** reprodução offline em cada aparelho físico. Downloads externos dependem do navegador e não integram o armazenamento local do app.

## 21/12/2026 — Instalação como PWA (B334)

- **O que mudou para quem usa:** o Vip's Club pode ser instalado pelo navegador, inclusive na tela de login. Ao abrir sem conexão, mostra uma página simples para tentar de novo.
- **Como foi feito:** o manifesto ganhou identidade estável. O servidor permite acesso público apenas aos arquivos de instalação e ícones. O service worker mantém as navegações online e responde somente quando a conexão falha. Login, links de vídeo, TorBox, atualizações e downloads continuam usando a infraestrutura existente.
- **Ainda não testado:** instalação e reprodução em iPhone, Android e desktop reais.

## 21/12/2026 — Downloads de episódios e ordem dos addons (B333)

- **O que mudou para quem usa:** cada episódio disponível tem um botão Baixar. O botão Baixar temporada abre a escolha de uma qualidade para todos os episódios. Em Configurações de reprodução, Respeitar ordem dos addons permite usar a lista do próprio addon.
- **Como foi feito:** a fila preserva a resolução escolhida para a temporada e avisa quando um episódio está indisponível nessa qualidade. A opção de ordem dos addons desativa a classificação por qualidade e idioma do Nuvio nas listas de fontes.
- **Ainda não testado:** um download completo de temporada e o controle remoto em aparelhos reais.

## 21/12/2026 — AIOStreams no ElfHosted e botão Escolher fonte (B332)

- **O que mudou para quem usa:** as consultas do ElfHosted saem pela conexão do próprio aparelho. Ao abrir um filme ou episódio, há um botão **Escolher fonte** que abre a lista de addons e arquivos, inclusive ao retomar. Os avisos em vídeo enviados pelo addon aparecem no registro de problemas quando impedirem a reprodução.
- **Como foi feito:** retirado o cabeçalho opcional que o ElfHosted não aceita; consultas e links desse domínio ficam fora do proxy remoto. Links vinculados à conexão são renovados ao reabrir o título e a lista de fontes rejeitadas é limpa uma vez. Detalhes no B332.
- **O que alguém precisa fazer:** reabrir o app depois que a atualização chegar.
- **Ainda não testado:** reprodução com a configuração particular do AIOStreams no app publicado e nos aparelhos reais.

## 21/12/2026 — Busca melhor, filtro por serviço, Ver mais e mais opções de download (B329, B330, B331)

- **O que mudou para quem usa:**
  - **Busca:** mostra primeiro o que você quis dizer. "duna" traz os filmes Duna antes de títulos parecidos sem relação, e "o rei leão" traz os Rei Leão primeiro.
  - **Descobrir:**
    - Novo filtro **Serviço** (Netflix, Prime Video, Disney+, HBO Max, Apple TV+, Globoplay, Paramount+, Crunchyroll, MUBI, Claro video), com o que está no Brasil e os mais populares primeiro.
    - Botão **Ver mais** no fim da lista.
    - "Nº de críticas" não deixa mais a tela vazia.
  - **Janela de fontes:** abre na página do addon que está tocando, com a fonte destacada; trocar para outro addon muda a página.
  - **Downloads:**
    - ▶ Testar antes de baixar.
    - Assistir no app com legenda PT-BR.
    - Temporada inteira.
    - Legenda salva junto.
    - Apagar os já assistidos: botão, ou sozinho se ligar a chave, que vem desligada.
    - Troca automática de fonte se o link falhar.
    - Salvar todos no aparelho.
    - Arquivo com o nome do filme ou do episódio.
- **Como foi feito:** a busca pergunta ao TMDB quais títulos são populares. O filtro de serviço usa a lista do TMDB para o Brasil. Detalhes no B329, B330 e B331.
- **O que alguém precisa fazer:** nada; recarregar o site depois do deploy.
- **Ainda não testado:**
  - Com os addons de vocês (o teste teve só o Cinemeta).
  - Com o TorBox e num iPhone/Android de verdade.

## 21/12/2026 — Download com o app minimizado no iPhone (B328)

- **O que mudou para quem usa:** no iPhone o download continua com o site minimizado ou a tela bloqueada; a tela de bloqueio mostra "Baixando … %" com botão de pausar. Dá para desligar em "Continuar com o app minimizado", no rodapé do painel. Cada opção tem também "Baixar pelo Safari", que usa o download do próprio iPhone e vai direto para Arquivos. Corrigido o nome do filme que ficava por cima dos filtros no painel.
- **Como foi feito:** um som mudo toca enquanto algo baixa, para o iPhone não pausar a página. Detalhes no B328.
- **O que alguém precisa fazer:** nada. Se a música de outro app parar ao baixar, é esse som; dá para desligar na chave.
- **Ainda não testado:** num iPhone de verdade com a tela bloqueada.

## 21/12/2026 — Baixar sem abrir o filme e painel novo (B327)

- **O que mudou para quem usa:** o **Baixar** da página do filme ou série agora procura as fontes, confere os links e mostra a lista de downloads sem abrir o player. O painel ficou como o dos apps de streaming: lateral no computador, tablet e TV, e uma folha embaixo no celular, com filtros (4K, 1080p, 720p, PT-BR), espaço livre no aparelho e **Gerenciar downloads**. Corrigido o arquivo que saía como `.bin` no iPhone: agora sai `.mp4` ou `.mkv` de verdade.
- **Como foi feito:** o app lê o início do arquivo para saber o formato. Detalhes no B327.
- **O que alguém precisa fazer:** nada. Downloads já salvos como `.bin` podem ser renomeados para `.mp4`.
- **Ainda não testado:** no iPhone depois da correção, e a busca de fontes da página com o TorBox de verdade. Download com o app minimizado não é garantido: o navegador pode pausar (veja o B327).

## 21/12/2026 — Downloads com fila, progresso e retomada (B326)

- **O que mudou para quem usa:** ao tocar num download, ele entra numa fila com barra de progresso, velocidade e tempo que falta. Dá para pausar, continuar e cancelar. Se a conexão cair ou você fechar a página, ele continua de onde parou. Quando termina, toque em **Salvar no aparelho**. O botão **Downloads** aparece no canto quando há algo na lista. O "Mais leve" agora foge de Remux, áudio sem perda e HDR, e prefere HEVC.
- **Como foi feito:** o app baixa em pedaços (4 ao mesmo tempo) para o armazenamento privado do navegador e depois entrega o arquivo. Detalhes no B326.
- **O que alguém precisa fazer:** nada; recarregar o site depois do deploy. Deixe a página aberta enquanto baixa (no iPhone, a tela fica ligada sozinha).
- **Ainda não testado:** com o TorBox de verdade e no iPhone/Android. Se o TorBox não deixar o app ler o arquivo, o item mostra "Baixar pelo navegador" (o jeito antigo).

## 20/12/2026 — Nivelado acha o torrent no link do addon (B325)

- **O que mudou para quem usa:** o volume nivelado funciona em mais fontes de addon que antes davam "não está no seu TorBox".
- **Como foi feito:** o app lê o código do torrent dentro do link do addon. Detalhes no B325.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com a fonte real que deu o erro.

## 20/12/2026 — Nivelado mais forte (B324)

- **O que mudou para quem usa:** com "Nivelado", a fala sobe e explosões e estrondos ficam bem mais baixos. "Noite" ficou ainda mais forte.
- **Como foi feito:** compressor mais forte, mais voz e um limitador no fim. Detalhes no B324.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** ouvido num filme de verdade.

## 20/12/2026 — Volume nivelado funciona com filmes fora do TorBox (B323)

- **O que mudou para quem usa:** ao ligar "Nivelado" ou "Noite", se o filme não estiver no seu TorBox, o app adiciona ele sozinho e liga o volume. Isso só acontece quando você clica no nível.
- **Como foi feito:** o app adiciona o torrent ao TorBox apenas se ele já estiver pronto lá, sem baixar nada novo. Detalhes no B323.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com o TorBox real no Render.

## 20/12/2026 — Chega de propaganda no lugar do episódio (B322)

- **O que mudou para quem usa:** quando o Meteor não tem o título, o app não toca mais um clipe aleatório nem fica reiniciando o episódio: ignora essa fonte falsa e vai para a próxima de verdade.
- **Como foi feito:** o app descarta, antes de escolher, as fontes cujo texto diz "No releases were found" e parecidos. Detalhes no B322.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com o Meteor de verdade no Render.

## 20/12/2026 — Conexões abertas antes (B321)

- **O que mudou para quem usa:** fontes, pôsteres e catálogo começam a carregar um pouco antes na abertura do site.
- **Como foi feito:** dicas `preconnect` no `index.html`. Detalhes no B321.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** ganho medido no Render; localmente não aparece porque o ruído é maior que o ganho.

## 20/12/2026 — Carregamento mais rápido (B320)

- **O que mudou para quem usa:** o site abre mais rápido nas visitas seguintes, porque imagens, fontes e bibliotecas de vídeo ficam guardadas no navegador. Depois de uma atualização, a primeira abertura também não espera mais o servidor comprimir o script.
- **Como foi feito:** cache de 1 h para arquivos de `/assets/` (menos scripts de runtime) e compressão assíncrona com aquecimento na subida do servidor. Detalhes no B320.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** no Render de verdade; as travadas da Home (B270) não foram mexidas, e não achei ganho provado ali.

## 20/12/2026 — Som das gravações de cinema com chave própria e voz mais clara (B319)

- **O que mudou para quem usa:** na engrenagem, as gravações de cinema agora têm duas chaves: "Melhorar imagem da gravação" (ligada) e "Melhorar som da gravação" (desligada até você ligar). Ligado, o som deixa a voz mais presente e clara, devolve graves e agudos e fica mais aberto.
- **Como foi feito:** o servidor troca a redução de ruído por uma equalização que recupera o timbre do microfone da sala. Detalhes no B319.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com uma gravação de verdade, no iPhone e na TV.

## 20/12/2026 — Melhorar gravações de cinema (B318)

- **O que mudou para quem usa:** filmes gravados no cinema (CAM, HDCAM, TS) agora são tratados sozinhos: a imagem é aumentada para a tela do cinema, fica com mais contraste e cor, e o som da sala (ronco, eco) é limpo com as falas mais altas. Há uma chave "Melhorar gravação de cinema" na engrenagem, que só aparece nesses filmes e vem ligada.
- **Como foi feito:** o servidor da dublagem acha onde está a tela e limpa o som; o app aplica o zoom e a melhora da imagem. Detalhes no B318.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com um filme gravado de verdade, no iPhone e na TV.

## 20/12/2026 — Série volta ao addon em que estava sendo assistida (B316)

- **O que mudou para quem usa:** ao dar play de novo numa série, o app espera o addon em que você estava assistindo (por exemplo o Fênix Flix) em vez de pegar outro mais rápido, que podia ser em inglês ou uma propaganda.
- **Como foi feito:** o play automático espera até 8 s pelo addon lembrado, e a corrida de fontes não troca uma fonte desse addon por outra. Detalhes no B316.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com o Fênix Flix de verdade. O travamento perto do fim do episódio ainda está sendo investigado.

## 20/12/2026 — Aviso na dublagem de outra versão do filme (B315)

- **O que mudou para quem usa:** quando a dublagem é de outra versão do filme (duração diferente), aparece por 10 s no alto da tela um aviso: "A dublagem e o filme têm duração diferente. Em alguma parte do filme a dublagem pode falhar por um momento, mas volta ao normal sozinha."
- **Como foi feito:** o aviso entra no lugar do "Dublagem ligada" só quando o servidor mediu a dublagem em trechos (outra versão). Detalhes no B315.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** no iPhone de verdade.

## 20/12/2026 — Janela da dublagem sem pisca, voz mais em cima da boca e medida mais rápida (B314)

- **O que mudou para quem usa:**
  - O círculo da janela da dublagem gira sem piscar.
  - A voz fica mais em cima da boca: o ajuste começa a partir de 40 ms de diferença (era 70 ms).
  - Uma dublagem de outra versão do filme (com cenas a mais ou a menos) é medida mais rápido, porque o servidor lê cerca da metade do que lia.
- **Como foi feito:**
  - A janela muda as linhas no lugar em vez de refazer a lista.
  - Os pontos de conferência do filme são procurados até 3 min longe, e a conferência repetida em x1.0010 saiu.
  - Detalhes no B314.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu faço).
- **Ainda não testado:** no iPhone de verdade e com o Tigre de Papel de verdade.

## 20/12/2026 — Botões do player no tablet (B313)

- **O que mudou para quem usa:** no tablet, a barra do player volta a ter o título à esquerda, o Play no meio e os botões à direita. Antes ficava tudo amontoado no meio, com o Play em cima do download.
- **Como foi feito:** uma regra de estilo feita para o celular também valia no tablet. Agora vale só no celular. Detalhes no B313.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** no tablet de verdade. Foi testado no navegador, nos tamanhos de tablet e de celular.

## 20/12/2026 — A janela da dublagem mostra as etapas de verdade (B312)

- **O que mudou para quem usa:** a janela "Configurando sua dublagem" não fica mais parada em 0%. Ela lista as etapas e marca cada uma quando termina: abrir a dublagem no TorBox, conferir a língua, encaixar a voz no filme, preparar o áudio e carregar. Na etapa mais longa aparece o que o servidor está fazendo naquela hora (por exemplo "conferindo pontos do filme (2 de 4)") e há quantos segundos. Quando uma dublagem não serve, aparece "tentando outra dublagem".
- **Como foi feito:** o servidor guarda a etapa de cada medida e o site pergunta a cada 1,5 s. As porcentagens que subiam sozinhas, por estimativa, saíram. Detalhes no B312.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu faço).
- **Ainda não testado:** no iPhone de verdade.

## 20/12/2026 — Dublagem de outra versão em filmes com muito diálogo (B311)

- **O que mudou para quem usa:** a dublagem de outra versão do filme tem bem mais chance de funcionar em filmes com muito diálogo, como o Tigre de Papel, onde o servidor desistia. Onde o corte cai no meio de um diálogo, toca o som original do filme por um trecho, em vez de arriscar a voz fora de lugar.
- **Como foi feito:** o servidor não lê mais a mesma parte da dublagem duas vezes. Um pedaço só com diálogo não é mais tomado como o lugar do corte. Quando o tempo aperta, o mapa termina com o que achou, em vez de falhar. Detalhes no B311.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu faço).
- **Ainda não testado:** com o Tigre de Papel de verdade, no iPhone de verdade.

## 20/12/2026 — Dublagem de outra versão do filme (B310)

- **O que mudou para quem usa:** no iPhone e na TV, uma dublagem de outra versão do filme (com uma cena a mais ou a menos) agora pode tocar sincronizada, em vez de ser descartada. Nas cenas que a dublagem não tem, toca o som original do filme.
- **Como foi feito:** o servidor faz um mapa dos cortes: acha onde o atraso muda e monta a voz trecho por trecho no tempo do filme. Onde o som não deixa ter certeza do corte, fica o som original, para a voz nunca ficar fora de lugar. A medida desse tipo de dublagem demora mais (até uns 3 minutos). Detalhes no B310.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu faço).
- **Ainda não testado:** com um filme de verdade de outra montagem, no iPhone de verdade.

## 20/12/2026 — Servidor de dublagem para as medidas que sobram (B309)

- **O que mudou para quem usa:** depois que a dublagem entra, o servidor não fica mais medindo as outras vozes de reserva. Ele fica livre para o áudio que está tocando e para a próxima pessoa.
- **Como foi feito:** cada medida tem um nome. Quando a procura acaba, o app pede ao servidor para parar as medidas desses nomes, e elas param na próxima leitura. Detalhes no B309.
- **O que alguém precisa fazer:** nada. O servidor foi atualizado junto.
- **Ainda não testado:** no iPhone de verdade.

## 20/12/2026 — Aviso claro quando a dublagem automática não dá (B308)

- **O que mudou para quem usa:** quando a dublagem automática não funciona num filme, aparece "Dublagem automática indisponível. Confira se há uma fonte com dublagem nativa", em vez de uma mensagem técnica ou de nada. O sininho não mostra mais uma falha falsa depois de a dublagem já ter entrado.
- **Como foi feito:** todas as saídas de falha da dublagem automática usam a mesma frase. A falha de uma voz medida ao lado de outra só é registrada enquanto a procura continua. Os 3 testes de toque no vídeo estavam desatualizados (o app está certo) e foram corrigidos. Detalhes no B308.
- **O que alguém precisa fazer:** nada. O servidor não mudou.
- **Ainda não testado:** no iPhone de verdade.

## 20/12/2026 — Filme em 4K abre no iPhone; dublagem não perde tempo com a mesma voz (B307)

- **O que mudou para quem usa:** um filme cujo arquivo o iPhone não abre (como o Tigre de Papel em 4K) agora abre pela versão convertida do TorBox, em vez de dar erro. Na dublagem, a mesma voz que aparece em vários add-ons é testada uma vez só, e uma dublagem de outra versão do filme é largada mais cedo, então a próxima é testada antes.
- **Como foi feito:** o app guarda a versão convertida do TorBox mesmo quando o TorBox manda tocar o arquivo direto, e usa ela quando o arquivo não abre. A voz é reconhecida pelo arquivo no TorBox, não pelo link. O servidor para de conferir uma voz quando já não dá para ela bater. Detalhes no B307.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu faço).
- **Ainda não testado:** no iPhone de verdade. O Tigre de Papel não tem dublagem que combine com estas versões do filme: as que existem são de outra montagem (116 min e 107 min, contra 114 min do filme).

## 20/12/2026 — iPhone: dublagem em português de volta, e mais rápida (B306)

- **O que mudou para quem usa:** no iPhone a dublagem era medida certinha, mas ficava em inglês. Agora ela fica tocando o tempo todo, como antes, com o filme mudo. A dublagem também entra mais rápido: quatro vozes são testadas ao mesmo tempo e a primeira pronta já entra, e cada medida ficou umas duas vezes mais rápida.
- **Como foi feito:** o iPhone não carrega um vídeo pausado, e o B305 pausava a voz para devolver o som original e esperava ela carregar: ela nunca voltava. A voz não é mais pausada. O servidor também escolhe melhor a faixa em português e lê os trechos da medida ao mesmo tempo. Detalhes no B306.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu faço).
- **Ainda não testado:** no iPhone de verdade. Se ainda vier em inglês, o sininho mostra a linha "Dublagem: como está tocando" com o motivo.

## 20/12/2026 — iPhone: a dublagem não volta mais para o inglês sozinha (B305)

- **O que mudou para quem usa:** no iPhone a dublagem entrava e, 2 segundos depois, voltava para o inglês. Agora ela entra no tempo certo e fica; se travar, o som original aparece por um instante e a dublagem volta sozinha. A procura por dublagem para depois de 3 minutos em vez de ficar carregando sem fim, e vozes lentas são largadas bem mais cedo.
- **Como foi feito:** o iPhone pausa um vídeo que perde o mudo enquanto toca; agora a voz é pausada (nunca silenciada) e começa parada um pouco à frente da imagem. Detalhes no B305.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu faço).
- **Ainda não testado:** no iPhone de verdade.

## 20/12/2026 — Dublagem do servidor lê o arquivo, e o iPhone não fica mais sem som (B304)

- **O que mudou para quem usa:** a dublagem automática deve carregar bem mais rápido, porque o servidor agora lê o arquivo do filme e da dublagem direto, e não mais a conversão do TorBox (que sai devagar, no ritmo do filme). No iPhone, se a dublagem atrasar, o som original volta na hora em vez de ficar mudo, e o filme não volta mais para trás sozinho.
- **Como foi feito:** o app pede ao TorBox o link do arquivo e manda ao servidor com a faixa de áudio certa. Se o arquivo não abrir, usa o link de antes. O servidor ficou mais econômico na checagem e diz qual leitura falhou. Detalhes no B304.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (eu rodo o `services/vipsclub/enviar-para-o-space.ps1`).
- **Ainda não testado:** com TorBox de verdade. O sininho agora mostra "filme arquivo · voz arquivo" e as leituras do servidor, para conferir.

## 20/12/2026 — Medida da dublagem tenta os pedaços longos quando os curtos falham (B302)

- **O que mudou:** corrigi uma regra minha que desistia cedo demais e podia recusar dublagens boas. O servidor precisa ser reenviado ao Space.

## 20/12/2026 — Menos dublagens recusadas pelo servidor (B301)

- **O que mudou:** o servidor não abre mais tantas conexões ao mesmo tempo no link do TorBox (que respondia "muitas requisições") e tenta de novo quando isso acontece. A checagem deixou de recusar dublagens só por terem corte diferente do filme.
- **O que alguém precisa fazer:** reenviar o servidor ao Space.
- **Ainda não testado:** com filme real no servidor real.

## 20/12/2026 — Medida da dublagem lê um terço do filme (B300)

- **O que mudou:** o servidor mede primeiro com pedaços curtos e só usa os longos se precisar. É o mesmo cálculo, com cerca de um terço do dado lido do filme.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (`services/vipsclub/enviar-para-o-space.ps1`).
- **Ainda não testado:** com filme real no servidor real.

## 20/12/2026 — Sininho mostra o tipo de link usado na medida da dublagem (B299)

- **O que mudou:** a linha "atraso medido" agora diz se o servidor leu um HLS ou um arquivo e quanto tempo ele gastou. Serve para decidir como deixar a medida mais rápida.

## 20/12/2026 — Dublagem mais perto da boca e medida em paralelo melhor (B298)

- **O que mudou:** o app passa a ajustar a velocidade da imagem para a voz ficar a menos de 0,05 s da boca (antes aceitava até 0,12 s). A medida em paralelo agora vale para as 2 primeiras dublagens que passam na checagem.
- **Ainda não testado:** em iPhone e TV reais.

## 19/12/2026 — Erro interno ao trocar de fonte de vídeo (B297)

- **O que mudou:** antes de fechar um stream, o app para as cargas pendentes, para o hls.js não dar mais o erro "n.hls.trigger".
- **Ainda em investigação:** o carregamento que só solta com pause/play e o filme voltando ao início com a dublagem ligada.

## 19/12/2026 — Dublagem iPhone/TV: mede 2 vozes ao mesmo tempo (B296)

- **O que mudou:** as duas primeiras dublagens boas são medidas juntas; se a primeira falhar, a segunda já está pronta, em vez de esperar até 100 s por voz.
- **Ainda não testado:** em iPhone e TV reais.

## 19/12/2026 — Dublagem no iPhone e TV carrega mais rápido (B295)

- **O que mudou:** o servidor confere cada dublagem em poucos segundos antes de medir e descarta as que não funcionam (não abrem, outro corte, sem som), checando várias ao mesmo tempo. A medida do atraso começa procurando perto e só amplia se precisar, e o atraso medido fica guardado: da segunda vez no mesmo filme a dublagem liga quase na hora.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (`services/vipsclub/enviar-para-o-space.ps1`).
- **Ainda não testado:** em iPhone e TV reais.

## 19/12/2026 — Dublagem no iPhone e TV: só a voz passa pelo servidor (B294)

- **O que mudou:** o vídeo volta a tocar direto da fonte (sem travar nem voltar ao início). O servidor mede o atraso e entrega só o áudio da dublagem já no tempo do filme; o app toca esse áudio sincronizado com o vídeo. Resolve também a dublagem que o iPhone não conseguia abrir.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (`services/vipsclub/enviar-para-o-space.ps1`).
- **Ainda não testado:** em iPhone e TV reais.

## 19/12/2026 — Servidor de medida lê as durações sozinho (B293)

- **O que mudou:** o registro do iPhone mostrou que a medida do atraso nunca funcionava, porque o servidor pedia a duração da dublagem e o iPhone não consegue lê-la. Agora o servidor lê sozinho. A espera máxima pela medida subiu para 100 s.
- **O que alguém precisa fazer:** reenviar o servidor ao Space.

## 19/12/2026 — Dublagem pelo servidor ligada no iPhone e TVs (B292)

- **O que mudou:** no iPhone, iPad e TVs que não conseguem escutar o som, a dublagem automática usa o servidor que junta vídeo e voz já alinhados. O player não mostra mais "LIVE": mostra a duração do filme e a barra normal. Computador e Android seguem como antes.
- **O que alguém precisa fazer:** reenviar o servidor ao Space (`services/vipsclub/enviar-para-o-space.ps1`). Sem isso o app usa o método de antes.
- **Ainda não testado:** em iPhone e TV reais.

## 19/12/2026 — Servidor da dublagem corrigido para o iPhone (B291)

- **O que mudou:** o servidor que junta vídeo e voz agora usa o formato que o iPhone toca (inclusive filmes H.265) e começa a voz no ponto exato do vídeo, mesmo no meio do filme. Medido com clarões e bipes de teste: diferença de 0 a 43 ms. O app ainda não usa isso (chave desligada).
- **O que alguém precisa fazer:** reenviar o servidor ao Space e, se quiser testar no iPhone, pedir para ligar a chave.

## 19/12/2026 — Registro dos recursos do aparelho na dublagem (B290)

- **O que mudou:** o sininho passa a mostrar, ao ligar a dublagem, se o aparelho consegue escutar o som e qual caminho foi usado. Só diagnóstico; nada muda para quem assiste.
- **Como foi feito:** `playerDubAudio.js` (`logDubCapabilities`).

## 19/12/2026 — Dublagem só entra depois de medir o atraso (B289)

- **O que mudou:** no iPhone, iPad e TVs, a voz em português não começa mais fora de sincronia e depois pula. O áudio original continua até o servidor medir o atraso; aí a voz entra já no ponto certo.
- **Como foi feito:** `dubAudioSync.js` (`waitingForServerDelay`).
- **Ainda não testado:** em iPhone real.

## 19/12/2026 — Dublagem volta ao método de antes no iPhone (B288)

- **O que mudou:** o teste da dublagem juntada no servidor foi desligado porque travava e fazia o botão β sumir. O iPhone usa de novo o método normal. O aviso do meio da tela agora diz só "Configurando sua dublagem, aguarde…".
- **Como foi feito:** `REMUX_DUB_EXPERIMENT = false` em `remuxDubExperiment.js` e textos em `movieAutoDub.js`.
- **Ainda não testado:** em iPhone real.

## 19/12/2026 — Teste: dublagem pelo servidor no iPhone (B287)

- **O que mudou:** no iPhone/iPad, ao ligar a Dublagem automática, o app tenta primeiro o método antigo: o servidor junta o vídeo e a voz em português em um só stream, já sincronizado. Se não der, usa o método de agora. Nos outros aparelhos nada mudou.
- **Como foi feito:** `remuxDubExperiment.js`, `remuxDubClient.js`, `playerDubAudio.js`; no servidor `services/vipsclub/remux.py` e `app.py`.
- **O que alguém precisa fazer:** enviar o servidor ao Space (`services/vipsclub/enviar-para-o-space.ps1`) e testar no iPhone.
- **Ainda não testado:** em iPhone real nem no Space de verdade; o servidor foi testado localmente com um vídeo de teste.

## 19/12/2026 — Medidas da sincronia no registro (B286)

- **O que mudou:** a dublagem anota no sininho o atraso que definiu e, uma vez por minuto, quanto a voz está fora do tempo. Serve para entender por que a sincronia fica ruim no iPhone.
- **Como foi feito:** `dubAudioSync.js`, `movieDubSync.js`, `playerDubAudio.js`.
- **O que alguém precisa fazer:** testar no iPhone e mandar o registro.
- **Ainda não testado:** num aparelho real; só os testes automáticos.

## 19/12/2026 — Porcentagem da dublagem no aviso do meio (B285)

- **O que mudou:** o aviso "Ligando a dublagem… aguarde" mostra um spinner com a porcentagem ao lado. O botão β da barra não mostra mais spinner nem porcentagem.
- **Como foi feito:** `dubStartNotice.js`, `playerDubAudio.js`, `playerScreenMethods-28-…js`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com uma dublagem real carregando; o visual foi conferido com valor simulado.

## 19/12/2026 — Servidor da dublagem acorda ao abrir o site (B284)

- **O que mudou:** o servidor de sincronia da dublagem é acordado assim que o site abre (e quando você volta para a aba), para já estar pronto quando ligar a dublagem.
- **Como foi feito:** `app.js` e `remuxDubClient.js`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com o servidor realmente dormindo.

## 19/12/2026 — Aviso ao ligar a dublagem e espera pelo servidor (B283)

- **O que mudou:** ao ligar a Dublagem automática a janela fecha e aparece "Ligando a dublagem… aguarde" no meio da tela. No iPhone o app confere se o servidor de sincronia está acordado; se estiver dormindo, mostra "Acordando o servidor… pode levar até 1 minuto" e espera.
- **Como foi feito:** `remuxDubClient.js`, `movieAutoDub.js`, `dubStartNotice.js`.
- **O que alguém precisa fazer:** testar no iPhone.
- **Ainda não testado:** o servidor dormindo de verdade; só o aviso no navegador e testes automáticos da espera.

## 19/12/2026 — Dublagem sem som tenta a próxima (B282)

- **O que mudou:** se o servidor de sincronia não responder (nem na segunda tentativa), a dublagem automática desiste dessa fonte, devolve o som original e tenta a próxima.
- **Como foi feito:** `dubAudioSync.js` e `playerDubAudio.js`.
- **O que alguém precisa fazer:** testar no iPhone.
- **Ainda não testado:** em aparelho real; só os testes automáticos da dublagem.

## 19/12/2026 — Sininho com lista curta de problemas (B281)

- **O que mudou:** "Problemas registrados" mostra só os 2 últimos, com botão "Ver mais" (10 por vez). "Copiar tudo" copia tudo.
- **Como foi feito:** `whatsNewBell.js`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** o clique em "Ver mais" num navegador; só build e regressões.

## 19/12/2026 — Ordem de busca da dublagem (B280)

- **O que mudou:** a dublagem automática agora procura nesta ordem: FenixFlix, FrostStream, Meteor, Torrentio e depois os outros addons.
- **Como foi feito:** `playerDubAudio.js` (`DUB_ADDON_ORDER`).
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com os addons reais; só o teste automático de ordenação.

## 19/12/2026 — Aviso da dublagem sem mandar escolher (B279)

- **O que mudou:** o aviso de dublagem de outra versão não diz mais "escolha outra fonte"; o app já tenta outra sozinho.
- **Como foi feito:** `playerDubAudio.js`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com uma dublagem real.

## 19/12/2026 — Botão de legendas sempre presente (B278)

- **O que mudou:** o botão de legendas aparece sempre no player, em todos os aparelhos, mesmo quando o vídeo ainda não trouxe faixas.
- **Como foi feito:** `playerScreenMethods-28-unbind-video-events.js`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** em TV e iPhone reais.

## 19/12/2026 — Player mais limpo na TV e no celular (B277)

- **O que mudou:** saiu o "?" do topo; na TV saíram volume, tela cheia e download; "Pular abertura" agora usa o visual de vidro do app; ao girar o celular os painéis abertos fecham em vez de quebrar; o tutorial do player ganhou um slide sobre a Dublagem automática e não cita mais o "?".
- **Como foi feito:** `playerScreenMethods-08/15/27/28` e `playerCoachTour.js`.
- **O que alguém precisa fazer:** testar no iPhone girando com a engrenagem aberta.
- **Ainda não testado:** iPhone e TV de verdade; o botão "Pular abertura" foi conferido só pelo estilo, sem um episódio real.

## 19/12/2026 — Menos botões e textos (B276)

- **O que mudou:** saiu o botão de janela flutuante do player. No celular também saíram volume e tela cheia. Sumiram os textos "Procurando…" / "Sem português confirmado…" sob as qualidades do filme e as linhas "Procurando áudio em português…" no painel de qualidade.
- **Como foi feito:** `playerScreenMethods-28`, `playerScreenMethods-63` e `smartPlayDetail.js`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** em iPhone/Android de verdade.

## 19/12/2026 — iPhone: barra e painéis do player não saem mais do lugar (B275)

- **O que mudou:** a barra do player e os painéis não ficam mais empurrados para a esquerda e cortados no iPhone.
- **Como foi feito:** `overflow: clip` no player e um reset de rolagem em `js/app.js`.
- **O que alguém precisa fazer:** abrir no iPhone e avisar se ainda acontece.
- **Ainda não testado:** em iPhone de verdade. A causa é a explicação mais provável pelos prints, não foi reproduzida.

## 19/12/2026 — Trocar de fonte avisa na hora (B274)

- **O que mudou:** ao tocar numa fonte em "Qualidade e idioma", o cartão mostra "Trocando…" imediatamente, e tocar de novo no mesmo cartão não faz nada enquanto carrega. Acabou a dúvida se pegou.
- **Como foi feito:** `playerScreenMethods-64-move-sources-focus.js`, `playerScreenMethods-63-…js` e `css/player-quality-menu.css`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** com addon e debrid reais lentos; só com fonte de teste (aviso aparece no primeiro quadro). A demora do servidor em si não mudou, só o aviso.

## 19/12/2026 — Player do celular arrumado, sem códigos na tela, sem tela de QR (B273)

- **O que mudou:** no celular (em pé e deitado) a barra do player ficou menor e organizada, com o Play no centro e os botões numa linha só. O painel "Qualidade e idioma" não mostra mais códigos e endereços, só a frase simples. A tela "Entrar com QR Code" não abre mais ao entrar; quem quiser entrar numa conta faz isso em Ajustes. Também entra o ajuste anterior: Play centralizado e ícones do mesmo tamanho (B272).
- **Como foi feito:** `css/zz-responsive-player.css`, `playerScreenMethods-17-get-web-header-restricted-stream-message.js` e `js/app.js`.
- **O que alguém precisa fazer:** nada.
- **Ainda não testado:** em iPhone e Android de verdade; só em emulação de tela no navegador (360×640 a 430×932 e deitado).

## Celular: tamanho da legenda (P M G) junto (B271b)

- **Corrigido:** no celular os botões P / M / G do painel de Legendas ficavam espalhados de ponta a ponta; agora ficam juntos, à esquerda.
- **Como:** a regra de CSS nova tem a mesma especificidade da antiga (`zz-responsive-player.css`).
- **Testado:** celular, tablet em pé e deitado e TV (1920×1080) no navegador; não testado em aparelho real.

---

## Player no tablet e no celular + testes do Codex (B271)

- **Corrigido:** os painéis de Legendas e de Qualidade/idioma estavam espremidos no tablet (nomes cortados, botões quebrados e fora do centro). Agora têm largura certa; no celular abrem como folha sobre o vídeo.
- **Nota:** os testes e a verificação B47 que o Codex deixou falhando foram consertados.

## Travadas: medidor mais preciso (B270)

- **O que mudou:** o log de travadas passa a usar Long Animation Frames (arquivo, função, layout forçado e pintura).
- **Apurado:** o custo da Home é layout forçado, não JavaScript pesado; detalhes em docs/BUGS.md.
- **Não corrige ainda.**

## Travadas com a tela certa (B269)

- **O que mudou:** o log de travadas diz a tela real e o que ela fazia (Home: linhas e capas; player: dublagem e segundo do filme).
- **Só mede**, não corrige ainda.

## Sem 3D, sem avisos como fonte, dublagem consertada (B268)

- **O que mudou:** arquivos 3D lado a lado e avisos de addon saem da lista; erro movieAuto da dublagem corrigido.
- **Não testado:** ao vivo.

## Corrida antes do primeiro erro e pista das travadas (B267)

- **O que mudou:** fontes com link direto também correm antes de começar; travadas do log dizem o que a Home fazia.
- **Não testado:** ao vivo.

## Medidor de travadas e toques lentos (B266)

- **O que mudou:** o log passa a registrar toques lentos e travadas da página, com tela e botão.
- **Por quê:** achar a causa das travadinhas da Home e dos botões que pedem dois toques.
- **Não corrige ainda:** só mede.

## Corrida de fontes prova o arquivo antes (B265)

- **O que mudou:** arquivos diretos são testados num vídeo escondido antes de vencerem; rodadas extras se todos falharem.
- **Por quê:** o log mostrou fontes "prontas em 0,0s" que davam Format error depois.
- **Não testado:** ao vivo.

## Corrida de fontes no Play automático (B264)

- **O que mudou:** até 3 fontes parecidas carregam juntas e toca a primeira pronta; as outras são canceladas.
- **Como:** resolve o link e lê a lista do vídeo de cada uma; recusa codecs que o navegador não toca.
- **Precisa fazer:** abrir filmes e mandar as linhas "Corrida de fontes" e "Tempo de início do vídeo" do log.
- **Não testado:** ao vivo; só testes automáticos.

## Log diz qual fonte falhou (B263)

- **O que mudou:** a linha "O vídeo deu erro" traz addon, qualidade, arquivo e servidor.
- **Como:** o player guarda uma descrição curta, sem link, da fonte que está tocando.
- **Precisa fazer:** mandar as linhas de erro depois de alguns filmes.
- **Não testado:** num filme real.

## Medidor de início mais detalhado (B262)

- **O que mudou:** a linha de tempo de início mostra também lista, faixa e primeiro pedaço do vídeo, com a espera do servidor.
- **Como:** leitura dos tempos de carregamento do hls.js.
- **Precisa fazer:** mandar a linha de alguns filmes.
- **Não testado:** num filme real.

## Medidor de início do vídeo (B261)

- **O que mudou:** cada vez que um vídeo começa, o log de problemas ganha uma linha com o tempo de cada etapa.
- **Como:** marcas de tempo no clique do Play, no link pronto, na leitura da duração e no primeiro quadro.
- **Precisa fazer:** abrir um filme e mandar a linha "Tempo de início do vídeo" do log.
- **Não testado:** num filme real.

## Dublagem automática manual, com Sempre e chave ON/OFF (B260)

- **O que mudou:** a dublagem vem desligada a cada filme; "Sempre" liga em todos; chave em pílula ON/OFF.
- **Como:** a chave vale só para o filme aberto; "Sempre" fica salvo no navegador.
- **Precisa fazer:** quem tinha a dublagem ligada precisa ligar de novo.
- **Não testado:** num filme real; o visual foi conferido numa página de teste.

## Propagandas curtas escondidas (B259)

- **O que mudou:** fontes de poucos MB somem da lista e não tocam.
- **Como:** filtro por tamanho conhecido (filme abaixo de 120 MB, episódio abaixo de 20 MB).
- **Precisa fazer:** avisar se algum filme legítimo muito pequeno sumir.
- **Não testado:** com addons reais.

## Filme não volta mais mudo (B258)

- **O que mudou:** depois de uma trava e recarga o filme mantém o som.
- **Como:** o app diferencia o mudo que ele mesmo põe (dublagem, abertura) do mudo do usuário.
- **Precisa fazer:** nada.
- **Não testado:** num filme real com trava.

## Vídeo não volta mais ao início (B257)

- **O que mudou:** ao travar e recarregar a fonte, o filme continua do mesmo ponto.
- **Como:** o player guarda a última posição tocada e a usa se a leitura vier 0.
- **Precisa fazer:** mandar o log de problemas se voltar sem som.
- **Não testado:** ainda sem reproduzir a trava real no navegador.

## Navegação e abertura de vídeos mais rápidas

- A câmera da Home começa a acompanhar a seleção no próximo quadro e mantém a animação durante movimentos rápidos.
- O player usa o progresso local imediatamente. A consulta remota ocorre em segundo plano e só retoma automaticamente enquanto a reprodução está no início.
- Legendas ficam sobre o vídeo, sem busca, com navegação por setas e barra de rolagem integrada ao tema.
- A engrenagem destaca o addon em uso. O volume abre com movimento ao clicar ou focar o ícone, e as setas verticais ajustam o nível.
- A abertura e o fechamento dos episódios deixam o fundo transparente. Cliques e setas das legendas foram verificados em uma instância isolada do Edge.

## Recuperação automática ao abrir filmes

- Se a fonte escolhida falhar antes de começar o filme, o player tenta outro fornecedor disponível.
- A busca prioriza fornecedores ainda não tentados e respeita um limite de tentativas.
- Se nenhuma fonte iniciar, o player mostra o erro para permitir uma nova escolha. A reprodução já iniciada não troca de fonte por essa regra.
- Testes automatizados cobrem a troca, o limite e o cancelamento de tentativas antigas.

## Carregamento do player mais estável

- A abertura permanece estável durante o início da reprodução.
- Trocas de fonte e áudio evitam trazer a arte de volta. Esperas prolongadas usam o indicador de carregamento.
- Testes cobrem interrupções rápidas, trocas e limpeza dos temporizadores.

## Player móvel e ajustes de navegação

- Em celulares e tablets compatíveis, o player oferece uma janela flutuante para continuar assistindo ao usar outros aplicativos.
- Corrigidos o contorno de foco da temporada, o desaparecimento dos controles e a desativação de legendas.
- A faixa de episódios preserva a posição durante a rolagem manual. O modo flutuante depende do suporte do navegador e do sistema.
- Verificação em dispositivos físicos Android e iOS ainda é necessária.

## Legendas na lateral e volume no player

- O painel de legendas segue a referência com vidro escuro, busca, escolhas rápidas, grade de idiomas e tamanhos P, M e G.
- Os ajustes detalhados e as faixas continuam disponíveis em “Idiomas e ajustes”.
- O volume fica na barra de controles, com uma área própria para arrastar.

## Contornos e saída da faixa de episódios

- Os contornos de foco do player usam a cor de foco do tema escolhido.
- A seta para baixo nos episódios fecha a faixa e devolve o foco ao botão de episódios. No fim do menu de temporadas, a seta para baixo retorna aos episódios.

## Navegação de episódios por teclado e controle remoto

- A temporada selecionada recebe uma marca visível no menu. Ao trocar, o nome e as miniaturas entram com uma transição curta.
- As setas percorrem o seletor, os botões da faixa e os episódios. OK confirma a opção em foco e Voltar fecha o menu de temporada.
- A animação respeita a preferência por movimento reduzido.
- **Verificar:** navegar com teclado e controle de TV, inclusive em uma série com várias temporadas.

## Espaçamento dos controles

- Os ícones de volume e legenda seguem o mesmo espaçamento das demais ferramentas. O ajuste de volume abre acima do ícone sem deslocar a barra.

## Composição do player ajustada à referência

- A faixa de episódios e a barra inferior agora ocupam o mesmo fluxo de layout, com espaço próprio entre elas.
- O título fica na linha inferior à esquerda, a reprodução fica centralizada e as ferramentas ficam à direita. A temporada usa um menu compacto.
- O controle anterior usa o fornecedor atual para abrir o episódio anterior. No primeiro episódio, reinicia a reprodução.

## Controles do player simplificados

- O botão separado de Streams foi removido. As fontes continuam disponíveis em Qualidade e idioma, na engrenagem.

## Player com vidro e título integrado

- O título, o progresso e os controles compartilham uma superfície de vidro. A faixa de episódios acompanha a altura dos controles para evitar sobreposição.
- Os painéis do player usam a mesma cor, borda e desfoque, com alternativa opaca para transparência reduzida.
- O botão de episódios aparece em séries com episódios disponíveis e fica oculto em filmes.
- **Verificar:** abrir o player de uma série e de um filme em telas largas e estreitas.

## Player visível ao navegar pelos episódios

- A barra do player permanece visível enquanto a aba de episódios estiver aberta.
- O contorno das miniaturas aparece e desaparece suavemente ao mudar o foco, respeitando a preferência por movimento reduzido.
- **Verificar:** abrir Episódios e navegar entre miniaturas com mouse ou controle.

## 18/12 — Painel horizontal de episódios

- O painel flutuante abre de baixo com opacidade e curva suave, seguindo o protótipo: temporadas na mesma linha, miniaturas horizontais, episódio atual com indicação de reprodução e progresso, navegação e duração.
- Escolher um episódio, inclusive pelo botão de próximo, usa as fontes do addon atual e inicia sem abrir a seleção de hosters. Se o addon atual não tiver fonte disponível, o player informa a indisponibilidade.
- O painel conserva o foco e a posição da faixa ao navegar. A procura começa assim que o fornecedor atual responde.

## 18/12 — Foco suave e limpeza do carregamento

- Ao descer da última linha de hosters, o foco entra na primeira fonte e mantém o contorno mesmo quando a lista estava rolada.
- A navegação entre fontes usa rolagem suave e uma transição curta no contorno, respeitando a preferência por movimento reduzido.
- O X sobre o vídeo e o banner de carregamento foi removido.

## 18/12 — Hosters visíveis e rolagem discreta

- Todos os hosters ocupam linhas completas na engrenagem, sem barra horizontal. Os nomes e as contagens mantêm a mesma hierarquia visual.
- A área interna das fontes usa uma barra fina própria, separada das bordas dos cards. A seleção mantém o contorno no lugar.
- O botão de salto para áudio foi removido. Os controles de áudio continuam logo abaixo da área de fontes.

## 18/12 — Lista de fontes compacta na engrenagem

- Todos mostra uma fonte por addon; ao escolher um addon, aparecem quatro, com Ver mais para carregar as próximas quatro.
- As opções de addon ficam em uma faixa horizontal e as fontes em uma área rolável com altura limitada. O botão Áudio leva diretamente aos controles.
- Uma falha anterior não esconde um addon inteiro da escolha manual, quando ele ainda retorna fontes elegíveis.
- Testes simulados em navegador e TV. Ainda falta conferir o retorno real do FenixFlix para From.

## 18/12 — Todas as fontes no player, incluindo TVs

- A engrenagem abre em Todas, com a contagem de fontes e opção de filtrar por qualidade. Fontes ainda sem verificação também aparecem para escolha manual.
- O ícone circular do addon aparece junto ao nome no player e na aba de episódios, inclusive em TVs.
- Recarregue o site para receber a atualização. Teste automatizado com 235 fontes em navegador e modo TV. Aparelhos físicos ainda não testados.

## 18/12 — Todas as fontes e foto do addon

- A janela lista todas as fontes da qualidade e mostra o círculo do addon.
- **Ainda não testado:** com addons reais.

## 18/12 — Janela de qualidade com tamanho fixo

- A janela mantém sempre o mesmo tamanho ao trocar de qualidade.
- **Ainda não testado:** em tela real.

## 18/12 — Janela de qualidade sem piscar

- A janela só atualiza o que mudou; contorno de foco simples no próprio botão, na cor do tema.
- **Ainda não testado:** ao vivo com addons reais.

## 18/12 — Contorno no lugar certo

- O contorno de foco da janela de qualidade fica em volta do botão escolhido e não puxa mais da esquerda.
- **Ainda não testado:** ao vivo no site e no iPad.

## 18/12 — Navegação fluida na janela de qualidade

- Cima/baixo andam linha por linha (sem pular os addons); contorno de foco desliza na cor do tema.
- **Ainda não testado:** no teclado e no iPad de verdade.

## 18/12 — Janela de qualidade sem piscar

- A janela não pisca mais quando chegam fontes novas e a rolagem fica no lugar.
- **Ainda não testado:** com addons reais.

## 18/12 — Trocar de qualidade ficou direto

- Setas esquerda/direita nas qualidades mostram as fontes daquela qualidade na hora; Enter leva às fontes; só tocar numa fonte abre o vídeo.
- **Ainda não testado:** no teclado e no iPad de verdade.

## 18/12 — Addons por qualidade e janela com movimento

- Linha Addon / fonte sempre visível e atualizada a cada qualidade.
- Movimento na janela de qualidade.
- Play da série protegido contra falha do trailer e com registro do motivo quando não abre. **Causa real ainda não confirmada.**

## 18/12 — Janela de qualidade igual ao desenho

- Filtro por addon (Todos, Meteor, Torrentio…) logo abaixo das qualidades, com contagem.
- Cartões de fonte redesenhados e controles em segmentos, como na imagem aprovada.
- **Ainda não testado:** iPad e controle de TV.

## 18/12 — Janela de qualidade em vidro e com setas

- Vidro igual ao do player e barras de rolagem finas.
- Setas do teclado e do controle andam por qualidades, fontes, volume e faixas; OK escolhe.
- **Ainda não testado:** com o controle de TV e no iPad; só os testes automáticos.

## 18/12 — Janela de qualidade arrumada no computador

- Botões de qualidade em fila e textos das fontes maiores no computador.
- **Ainda não conferido:** no site publicado e no iPad.

## 18/12 — Janela de qualidade centralizada

- A janela de qualidade e idioma abre no centro, do tamanho do conteúdo, como na imagem de referência. Faixas de áudio em botões em fila; fontes rolam dentro da janela.
- **Ainda não conferido:** o visual em iPad/iPhone de verdade.

## 18/12 — Filmes abrem mais rápido

- A página do filme mostra qualidades e fontes conforme cada addon responde, com contagem e spinner discreto.
- O Play automático no site espera no máximo 1 s por uma fonte melhor (antes 3 s).
- **Ainda não medido:** o tempo real no site e no iPad.

## 18/12 — Fontes dentro da aba de qualidade

- Na engrenagem do site, as fontes aparecem logo abaixo de 4K/1080p/720p, em cartões com origem, áudio e tamanho. Um toque abre a fonte. O áudio fica embaixo.
- A espera do Play pela qualidade preferida caiu de 4 s para 1,5 s.
- **Ainda não testado:** o visual em iPad/iPhone de verdade, e o ganho real de tempo do filme.

## 18/12 — O site se atualiza sozinho (iPad e iPhone)

- O site passa a perguntar ao servidor se há versão nova ao voltar para o app e a cada 5 minutos, e recarrega sozinho. Nunca no meio de um filme.
- Nas séries a engrenagem diz que a dublagem automática é só para filmes por enquanto.
- **Precisa de alguém:** no iPad, fechar o app por completo e abrir de novo **uma vez** depois deste envio. Dali em diante ele se atualiza sozinho.
- **Ainda não testado:** em iPad de verdade; só testes automáticos e o build.

## 18/12 — Menos travadas nas séries

- No site, o player espera 45 s (antes 9 s) numa travada no meio do episódio antes de tentar recuperar. Com isso o episódio não recarrega nem a engrenagem abre sozinha a cada travada por conexão lenta.
- **Não resolve** uma fonte pesada demais para a sua internet: se ainda travar, o registro de problemas do sino mostra a fonte, a conexão e o bitrate.
- **Ainda não testado:** numa série de verdade; só testes automáticos.

## 18/12 — Dublagem automática também no iPhone e iPad

- No iPhone e no iPad a dublagem de filmes agora abre (botão "Dublar em português" e chave da engrenagem), com o atraso vindo do servidor de sincronia (EternalDub). Antes só funcionava no computador e no Android.
- **TVs (Tizen/webOS):** não mudam. Elas rodam o app empacotado, sem a engrenagem do site, e este envio é só do site.
- **Ainda não testado:** em iPhone/iPad de verdade; só testes automáticos.

## 18/12 — Chave da dublagem automática na engrenagem

- No player de filmes, a engrenagem ganhou a chave **Dublagem automática**, desligada por padrão. Só liga a voz em português sozinha se você ligar.
- Com a chave desligada, todas as faixas de áudio do arquivo seguem na lista para você escolher; o botão "Dublar em português" continua para quando quiser dublar na mão.
- Séries continuam sem dublagem automática (segue pausada).
- **Ainda não testado:** no site real com um filme. Testes automáticos passam; `dubAudioRegressions.test.mjs` já falhava antes (falta um export no mock) e não foi mexido.

## 18/12 — Sincronia da dublagem pelo EternalDub

- A dublagem automática agora é sincronizada pelo **EternalDub**, que mede o atraso e a velocidade (PAL 25 fps, 24 fps) comparando música e efeitos do filme com a dublagem e confirmando em mais quatro pontos do filme.
- Foi trocado o cálculo do servidor de sincronia (Space `Relssi/VipsClub` no Hugging Face); o código fica em `services/vipsclub/`. O site fala com o servidor do mesmo jeito de antes.
- **Precisa de alguém:** enviar `services/vipsclub/` ao Space no Hugging Face (o Space só muda depois disso).
- **Ainda não testado:** filmes reais pelo site. Testado só com áudio sintético: atraso de 2,5s e velocidade PAL achados.

## 18/12 — Player de teste com os addons da conta

- O link `/?playerTeste=1` abre Big Buck Bunny sem som após o login e a escolha de perfil. O vídeo inicial vem da demonstração HLS do Mux.
- O player consulta as fontes do filme após sincronizar a lista compartilhada. Addons de catálogo ou legendas não fornecem vídeo. A disponibilidade varia por conta e título.
- O menu de fontes abre automaticamente e mostra a contagem de addons instalados, os nomes dos consultados e quantos retornaram fontes para o curta.
- A entrada normal continua igual. O teste usa o perfil selecionado e pode registrar o curta no histórico.

## 18/12 — Pausa na dublagem automática

- O Play não espera pela dublagem e o player não inicia áudio de outra fonte sozinho. A escolha manual de áudio e as faixas do próprio vídeo continuam disponíveis.
- Durante a pausa, o menu de áudio só exibe as faixas do vídeo. Os atalhos para sincronizar áudio externo, baixar dublagem e trocar para outro arquivo pelo menu de áudio ficam desativados. As fontes de vídeo dubladas continuam na escolha normal de fontes.
- A chave `AUTO_DUB_ENABLED` controla a pausa. Recarregue a página para receber a mudança. Os testes locais usam mídia simulada.

## 18/12 — Dublagem sem trocar a imagem

- O Play automático prioriza 4K disponível em qualquer idioma. No celular, o modo automático continua limitado a 1080p. A escolha manual de 4K vale também no celular.
- A dublagem automática e a opção de usar só o áudio mantêm o vídeo aberto. Quando o navegador não consegue analisar o som, o servidor tenta calcular o atraso.
- Nenhuma configuração nova é necessária. Os testes locais simularam quatro perfis. Ainda falta medir o tempo de início e a sincronia em aparelhos reais.

## 17/12 — O português é preparado antes do Play (Claude)

- A espera fica na tela do filme: a dublagem é testada e carregada ali, e o Play abre com ela.
- Se uma dublagem estiver fora do ar, a próxima é tentada antes de liberar o Play.
- Se ainda faltar alguma coisa depois do toque, aparece só a capa com o logo, sem barra de carregamento nem controles.

## 17/12/2026 — dublagem muda e tela preta (B211, por Claude)

- O filme só aparece quando o português está pronto; até lá fica a capa com o logo.
- Corrigida a dublagem que abria muda.
- Saiu o spinner na tela preta: se precisar esperar, aparece a capa.

## 17/12/2026 — dois bugs achados nos testes de erro (B210, por Claude)

- Corrigido um erro escondido que impedia a página do filme de adiantar a dublagem.
- Se o servidor de sincronia não responde, o Play não fica mais travado 1 minuto à toa.

## 17/12/2026 — registro de problemas (B209, por Claude)

- Quando algo dá errado (dublagem não abre, sincronia falha, vídeo dá erro), fica anotado. Dá pra ver e copiar no sininho, em "Problemas registrados".

## 17/12/2026 — Play abre sozinho quando fica pronto (B208, por Claude)

- Se apertar o Play enquanto a dublagem ainda prepara, o filme abre sozinho assim que ficar pronta.

## 17/12/2026 — Play pronto em português (B207, por Claude)

- Na página do filme, o Play espera a dublagem ficar pronta (mostra um carregando e o tempo), no máximo 1 minuto. Depois é só apertar.
- A sincronia roda junto com o download da dublagem, em vez de depois.
- Em séries, o próximo episódio vai sendo preparado enquanto você assiste o atual.

## 17/12/2026 — corrigido o filme mudo (B206, por Claude)

- Depois de assistir algo com a dublagem automática, o próximo filme podia abrir sem som nenhum até recarregar a página. Corrigido.

## 17/12/2026 — 4K já abre em português (B205, por Claude)

- Escolheu 4K: toca o 4K. Se o arquivo tem português, usa ele; se não, a dublagem entra sozinha e sincronizada.
- Parou em cima de um filme ou abriu a página dele: o site já procura a fonte e acerta a dublagem em segundo plano.
- No computador a dublagem também usa o servidor, então sincroniza em segundos.

## 17/12/2026 — Dublagem sincroniza sozinha no iPhone (B204, por Claude)

- No iPhone, um servidor no Hugging Face compara os dois áudios e acerta o atraso em uns segundos.
- Se o servidor não responder, continua o ajuste manual de antes.

## 17/12/2026 — Dublagem não fica mais muda (B203, por Claude)

- Se o iPhone segurar o som da dublagem, o áudio original continua tocando e aparece o botão "Ouvir em português".
- O filme só fica mudo quando a voz em português está realmente tocando.

## 17/12/2026 — Dublagem do FenixFlix volta a funcionar (B202)

- A dublagem emprestada do FenixFlix e do FrostStream não ligava: o player não pedia permissão pra ouvir o áudio deles e desistia.
- Se o primeiro servidor do FenixFlix está fora do ar, o player tenta os outros.
- Opção de dublagem que falhou não some mais do menu; dá pra tocar de novo.
- iPhone: se a primeira voz falha, a seguinte usa o mesmo toque pra conseguir sair com som. No iPhone o atraso continua manual (−0,5s / +0,5s).
- Quando o vídeo é outro filme, o aviso mostra as duas durações.
- Falta testar num iPhone de verdade.
- Voltar atrás: `git revert` do commit do B202.

---

## 16/12/2026 — Caça a bugs no player, áudio e dublagem (B201)

- Dublagem: não volta mais pro começo do filme, não deixa o filme mudo ao cancelar e tenta outra voz se uma cai.
- Troca de áudio: a escolha não se desfaz ao pausar, e o controle da TV alcança as faixas.
- Play: prefere 1080p dublado pronto a 4K em inglês.
- Player: menos travamentos depois de queda de internet, ao trocar de fonte e ao continuar assistindo.
- Voltar atrás: `git revert` do commit do B201.

---

## 16/12/2026 — Dublagem baixando devagar (B200)

- Se o áudio dublado está baixando devagar, o site põe uma versão mais rápida pra baixar junto e usa a que terminar primeiro.
- Prefere o que o TorBox já tem e arquivos menores com muita gente compartilhando.
- Voltar atrás: `git revert` do commit do B200.

---

## 16/12/2026 — Dublagem travada em 0% (B199)

- Se o download do áudio dublado fica 1 minuto em 0%, o site tenta sozinho outra versão dublada (até 4).
- Downloads vão com trackers públicos, para o TorBox achar quem está compartilhando.
- Download na fila não fica mais martelando o TorBox.
- Abrir a página de um filme não inicia mais download nenhum sozinho.
- Voltar atrás: `git revert` do commit do B199.

---

## 16/12/2026 — Toque duplo e frames na barra (B198)

- **O que mudou:** no celular e no tablet, 2 toques na lateral do vídeo pulam 10 s (cada toque soma mais 10). Na barra do player aparece o frame do ponto pra onde você está indo.
- **Voltar atrás:** reverter o commit do B198; o toque duplo também desliga no botão ±10 em Mais opções.

---

## 16/12/2026 — Caça aos bugs no player (B197)

- **O que mudou:** o player não congela quando a internet cai, não troca a fonte que você escolheu, não apaga o ponto onde você parou ao trocar de episódio; legendas em português com acento e atraso certos; correções no play automático em teste.
- **Voltar atrás:** tag `checkpoint-antes-caca-bugs`.
- **Ainda não testado:** em TV, iPhone e com filme de verdade.

---

## 16/12/2026 — Play automático, em teste (B196)

- **O que mudou:** nada para quem usa normalmente. Abrindo o site com `?teste=1`, a página do filme mostra 4K / 1080p / 720p embaixo do Play e o app escolhe a fonte e a dublagem sozinho.
- **Voltar atrás:** `?teste=0` no endereço, por aparelho. Tag `checkpoint-antes-play-automatico`.
- **Ainda não testado:** com TorBox e filme de verdade (inclusive a dublagem ligando sozinha), iPhone, TV. Séries ainda não têm os botões.

---

## 16/12/2026 — Mais correções no player (B187–B195)

- **O que mudou:** o círculo de carregamento não fica preso ao pausar; "Ver créditos" não congela o player; o trailer do fim não recomeça; o próximo episódio pula os Especiais; o controle pelo celular fica em sincronia; legendas ASS e SRT fora do padrão corrigidas.
- **Ainda não testado:** com filme de verdade no navegador, no iPhone e na TV (conferido por código, testes automáticos e build).
- **Voltar atrás:** tag `checkpoint-antes-pendentes`.

---

## 16/12/2026 — Botão Início, rolagem e bugs do player (B174–B186)

- **O que mudou:** o botão Início sobe a página deslizando; rolagem e carrosséis mais leves (Gemini); 11 grupos de bugs do player corrigidos (atalhos do teclado, controles invisíveis clicáveis, toque no celular, "ainda está aí?", transmitir/parar, troca de fonte, legendas).
- **Quem mexeu:** rolagem: Gemini (Antigravity). Bugs achados pelos agentes do Antigravity, corrigidos pelo Claude.
- **Voltar atrás:** tag `checkpoint-antes-bugs-player`.

---

## 16/12/2026 — Desfoque no topo da página (B173)

- **O que mudou:** o desfoque da pílula do cabeçalho agora fica no topo da página, atrás da barra de status, e não mais embaixo da pílula.
- **Como foi feito:** `zz-motion-fx-scroll.css`.

---

## 16/12/2026 — Pílula do topo: logo menor, desfoque só por baixo (B172)

- **O que mudou:** logo um pouco menor e bem centralizada na pílula; a pílula não tem mais desfoque por cima, só uma faixa desfocada logo abaixo dela.
- **Como foi feito:** `round.css`, `zz-motion-fx-scroll.css`.

---

## 16/12/2026 — Tela de perfis sem texto sobreposto (B171)

- **O que mudou:** na tela "Quem está assistindo?" do celular, o título não fica mais por cima da logo.
- **Como foi feito:** `css/round.css`.

---

## 16/12/2026 — Cartão de detalhes funciona em qualquer janela (B170)

- **O que mudou:** o cartão de detalhes (parar 1 segundo em cima do filme) agora abre também com a janela estreita, e em "Continuar assistindo". Cabe na tela.
- **Como foi feito:** `homeHoverCard.js`, `home-hover-card.css`.

---

## 16/12/2026 — Cabeçalho flutuante em pílula (B169)

- **O que mudou:** ao descer a tela, o cabeçalho vira uma pílula arredondada flutuando no topo, com a logo e os ícones dentro.
- **Como foi feito:** `css/zz-motion-fx-scroll.css`.

---

## 16/12/2026 — Barra do topo ajustada (B168)

- **O que mudou:** a barra do topo não corta mais a logo; Séries/Filmes/Categorias só aparecem no topo (rolou, somem, mesmo subindo); o desfoque não pega mais atrás da logo e dos ícones, só abaixo deles.
- **Como foi feito:** `zz-motion-fx-scroll.css` e `fx-scroll.js`.

---

## 16/12/2026 — Site mais leve (B167)

- **O que mudou:** rolagem da Home mais leve e carregamento mais rápido: os scripts agora chegam comprimidos (4,5 MB viram 1 MB) e o navegador reaproveita o que não mudou.
- **Como foi feito:** `fx-scroll.js` e `scripts/serve.mjs`.
- **Não testado:** fluidez no iPhone.

---

## 16/12/2026 — Cartão de detalhes ao parar no filme (B166)

- **O que mudou:** no PC, parar 1 segundo em cima de um pôster abre um cartão grande com detalhes em português (Assistir, + Minha lista, Mais informações). Ao tirar o mouse, ele encolhe.
- **Como foi feito:** `homeHoverCard.js`, `home-hover-card.css`, `homePhone.js`.
- **Não vale para:** celular e TV.

---

## 16/12/2026 — Fade no fim do banner (B165)

- **O que mudou:** o fim do banner principal do início agora some suave no preto, sem linha seca.
- **Como foi feito:** `css/zz-motion-fx-scroll.css`.

---

## 16/12/2026 — Vibração e som nos toques, e cabeçalho por cima (B163, B164)

- **O que mudou:** toques no app vibram e fazem um som curto, diferente para filme, Assistir, voltar e botões comuns. O cabeçalho do início agora fica por cima das fileiras ao rolar.
- **Como foi feito:** `fx-feedback.js` e `zz-motion-fx-scroll.css`.
- **Não testado:** som e vibração no iPhone.

---

## 16/12/2026 — Seta de voltar centralizada (B162)

- **O que mudou:** a seta de voltar no topo da página do filme agora fica no centro do círculo, com um ícone novo.
- **Como foi feito:** `assets/icons/back-arrow.svg` e `css/phone-detail.css`.

---

## 16/12/2026 — Sem guia das fontes no início (B161)

- **O que mudou:** a lista de fontes não mostra mais o guia "Estas são as fontes" na primeira vez; o tutorial do player já cobre isso.
- **Como foi feito:** `streamScreenMethods-03-mount.js`.

---

## 16/12/2026 — Tirado o guia das fontes repetido (B160)

- **O que mudou:** o tutorial do player não abre mais a lista de fontes com um segundo guia; a parada "Fontes" é só uma dica.
- **Como foi feito:** `playerCoachTour.js`.

---

## 16/12/2026 — App em português por padrão (B159)

- **O que mudou:** o app abre em português do Brasil mesmo com o celular em inglês. Quem escolheu outro idioma nos ajustes mantém.
- **Como foi feito:** `js/i18n/index.js`.
- **O que precisa fazer:** para títulos e sinopses dos filmes em português, colocar a chave gratuita do TMDB no Render (`TMDB_API_KEY`).
- **Não testado:** no iPhone.

---

## 16/12/2026 — Desfoque do cabeçalho só nos filmes (B158)

- **O que mudou:** o cabeçalho do topo da Home fica limpo sobre o destaque e só ganha fundo desfocado quando as fileiras de filmes chegam nele.
- **Como foi feito:** `fx-scroll.js`.
- **Testado:** no Chrome em tamanho de celular.

---

## 16/12/2026 — Destaque da Home sem imagem (B157)

- **O que mudou:** o destaque do topo da Home não escolhe mais um filme sem nome ou sem imagem; passa para o próximo.
- **Como foi feito:** `homeScreenMethods-27-enrich-continue-watching.js`.
- **Não testado:** com a sua conta; só por testes e pela leitura do código.

---

## 16/12/2026 — Depois do modo e do visual, escolhe o perfil (B156)

- **O que mudou:** quem escolhe o modo (Essencial/Avançado) e o visual do catálogo agora cai na escolha de perfil, não direto na Home.
- **Como foi feito:** `experienceModeSelectionScreen.js` e `essentialAddonSetupScreen.js`.
- **Não testado:** no navegador.

---

## 16/12/2026 — Tutorial do player enxuto e guia das fontes (B155)

- **O que mudou:** o tutorial do player não explica mais o básico e não repete o tutorial geral. Na parada das fontes ele abre a lista de fontes de verdade e mostra como escolher. Também tentei tirar a faixa preta acima do cabeçalho no iPhone.
- **Como foi feito:** `onboardingSteps.js`, `playerCoachTour.js`, `onboardingTour.js`, `mobile.css`.
- **Não testado:** dentro de um vídeo real e a faixa preta no iPhone.

---

## 16/12/2026 — Animações no iPhone/iPad (B154)

- **O que mudou:** o app não chama mais de "fraco" um iPhone/iPad por causa da contagem de núcleos; as animações ficam ligadas.
- **Como foi feito:** `js/app.js` (`isLowEndDevice`).
- **Não testado:** em iPhone/iPad reais.

---

## 16/12/2026 — Barra do topo fixa ao rolar (B153)

- **O que mudou:** na Home do celular a barra do topo agora fica fixa, com fundo desfocado que aparece ao rolar, igual à Netflix.
- **Como foi feito:** `css/zz-motion-fx-scroll.css`.
- **Testado:** no Chrome, com o app em tamanho de celular, junto com o fade do perfil, as abas e a abertura de título.
- **Não testado:** player (abrir e controles).

---

## 16/12/2026 — Animações aparecem no celular (B152)

- **O que mudou:** as animações novas (perfil, Home, detalhe, player, abas) estavam desligadas porque o app achava o celular "fraco" (4 núcleos). Agora só desliga em aparelho realmente fraco.
- **Como foi feito:** `js/app.js` (`isLowEndDevice`).
- **O que precisa fazer:** recarregar o site (fechar e abrir) e testar de novo.
- **Não testado:** no aparelho real; é a causa mais provável, não confirmada.

---

## 16/12/2026 — Animações no estilo Netflix (B151)

- **O que mudou:** o app ganhou animações recriadas de um vídeo da Netflix: logo animada na abertura (uma vez por sessão), entrada dos perfis, escolha do perfil até a Home, entrada da Home, cartaz que cresce até o detalhe, carregamento dos cartazes, tela preta com X e círculo ao abrir o player, controles do player, troca de abas e busca, cabeçalho da Home que fica translúcido ao rolar.
- **Como foi feito:** `js/ui/motion/fx-*.js` e `css/zz-motion-fx-*.css` (10 módulos), ligados em `js/app.js`. Não rodam na TV nem com "reduzir movimento".
- **O que precisa fazer:** recarregar o site (fechar e abrir) e olhar cada tela. Me dizer o que está diferente do vídeo.
- **Não testado:** nada foi visto rodando (sem navegador); só testes automáticos e build. Pode haver ajustes de tempo e posição.

---

## 16/12/2026 — Tutorial do player em tela cheia, estilo videogame (B150)

- **O que mudou:** na primeira vez que o player abre, a tela escurece e um anel acende um botão de cada vez, com um aviso dizendo o que ele faz e como usar, passando por todos os botões. Tem botão "Abrir em tela cheia" no começo. O "?" no topo do player mostra o tutorial de novo. O vídeo fica pausado durante o tutorial.
- **Como foi feito:** `js/ui/onboarding/playerCoachTour.js` (novo), `css/onboarding.css`, botão "?" em `playerScreenMethods-15`, gancho em `playerScreenMethods-01-mount` e `playerScreenMethods-70`. Teste em `playerCoachTour.test.mjs`.
- **O que precisa fazer:** recarregar o site e abrir qualquer filme; para rever, tocar no "?" do topo.
- **Não testado:** no navegador/celular real (só testes automáticos e build). Não aparece na TV.

---

## 16/12/2026 — Home do celular carrega mais leve (B149)

- **O que mudou:** a Home do celular não segura mais o carregamento dos pôsteres por causa da linha vermelha da barra de baixo.
- **Como foi feito:** `js/ui/motion/webMotion.js` (observador só olha a barra).
- **O que precisa fazer:** recarregar o site no celular (puxar para atualizar ou fechar e abrir).
- **Não testado:** no celular real; a causa dos pôsteres vazios é a mais provável, não confirmada.

---

## 16/12/2026 — Sem bola vermelha no botão Controle (B148)

- **O que mudou:** o botão Controle da barra de baixo do celular não tem mais a bola vermelha; fica igual aos outros ícones.
- **Como foi feito:** `css/components-68.css` (`.nv-nav-blob` sem fundo nem contorno).
- **O que precisa fazer:** recarregar o site no celular.
- **Não testado:** no celular real.

---

## 16/12/2026 — Lista de áudio/legendas do controle não trava mais (B147)

- **O que mudou:** abrir Áudio, Legendas, Velocidade ou Nivelar no controle carrega de verdade; o círculo gira e, se a TV não responder, aparece aviso com "Tentar de novo".
- **Como foi feito:** `castManager.js` (cada leitura isolada), `castOverlay.js` (repete o pedido e mostra o aviso) e `components-68.css` (círculo gira no modo leve).
- **O que precisa fazer:** recarregar o site no celular **e na TV/PC** (os dois precisam da versão nova).
- **Não testado:** com TV e celular reais.

---

## 16/12/2026 — Nivelar o volume pelo controle do celular (B146)

- **O que mudou:** o controle do celular ganhou o botão "Nivelar" (Normal, Nivelado, Noite), igual ao "Volume das cenas" do player.
- **Como foi feito:** `castOverlay.js` (botão e lista), `castManager.js` (comando `soundLevel`) e `app.js` (liga ao `playerSoundLevel.js`).
- **O que precisa fazer:** recarregar o site no celular e na TV/PC.
- **Não testado:** com TV e celular reais; só checagens automáticas.

---

## 15/12/2026 — Fontes mais organizadas (B145)

- **O que mudou:** as fontes agora vêm em ordem: dublado (da maior qualidade para a menor), depois original/inglês (maior para menor) e no fim os outros idiomas.
- **Como foi feito:** `js/core/streams/streamCategories.js` (grupos novos) e `streamOrdering.js` (ordem do controle do celular); testes atualizados.
- **O que precisa fazer:** recarregar o site.
- **Não testado:** com fontes reais; só testes automáticos.

---

## 15/12/2026 — Controle sempre pareado com a TV (B144)

- **O que mudou:** o celular fica pareado com a TV em toda visita e reconecta sozinho se o link cair; só solta se você tocar em desconectar.
- **Como foi feito:** `js/core/cast/castManager.js` (desconexão manual guardada em localStorage; nova busca da TV após ~30 s sem link).
- **O que precisa fazer:** recarregar o site no celular.
- **Não testado:** com TV e celular reais.

---

## 15/12/2026 — Barra de baixo do celular mais suave (B143)

- **O que mudou:** no celular, uma linha vermelha desliza de uma aba para outra na barra de baixo; sumiu o quadrado branco ao tocar; a troca de página ficou mais leve e fluida (sem zoom nem piscada escura).
- **Como foi feito:** linha única fixa na página (`js/ui/motion/webMotion.js`), CSS novo em `css/motion.css`.
- **O que precisa fazer:** recarregar o site no celular (Ctrl+F5 / fechar e abrir).
- **Não testado:** em celular de verdade; só build, lint e checagens automáticas.

---

## 15/12/2026 — Filtros do controle mais rápidos (B142)

- Filtrar as fontes no celular ficou bem mais rápido.
- Quando nenhuma fonte combina com os filtros, aparece só um aviso curto com "Limpar filtros", sem a lista de addons embaixo.

## 15/12/2026 — Legendas e velocidade no controle (B141)

- O controle do celular tem atalhos para Áudio, Legendas e Velocidade, com as mesmas opções do player.

## 15/12/2026 — Faixa de áudio no controle (B140)

- Botão "Áudio" no controle do celular: escolhe a faixa de áudio (inclusive dublada) do vídeo que toca no PC/TV.
- Títulos em português também na tela de fontes.

## 15/12/2026 — Emparelhamento automático de verdade (B139)

- O PC/TV liga o Modo TV sozinho e o celular o encontra pela conta, sem apertar nada.

## 15/12/2026 — Títulos em português e troca de episódio no controle (B138)

- O controle do celular mostra o nome do filme/série e do episódio em português (TMDB).
- Botões "Ep. anterior" e "Próximo ep." no controle, a qualquer momento.

## 15/12/2026 — Pular abertura e próximo episódio no controle (B137)

- O controle do celular mostra "Pular abertura", "Pular resumo", "Pular créditos" e "Próximo episódio" no mesmo momento em que aparecem na TV.

## 15/12/2026 — Filtros, perfil e conexão automática (B136)

- Painel de filtros da lista de fontes sem linhas sobrepostas.
- Botão de espelhar não aparece mais sobre a escolha de perfil.
- O celular volta a conectar sozinho mesmo depois de ter desconectado à mão em outra visita.

## 15/12/2026 — Controle dentro da barra de baixo (B135)

- Ao conectar, a barra de baixo ganha o botão "Controle": os outros botões abrem espaço e o ícone brota como uma gota. O controle abre a partir dele.

## 15/12/2026 — Ícone do controle na barra flutuante (B134)

- O ícone redondo do controle agora também aparece na barra de baixo flutuante do celular, entre Home e Settings.

## 15/12/2026 — Espelhamento automático de verdade (B133)

- O PC volta sozinho ao Modo TV em toda visita e tenta de novo se cair.
- O celular conecta sozinho ao aparelho mais recente da conta, mesmo com mais de um online.

## 15/12/2026 — Janela de Streams sem sobreposição (B132)

- A janela "Streams" do player não tem mais textos um por cima do outro em tablets e celulares (e nas outras telas).

## 15/12/2026 — Filtros no controle do celular (B131)

- A lista de fontes do controle ganhou o botão "Filtros" (idioma, tamanho, imagem, som, formato, origem, TorBox) e a ordem (menor/maior arquivo), como no player.

## 15/12/2026 — Lista de fontes do celular reformulada (B130)

- Cada fonte mostra nome, descrição, qualidade, tamanho e addon com logo.
- Filtros por qualidade e por addon (Torrentio, Meteor, FenixFlix...) no topo da lista.

## 15/12/2026 — Controle em ícone na barra de baixo (B129)

- No celular, a aba do controle virou um ícone redondo no meio da barra de baixo, sem cobrir os botões.
- Ao tocar, o controle abre como uma gota de líquido saindo do ícone, e volta para ele ao minimizar.

## 15/12/2026 — Diagnóstico da lista de fontes do celular (B128)

- Quando a lista de fontes do controle está vazia, mostra quantas fontes chegaram e o erro, se houver.

## 15/12/2026 — Tela "Enviando" mais rápida (B127)

- A tela "Enviando para a TV" mostra quantas fontes já foram consultadas.
- Se em 8 segundos nada for enviado, abre a lista de fontes para escolher na hora.

## 15/12/2026 — Fontes no controle do celular (B126)

- A lista de fontes do controle nunca mais fica vazia quando há fontes: se o filtro não achar nada, mostra todas.
- Novo botão "Todas (n)" na lista, com as fontes de todos os addons (FenixFlix, Torrentio etc.).

## 15/12/2026 — Botão de espelhar só com o ícone

**O que mudou:** o botão de espelhar virou só o ícone, sem texto, fundo nem contorno. Na Home do celular fica no cabeçalho, junto do sininho e do perfil. Nas outras telas, no canto superior direito (no PC, ao lado do sininho). Verde quando conectado. Some no player.

**Como foi feito:** `castOverlay.js` (encaixa o botão no cabeçalho) e `components-68.css`.

**O que alguém precisa fazer:** recarregar o site.

**Não testado:** em celular e PC reais. Detalhes em B125.

---

## 15/12/2026 — Lista de fontes do controle mais confiável

**O que mudou:** se a lista de fontes do controle do celular vier vazia, ela mostra o estado de cada addon (ok, falhou, buscando), busca de novo sozinha uma vez e tem o botão "Tentar de novo". Também deixou de depender da lista em cache da tela de fontes.

**Como foi feito:** `castOverlay.js` e `components-68.css`.

**O que alguém precisa fazer:** recarregar o site no celular. Se a lista continuar vazia, mandar um print: agora ele mostra qual addon falhou.

**Não testado:** com celular e TV reais. Detalhes em B124.

---

## 15/12/2026 — PC/TV usa o perfil do celular sozinho

**O que mudou:** ao conectar ou enviar um filme, o celular manda o perfil dele e o PC/TV troca para esse perfil automaticamente (com as configurações e a chave do TorBox), saindo da tela de escolher perfil. PC/TV que já usou um perfil não mostra mais a escolha ao abrir. O vídeo não trava mais por falta de perfil.

**Como foi feito:** `castManager.js` (perfil no `hello` e no `play`) e `app.js` (`adoptCastProfile`, sem escolha de perfil em receptores).

**O que alguém precisa fazer:** nada.

**Não testado:** com celular e TV reais. Detalhes em B123.

---

## 15/12/2026 — Sempre emparelhado e atalho de espelhar no filme

**O que mudou:** PC e TV ficam em Modo TV por padrão (não precisa mais ligar). O celular conecta sozinho à TV usada antes ou à única TV online. Na página do filme, ao lado do Play, há um botão só com o ícone de espelhar: um toque conecta à TV (fica verde quando conectado).

**Como foi feito:** `castManager.js` (`autoStart` com padrão por tipo de aparelho), `castOverlay.js`, `detailPhone.js` e a página do filme.

**O que alguém precisa fazer:** deixar o site aberto no PC/TV. Para desligar o Modo TV num PC, use "Desativar Modo TV".

**Não testado:** com celular e TV reais. Detalhes em B122.

---

## 15/12/2026 — Voltar certo na TV/PC e aba acima da barra de baixo

**O que mudou:** quando um filme enviado pelo celular termina ou você aperta Voltar no PC/TV, volta para a página do filme (ou Home), e não mais para a tela de fontes. No celular, a abinha do controle fica acima da barra Home/Library. A lista de fontes do controle abre em 1080p e nunca fica vazia quando existem fontes.

**Como foi feito:** `playerScreenMethods-21` (volta do player com `fromCast`), `castOverlay.js` e `components-68.css`.

**O que alguém precisa fazer:** recarregar o site no celular e no PC.

**Não testado:** com celular e TV reais. Detalhes em B121.

---

## 15/12/2026 — Controle do celular mais suave e sem a tela de fontes

**O que mudou:** o controle abre e fecha com animação suave. Ao minimizar, sobra só uma aba pequena no rodapé (toque nela para abrir de novo). O botão de play/pausa foi consertado (ficava torto e perdia toques) e responde na hora. "Trocar fonte" volta a funcionar, com a lista "Qualidade e idioma" no estilo do site. A tela de fontes comum não aparece mais no celular, nem ao voltar de outras telas.

**Como foi feito:** `castOverlay.js` (controle montado uma vez, vigia da tela de fontes), `castManager.js` e `components-68.css`.

**O que alguém precisa fazer:** recarregar o site no celular.

**Não testado:** com celular e TV reais. Detalhes em B120.

---

## 15/12/2026 — Espelhamento automático e fontes iguais às do player

**O que mudou:** depois de conectar uma vez, não precisa mais mexer na TV/PC: o aparelho que foi TV liga o Modo TV sozinho ao abrir o site, e o celular conecta sozinho à última TV quando ela estiver online. A lista de fontes do controle é a mesma do player ("Qualidade e idioma": 4K/1080p/720p e Dublado/Original). Para parar o automático, use "Desativar Modo TV" ou "Desconectar".

**Como foi feito:** `castManager.js` (`autoStart`, memória da TV e do papel do aparelho), `app.js`, `castOverlay.js` e `components-68.css`.

**O que alguém precisa fazer:** conectar uma última vez (TV: Modo TV; celular: conectar) e deixar o site aberto na TV/PC.

**Não testado:** com celular e TV reais. Detalhes em B119.

---

## 15/12/2026 — Escolher a fonte dentro do controle do celular

**O que mudou:** o controle do celular agora tem uma lista de fontes própria, no padrão do site. Ela abre por "Escolher fonte" (na tela "Enviando para a TV") ou por "Trocar fonte" (no controle). Mostra nome, detalhes e addon de cada fonte, com a primeira marcada como "Sugerida". Tocar numa fonte envia para a TV; a lista continua carregando fontes novas sozinha. O celular nunca mais mostra a tela de fontes comum. Também ajustei botões, foco e toque do controle.

**Como foi feito:** `castOverlay.js` lê a lista da tela de fontes que carrega por trás e chama o mesmo `playStream`; guarda do roteador; `components-68.css`.

**O que alguém precisa fazer:** nada.

**Não testado:** com celular e TV reais.

---

## 15/12/2026 — Sem lista de fontes no controle remoto e visual novo

**O que mudou:** ao dar Play com o celular de controle, aparece uma capa "Enviando para a TV" em vez da lista de fontes (com botões para escolher a fonte ou cancelar). Os emojis do controle e da janela de espelhar viraram ícones no padrão do site.

**Como foi feito:** `castOverlay.js` (ícones e capa), guarda do roteador e `components-68.css`.

**O que alguém precisa fazer:** recarregar o site no celular para pegar a versão nova.

**Não testado:** com celular e TV reais. Detalhes em B117.

---

## 15/12/2026 — Escolher a fonte pelo celular

**O que mudou:** no controle remoto do celular há o botão "Escolher outra fonte". Ele abre a lista de fontes do filme que está na TV; ao tocar numa fonte, ela passa a tocar na TV a partir do ponto atual e o celular volta ao controle. O Play normal continua tocando a primeira fonte sozinho.

**Como foi feito:** o roteador guarda a última tela de fontes (`castManager.js`); o botão reabre essa tela em modo manual (`castOverlay.js`).

**O que alguém precisa fazer:** nada.

**Não testado:** com celular e TV reais.

---

## 15/12/2026 — Celular vira controle remoto de verdade

**O que mudou:** quando o celular está conectado a uma TV/PC, o Play toca direto a primeira fonte na TV, sem mostrar a lista de fontes. O celular vira um controle em tela cheia (play/pausa, voltar/avançar 15s, barra de progresso, volume, parar). Na TV/PC, a janela do QR fecha sozinha ao conectar.

**Como foi feito:** `castOverlay.js` (controle em tela cheia e fechamento do QR), guarda do roteador (sai da lista de fontes após enviar para a TV) e `components-68.css`.

**O que alguém precisa fazer:** nada.

**Não testado:** com celular e TV reais. Detalhes em B116.

---

## 15/12/2026 — Botão Voltar alinhado

- **O que mudou:** o "Voltar" da página do filme/série agora fica alinhado com o título e os botões (PC) e com margem igual no celular (B115).
- **Como:** `css/round.css`.
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** celular/iPad de verdade; outras telas com ícones que possam estar fora de linha (preciso de prints).

## 15/12/2026 — App para Windows e logo alinhado ao perfil

- **O que mudou:** novo app de PC "Vips Club" (pasta `desktop/`): abre o site numa janela própria, sem navegador. Como carrega o site publicado, conta, perfis e atualizações são sempre os mesmos do site. No PC o logo acompanha o perfil quando o menu abre.
- **Como:** Electron (`desktop/main.js`), empacotado com `@electron/packager`. Para refazer: `cd desktop && npm install && npx electron-packager . "Vips Club" --platform=win32 --arch=x64 --icon=icon.ico --out=release --overwrite`.
- **O que alguém precisa fazer:** nada; para atualizar o app basta publicar o site.
- **O que ainda não foi testado:** instalador (`electron-builder` falha sem privilégio de links simbólicos no Windows), assinatura do app (o Windows pode avisar "app desconhecido") e tocar um filme dentro do app.

## 15/12/2026 — Logo à esquerda e sininho no canto direito (PC)

- **O que mudou:** no PC o logo VIP'S CLUB ficou alinhado à esquerda do menu lateral e o sininho saiu do menu e foi para o canto superior direito da tela.
- **Como:** `css/round.css`.
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** outros tamanhos de janela do PC.

## 15/12/2026 — Tutorial das fontes, fim do pisca-pisca e seta do teclado na Home

- **O que mudou:** (1) Na primeira vez que alguém abre a lista de fontes (streams) aparece um tutorial em 4 slides: o que são as fontes, o que significam as etiquetas, como filtrar e o que fazer se não abrir. Só aparece uma vez por navegador. (2) Abrir perfil ou filme não pisca mais. (3) Na Home do PC, as setas ↑ ↓ agora rolam a página junto com o foco.
- **Como:** `js/ui/onboarding/streamsTourSteps.js`, `onboardingTour.js`, `css/streams-tour.css`, `webMotion.js`, `motion.css`, arquivos da Home (B114).
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** celular/iPad de verdade; o tutorial foi conferido só como imagens dos slides, não abrindo um filme de verdade; teclado em TV.

## 15/12/2026 — Tamanho do logo e lista de novidades à prova de sobreposição

- **O que mudou:** o logo VIP'S CLUB ficou maior e proporcional em cada tela (celular, tablet com tamanho próprio, menu do PC, perfil, login, carregamento, escolha de modo). A janela de novidades agora usa layout simples de bloco, sem sobreposição de cartões em janelas estreitas.
- **Como:** `css/round.css`, `css/brand.css` (B113).
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** num iPhone/iPad de verdade; o PC usa a escala automática do site, por isso o logo parece menor na tela do que o número no código.

## 15/12/2026 — Logo em todo lugar, "V" só como ícone

- **O que mudou:** o logo VIP'S CLUB agora aparece na tela inicial do celular, no menu lateral do PC e na escolha de perfil. O "V" fica só como ícone do site (aba do navegador e tela inicial do celular).
- **Como:** `homePhone.js`, `sidebarNavigationHelpers-02`, `css/round.css`; também corrigi a lista do sininho que se sobrepunha em janelas estreitas (B113).
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** num iPhone/iPad de verdade.

## 15/12/2026 — Sininho de novidades, tela de escolha nova e preto OLED

- **O que mudou:** (1) O aviso de atualização que abria sozinho sumiu no site; no lugar há um sininho (celular, menu lateral do PC e escolha de perfil) com uma bolinha amarelo-laranja quando há novidade; ao tocar abre a lista "Novidades". (2) A tela "Como você quer usar o app?" ficou em português, sem a palavra Nuvio, com cartões Essencial x Avançado mostrando o que cada um libera (o que o Essencial não tem aparece riscado) e prévias dos visuais da tela inicial. (3) O fundo do site agora é preto puro (#000) para telas OLED.
- **Como:** `js/ui/components/whatsNewBell.js`, `assets/data/novidades.json` (lista editável), `experienceModeSelectionScreen.js`, `css/experience.css`, `themeManager.js` (preto forçado no site, TVs não mudam), `app.js` (aviso antigo só nas TVs) (B113).
- **O que alguém precisa fazer:** a cada publicação nova, acrescentar uma entrada no topo de `assets/data/novidades.json` (id novo) para a bolinha acender.
- **O que ainda não foi testado:** num iPhone/iPad de verdade, e o tom de preto em uma tela OLED real.

## 15/12/2026 — Logo nos cantos e cantos mais redondos

- **O que mudou:** o logo aparece no canto superior esquerdo da tela inicial do celular/tablet (o "V"), no topo do menu lateral do PC (o "V") e na escolha de perfil (logo completo). No celular e tablet (Safari inclusive) a barra de baixo virou uma barra flutuante arredondada, os cartões de filme e a foto da página do filme ficaram com cantos bem arredondados, e os quadrados de perfil também.
- **Como:** `css/round.css`, `homePhone.js`, `sidebarNavigationHelpers-02`, `profileSelectionScreenMethods-01-mount.js` (B112).
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** num iPad/iPhone de verdade (só simulei Safari de iPad no Brave), e o logo nas telas de TV.

## 15/12/2026 — Movimento mais forte e resposta imediata ao toque

- **O que mudou:** ao tocar num filme, a tela escurece e borra na hora e some quando a página chega (antes parecia travado, sem reação por uns 0,5 s). As transições de tela, os cartões e as janelinhas ficaram maiores e mais longos, e o conteúdo que aparece depois do carregamento também desliza.
- **Como:** `js/ui/motion/webMotion.js` (véu `#nvVeil`, ligado ao toque e à navegação do roteador), `css/motion.css` (animações mais longas, curva mais suave) (B111).
- **O que alguém precisa fazer:** nada. Se achar forte demais, é só falar.
- **O que ainda não foi testado:** num iPhone de verdade. No teste do PC, o chrome não mostrou quedas de quadro, então a sensação de trava vem do tempo de espera da rede, que o véu agora disfarça.

## 15/12/2026 — Logo e ícone do Vip's Club

- **O que mudou:** o site agora usa o logo VIP'S CLUB (login, telas de início, carregamento) em todos os temas, o ícone "V" na aba do navegador e ao salvar na tela inicial do celular, e o título da aba virou "Vip's Club".
- **Como:** arquivos `assets/brand/vips-club-logo.svg` e `vips-club-icon*.svg/png`, `manifest.webmanifest`, `css/brand.css` e `brandWordmark.js` (B110). Os arquivos vieram do Google Drive.
- **O que alguém precisa fazer:** quem já salvou o site na tela inicial do iPhone precisa remover e salvar de novo para pegar o ícone novo.
- **O que ainda não foi testado:** o logo em cada tela e tema (testei só a tela de login), e o ícone num iPhone de verdade.

## 15/12/2026 — Páginas de filme e série em vidro

- **O que mudou:** a página de cada filme ou série ganhou, ao fundo, o pôster borrado (estilo vidro da Apple) tingido com a cor do tema escolhido. Botões e sinopse viram painéis de vidro, e as marcas que eram vermelhas (barrinha e sublinhado das abas) seguem o tema. O texto cinza ficou mais claro para ler sobre qualquer pôster.
- **Como:** `css/detail-glass.css` e uma camada `.detail-glass` na página de detalhes. A skill impeccable revisou: tirei o blur dos cartões de episódio (pesado no celular), reforcei o escurecimento e troquei o "desligar tudo" do movimento reduzido por um fade curto.
- **O que alguém precisa fazer:** nada; recarregar o site.
- **O que ainda não foi testado:** num iPhone de verdade e com todos os temas (testei padrão, dourado e azul).

## 15/12/2026 — Tela de detalhes primeiro e movimento no site

- **O que mudou:** no site, todo filme ou série (Play do destaque, Continuar assistindo, cartões) abre antes a tela de detalhes, com Retomar / Começar do início / Baixar. Também entrou movimento: telas deslizam ao entrar (e voltam suaves), pôsteres sobem um após o outro, janelas e avisos aparecem com animação, imagens surgem aos poucos e botões e cartões reagem ao toque e ao mouse.
- **Como:** `detailsFirst()` na tela de detalhes (B109), `js/ui/motion/webMotion.js` e `css/motion.css`. Fica desligado em TVs e quando o aparelho pede "reduzir movimento".
- **O que alguém precisa fazer:** nada; recarregar o site depois do deploy.
- **O que ainda não foi testado:** num iPhone de verdade e com Continuar assistindo preenchido (o teste automático não tinha histórico).

## 15/12/2026 — Tela de escolher perfil em quadrados

- **O que mudou:** a tela "Who's watching?" agora tem fundo preto e perfis em quadrados com o nome embaixo. No celular são 2 por linha, no tablet 3, no PC e na TV todos em uma linha. O lápis no canto liga e desliga o modo de gerenciar perfis (celular, tablet e PC).
- **Como:** novo `css/profile-picker.css` (tamanhos por tipo de tela) e o botão de lápis em `profileSelectionScreenMethods-01-mount.js` (B108).
- **O que alguém precisa fazer:** nada; só recarregar o site depois do deploy.
- **O que ainda não foi testado:** numa TV de verdade e com fotos de perfil (os testes usaram perfis de teste só com letras).

## 15/12/2026 — Próximo episódio preparado antes da troca

- **O que mudou:** no fim do episódio o começo do próximo vídeo já é pedido ao TorBox, para a troca ser mais rápida.
- **Como:** `nextEpisodePreload.js`. A busca das fontes e o link já eram feitos 10 minutos antes; agora, nos últimos 90 segundos, o vídeo também é aquecido.
- **O que alguém precisa fazer:** nada; só recarregar o site depois do deploy.
- **O que ainda não foi testado:** o ganho de tempo com o TorBox de verdade e no iPhone.

## 15/12/2026 — Baixar pega uma versão leve

- **O que mudou:** o Baixar escolhe sozinho um arquivo menor (720p ou 1080p, mesmo som) e mostra o tamanho (B106).
- **Como:** novo `js/core/streams/lightDownload.js`, usado pelo botão de download no site.
- **O que alguém precisa fazer:** nada; só recarregar o site depois do deploy.
- **O que ainda não foi testado:** download com o TorBox de verdade, no iPhone.

## 15/12/2026 — O addon escolhido não muda entre episódios

- **O que mudou:** o próximo episódio fica no mesmo addon, mesmo que outro tenha dublagem. Só muda se o addon não tiver o episódio ou se você escolher outro (B105).
- **Como:** `seriesPreference.js` e o salvamento do addon.
- **O que alguém precisa fazer:** em série que já trocou de addon, escolher uma vez o addon certo na janela Streams.
- **O que ainda não foi testado:** com os addons de verdade.

## 15/12/2026 — Mesmo player em todos os aparelhos

- **O que mudou:** o site aberto na TV agora usa o mesmo player (e o mesmo visual) do PC; os cartões de próximo episódio e pular abertura combinam com a barra de controles (B104).
- **Como:** `scripts/serve.mjs` define a plataforma como navegador; CSS dos cartões.
- **O que alguém precisa fazer:** recarregar o Nuvio na TV.
- **O que ainda não foi testado:** uma TV de verdade (só simulação com controle remoto).

## 15/12/2026 — Próximo episódio sozinho e sincronização entre aparelhos

- **O que mudou:** no último minuto aparece **Próximo episódio** com contagem de 10 s e passa sozinho (B102). Criado o script que faz PC e celular dividirem o que foi assistido, onde parou e Minha lista (B103).
- **Como:** `playSettings` e `docs/supabase/05-history-library-sync.sql`.
- **O que alguém precisa fazer:** rodar `docs/supabase/05-history-library-sync.sql` no SQL Editor do Supabase e recarregar os dois aparelhos.
- **O que ainda não foi testado:** o SQL no Supabase de verdade; o próximo episódio no iPhone.

## 15/12/2026 — Pausa sem tela por cima e play sem emoji

- **O que mudou:** ao pausar e ficar um tempo parado, não aparece mais a tela "You're watching"; a imagem do filme fica. A opção dela saiu das configurações. O play dos episódios virou um ícone desenhado (B101).
- **Como:** `schedulePauseOverlay` e `css/phone-detail.css`.
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** iPhone e TV de verdade.

## 15/12/2026 — Próximo episódio no mesmo addon

- **O que mudou:** ao passar de episódio, o player continua no addon que você estava assistindo (B100). Se ele não tiver o episódio, ou só tiver sem dublagem e outro tiver dublado, usa outro.
- **Como:** `seriesPreference.js` e `playerVideoLifecycleHandlers.js`.
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** com os addons reais numa série de verdade.

## 15/12/2026 — Uma janela de streams só, que se atualiza sozinha

- **O que mudou:** o botão de stream do player abre a mesma janela **Streams** que já abria por Episódios, também em filmes. Ela busca de novo toda vez que abre, sem precisar de Reload, e escolher um link para o que está tocando continua do mesmo ponto. Os filtros ficam no topo da lista, fechados. A lista "Escolher stream" saiu (B99).
- **Como:** `playerStreamWindow.js`.
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** iPhone de verdade e os addons reais (testado no Brave simulando o celular, com um addon de teste).

## 15/12/2026 — Tela do filme nova no celular e no tablet

- **O que mudou:** ao abrir um filme ou série, a imagem fica no topo com o botão Trailer; abaixo vêm o nome, ano e nota, Assistir, **Baixar**, a barra de onde você parou, a sinopse, o elenco, Minha lista, Já vi e **Compartilhar**. Nas séries os episódios ficam um embaixo do outro, na aba **Episódios**. O logo saiu do topo da tela inicial. O trailer não toca mais sozinho no celular (B98). No computador e na TV nada muda.
- **Como:** `detailPhone.js` desenha as peças novas; visual em `css/phone-detail.css`. **Baixar** abre o player e prepara o arquivo (`pendingDownload.js`).
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** aparelho de verdade; o Baixar com a conta TorBox; o menu de compartilhar do celular.

## 15/12/2026 — Tela inicial nova no celular e no tablet

- **O que mudou:** no celular e no tablet (em pé ou deitado) a tela inicial tem logo e perfil no topo, abas Séries, Filmes e Categorias, um destaque grande em tela cheia com gêneros e os botões Minha lista, Assistir e Informações, e o Continuar assistindo em cartazes com botão de play, barra de progresso e o nome do perfil. Menu de baixo em preto. No computador e na TV nada muda.
- **Como:** `homePhone.js` desenha as peças novas; o visual está em `css/mobile.css`. Tablet deitado (tela de toque) passou a usar o mesmo layout do celular.
- **O que alguém precisa fazer:** nada.
- **O que ainda não foi testado:** iPhone, iPad e Android de verdade (testado só no Brave simulando os tamanhos).

## 15/12/2026 — Filtros em Escolher stream e menus novos

- **O que mudou:** a lista de streams tem filtros por qualidade, idioma, addon, tamanho, imagem (HDR/Dolby Vision), som, formato, origem e prontos no TorBox, além de ordenar por tamanho. Só aparecem os filtros que fazem diferença no título. A escolha fica salva no navegador. Os menus de stream, qualidade, áudio e legenda ganharam o mesmo visual da barra.
- **Como:** `playerStreamFilters.js` lê as informações do nome que o addon escreve; estilos em `css/player-quality-menu.css`, só no navegador.
- **O que alguém precisa fazer:** nada. Os filtros valem só para a lista; o play automático não muda.
- **O que ainda não foi testado:** testado com streams de mentira no Brave; falta ver com os nomes reais do Torrentio/Meteor, no iPhone e na TV.

## 15/12/2026 — Player novo: barra flutuante e ícones finos

- **O que mudou:** no site, os controles ficam num painel flutuante translúcido, com ícones de traço fino; Voltar e Início viraram dois botões redondos; a lista de avisos do filme não cobre mais esses botões. No celular em pé os botões cabem numa linha.
- **Como:** `playerWebIcons.js` e `css/player-float.css`, valendo só no navegador. O player das TVs não mudou.
- **O que ainda não foi testado:** testado com vídeo de mentira no Brave; falta ver num filme de verdade, no iPhone e na TV.

## 15/12/2026 — Escolher stream, sem precisar de Reload

- **O que mudou:** há o botão **Escolher stream**, na barra do player ao lado da engrenagem, com todos os streams (qualidade, idioma, nome do arquivo, addon e tamanho). A engrenagem também se atualiza sozinha ao abrir.
- **Como:** `playerStreamList.js`; a busca nos addons é refeita a cada abertura.
- **Precisa fazer:** atualizar a página.
- **Ainda não testado:** iPhone e TV.

## 15/12/2026 — Download do player

- **O que mudou:** o botão de download mostra **Baixar arquivo** para clicar e, quando o arquivo está no TorBox, baixa o original mesmo tocando a versão convertida.
- **Precisa fazer:** atualizar a página.
- **Ainda não testado:** com a conta TorBox real.

## 13/12/2026 — Sem a legenda do TorBox

- **O que mudou:** a opção **Legenda do próprio filme** saiu da engrenagem, a pedido. A qualidade mais leve e o **Skip Intro** continuam. As legendas do app não mudaram.
- **Precisa fazer:** atualizar a página.

## 13/12/2026 — Qualidade mais leve, legenda do filme e pular abertura

- **O que mudou:** na engrenagem há **Mesmo arquivo, mais leve** (720p ou 480p sem trocar de fonte nem perder o áudio) e **Legenda do próprio filme** (sincronizada; escolhendo uma, a legenda do app sai). Em séries aparece **Skip Intro** quando o TorBox reconhece a abertura, e a escolha de qualidade e legenda vale para os próximos episódios.
- **Como foi feito:** o app pede ao TorBox uma nova conversão do mesmo arquivo. A legenda vem gravada na imagem.
- **Precisa fazer:** atualizar a página.
- **Limites:** só aparece em vídeos convertidos pelo TorBox. Legendas de imagem não funcionam. A abertura que o TorBox marca começando em 0 s é ignorada, por costumar estar errada, então o botão aparece em poucos episódios.
- **Testado:** no Brave, com o TorBox real: legenda e 720p no Fall; botão, 720p e memória da série em Breaking Bad.
- **Não testado:** 480p, legenda repetida no próximo episódio, iPhone e TV.

## 13/12/2026 — Filme dublado sem som no começo, e volume no Brave

- **O que mudou:** filmes cujo áudio em português começa atrasado (caso do Fall) agora tocam desde o começo, e o **Nivelado** e o **Noite** funcionam neles. Se o volume não ligar, aparece uma linha **detalhe:** embaixo dos botões.
- **Como foi feito:** a versão convertida do TorBox passou a tocar no player próprio do navegador, com permissão para ajustar o som.
- **Precisa fazer:** atualizar a página.
- **Testado:** Fall com o TorBox real, no Brave. iPhone e TV não mudaram.

## 13/12/2026 — Aviso de que o volume foi nivelado

- **O que mudou:** aparece **Volume "Noite" ligado ✓** (ou "Nivelado"), e embaixo dos botões fica **Ligado neste vídeo** ou o motivo de não ter ligado.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox real.

## 12/12/2026 — Volume das cenas em mais filmes

- **O que mudou:** o **Nivelado** e o **Noite** agora também tentam funcionar com links prontos dos add-ons. Se não der, a mensagem diz o motivo.
- **Precisa fazer:** atualizar a página. Se aparecer "Volume não ajustado", mandar o texto da mensagem.
- **Não testado:** com o TorBox real.

## 12/12/2026 — Modo Noite com a fala mais alta

- **O que mudou:** o botão **Noite** agora deixa a fala 3 dB mais alta.
- **Como foi feito:** ajuste medido com o áudio inteiro de um filme livre (Tears of Steel): a fala saía mais baixa que no Nivelado.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com um filme do TorBox.

## 12/12/2026 — Volume das cenas (fala alta, explosão baixa)

- **O que mudou:** na engrenagem, em Áudio, há três botões: **Normal**, **Nivelado** e **Noite**. Os dois últimos aumentam a voz e seguram as cenas barulhentas. A escolha vale para todos os filmes e séries, em cada aparelho.
- **Como foi feito:** compressor e reforço de voz no motor de áudio do navegador. Num link direto do TorBox o app troca para a versão convertida, porque o navegador não deixa mexer no som do link direto.
- **Precisa fazer:** atualizar a página e escolher uma vez.
- **Não testado:** com o TorBox real (a troca para a versão convertida) e o efeito num filme de verdade. Não aparece no iPhone/iPad nem na TV.

## 12/12/2026 — Série lembra a configuração e prepara o próximo episódio

- **O que mudou:** o áudio (português, original ou voz de outra fonte) e a qualidade escolhidos na engrenagem valem para os próximos episódios da mesma série. Faltando uns 10 minutos, o app já procura o próximo episódio e abre o link, para começar mais rápido.
- **Precisa fazer:** atualizar a página. Escolha uma vez na engrenagem para o app guardar.
- **Obs.:** fica guardado em cada aparelho. O vídeo em si não é baixado antes.
- **Não testado:** numa série de verdade com o TorBox.

## 12/12/2026 — Botão "Baixar versão dublada"

- **O que mudou:** quando existe um arquivo dublado que o TorBox não tem pronto, a engrenagem mostra **Baixar versão dublada** (tamanho e quantas pessoas compartilham). Dá para assistir enquanto baixa; quando fica pronto, aparece um aviso e ele entra na lista de arquivos dublados.
- **Também:** no play, um arquivo que com certeza tem português vem antes de um que só diz "Dual"; trocar a qualidade não liga mais dublagem sincronizada sozinho (toque na voz se quiser); o mesmo arquivo de dois addons aparece uma vez só.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox de verdade (só com um simulado).

## 12/12/2026 — Todos os áudios na engrenagem, português primeiro

- **O que mudou:** a coluna de áudio mostra tudo, em quatro grupos: faixas em português do vídeo; **arquivos dublados** (troca o arquivo e o som já vem certo, sem sincronizar); só a voz dublada sobre a imagem atual (precisa sincronizar); e as outras faixas do vídeo (inglês, original etc.).
- **Precisa fazer:** atualizar a página.
- **Dica:** se a sincronia der problema, use um item do grupo "troca o arquivo".
- **Obs.:** trocar o arquivo pode mudar a qualidade.
- **Não testado:** com o TorBox.

## 10/12/2026 — Dublagem de outra fonte só toca quando está sincronizada

- **O que mudou:** quando o filme não tem português e o app pega a voz de outra fonte, o áudio original continua até a dublagem estar alinhada (uns 20 a 30 s), e só então troca. Se não alinhar, a dublagem é descartada, o áudio original fica e o app tenta outra fonte. A imagem não pula mais ao sincronizar.
- **Como:** o app só ouve a dublagem por dentro até achar o atraso. Filmes que vinham como arquivo direto do TorBox passam para a versão convertida do TorBox, que deixa o app comparar os dois sons.
- **Precisa fazer:** atualizar a página.
- **iPhone:** a dublagem de outra fonte não liga (lá não dá para sincronizar); fica o áudio original.
- **Não testado:** com o TorBox e no iPhone (só com som de teste no navegador).

## 09/12/2026 — Só as qualidades que existem

- **O que mudou:** a engrenagem só mostra resoluções com fonte pronta e confirmada; "4K" no título de um arquivo 1080p não conta mais como 4K.
- **Precisa fazer:** atualizar a página.
- **Obs.:** a qualidade pode ser de outra língua; a dublagem entra sincronizada.
- **Não testado:** com o TorBox.

## 09/12/2026 — Qualidade e áudio independentes

- **O que mudou:** trocar a qualidade mantém o áudio que você estava usando (português, original ou dublagem de outra fonte), e trocar o áudio mantém a qualidade.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox.

## 09/12/2026 — Busca por português começa junto com o filme

- **O que mudou:** não precisa mais abrir a engrenagem; a procura começa no Play e para se você sair.
- **Precisa fazer:** atualizar a página.
- **Obs.:** as fontes verificadas aparecem na sua conta TorBox.
- **Não testado:** com o TorBox.

## 09/12/2026 — Dublado como padrão (menos anime)

- **O que mudou:** os filmes e séries começam dublados quando há dublagem; anime começa em japonês. Na engrenagem, o áudio original aparece primeiro.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox.

## 09/12/2026 — Dublagem que não carrega sai da lista

- **O que mudou:** se uma dublagem falhar, o app tenta a próxima e tira a ruim da lista.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox.

## 09/12/2026 — Dublagem sincroniza mais rápido

- **O que mudou:** a dublagem carrega mais cedo e o atraso é conferido mais vezes até acertar; o ganho é de alguns segundos.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com filme real.

## 09/12/2026 — Vídeo e áudio separados na engrenagem

- **O que mudou:** à esquerda se escolhe a qualidade do vídeo; à direita, o áudio (as faixas do arquivo ou a dublagem de outra fonte, sincronizada).
- **Precisa fazer:** atualizar a página.
- **Não testado:** a dublagem emprestada com o TorBox.

## 09/12/2026 — Dublagem automática sempre na engrenagem

- **O que mudou:** o botão fica sempre ali; apagado quando não há fonte dublada para usar.
- **Precisa fazer:** atualizar a página.

## 09/12/2026 — O menu só afirma "Dublado" quando confirmado

- **O que mudou:** pelo nome da fonte aparece "Dublado? (pelo nome)"; "Dublado (Português)" só quando o TorBox confirma a faixa.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox.

## 09/12/2026 — Sem português, o áudio fica no idioma original

- **O que mudou:** o site não pega mais a primeira faixa do arquivo (que podia ser japonês); usa o idioma original ou inglês.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox.

## 09/12/2026 — Engrenagem procura o áudio em português antes de dizer que não tem

- **O que mudou:** quando o nome das fontes não fala em português, o site pergunta ao TorBox quais áudios o arquivo tem.
- **Precisa fazer:** atualizar a página.
- **Obs.:** as fontes verificadas aparecem na sua conta TorBox.
- **Não testado:** com o TorBox.

## 09/12/2026 — Dublagem não fica mais presa em 35%

- **O que mudou:** o carregamento da dublagem força o início e desiste rápido quando a fonte falha, tentando outra.
- **Precisa fazer:** atualizar a página.
- **Não testado:** com o TorBox e no iPhone.

## 09/12/2026 — Dublagem só pela engrenagem

- **O que mudou:** saiu o botão "Dub β" da barra do player; use a engrenagem.
- **Precisa fazer:** atualizar a página.

## 09/12/2026 — Aviso de "Áudio PT-BR não disponível"

- **O que mudou:** a engrenagem avisa quando a resolução não tem português e mostra a dublagem automática quando é possível.
- **Precisa fazer:** atualizar a página.

## 09/12/2026 — Vinheta no lugar do filme é pulada

- **O que mudou:** quando a fonte entrega um vídeo curtinho em vez do filme, o site passa para outra. O ícone da engrenagem voltou a aparecer.
- **Precisa fazer:** atualizar a página.

## 09/12/2026 — Fim da tela de "Playback Error"

- **O que mudou:** quando uma fonte não abre, o site tenta outra sozinho, também depois de trocar a qualidade. A engrenagem não mostra mais link direto que o aparelho não abre.
- **Precisa fazer:** atualizar a página.
- **Não testado:** no iPhone.

## 09/12/2026 — Tela de carregamento do Nuvio ao abrir um filme

- **O que mudou:** saiu a tela "Finding stream source"; agora aparece o fundo do filme com o logo.
- **Precisa fazer:** nada.

## 09/12/2026 — Play direto de verdade e dublagem automática na engrenagem

- **O que mudou:** o Play agora começa o filme sem pedir a fonte (a versão anterior não funcionava). Na engrenagem, quando a resolução não tem dublagem, aparece "Dublagem automática (β)".
- **Precisa fazer:** atualizar a página com Ctrl+Shift+R.
- **Não testado:** a dublagem automática com o TorBox.

## 08/12/2026 — Nuvio atualizado para a versão 1.5.5

- **O que mudou:** o site passou a usar a versão oficial 1.5.5 do Nuvio, mantendo as nossas funções.
- **Precisa fazer:** atualizar a página com Ctrl+Shift+R.
- **Não testado:** reprodução com o TorBox e TVs.

## 08/12/2026 — Engrenagem no player

- **O que mudou:** a engrenagem do player abre "Qualidade e idioma": resoluções à esquerda e idiomas à direita.
- **Precisa fazer:** nada.
- **Não testado:** no player com um filme de verdade.

## 08/12/2026 — Qualidade e idioma dentro do player

- **O que mudou:** o Play vai direto ao filme. Para trocar, use no player "Qualidade e idioma": primeiro a resolução, depois dublado ou original. "Voltar" leva à página do filme.
- **Precisa fazer:** nada.
- **Não testado:** na tela com fontes reais.

## 08/12/2026 — Play em um clique

- **O que mudou:** ao apertar Play, o filme começa sozinho na melhor fonte (1080p dublado quando houver). Se ela falhar, o app tenta a próxima. Para escolher na mão, volte uma vez no player.
- **Precisa fazer:** nada.
- **Não testado:** com o TorBox de verdade.

## 08/12/2026 — O site testa os links antes de você escolher

- **O que mudou:** ao abrir as fontes, as primeiras de cada grupo são testadas, e as que estiverem quebradas somem em alguns segundos.
- **Precisa fazer:** nada.
- **Obs.:** os torrents testados aparecem na lista da sua conta TorBox.
- **Não testado:** com o TorBox de verdade.

## 08/12/2026 — Desligar addon agora funciona

- **O que mudou:** a escolha de ligar ou desligar um addon passa a ser salva na conta; antes ele voltava ligado.
- **Precisa fazer:** desligar de novo, no perfil principal, os addons que não quer.

## 08/12/2026 — Dublagem lembra o ajuste e se perde menos

- **O que mudou:** o atraso que deu certo fica guardado para aquele filme e aquela dublagem; e o ajuste automático só faz uma mudança grande depois de confirmar duas vezes.
- **Precisa fazer:** nada.
- **Não testado:** com filme real.

## 08/12/2026 — Fontes organizadas por qualidade e dublagem

- **O que mudou:** a tela de fontes mostra os botões "4K Dublado", "1080p Dublado", "4K", "1080p" e "Outras" no lugar dos nomes dos addons.
- **Precisa fazer:** nada.
- **Obs.:** a lista dentro do player continua como antes.

## 08/12/2026 — Links quebrados somem da lista

- **O que mudou:** quando uma fonte falha ao tocar, ela deixa de aparecer na lista por 3 dias naquele navegador. Se todas falharem, todas voltam.
- **Precisa fazer:** nada.
- **Obs.:** o link só some depois de falhar a primeira vez.

## 08/12/2026 — Menos filmes sem som no navegador

- **O que mudou:** o site passa a pedir o áudio convertido do TorBox também quando o filme tem som Dolby/DTS e o TorBox dizia que não precisava, e tenta de novo quando o pedido falha.
- **Precisa fazer:** nada. Se um filme continuar mudo, avise o nome dele e o da fonte.
- **Não testado:** com um filme real do TorBox.

## 02/12/2026 — Sinopses em português do Brasil (precisa de uma chave grátis)

- **O que mudou:** o app agora usa o TMDB para traduzir sinopses, títulos e logos para **português do Brasil**, na página do filme, no destaque do topo e no cartão que abre ao parar o mouse. Vale para todos os perfis, uma vez por navegador; depois dá para mudar em Ajustes.
- **Precisa fazer:** **criar uma chave grátis** em themoviedb.org (Configurações → API) e colocá-la em `TMDB_API_KEY` nas variáveis do Render. **Sem a chave tudo continua em inglês.**
- **Obs.:** títulos sem tradução no TMDB continuam em inglês.
- **Não testado:** com a chave (não temos uma ainda).

## 02/12/2026 — Filtro de ano: "2010+" em vez de só a década

- **O que mudou:** no filtro de ano (Descobrir), as opções agora são "a partir de": **2020+, 2010+, 2000+, 1990+, 1980+, 1970+**. Por exemplo, 2010+ mostra de 2010 até o ano atual, e não só 2010 a 2019. "Antes de 1970" continua. O filtro agora se chama "Ano".
- **Precisa fazer:** nada.

## 02/12/2026 — Home no computador: sinopse e Play no próprio filme, sem rolar a página

- **O que mudou:** ao **parar o mouse num filme** (meio segundo), abre ali mesmo um cartão com a imagem, a nota, o ano, a **sinopse** e os botões **Play** e **Mais informações**. A página **não rola nem sobe mais** ao clicar: clicar no filme abre a página dele como antes. O destaque grande do topo continua (com Play), mas agora sai da frente quando você rola.
- **Precisa fazer:** nada. Celular e TV continuam como estavam.
- **Obs.:** a sinopse vem do catálogo; alguns títulos não trazem.
- **Não testado:** no site de vocês com o TorBox (testado localmente no mesmo layout).

## 02/12/2026 — Home no computador: destaque grande no topo, estilo Netflix, com Play

- **O que mudou:** a Home do computador ganhou um **destaque grande no topo** (imagem, logo, nota, descrição) com os botões **Play** e **Mais informações**. Ele troca com suavidade para o filme em que você **parar o mouse**, **some quando você rola a página** (as fileiras ficam com a tela toda) e, se você **clicar num filme** com o destaque fora da tela, volta ao topo já mostrando esse filme com o Play. **Play** já abre a lista de versões; clicar de novo num filme que já está no destaque abre a página dele. Isso substitui o cartãozinho da versão anterior.
- **Precisa fazer:** nada. Celular, TV e "Continuar assistindo" continuam como estavam.
- **Obs.:** a troca do destaque leva uns 2 segundos na primeira vez (carrega a imagem grande).
- **Não testado:** no site de vocês com o TorBox (testado localmente no mesmo layout).

## 02/12/2026 — Home no computador: cartão estilo Netflix ao passar o mouse

- **O que mudou:** ao passar o mouse num pôster, ele agora **cresce num cartão pequeno** (imagem larga, nome, nota do Rotten Tomatoes, ano e "Ver detalhes"), em vez de abrir um destaque gigante que cobria os títulos das fileiras. Nada se mexe nem rola; o cartão some quando o mouse sai, e clicar abre o filme.
- **Precisa fazer:** nada. Celular, TV e "Continuar assistindo" continuam como estavam.
- **Obs.:** o cartão mostra só o que o pôster já traz (sem gêneros nem sinopse).
- **Não testado:** no site de vocês com o TorBox (testado localmente no mesmo layout).

## 02/12/2026 — Tutorial animado na primeira visita

- **O que mudou:** quem entra pela primeira vez num navegador vê um tutorial curto e animado (8 passos) assim que chega na Home: escolher o perfil, achar um filme, dar Play e escolher a versão (as dubladas ficam no topo), controlar o vídeo, trocar áudio/legenda e usar a dublagem, e uma lista de **"Algo deu errado?"** com a solução de cada problema. Aparece **uma vez só** por navegador (dá para pular ou fechar com Esc). Vale para **todo mundo**, mesmo quem já tem conta. Para rever: botão **Ver tutorial** na tela de perfis ("Quem está assistindo?") ou **Ajustes → Sobre → Ver tutorial**.
- **Como:** as cenas são desenhos animados das telas reais, não fotos, para nunca ficarem desatualizadas.
- **Precisa fazer:** nada.
- **Não testado:** num iPhone de verdade (testado no tamanho de iPhone, em pé e deitado, e no computador).

## 01/12/2026 — Barra do vídeo: arrastar com o dedo, igual ao YouTube

- **O que mudou:** no celular dá para **encostar na barra de progresso e arrastar**: o tempo aparece em cima do dedo e o vídeo pula quando você solta. Arrastar até a ponta leva ao fim. A área de toque ficou maior (dá para pegar um pouco acima da linha), sem atrapalhar os botões de baixo. No computador também dá para arrastar com o mouse.
- **Precisa fazer:** nada.
- **Não testado:** num iPhone de verdade (testado no tamanho de iPhone, deitado e em pé, e no computador).

## 29/11/2026 — Catálogos Netflix, Prime, Disney+, Max e Globoplay + guia do AIOStreams

- **O que mudou:** instalado para todos o addon **Streaming Catalogs** (versão Brasil). A Home ganhou fileiras com o que está em alta na Netflix, Prime Video, Disney+, Max e Globoplay (filmes e séries), além do **Top 10 da Netflix no Brasil**. Novo guia `docs/AIOSTREAMS.md`: como montar o AIOStreams (vários buscadores de fontes juntos) sem perder o TorBox, o áudio em português, as dubladas e o Dub β.
- **Como:** o addon foi instalado pelo perfil principal (vale para todos via Supabase); nada no código mudou.
- **Precisa fazer:** para o AIOStreams, seguir o guia e mandar o link do manifest para testar antes de instalar.
- **Testado:** no site local as 12 fileiras apareceram e abrir um título (The Empress, do Top 10) funcionou; no site, o `/__status` mostra 5 addons no Supabase.

## 29/11/2026 — Próximo episódio começa sozinho

- **O que mudou:** nas séries, quando chegam os créditos, o próximo episódio começa sozinho (com contagem no cartão "Next Episode"), para todos os perfis.
- **Precisa fazer:** nada. Quem não quiser pode desligar em Ajustes → Reprodução → "Autoplay next episode"; essa escolha fica salva.

## 29/11/2026 — "Pular abertura" e "Próximo episódio" funcionando no site

- **O que mudou:** o Nuvio já tinha esses botões (não precisa de addon), mas no site eles nunca apareciam: o banco de aberturas (IntroDB) bloqueava o navegador. Agora a busca passa pelo servidor do site. Nas séries aparece **"Skip Intro"** durante a abertura e, nos créditos, o cartão **"Next Episode ▶ Play"**. No celular os dois ficaram em tamanho de dedo.
- **Precisa fazer:** nada. Para o próximo episódio começar **sozinho**, ligue "Autoplay next episode" nos ajustes do player.
- **Obs.:** só funciona nos episódios que o IntroDB/AnimeSkip conhecem (a maioria das séries populares e animes).
- **Não testado:** com uma série real tocando pelo TorBox (testado com os tempos reais de Breaking Bad e um vídeo de teste).

## 29/11/2026 — Fontes sem som trocam sozinhas (FrostStream)

- **O que mudou:** quando uma fonte toca sem som no navegador (como as 4K/1080p do FrostStream, que têm áudio Dolby e o Chrome não toca), o player percebe em uns 6 segundos, avisa "Fonte sem som neste navegador (áudio Dolby). Trocando para outra…" e passa sozinho para a próxima fonte, no mesmo ponto do filme.
- **Por que não dá para converter o som dessas fontes:** o FrostStream bloqueia servidores (Cloudflare), então o áudio não pode ser convertido nem passar pelo TorBox. No **Edge** essas fontes tocam com som normalmente.
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** com o FrostStream de verdade no player (testado com vídeos com áudio Dolby e AAC).

## 28/11/2026 — Listas do Rotten Tomatoes na Home

- **O que mudou:** a Home ganhou 10 fileiras com listas reais do Rotten Tomatoes, depois dos catálogos de sempre: **Populares nos cinemas**, **Populares no Rotten Tomatoes** (filmes e séries), **Certified Fresh · os mais populares** e listas por gênero (filmes: Ação, Comédia, Terror, Animação; séries: Drama, Crime). As outras 18 listas que o CineRotten tem (Drama, Suspense, Ficção, Romance, Guerra, Documentários, Reality…) ficam no **Discover** (Type → Catalog). Abrir um título dessas fileiras funciona como em qualquer catálogo.
- **Como:** as listas vêm do CineRotten (`rt_lists.json`, `rt_lists_serie.json` e `hype.json`) e são copiadas para `assets/data/rt-lists.json` (173 KB) por `scripts/buildRtLists.mjs`. O app as mostra como um addon interno "Rotten Tomatoes" (como os servidores de mídia), que não é salvo na conta. Detalhes em BUGS.md (B48).
- **Precisa fazer:** nada para ver. Para listas novas (o CineRotten atualiza aos domingos), rode `node scripts/buildRtLists.mjs` e `node scripts/buildRtScores.mjs` e envie para o GitHub.
- **Não testado:** no Safari de um iPhone de verdade (testado no tamanho do iPhone no navegador). As listas são de 24 e 25/11/2026.

## 28/11/2026 — Notas do Rotten Tomatoes (CineRotten) nos pôsteres, nos detalhes e no Discover

- **O que mudou:**
  - **Pôsteres** (home, Discover, "ver tudo", busca, biblioteca) mostram a nota do público 🍿 (Popcornmeter). Quando não há nota do público, mostram a da crítica 🍅 (Tomatometer).
  - **Detalhes do título:** ao lado do IMDb aparecem as duas notas, com o número de críticas e de notas do público (ex.: 🍅 77% · 62 críticas, 🍿 76% · 2.5k notas). Vale para filmes, séries, animes e doramas.
  - **Discover:** novos filtros — crítica mínima (60/70/80/90), número mínimo de críticas (20/50/100/200/300), público mínimo, década e ordenar (crítica, público, mais novos, mais antigos, A–Z). Aparece "N filtros ativos · Limpar" quando há filtro ligado. Com um filtro de nota ligado, o Discover busca mais páginas do catálogo até achar títulos suficientes.
- **Como:** as notas vêm dos dados do CineRotten (cerca de 10.800 títulos), copiados para um arquivo pequeno (`assets/data/rt-scores.json`, 233 KB) gerado por `scripts/buildRtScores.mjs`. O navegador guarda uma cópia e busca de novo uma vez por dia. Detalhes em BUGS.md (B45).
- **Precisa fazer:** as notas **não se atualizam sozinhas** no site. O CineRotten atualiza os dados todo domingo às 4h; para levar as notas novas ao Nuvio, rode `node scripts/buildRtScores.mjs` e envie para o GitHub.
- **Não testado:** no Safari de um iPhone de verdade (testado no tamanho do iPhone no navegador). O filtro "número de críticas" só conhece a contagem de cerca de 1.400 títulos; os outros ficam de fora quando esse filtro está ligado.

## 29/11/2026 — Explicação do projeto (SOBRE.md)

- **O que mudou:** novo arquivo `SOBRE.md` na raiz, em português: o que é esta versão web do Nuvio, como ela funciona (Render, Supabase, addons, TorBox, CineRotten), o que tem a mais que o app de TV, onde fica cada coisa, como rodar e as regras do projeto.
- **Precisa fazer:** nada.

## 29/11/2026 — Dub β: ajuste manual funcionando

- **O que mudou:** os botões −0,5s e +0,5s da dublagem não faziam nada: o toque era engolido antes de chegar neles. Agora funcionam. Os botões também não mudam mais de lugar enquanto você toca, e o painel fica na tela enquanto você ajusta.
- **Por que importa:** quando o site não consegue ajustar sozinho (arquivo direto em vez de stream, ou iPhone), esses botões são o único jeito de acertar a dublagem; sem eles ela ficava fora, como no filme 1080p testado.
- **Precisa fazer:** nada. Recarregue a página. Se a dublagem estiver atrasada, toque em +0,5s; se estiver adiantada, em −0,5s.
- **Não testado:** com o filme 1080p real (testado com vídeos de teste e TorBox simulado).

## 29/11/2026 — Tela de perfis no iPhone

- **O que mudou:** a tela "Quem está assistindo?" ficou certa no iPhone: círculos do mesmo tamanho (o escolhido não cobre mais o "Adicionar"), título e textos em tamanho de celular, e deitado o título não some.
- **Como:** tamanhos próprios de celular para essa tela. Detalhes em BUGS.md (B46).
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** no Safari de um iPhone de verdade (testado no tamanho do iPhone no navegador).

## 29/11/2026 — Interface do iPhone revisada (todas as telas e o player)

- **O que mudou:** revisei todas as telas no tamanho do iPhone, em pé e deitado:
  - **Destaque da home:** aparece de novo. Estava invisível no celular por causa do efeito de "passar o mouse" do computador, e agora também fica certo com o celular deitado.
  - **Primeira visita:** janela de atualização e tela de login legíveis.
  - **Botão "← Voltar":** aparece onde a pessoa ficava presa (Addons, Discover…).
  - **Detalhes:** informações e elenco alinhados, título e textos em tamanho de celular.
  - **Player:** botões não se sobrepõem mais, o tempo fica acima dos botões e o título e o relógio estão maiores.
  - **Menus do player (legenda e áudio):** legíveis, ocupam a tela e têm botão ✕ para fechar.
- **Como:** ajustes no layout de celular e o fim das regras de computador valendo no celular. Detalhes em BUGS.md (B44).
- **Precisa fazer:** nada. Recarregue a página no iPhone.
- **Não testado:** no Safari de um iPhone de verdade (testado com o tamanho e o toque do iPhone no navegador).

## 29/11/2026 — Dub β confere a duração da dublagem

- **O que mudou:** no Wicker, a "dublagem" vinha de um arquivo chamado "A Ladra Solitária", que é **outro filme** (96 min contra 106 min). Por isso não sincronizava de jeito nenhum. Agora o Dub β compara a duração: se a dublagem não bate com o filme, ele descarta a fonte e tenta a próxima. Se nenhuma bater, avisa que as dublagens da lista são de outra versão.
- **Como:** checagem de duração (até 3 min de diferença, considerando 24/25 fps) e tentativa de até 4 fontes dubladas. Detalhes em BUGS.md (B43).
- **Precisa fazer:** nada. Recarregue a página. No Wicker, o Dub β deve avisar que não há dublagem compatível.
- **Não testado:** no site com a troca automática de fonte (testado com testes automáticos e com as durações medidas no site).

## 29/11/2026 — Dub β em versões diferentes do filme (ex.: Wicker)

- **O que mudou:** quando a versão dublada tem duração diferente (créditos maiores, cena a mais), o Dub β não acelera mais o áudio por engano — era isso que deixava o Wicker cada vez mais fora. Se o atraso mudar no meio do filme, ele percebe e reencontra sozinho (pulando o som da dublagem uma vez, sem repetir cena do filme). Ele também passa a preferir a fonte dublada com o mesmo nome do filme (no Wicker, as primeiras dubladas da lista eram de "A Ladra Solitária"). Se não achar encaixe em 1 minuto, o painel avisa que as versões parecem diferentes.
- **Como:** novas regras de velocidade, busca do atraso em volta do valor atual e escolha da fonte pelo nome. Detalhes em BUGS.md (B42).
- **Precisa fazer:** nada. Recarregue a página e teste o Wicker de novo.
- **Não testado:** com o Wicker real (testado com vídeos de teste com uma cena a mais).

## 29/11/2026 — Dub β mostra o progresso do carregamento

- **O que mudou:** ao apertar "Dub β", o painel aparece na hora mostrando "carregando 45% · ~6s" (porcentagem e tempo restante). Dá para cancelar no meio apertando "Dub β" de novo ou "Desligar".
- **Como:** o carregamento foi dividido em etapas (pedir ao TorBox, abrir, carregar ~15 s da dublagem), e o tempo restante vem da velocidade de carregamento. Detalhes em BUGS.md (B41).
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** com filme real do TorBox (testado com TorBox simulado).

## 29/11/2026 — Dub β não trava mais o filme

- **O que mudou:** em alguns navegadores e celulares, ligar a dublagem podia congelar o filme (e o play não destravava). Agora o site só usa o ajuste automático quando o navegador permite; se o áudio do navegador "dormir", qualquer toque na tela destrava, e o painel avisa "toque na tela para continuar".
- **Como:** proteções no motor de áudio do Dub β. Detalhes em BUGS.md (B40).
- **Precisa fazer:** nada. Recarregue a página. Se algum dia travar, toque na tela.
- **Não testado:** no celular de verdade (testado no navegador, suspendendo o áudio de propósito).

## 29/11/2026 — Dub β automático e sem cortes

- **O que mudou:** o "Dub β" agora acerta sozinho o atraso e a velocidade da dublagem, "ouvindo" os dois áudios (falas, música e efeitos caem nos mesmos momentos). Em uns 20–25 s ele mostra "auto ✓" no painel e continua conferindo durante o filme. O áudio dublado não é mais mexido: quem se ajusta é a imagem (até 3% mais rápida ou lenta, não dá para perceber), então o som não corta. Antes de trocar o som, ele carrega uns 15 s da dublagem com o áudio original ainda tocando. Os botões −0,5s/+0,5s continuam para ajuste fino; "Auto" volta ao automático.
- **Como:** comparação do volume dos dois áudios em vários atrasos e velocidades. Detalhes em BUGS.md (B39).
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** com filme real do TorBox (testado com vídeos de teste: achou o atraso de 1,2 s e a velocidade certa, erro final de 0,035 s).

## 29/11/2026 — Dub β sem picotar

- **O que mudou:** com o "Dub β" ligado, o áudio dublado não deve mais ficar cortando. A sincronia agora é suave: só ajusta quando a diferença fica perceptível, devagar, e não pula o áudio por pouca coisa.
- **Como:** novas regras de correção da sincronia e mais dublagem carregada com antecedência. Detalhes em BUGS.md (B38).
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** com filme real do TorBox (testado com vídeos de teste).

## 29/11/2026 — Beta: áudio dublado de outra fonte

- **O que mudou:** no navegador, quando o filme tocando não é dublado e existe uma fonte dublada na lista, aparece o botão **"Dub β"** no player. Ele toca o som dublado daquela outra fonte junto com a imagem da fonte boa, acertando o tempo sozinho (inclusive a diferença de velocidade comum das dublagens). Um painel pequeno no canto deixa adiantar/atrasar 0,5 s e desligar.
- **Como:** a fonte dublada é pedida ao TorBox em 144p (pouca internet) e só o áudio dela é usado. Detalhes e limites em BUGS.md (B37).
- **Precisa fazer:** nada. É beta: funciona melhor quando as duas fontes são do mesmo tipo (WEB-DL com WEB-DL). Se ficar fora de sincronia, use os botões de atraso ou desligue.
- **Não testado:** com filme real do TorBox (testado com vídeos de teste).

## 29/11/2026 — Fontes: português primeiro, depois a maior resolução

- **O que mudou:** nas listas de fontes, primeiro vêm as dubladas e, dentro delas, a maior resolução primeiro (4K, depois 1080p, 720p...). O topo da lista é a fonte em português de melhor qualidade.
- **Como:** a ordenação por idioma ganhou um segundo critério, a resolução. Detalhes em BUGS.md (B36).
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** com a lista real depois do deploy (testado com fontes de teste).

## 29/11/2026 — Fontes dubladas sempre primeiro, sem janela de áudio

- **O que mudou:** as fontes com dublagem brasileira aparecem primeiro em todas as listas. Enquanto você olha a lista, o site pergunta ao TorBox quais fontes têm mesmo áudio em português: as confirmadas sobem para o topo, as que não têm português vão para o fim (o resultado fica guardado, então na próxima vez é instantâneo). A janela "Escolha o áudio" saiu: o site escolhe a faixa PT-BR sozinho, e o menu de áudio do player continua lá para trocar.
- **Como:** ordenação "dublado primeiro" e verificação em segundo plano só das fontes já prontas no TorBox. Detalhes em BUGS.md (B35).
- **Precisa fazer:** nada. Recarregue a página. As fontes verificadas aparecem na lista de torrents do TorBox, como quando se assiste.
- **Não testado:** com a lista real do TorBox depois do deploy.

## 29/11/2026 — Escolher o áudio antes do filme quando não há certeza

- **O que mudou:** no navegador, quando o site não tem certeza de qual faixa é a dublada (ou o arquivo não tem português), aparece uma janela "Escolha o áudio" antes do filme começar, com as faixas do arquivo e a sugerida marcada. Dá para tocar, clicar ou usar as setas. "← Escolher outra fonte" volta para a lista. Quando o site tem certeza, o filme começa direto, como antes.
- **Também chegou do Kiid:** menu de idioma do áudio no player que troca a faixa pelo TorBox, volume e mudo, filtro 🇧🇷 PT-BR e ordenação das fontes por tamanho, barra lateral e destaque do computador, botão de download e "manter o perfil ao atualizar a página".
- **Como:** o site lê a lista de faixas que o TorBox devolve e só pergunta quando precisa. Detalhes em BUGS.md (B34).
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** escolher a faixa na janela num filme real.

## 28/11/2026 — Arrastar fileiras como carrossel, telas de filme/série e Descobrir

- **O que mudou:** dá para arrastar as fileiras de filmes para o lado com o dedo (celular) ou segurando o mouse (computador), e elas continuam deslizando ao soltar, como um carrossel. Arrastar não abre o filme sem querer. No celular, a parte de baixo das telas de filme e série (temporadas, episódios, elenco, avaliações, trailer) ficou no tamanho certo, e o Descobrir mostra 3 pôsteres por linha.
- **Como:** o site cuida do arraste das fileiras; a parte de baixo das telas de filme/série usa meia escala. Detalhes em BUGS.md (B32, B33).
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** em celular de verdade (testado no simulador do navegador).

## 28/11/2026 — Destaque que desliza, séries no celular e PT-BR padrão

- **O que mudou:** na Início do celular, deslize o destaque para o lado para ver o próximo filme (ou o anterior). A tela de série no celular ficou no tamanho certo (temporadas, episódios e elenco). O áudio padrão agora é **português do Brasil** quando o filme tiver essa faixa.
- **Como:** o deslize move a seleção da fileira, e o destaque acompanha. A tela de série usa meia escala nas partes de TV. O idioma padrão mudou de "sistema" para "pt-br". Detalhes em BUGS.md (B29, B30, B31).
- **Precisa fazer:** nada. Recarregue a página. Quem já tinha escolhido outro idioma de áudio continua com a escolha.
- **Não testado:** em celular de verdade (testado no simulador do navegador).

## 28/11/2026 — Celular arrumado, toque no player e áudio em português

- **O que mudou no celular:** Busca, Biblioteca, Configurações, Addons, Descobrir e as outras telas agora cabem na tela com texto e botões no tamanho certo (antes estavam em tamanho de TV). Configurações mostram as seções numa fileira em cima. No player: tocar na imagem mostra/esconde os controles, os botões ficaram do tamanho do dedo, dá para tocar na barra para pular e há um botão de **tela cheia** (⛶) que deixa o filme deitado (no iPhone abre o player do próprio iPhone, que gira junto). Rolar com o dedo não dá mais "pulos". Com o celular deitado, a Início e a tela do filme se ajustam.
- **Também chegou do Kiid:** controles do player do computador mais confortáveis (botões Voltar e Início no topo, ícones novos, janelas de áudio e legendas ajustadas, tocar fora de uma janela aberta fecha a janela). O botão de tela cheia dele e o meu viraram um só.
- **Idioma do áudio:** com o TorBox Pro, o filme já começa na faixa do idioma escolhido em Configurações (por exemplo, português do Brasil), mesmo quando ela não é a primeira do arquivo.
- **Como:** `css/mobile.css` reduz as telas de TV para o celular; mudanças no toque do player e da navegação; o site pede ao TorBox a faixa de áudio certa. Detalhes em BUGS.md (B26, B27, B28).
- **Precisa fazer:** nada. Recarregue a página no celular. Para o português, deixe o idioma do áudio em Configurações > Reprodução como Português (ou "sistema", se o celular estiver em português).
- **Não testado:** em celular de verdade (testado no simulador do navegador, em pé e deitado) e o áudio em português com um filme real do TorBox Pro.

## 28/11/2026 — Som em qualquer aparelho com o TorBox Pro

- **O que mudou:** no navegador (Chrome, Brave, celular, iPhone), os filmes do TorBox passam a usar a versão convertida que o próprio TorBox gera, que toca com som em qualquer aparelho. Nas TVs nada muda.
- **Como:** o site pede ao TorBox o "stream" do arquivo (função de streaming do TorBox) e toca o link HLS que ele devolve. Detalhes em BUGS.md (B25).
- **Precisa fazer:** ter o TorBox no plano **Pro** (essa função só existe nele). Enquanto não for Pro, o site continua tocando o link direto, como antes.
- **Não testado:** com uma conta Pro de verdade (testado com um TorBox de mentira e com um vídeo HLS de teste no player).

## 28/11/2026 — Conversor de áudio (preparação, ainda desligado)

- **O que mudou:** nada para quem usa, por enquanto. Foi criado o conversor que vai dar som aos filmes com áudio Dolby/DTS em qualquer aparelho (Chrome, Brave, celular, iPhone).
- **Como:** novo programa `transcoder/server.mjs`, que mantém a imagem e converte só o áudio para AAC, em pedaços de 6 segundos. Vai rodar num servidor grátis da Oracle Cloud. Explicação e passo a passo em `docs/TRANSCODER.md`.
- **Precisa fazer:** criar a conta na Oracle Cloud (passo 1 do `docs/TRANSCODER.md`). Depois, criar o servidor junto comigo e ligá-lo ao player.
- **Não testado:** na Oracle e com filme real (testado no computador com um filme de teste de 40 min com áudio Dolby 5.1, pulando para vários pontos).

## 28/11/2026 — Vídeo centralizado no computador

- **O que mudou:** no computador, o vídeo do player ocupa a tela toda e fica centralizado (antes ficava menor e encostado à esquerda).
- **Como:** o vídeo passou a usar o tamanho da tela "virtual" do site e o próprio navegador centraliza a imagem. Detalhes em BUGS.md (B24).
- **Também chegou do Kiid:** ele desfez as mudanças recentes do player (troca automática de fonte sem som, filtro de fontes AAC, controle de volume, ajustes da barra do player). O filtro AAC fica fora, como combinado.
- **Precisa fazer:** nada. Recarregue a página.
- **Não testado:** com filme real do TorBox (testado com vídeo de teste em janelas de notebook e larga).

## 28/11/2026 — Início do celular no estilo do CineRotten

- **O que mudou:** no celular, a Início ficou parecida com a do CineRotten: barra de baixo com o nome de cada aba e a aba ativa em vermelho; destaque em um cartão arredondado com "Em destaque", descrição e botão vermelho "Ver detalhes" (tocar no cartão abre o filme); pôsteres maiores (118 px) com o título escrito no pôster; cores do CineRotten.
- **Como:** novo visual em `css/mobile.css` copiando as medidas do layout de celular do CineRotten; um pequeno código faz o toque no destaque abrir o filme.
- **Precisa fazer:** nada. Recarregue no celular.
- **Ainda falta:** Busca, Biblioteca e Configurações no celular; player; episódios de séries.
- **Não testado:** em celular de verdade.

## 28/11/2026 — Início do celular mais compacto e fácil de navegar

- **O que mudou:** no celular, a página Início inteira rola com o dedo, como num app de streaming: o destaque fica menor e sai de cena ao rolar, os pôsteres ficam menores (~3,5 por fileira) e as fileiras ficam mais juntas (2 inteiras na tela). As fileiras não "pulam" mais sozinhas.
- **Como:** ajustes em `css/mobile.css` e em três pontos da Home que rolavam as fileiras automaticamente (agora só fazem isso no celular quando se usa teclado).
- **Precisa fazer:** nada. Recarregue no celular.
- **Também chegou do Kiid:** botão "Voltar" maior no desktop, ajustes nos controles do player, novo ícone de áudio, controle de volume no desktop e janelas do player menores.
- **Não testado:** em celular de verdade.

## 28/11/2026 — Site no celular (fase 2, primeira parte)

- **O que mudou:** no celular (e tablet em pé) o menu virou uma barra de ícones embaixo; a tela Início mostra o destaque em cima com texto legível e fileiras com ~3 pôsteres que rolam com o dedo; a tela do filme ficou em uma coluna com botões do tamanho do dedo; a lista de fontes ocupa a largura toda; a tela de perfis mostra dois por linha.
- **Como:** novo arquivo `css/mobile.css`, que só vale quando a tela é pequena; computador e TV não mudam.
- **Precisa fazer:** nada. Recarregue no celular (se o navegador do celular guardar a versão antiga, feche a aba e abra de novo).
- **Ainda falta (próximas partes):** player (controles maiores, girar a tela), Configurações, Busca e Biblioteca no celular; episódios de séries; celular deitado.
- **Não testado:** em celular de verdade (só no simulador do navegador) e com fontes reais na lista (aqui não há TorBox).
- **Também chegou do Kiid:** botões "Voltar" visíveis nas telas internas e atalhos de teclado no player do desktop.

## 28/11/2026 — Addons carregam para os amigos mesmo se o Supabase bloquear a tabela

- **O que mudou:** os navegadores dos amigos passam a receber os addons do perfil principal mesmo quando o Supabase não libera a leitura direta da tabela. O `/__status` mostra se a tabela está liberada.
- **Como:** se a leitura da tabela for negada, o app busca a lista pela função `sync_pull_addons`. O SQL 04 libera as tabelas para usuários logados.
- **Precisa fazer:** rodar `docs/supabase/04-table-access.sql` no SQL Editor do Supabase; depois os amigos recarregam com Ctrl + F5.
- **Lembrete:** o celular ainda não tem layout próprio (isso é a fase 2 do responsivo); a fase 1 vale para computador, notebook e TV grande.

## 28/11/2026 — Tela se ajusta ao tamanho da janela (fase 1: desktop, notebook e TV grande)

- **O que mudou:** no computador, o site agora aumenta ou diminui inteiro para caber na janela, mantendo o mesmo desenho da TV. Notebook pequeno não fica mais apertado e TV/monitor 4K não fica mais minúsculo. Celular e tablet em pé continuam como estavam (fase 2).
- **Como:** um script trata a página como uma tela de 1920×1080 e aplica zoom proporcional; no build, as medidas proporcionais (vw/vh) passaram a seguir essa tela virtual. Os apps de TV (Samsung/LG) não são afetados.
- **Precisa fazer:** nada. Recarregue com Ctrl + F5.
- **Não testado:** apps empacotados de TV (Tizen/webOS) depois da mudança no CSS; em teoria o resultado é idêntico ao anterior.

## 27/11/2026 — Tema de cada perfil na tela de perfis (enviado por Kiid)

- **O que mudou:** a tela "Who's watching?" busca na nuvem as configurações de cada perfil, para mostrar o fundo/tema certo de cada um.
- **Arquivos:** `profileSelectionScreen.js`, `profileSelectionScreenMethods-01-mount.js`.
- **Compatível com a etapa 3:** tema é configuração pessoal, então cada perfil mostra o seu.

## 27/11/2026 — Tela de perfis para desktop (enviado por Kiid)

- **O que mudou:** a tela "Who's watching?" ficou mais compacta no navegador, sem o logo NUVIO, e o fundo ao passar o mouse segue o tema de cada perfil.
- **Arquivos:** `css/components-03.css`, `js/app.js` (classe `desktop-web`), telas de seleção de perfil.
- **Para combinar:** com a escala proporcional (fase 1), essa tela também é reduzida em notebooks; em 1366×768 os nomes dos perfis ficam bem pequenos. Vale o Kiid conferir se quer aumentar um pouco os tamanhos dela.

## 28/11/2026 — Análise para celular, tablet, desktop e TV

- **O que mudou:** nada no site ainda. Adicionada a análise `docs/ANALISE-RESPONSIVO.md` com o que quebra em cada tamanho de tela e o plano em fases.
- **Precisa fazer:** decidir por qual fase começar.

## 27/11/2026 — Spinner da Home travado (enviado por Kiid)

- **O que mudou:** o carregamento da Home não fica mais preso ao navegar ou quando a sincronização demora.
- **Arquivos:** barra lateral (`sidebarNavigationHelpers-02/03`) e Home (`homeScreenMethods-21-load-data.js`, `-30-cleanup.js`).
- **Precisa fazer:** nada.

## 28/11/2026 — `/__status` mostra addons e TorBox salvos no Supabase

- **O que mudou:** a página `/__status` agora diz quais addons estão salvos no banco (e se estão ligados) e se o TorBox/debrid está conectado. A chave do TorBox nunca aparece, só o nome do serviço.
- **Como:** o servidor consulta `sync_pull_addons` e `sync_pull_provider_credentials` com a conta da casa e mostra só nomes.
- **Precisa fazer:** nada.

## 28/11/2026 — Perfil principal controla o geral; cada perfil tem o pessoal (etapa 3)

- **O que mudou:** o perfil principal (o da estrela) é o único que muda addons, plugins, TorBox, conexões, catálogos e selos; isso vale para todo mundo. Nos outros perfis essas telas somem ou ficam só para ver, com um aviso. Cada perfil mantém as **suas** configurações pessoais: tema, layout, modo ambiente, Essencial/Avançado, player (legendas e áudio), trailers e Trakt.
- **Como:** o app separa configurações gerais e pessoais (`sharedProfileData.js`); na nuvem, cada perfil tem seu documento de configurações, mas a parte geral sempre vem do perfil principal, e só ele pode alterar o TorBox.
- **Precisa fazer:** rodar `docs/supabase/03-general-vs-personal.sql` no SQL Editor do Supabase (depois do 02).
- **Não testado:** o SQL no Supabase de verdade; a tela foi testada localmente (perfil secundário vê só as seções pessoais e o aviso nos addons).

## 27/11/2026 — Mouse no navegador e controles do trailer (enviado por Kiid)

- **O que mudou:** navegação com mouse no navegador e controles interativos no trailer da tela de detalhes (tocar/pausar, progresso).
- **Arquivos:** `focusEngine.js`, telas de detalhes (trailer e comentários), `css/components-40.css` e `components-41.css`.
- **Precisa fazer:** nada.

## 28/11/2026 — Este arquivo

- **O que mudou:** criado este registro de mudanças em português.
- **Precisa fazer:** nada.

## 28/11/2026 — Addons, plugins, TorBox e configurações gerais na nuvem (etapa 2)

- **O que mudou:** addons, plugins, conexão do TorBox e configurações (tema, layout, player, catálogos) ficam iguais para **todos os perfis em todos os aparelhos**. Muda em um lugar, vale para todo mundo.
- **Como:** o Nuvio sincroniza essas coisas "por perfil"; as funções novas do Supabase ignoram o perfil e guardam uma cópia única. No app, a sincronização de addons passou a usar sempre a lista geral, de qualquer perfil.
- **Precisa fazer:** rodar `docs/supabase/02-shared-addons-settings.sql` no SQL Editor do Supabase.
- **Atenção:** todo mundo passa a usar a conta do TorBox de quem conectou; os downloads contam nesse plano.
- **Não testado:** o SQL ainda não tinha rodado no Supabase de verdade quando foi enviado.

## 28/11/2026 — Histórico do login e botão "Conectar este navegador"

- **O que mudou:** a página `/__status` mostra o que aconteceu com o login naquele navegador e tem um botão para conectar o navegador à conta da casa.
- **Como:** o `nuvio.env.js` guarda um pequeno histórico do login no navegador.
- **Resultado:** resolveu o navegador do amigo que estava "não logado".

## 28/11/2026 — Página de diagnóstico `/__status`

- **O que mudou:** nova página `https://nuvio-web-lll8.onrender.com/__status` (pede a senha do site). Mostra se o Supabase está configurado, quais perfis estão no banco e em qual conta o navegador está. **Nunca mostra chaves.**
- **Precisa fazer:** nada; usar quando algo não sincronizar e mandar o print.

## 28/11/2026 — Login sem e-mail (conta da casa)

- **O que mudou:** ninguém digita e-mail. Entra com a senha do site e escolhe o perfil.
- **Como:** o servidor entra sozinho numa conta única do Supabase ("conta da casa") usando a chave secreta `SUPABASE_SERVICE_ROLE_KEY`, que fica só no Render.
- **Precisa fazer (feito):** colocar `SUPABASE_SERVICE_ROLE_KEY` no Environment do Render.

## 28/11/2026 — Supabase: contas e perfis (etapa 1)

- **O que mudou:** perfis (nome e foto) ficam salvos no Supabase e aparecem em todos os aparelhos. PIN de perfil funciona.
- **Como:** recriadas no Supabase as funções que o app do Nuvio já chamava (`sync_pull_profiles`, `sync_push_profiles`, `get_sync_owner`...). O site passou a ler a URL e a chave pública do Supabase do Environment do Render.
- **Precisa fazer (feito):** rodar `docs/supabase/01-accounts-profiles.sql`; colocar `NUVIO_SUPABASE_URL` e `NUVIO_SUPABASE_ANON_KEY` no Render.

## 28/11/2026 — Registro de bugs e verificação automática

- **O que mudou:** `docs/BUGS.md` lista todo bug corrigido; `scripts/check-regressions.mjs` confere se algum voltou. Roda antes de todo envio.

## 28/11/2026 — Configurações gerais entre perfis e foto de perfil

- **O que mudou:** no mesmo navegador, todos os perfis usam os mesmos addons e configurações. Editor de perfil ganhou "Enviar foto", "Trocar foto" e "Remover foto".
- **Como:** os armazenamentos de configurações passaram a usar sempre o perfil principal; a foto é cortada em quadrado e reduzida (256 px) antes de salvar.

## 28/11/2026 — Correção do "Login required" no TorBox

- **O que mudou:** conectar o TorBox e usar addons voltou a funcionar com a senha do site ativa.
- **Como:** as chamadas ao proxy passaram a enviar o cookie de login do site.

## 27/11/2026 — Primeira versão online

- **O que mudou:** o app roda no navegador e no Render, protegido por senha.
- **Como:** proxy no servidor para contornar CORS (addons, plugins, TorBox); correção do envio de formulário do TorBox; página de senha; configuração do Render (`render.yaml`).
- **Precisa fazer (feito):** criar o serviço no Render e definir `NUVIO_PASSWORD`.
