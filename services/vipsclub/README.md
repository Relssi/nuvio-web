# VipsClub (servidor de sincronia da dublagem)

Espelho do código do Space `Relssi/VipsClub` no Hugging Face (o que roda lá é o que está aqui).
O atraso e a velocidade da dublagem são medidos pelo **EternalDub** (MIT, https://github.com/EternalTools/EternalDub):
`eternaldub_detect.py` é o `detectar_atraso.py` dele, sem alterações. `dubsync.py` só lê o áudio dos dois links e
traduz a resposta para o que o site espera (`dub_time = movie_time * ratio + offset`).
