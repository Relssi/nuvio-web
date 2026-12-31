# Botão "Mandar pro Drive"

O TorBox envia o arquivo escolhido direto para o Google Drive da pessoa. Nada
passa pelo celular nem pelo Render. O botão só aparece depois desta preparação,
que o dono faz **uma vez**.

O TorBox exige uma chave do Google em cada envio, e a chave dura cerca de uma
hora. A conta ligada no site do TorBox não serve para o app. Por isso o Vip's
Club precisa do próprio cadastro no Google (é grátis).

## Preparar (uma vez, no computador)

1. Abra <https://console.cloud.google.com>, entre com a sua conta e crie um projeto (ex.: `vips-club`).
2. Abra <https://console.cloud.google.com/apis/library/drive.googleapis.com> e toque em **Ativar**.
3. Abra <https://console.cloud.google.com/auth> e preencha: nome do app, seu e-mail e público **Externo**.
4. Em **Público-alvo**, toque em **Publicar app**. Em modo de teste, o Google desconecta todo mundo a cada 7 dias.
5. Em **Clientes**, crie um cliente do tipo **Aplicativo da Web**. Em "URIs de redirecionamento autorizados", cole:
   `https://nuvio-web-lll8.onrender.com/api/drive/callback`
6. O Google mostra um **ID do cliente** e uma **chave secreta**. No Render, em **Environment**, crie:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
7. Salve e espere o deploy.

A chave secreta fica **só no Render**: nunca no código, na documentação ou no chat.

## Usar

1. Abra um filme, toque em Baixar e escolha uma fonte do TorBox.
2. Na primeira vez, toque em **Conectar meu Google Drive** e autorize. Vale por aparelho.
3. Toque em **Mandar pro Drive**. Pode fechar o app: quem envia é o TorBox.
4. O andamento fica em Downloads. Quando terminar, abra o VLC, entre em Google Drive e baixe.

## Limites

- Só fontes que estão no TorBox. FrostStream e FenixFlix não têm o botão.
- O app só alcança arquivos criados por ele no Drive (permissão `drive.file`).
- Para desligar: <https://myaccount.google.com/connections>.
- Se o endereço do site mudar, atualize o item 5.

## Por dentro

- `scripts/driveServer.mjs`: login no Google. A chave permanente fica criptografada num cookie do aparelho, não no servidor.
- `js/core/downloads/driveSend.js`: acha o arquivo no TorBox, pede o envio (`/v1/api/integration/googledrive`) e acompanha.
