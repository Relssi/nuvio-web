# AIOStreams no Nuvio — passo a passo (versão para o nosso site)

Adaptado do guia "My Full Stremio Build Guide (using AIOStreams)" do r/StremioAddons, com as mudanças necessárias para não quebrar o que o Nuvio já faz.

## O que é

O AIOStreams é um addon que junta vários buscadores de fontes em um só. Ele busca em todos ao mesmo tempo, filtra (tira CAM, duplicados, arquivos gigantes) e ordena (português primeiro). Assim, quando o Torrentio cai ou não acha um título, os outros acham.

## A regra mais importante: NÃO coloque o TorBox dentro do AIOStreams

O guia original manda colocar a chave do TorBox no AIOStreams. **No nosso caso, não coloque.**

Se o AIOStreams tiver o TorBox, ele entrega o link pronto do arquivo, e o Nuvio deixa de passar pelo TorBox por conta própria. Com isso se perdem:

- o áudio convertido que toca no Chrome (o problema do Dolby);
- a escolha automática do áudio em português;
- a detecção de fontes dubladas (as dubladas no topo);
- o Dub β.

Sem o TorBox dentro, o AIOStreams entrega as fontes "cruas" (torrents), e o Nuvio continua resolvendo pelo TorBox como hoje. O TorBox continua configurado só no Nuvio.

## Passo a passo

Site: https://aiostreamsfortheweebsstable.midnightignite.me/stremio/configure

Escolha o modo **Advanced**.

### 1. Services (ícone de nuvem)

- **Não** selecione TorBox, Real-Debrid nem Premiumize.
- Se houver uma opção de fontes **P2P / torrent** (sem debrid), ligue-a. Ela faz o AIOStreams devolver as fontes como torrent, para o Nuvio resolver pelo TorBox.
- Chaves de TMDB e TVDB são opcionais aqui (o Nuvio já tem as dele).

### 2. Addons → Marketplace (ícone de peça)

Instale estes buscadores, todos grátis e com as configurações padrão:

1. Torrentio
2. Comet
3. Jackettio
4. TorrentGalaxy
5. TorrentsDB
6. StremThru Torz

**Não precisa** instalar os de listas do guia (AI Companion, AI Search, RPDB Catalogs, USA TV, Debridio). O Nuvio já tem as listas do Rotten Tomatoes, os catálogos Netflix / Prime / Disney+ / Max / Globoplay e o Cinemeta.

### 3. Installed → Addon Fetching Strategy

Escolha **Dynamic** e cole esta condição. Ela procura em todos ao mesmo tempo e para assim que tiver fontes boas, com prioridade para português:

```
((count(cached(language(totalStreams, 'Portuguese'))) >= 2 and count(cached(regexMatched(resolution(totalStreams, '2160p', '1080p')))) >= 3) or totalTimeTaken > 8000) or totalTimeTaken > 12000
```

Se essa condição der erro, deixe o padrão. Ela só deixa a busca mais rápida.

### 4. Filters (ícone de funil)

- **Cache:** deixe o padrão. O Nuvio confere o cache do TorBox por conta própria.
- **Resolution:** exija de 2160p a 480p. Preferência: 2160p, 1080p, 720p, 480p.
- **Quality:** exclua CAM, TS, TC, SCR. Preferência: BluRay REMUX, BluRay, WEB-DL, WEBRip, HDRip.
- **Encode:** exclua XviD e DivX. Preferência: AVC, HEVC, AV1.
- **Visual tags:** exclua 3D.
- **Audio tags:** **não** coloque Atmos, DD+ ou DTS em primeiro, como faz o guia. Esses são os áudios que o Chrome não toca. Deixe sem preferência; o Nuvio cuida do áudio.
- **Language (o mais importante):** preferência nesta ordem: **Portuguese**, Dual Audio, Multi, Dubbed, Unknown. Não exclua os outros idiomas (às vezes só existe a versão em inglês).
- **Size:** limite global de 30 GB (acima disso costuma travar).
- **Result Limits:** global 12, por resolução 4.
- **Deduplicator:** ligue.

### 5. Sorting

Tipo **Global**, nesta ordem: Cached, Language, Resolution, Quality, Visual Tag, Encode, Size, Seeders.

### 6. Formatter — use um que mantenha o nome do arquivo

**Não** use o formatador personalizado do guia. Ele troca o nome das fontes por estrelas e tira o nome do arquivo, e o Nuvio usa esse nome (DUAL, DUBLADO, PT-BR, 🇧🇷…) para achar as fontes dubladas.

Escolha um formatador pronto que mostre nome do arquivo e idiomas (por exemplo, o estilo **Torrentio** ou o **padrão**).

### 7. Miscellaneous

Deixe tudo no padrão. "Pré-carregar próximo episódio" e "tocar sozinho" o Nuvio já faz.

### 8. Salvar

Crie uma senha e **anote** a senha e o UUID. É o único jeito de mudar a configuração depois.

Clique para gerar o link e copie o endereço do manifest (termina em `/manifest.json`).

## Depois de montar

Mande o link do manifest para o Claude, que vai:

1. testar no site local, com alguns filmes e séries (inclusive dublados);
2. conferir que o TorBox, o áudio em português, a detecção de dubladas e o Dub β continuam funcionando;
3. só então instalar no site de vocês.

O Torrentio atual só sai depois que o AIOStreams estiver aprovado. Até lá os dois convivem.
