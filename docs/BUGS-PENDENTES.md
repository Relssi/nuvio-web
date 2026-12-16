# Bugs achados e ainda não corrigidos (16/12/2026)

Achados pelos agentes do Antigravity em 16/12. São relatos deles: conferir no código antes de corrigir.

## Navegador (PC, iPhone, iPad)

- Spinner de carregamento pode ficar preso depois de pular no filme e pausar logo em seguida (`playerScreenMethods-30`, `-31`).
- Pausar durante o buffering deixa o spinner na tela (`playerVideoLifecycleHandlers.js`).
- "Ver créditos" depois que o episódio terminou deixa o player parado no último quadro (`playerScreenMethods-22`, `-72`).
- Trailer do fim do filme recomeça ao mover o foco entre botões (`playerScreenMethods-04`).
- Próximo episódio pode apontar para um Especial (temporada 0) (`playerScreenMethods-24`, `-21`).
- Info do stream fica por cima da tela de erro (`streamInfoOverlay.js`).
- Controle remoto do celular (play/pause/seek) mexe direto no `<video>` e pode dessincronizar (`castManager.js`).
- Legendas: "Sync Line" falha em ASS; auto-sync falha com falas duplicadas; SRT com milissegundos fora do padrão.
- Celular: telas com `zoom: 0.5` misturado pesam na rolagem (`mobile.css`, `phone-detail.css`).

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
