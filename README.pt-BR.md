# pb-extract-tools

Read this in English: [README.md](README.md).

O `pbx` lê **a sua cópia** de uma pasta de cliente do Point Blank e exporta modelos, animações, mapas, sons, texturas, UI e tabelas de dados para formatos abertos (GLB, PNG, DDS, OGG, JSON). É uma ferramenta de estudo privada. Este repositório não contém arquivos do jogo.

Fork de [jgenoss/pb-extract-tools-public](https://github.com/jgenoss/pb-extract-tools-public), usado com [kruumy/point-blank-webport-mvm](https://github.com/kruumy/point-blank-webport-mvm). Acrescenta a exportação da cena de céu de cada mapa (`sky/sky.glb`).

## Requisitos

| Item | Versão |
|---|---|
| Node.js | **22.7 ou mais nova** |
| npm | qualquer recente |

O `npm install` traz `three`, `sharp` e `ffmpeg-static` (ffmpeg 6.1.1, para os gêmeos OGG). `FFMPEG` aponta para outro ffmpeg 6 ou mais novo.

## Instalação

```bash
git clone https://github.com/kruumy/pb-extract-tools-public.git pb-extract-tools
cd pb-extract-tools
npm install
```

## Extrair

```bash
node pbx.mjs extract <pasta do cliente> <pasta de saída> [--server <raiz do servidor>] [--mod <assets base> [--fallback <cliente base>]] [--jobs N]
```

- **`<pasta do cliente>`**: a pasta do cliente, a que tem `Pack/`, `Chara/`, `Gui/`... Só é lida.
- **`<pasta de saída>`**: para onde vai a exportação. Precisa estar vazia ou não existir, para que nada de uma execução antiga fique nela.
- **`--server <raiz>`**: uma raiz de servidor (`server/runtime/Data`, `db/init/001_init.sql`; o repositório do web port é uma). Os passos que precisam de dados do servidor só rodam com ela: armas e personagens com tudo o que sai deles (modelos, animações, sons, efeitos, acessórios de cabeça), títulos, missões, dados da partida e ícones. Sem ela saem os mapas, a UI e os outros sons.
- **`--mod <assets base>`**: exporta só os passos de conteúdo, depois mantém só o que este cliente acrescenta ou muda na exportação base (abaixo).
- **`--fallback <cliente base>`** (com `--mod`): onde este cliente não tem um pack de modelo ou o tem como stub vazio, usa o do cliente base. Cada pack usado assim aparece numa linha `warning:` e de novo no fim.
- **`--jobs N`**: passos ao mesmo tempo (padrão 2; o pool de cada passo fica com núcleos / N).

Todo passo roda em todo cliente. Um passo cuja entrada o cliente não tem (o formato de UI de outro cliente, um pack que só algumas versões trazem) diz `skipped: client has no "<arquivo>"`, e a execução continua. No fim sai uma tabela com o tempo e o resultado de cada passo; o código de saída é 1 quando algum passo falhou.

O Point Blank Cross leva cerca de 2,5 minutos numa máquina de 12 núcleos e escreve cerca de 5 GB.

Um passo de novo, numa exportação que já existe (para depurar):

```bash
node pbx.mjs run <passo> <pasta do cliente> <pasta de saída> [--server <raiz>] [args...]
```

Os arquivos crus de packs:

```bash
node pbx.mjs unpack <pack.i3Pack ...> --out <pasta> [--raw]
```

## Os passos

`STAGES` em `pbx.mjs` lista todos. As etapas rodam uma depois da outra; os passos de uma etapa rodam lado a lado, então um passo só lê o que as etapas anteriores escreveram.

| Saída | Formato | Passos |
|---|---|---|
| personagens, armas, acessórios de cabeça | GLB + texturas PNG e DDS + `index.json` | `batch`, `avatar`, `c5-bomb`, `headgear` |
| animações | bibliotecas de clipes GLB + índices JSON | `anim3pv`, `anim1pv`, `ui-idle`, `weapon-anim` |
| mapas | `visual.glb`, `sky/sky.glb`, `collision.glb` + `.json`, `surfaces.json`, `lighting.json`, `props.json`, `ambient.json`, `env_ref.dds` | `maps`, `surfaces`, `lighting`, `props`, `ambient`, `map-dds`, `env-ref` |
| efeitos | `weapons/fx`, sprites de sangue, ragdolls de morte | `weaponfx`, `fxmesh`, `bloodtex`, `ragdoll` |
| sons | `.wav` e seu gêmeo `.ogg` | `sfx`, `charsfx`, `announce`, `c4-sfx`, `break-sfx`, `radio-voice`, `cross-bgm`, `ogg` |
| UI | atlas PNG + JSON (cenas, templates, textos, janelas, ícones, HUD, fontes) | `ui-*`, `cross-*`, `classic-ui`, `hud-*`, `loading`, `respawn-result`, `hyper-rank`, `clanmark`, `epic-brand`, `fonts` |
| catálogo de armas, config de personagens, pontos de bomba | `cross/weapons/weapons.json`, `cross/config/character.json`, `cross/maps/bombsites.json` | `weapons`, `weapons-anim`, `character`, `bombsites` |
| tabelas de dados | `data/*.json`: `titles`, `missions`, `familyDefaults`, `fpsCam`, `aiCharacter`, `soundRsc`, `matchData` | `titles`, `missions`, `family-defaults`, `fpscam`, `ai`, `sound-rsc`, `match-data` |

As pastas `cross/` e os campos `client` mantêm o layout que o web port lê. Um campo `client` tem o nome da pasta do cliente.

## Mods do cinema (`--mod`)

O cinema do web port carrega outros clientes como mods sobre a base Cross. `--mod <assets base>` gera um: rodam os passos de conteúdo do cliente (modelos, animações, mapas, sons, ícones; não a UI, os textos nem as tabelas `data/`, que ficam as da base), depois todo arquivo igual ao da base é apagado e todo JSON é cortado para os valores que acrescenta ou muda (`lib/mod-json.mjs`). Um arquivo diferente do da base fica inteiro e substitui o da base no cinema.

```bash
node pbx.mjs extract "Clients/PB V3.24" ../point-blank-webport/mvm/mods/pb324/assets --mod ../point-blank-webport/public/assets --server ../point-blank-webport --fallback ../point-blank-webport/Clients/PBCross
```

O V3.24 tem alguns packs de personagem como stubs vazios (`Chara_SWAT_Female`), então precisa de `--fallback`. Um pack vindo do cliente base exporta os mesmos arquivos da base, e a poda os remove de novo: não são copiados para o mod. Sem `--fallback`, o `batch` falha nesse cliente e a execução para antes da poda.

Uma arma cujo ITEMID no próprio `Weapon.pef` já está em uso (por outra arma do cliente ou um item do servidor) ganha o primeiro número livre a partir de 900 na sua classe (`lib/cross-weapons.mjs` contentWeapons).

## Solução de problemas

| Sintoma | Causa e solução |
|---|---|
| `pbx: <out> is not empty` | a pasta de saída tem uma exportação antiga. Mova ou apague, ou use outra pasta |
| `skipped: client has no "..."` | esse cliente não traz a entrada do passo. Não é erro |
| `skipped: --server not given` | o passo lê dados do servidor, ou a saída de um passo que lê. Passe `--server <raiz>` |
| `FAILED (exit N)` | as linhas do próprio passo (com prefixo `[passo]`) acima da tabela dizem o porquê. Rode-o sozinho com `pbx run` |
| packs PFN1 são pulados | alguns packs de 2017 usam um formato que esta ferramenta não decodifica (PFN1) |
| `ffmpeg 5.x refused` / `needs >= 6` | o ffmpeg é antigo demais. Rode `npm install` (6.1.1 embutido) ou aponte `FFMPEG` para um mais novo |
| Node dá erro em `.mjs` | atualize o Node para 22.7 ou mais novo |

## Legal

Este repositório **não contém assets do jogo, executáveis do jogo nem código do jogo descompilado**. As ferramentas só leem cópias das pastas do jogo que você possui. Point Blank, seus formatos e seus assets pertencem aos detentores dos direitos (Zepetto). Use a saída para estudo e testes privados. Não redistribua assets exportados.
