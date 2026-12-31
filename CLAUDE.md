# Vip's Club: guia para a IA

Leia inteiro antes de mexer. Escrito em 31/12/2026, com o projeto no B401.
Se algo aqui discordar do código, vale o código: corrija este guia no mesmo envio.

## 1. Quem usa e como responder

- O dono do projeto **não é programador**. Responda em **português simples**, sem jargão, dizendo o que mudou, o que ele precisa fazer e o que não foi testado.
- O site é usado por ele e alguns amigos, em TV Samsung (navegador), iPhone, iPad, Android e computador.
- Um amigo (Kiid) também envia código para o mesmo GitHub.
- Só diga "resolvido" se foi testado no aparelho de verdade. Simular um iPad ou uma TV não basta: diga "publicado, falta testar no iPad".

## 2. Regras fixas (pedidas pelo dono)

1. **Antes de mudar e de novo antes de enviar:** `git fetch` e veja se há commits novos. Integre-os. **Nunca use force-push.**
2. **Antes de cada envio:** `node scripts/check-regressions.mjs`. Todas as checagens precisam passar.
3. **Todo bug corrigido** entra no **fim** de `docs/BUGS.md` com o próximo número (o próximo é **B404**): sintoma, causa, correção, como verificar. Quando der, crie uma checagem em `scripts/check-regressions.mjs`.
4. **Todo envio** ganha uma entrada no **topo** de `docs/MUDANCAS.md`: o que mudou para quem usa, como foi feito, o que alguém precisa fazer, o que não foi testado.
5. **Mudança que o usuário percebe** ganha um aviso no topo de `assets/data/novidades.json`, com `id` novo (acende o sininho do site).
6. **Pode publicar sem perguntar**, depois das checagens. Publicar = entrar na branch `main`.
7. Visual: fundo **sempre preto puro (#000)**, aparência premium para tela OLED, tudo em português e **nada de "Nuvio" na tela**. O nome é Vip's Club. "Nuvio" pode continuar em nomes internos (variáveis, chaves).
8. **O repositório é público** (visto em 31/12/2026). Segredos e dados pessoais nunca vão para o código, a documentação ou o chat. Segredos ficam só no Render.
9. Causa não confirmada se escreve "causa provável". Não invente certeza.

## 3. Setup em uma máquina nova

Precisa do Node 22.22.3 ou mais novo (o Render usa 22.22.3).

```bash
npm ci
npm run build
node scripts/check-regressions.mjs
```

Conferido em 31/12/2026 num clone limpo do GitHub (Windows, Node 26) e na nuvem (Linux): instala, compila e passa todas as checagens, sem nenhuma chave configurada.

Rodar o site localmente:

```bash
PORT=4173 NUVIO_PASSWORD=local-test NUVIO_DISABLE_MEDIA_RUNTIME=1 node scripts/serve.mjs
```

Abra `http://localhost:4173`, entre com `local-test`, toque em "Continuar sem conta" e escolha o perfil. Sem as chaves do Supabase não há conta da casa, addons nem TorBox do dono: para testar fontes, use dados falsos ou um addon público.

- `dist/` é gerada e não vai para o git. Edite `js/`, `css/`, `assets/`, nunca `dist/`.
- `local.properties` (chave do TMDB) não está no git. Sem ela, sinopses ficam em inglês no teste local. No Render a chave já existe.
- O hook de commit roda `npm run format:check`. Se falhar: `npx prettier --write <arquivos mudados>`.

### Testes e falhas que já existiam

- Todos os testes de `js/`: `node --test "js/**/*.test.mjs"` (cerca de 25 s). Em 31/12: 1555 testes, **6 falhas antigas**:
  - `focusEngineBlurReset.test.mjs`: 3
  - `experienceModeSelectionScreen.test.mjs`: 2
  - `playerScreenMethods-41-manifest-audio-metadata.test.mjs`: 1
- `npm run lint` acusa 1 erro antigo em `js/core/diagnostics/problemLog.js:18`.
- Falha fora dessa lista provavelmente veio da sua mudança. O "62 testes falham" de `BUGS-PENDENTES.md` é antigo.

## 4. O que a nuvem não consegue fazer

- **Publicar por outra branch:** uma sessão na nuvem já enviou direto para a `main` em 31/12 (commit `cd18b71`), então dá para publicar. Mas o Render só publica `main`. Trabalho numa branch `claude/...` não aparece no site até entrar na `main`.
- **Ler os registros dos aparelhos:** ficam em `https://nuvio-web-lll8.onrender.com/logs`, atrás da senha do site. Não peça a senha. Peça ao dono para abrir `/logs` no celular e mandar o arquivo ou um print.
- **Testar em aparelho real:** peça ao dono, com passos curtos e numerados.
- **Atualizar o servidor da dublagem** (Hugging Face): ver a seção 6.
- **Atualizar as notas do Rotten Tomatoes:** `rt-scores.json` e `rt-lists.json` são gerados de outro projeto (`rt-api`, o CineRotten) que está no PC do dono. O site funciona com os arquivos que já estão no git.
- **Painéis do Render, Supabase, TorBox e addons:** só o dono acessa.

## 5. Como tudo funciona

Versão web do app de TV de código aberto NuvioTVSmart (GPL-3.0). JavaScript puro, sem React. O esbuild junta tudo em `dist/app.bundle.js`.

```
Aparelho ─► Render (scripts/serve.mjs)
              ├─ entrega dist/ e pede a senha do site
              ├─ proxy para addons (contorna CORS)
              ├─ liga o celular à TV (controle remoto)
              ├─ converte só o áudio, quando preciso (ffmpeg)
              └─ recebe e mostra os registros (/logs)
Aparelho ─► addons (fontes) e TorBox (link do vídeo; plano Pro)
Aparelho ─► Hugging Face (servidor da dublagem)
Render   ─► Supabase (conta da casa, perfis, histórico, registros)
```

O vídeo toca **direto da fonte** para o aparelho. Passar vídeo pelo Render ou pelo Hugging Face é lento (servidores grátis).

| Assunto                                  | Onde                                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Servidor, senha, conta da casa           | `scripts/serve.mjs`, `serveAuth.mjs`, `householdSession.mjs`                                    |
| Controle remoto (celular ⇄ TV)           | `scripts/castServer.mjs`, `js/core/cast/castManager.js`, `js/ui/components/castOverlay.js`      |
| Downloads                                | `js/core/downloads/`, `js/ui/components/downloadsPanel.js`, `css/zz-downloads.css`              |
| Downloads sem internet                   | `offline-downloads.html`, `offline-downloads.js`, `pwa-sw.js`                                   |
| Player                                   | `js/core/player/`, `js/ui/screens/player/`                                                      |
| Dublagem                                 | `playerDubAudio.js`, `movieAutoDub.js`, `dubAudioSync.js`, `remuxDubClient.js` (tela do player) |
| Servidor da dublagem                     | `services/vipsclub/` (Python)                                                                   |
| Conversão de áudio                       | `transcoder/`, `js/core/player/serverMedia.js`, `docs/TRANSCODER.md`                            |
| Escolha e ordem das fontes               | `js/core/streams/`                                                                              |
| TorBox                                   | `js/core/debrid/`                                                                               |
| Addons e catálogos                       | `js/data/repository/`                                                                           |
| Registros                                | `js/core/diagnostics/`, `scripts/logServer.mjs`                                                 |
| Modo leve da TV                          | `js/core/diagnostics/liteMode.js`                                                               |
| Tamanho da tela em cada aparelho         | `assets/runtime/browser-viewport-scale.js`, `css/mobile.css`                                    |
| Tabelas do Supabase                      | `docs/supabase/*.sql` (rodadas à mão, em ordem)                                                 |
| App para Windows (só uma janela do site) | `desktop/`                                                                                      |

Variáveis configuradas no Render (só os nomes, ver `render.yaml`): `NUVIO_PASSWORD`, `NUVIO_SUPABASE_URL`, `NUVIO_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (secreta, só no servidor), `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (secreta; botão "Mandar pro Drive", ver `docs/GOOGLE-DRIVE.md`), `TMDB_API_KEY`, `AUDIO_PROBE_TOKEN`, `NUVIO_SERVER_MEDIA=1`, `NUVIO_DISABLE_MEDIA_RUNTIME=1`.

Depois de publicar, confira se o site já serve a versão nova. O plano é grátis: o servidor dorme e pode demorar a acordar. Cada publicação reinicia o servidor e derruba por instantes a ligação celular ⇄ TV.

## 6. Servidor da dublagem (Hugging Face)

- Space `Relssi/VipsClub`. O código é o de `services/vipsclub/`. Em 31/12 os arquivos `app.py`, `remux.py`, `dubsync.py`, `dubmap.py` e `audio_probe.py` do Space estavam **iguais** aos do git.
- Enviar ao GitHub **não** atualiza o Space. O envio é por `enviar-para-o-space.ps1`, no Windows, com o login do dono. Sem o PC, ele pode trocar os arquivos pelo site do Hugging Face.
- Não troque o `README.md` do Space: ele tem a configuração do serviço.
- Evite mudanças que dependam do Space enquanto o PC não estiver disponível. O site precisa continuar funcionando com a versão antiga dele.

Como a dublagem funciona hoje:

- **Computador e Android:** a voz toca num segundo elemento e o navegador sincroniza ouvindo o som.
- **iPhone e iPad:** o servidor mede o atraso e entrega **só a voz**, já no tempo do filme (B294).
- **TV:** o servidor junta filme e voz num vídeo só (B394), mantendo 4K (B395). Se falhar, abre a versão dublada do filme (B392).

## 7. O que foi feito nos últimos dias

- **26 e 27/12 (B350 a B395): celular como controle da TV e dublagem na TV.** Controle redesenhado, volta sozinho à última TV, celular é só controle. A dublagem na TV mudou várias vezes porque a TV não toca duas mídias juntas.
- **29/12 (B396 e B397): FrostStream sem fontes.** O proxy recebia 403 e o cabeçalho `X-User-Agent` fazia o addon recusar. Conferido no site; na TV não foi testado.
- **31/12 (B398 a B401): downloads no iPad e iPhone.** Tela arrumada, troca automática de fonte bloqueada, "Tirar da lista", "Apagar vídeo" e novo "Salvar no aparelho".

### Assunto aberto agora: salvar filmes grandes no iPad e iPhone (B401)

Problema relatado: filme grande não salva direto do app, e "Baixar pelo Safari" ficava carregando sem fim. O B401 foi publicado em 31/12 e **ainda não foi testado num aparelho real**.

O que se sabe:

- São **duas cópias diferentes**. O download fica no armazenamento interno do app (OPFS). "Salvar no aparelho" leva para Arquivos. O Safari não enxerga o que está dentro do app instalado.
- A folha de compartilhar do iOS carrega o arquivo inteiro na memória, por isso o limite de 200 MB (`SHARE_LIMIT` em `saveToDevice.js`).
- Acima disso há três saídas, e todas **baixam de novo** pela internet: Safari de verdade (`x-safari-https://`, iOS 17 ou mais novo, não documentado pela Apple), VLC (precisa estar instalado) e "Copiar link".
- Registros do iPad: `InvalidStateError: Failed to write to file`, 3 vezes em 436 MB de 2,43 GB, e outro filme já em 110 KB. Aponta para **aparelho sem espaço**, não confirmado.
- O número "livres" que a tela mostrava era a cota do site, não o espaço do aparelho. Foi removido no iPhone e iPad.

Próximo passo: pedir ao dono

1. o espaço livre em Ajustes → Geral → Armazenamento (precisa ser maior que o filme);
2. fechar o app por completo e abrir de novo;
3. testar os três botões e o "Baixar pelo navegador" (fontes que só baixam pelo Safari) e dizer o que cada um fez;
4. se falhar, print da tela e o registro "Download falhou" ou "Salvar no aparelho".

Se sobrar espaço e a gravação ainda falhar, a hipótese de falta de espaço cai: investigue `opfsSink.js` e o app indo para segundo plano. Se o Safari continuar carregando sem fim, veja se o link do TorBox está vindo como download ou como vídeo para tocar.

### Também esperando teste em aparelho real

- Dublagem na TV num vídeo só (B394 e B395). Risco: 4K pelo servidor grátis já travou no iPhone (B294).
- Volta automática do celular à TV (B388) e nivelar volume sem TorBox (B383).
- Troca automática de fonte bloqueada nos downloads (B398).

Outros problemas conhecidos: `docs/BUGS-PENDENTES.md` (relatos de 16/12, confira no código antes).

## 8. Armadilhas: não repita

**TV Samsung (navegador equivalente ao Chrome 63)**

- CSS com `:has()`, `:is()` ou `display: contents` não funciona, e a regra inteira é descartada (B347, B349).
- Funções novas do JavaScript podem não existir. Veja os reforços em `legacy-features.js` (B340, B351).
- **Nunca dois vídeos ou áudios ao mesmo tempo na TV:** trava o filme (B352, B390 a B392).
- Tela cheia só abre com uma tecla apertada na própria TV (B342, B343).
- Pouca memória: não religue o que o modo leve desliga (B337).

**iPhone e iPad**

- Som só toca num elemento que recebeu o toque da pessoa. Reuse o mesmo elemento (B202, B294).
- App na tela de início não é igual ao Safari: links abrem uma janela interna e downloads comuns falham (B400, B401).
- O sistema fecha o arquivo em gravação quando o app sai da tela (B398).
- O iPad se apresenta como Mac. Use `isAppleMobile()`.

**Fontes e addons**

- Alguns links só funcionam no IP que os pediu (ElfHosted, B332). Não mande essas consultas pelo proxy.
- Não acrescente cabeçalhos aos pedidos dos addons no site (B397), e não fixe o proxy se ele falhou (B396).
- FenixFlix não deixa a página ler o arquivo (CORS), então baixar por ele falha (B398).
- Há fontes falsas (propaganda, avisos, 3D). Os filtros ficam em `js/core/streams/`.
- No AIOStreams, a recomendação é **não** colocar o TorBox dentro dele (`docs/AIOSTREAMS.md`).

**Áudio**

- Filme mudo quase sempre é som Dolby ou DTS: Chrome e Brave não tocam, o Edge no Windows toca. Hoje o site pede o som convertido ao TorBox (B366) e há o botão Converter (B371).
- O plano do TorBox é Pro. Se a conversão falhar, investigue a fonte antes de culpar o plano.
- Kiid já desfez um trabalho grande de áudio do player (28/11). Não refaça essa parte por conta própria: pergunte ao dono.

**Código e testes**

- Arquivo novo usado pela página offline precisa entrar em **três** lugares: `pwa-sw.js`, a lista pública de `scripts/serveAuth.mjs` e a cópia em `scripts/build.mjs`.
- Mudanças de velocidade: meça antes e depois, repetindo. A Home varia muito entre medidas, e com a janela escondida o navegador dá números falsos (B270).
- Os logs do servidor e o cache de catálogos em memória somem quando o Render reinicia. Os registros dos aparelhos ficam no Supabase por 30 dias e **não** são apagados por um deploy.
- Não misture atualização do projeto original (NuvioTVSmart) com correção de bug: é uma integração grande, feita só a pedido.

## 9. Roteiro de cada tarefa

1. `git fetch` e integrar novidades.
2. Procurar o assunto em `docs/BUGS.md` (use busca; o arquivo é enorme). Muita coisa já foi tentada.
3. Pedir o registro ou print se faltar evidência.
4. Corrigir com a menor mudança possível e criar teste ou checagem.
5. Rodar os testes da área, `npx prettier --check .` e `node scripts/check-regressions.mjs`.
6. Atualizar `BUGS.md`, `MUDANCAS.md` e, se o usuário percebe, `novidades.json`.
7. `git fetch` de novo, enviar para `main`, conferir o site.
8. Contar ao dono o que saiu, o que ele precisa testar e o que não foi verificado.

Mais detalhes: `SOBRE.md` (visão geral), `docs/MUDANCAS.md` (histórico) e `docs/BUGS.md` (causas e correções).
