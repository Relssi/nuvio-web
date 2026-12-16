# Bugs achados e ainda não corrigidos (16/12/2026)

Achados pelos agentes do Antigravity em 16/12. São relatos deles: conferir no código antes de corrigir.

## Navegador (PC, iPhone, iPad)

- Legendas: o auto-sync falha quando a legenda tem falas duplicadas (`playerScreenMethods-74` compara a contagem de falas com a linha do tempo deduplicada de `subtitleAutoSyncEngine.js`).
- Celular: telas com `zoom: 0.5` misturado pesam na rolagem (`mobile.css`, `phone-detail.css`). É uma refatoração grande de layout.

## Áudio e dublagem (não mexer sem pedir: o trabalho de áudio do player já foi revertido uma vez)

- Reforço de volume e Nivelar/Dub disputam o mesmo `<video>` (InvalidStateError).
- Depois de usar Dub, fonte sem CORS pode tocar muda.
- Mudo com Dub ligado volta a tocar o áudio original depois de ~30 s.
- Desligar o Dub durante o carregamento deixa o processo rodando por ~25 s.

## TV Samsung (Tizen) e LG (webOS): precisam do aparelho para testar

- AVPlay pode nunca começar a tocar (startup gate + buffering).
- webOS pode reiniciar a fonte em loop quando trava antes de validar o engine.
- Fonte reserva pode começar pausada.

## Testes automáticos

- 62 testes já falham no código atual (HDR, Router/Voltar, preferências da Home, entre outros).
