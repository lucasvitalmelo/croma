# Mesa de luz: design da primeira versão

Data: 23/12/2026. Status: aguardando revisão.
Referência visual: [mockup clicável](../../mockups/tela-principal.html). Onde o mockup e este documento divergirem, vale este documento.

## 1. Objetivo

Substituir o dot2 na igreja por um app que um voluntário sem experiência consiga operar, controlando as luzes pelo Lumikit PRO 2 via Art-Net.

A primeira versão dá certo quando:

1. O app encontra o Lumikit e acende uma luz sem ninguém mexer em configuração do Windows à mão, exceto autorizar pedidos de permissão.
2. Uma pessoa monta o palco da igreja do zero, sem ajuda de terminal ou arquivo de texto.
3. Um voluntário muda intensidade e cor de um grupo de pars em até dois toques.
4. Toda a montagem vai para outro PC em um único arquivo.

### Equipamentos atuais

Mais de 15 pars de LED, 4 canhões bicolores (quente e frio), 4 beams com disco de cor e 1 máquina de fumaça. Modelos, endereços e modos ainda são desconhecidos.

### Fora desta versão

- Celular e tablet (segunda versão).
- Cenas parciais e sequência de cenas. A cena de palco todo entrou na 0.2.0 (seção 5).
- Efeitos automáticos, sincronismo com música e RDM.
- Mais de um Lumikit.
- Pixels individuais em barras de LED: a barra inteira tem uma cor só.

## 2. Arquitetura

App de Windows em Tauri 2: núcleo em Rust, tela em React com TypeScript.

O núcleo é dono do estado e envia Art-Net sem depender da tela. A tela só manda comandos e desenha o estado que recebe. Se ela travar, a luz continua.

| Parte | Responsabilidade | Depende de |
|---|---|---|
| `config` | Modelo da montagem, validação, versão e migração | nada |
| `store` | Gravar, copiar, exportar e importar a montagem | `config` |
| `live` | Estado ao vivo: níveis, cores, movimento, Geral, Flash, apagar tudo | `config` |
| `mixer` | Função pura: montagem + estado ao vivo → 2 blocos de 512 valores | `config`, `live` |
| `artnet` | Montar e ler pacotes; laço de envio | nada |
| `network` | Listar placas, procurar o Lumikit, ajustar o IP do PC | `artnet` |
| `commands` | Fronteira com a tela: comandos e eventos do Tauri | todas |
| Tela | Palco, mesa, painel de ajustes, edição, conexão, backup | `commands` |

Na tela, todo acesso ao núcleo passa por um único módulo `api`. Essa fronteira é o único preparo para a segunda versão.

### Fluxo de um movimento de fader

1. A tela envia o comando com o novo valor, no máximo uma vez por quadro.
2. O núcleo atualiza `live` e avisa a tela.
3. O laço de envio calcula os 512 valores de cada saída e transmite no próximo ciclo.

## 3. Montagem e estado ao vivo

São separados. **A montagem** vai para backup e desfazer. **O estado ao vivo** não vai: restaurar uma cópia ou desfazer uma edição nunca muda sozinho a luz de um dispositivo que continua existindo.

### Montagem

- **Dispositivo:** tipo, etiqueta, saída (1 ou 2), endereço inicial, canais, posição no palco e linha em que está encaixado.
- **Canal:** função e parâmetros (ver seção 4).
- **Linha:** nome e dois pontos no palco.
- **Atalho:** nome e dispositivos. "Todos" é especial e inclui sozinho todos os dispositivos, menos fumaça.
- **Controle:** nome, lugar (mesa ou fixo) e o que controla: dispositivos ou Geral.
- **Cores salvas** e **posições salvas**.
- **Conexão:** IP do Lumikit e universo de cada saída.
- **O que a mesa mostra:** meus controles ou um por dispositivo.

**Posição salva guarda pan e tilt de cada dispositivo.** Beams montados em lugares diferentes precisam de valores diferentes para apontar ao mesmo ponto. Ao aplicar uma posição, só se movem os selecionados que têm valor nela.

### Estado ao vivo

Por dispositivo: intensidade, cor, temperatura, cor do disco, pan, tilt e strobo. Global: posição dos faders, Geral, apagar tudo e botões pressionados.

Dispositivo novo começa com intensidade 0, cor branca e movimento no centro.

## 4. Dispositivos e canais

Tipos iniciais: par, barra de LED, canhão, beam, moving head, strobo, fumaça e outro. O tipo define só o desenho no palco, a etiqueta sugerida e a lista inicial de canais. **O que o dispositivo sabe fazer vem dos canais**, então "Outro" funciona como qualquer um.

As listas iniciais são sugestões e precisam ser conferidas com o manual do aparelho.

| Função do canal | Parâmetros | Valor enviado |
|---|---|---|
| Intensidade | nenhum | Nível final |
| Vermelho, Verde, Azul | nenhum | Cor da paleta |
| Branco | nenhum | Menor valor entre R, G e B |
| Âmbar | nenhum | 0 nesta versão |
| Quente, Frio | nenhum | Mistura de temperatura; no meio, os dois em 100% |
| Cor do disco | Lista de nome, cor e valor DMX | Valor da cor escolhida |
| Horizontal, Vertical | Inverter | Pan ou tilt |
| Horizontal fino, Vertical fino | nenhum | Parte menor do valor de 16 bits |
| Strobo | Valor aberto, início e fim da faixa | Aberto quando desligado; senão, posição na faixa |
| Fumaça | nenhum | Nível só enquanto "Soltar" está pressionado |
| Valor fixo | Valor de 0 a 255 | Sempre esse valor |

"Valor fixo" substitui "Sem função", "Gobo" e "Velocidade" do mockup. Serve também para canais de modo e macro.

### Regra de intensidade

Nível final = intensidade do dispositivo (100% durante o Flash) × Geral. Com "Apagar tudo" (Blackout), vai a 0 em 1 segundo e volta no mesmo tempo (decisão de 2026-12-24).

- Se há canal Intensidade, ele recebe o nível final e as cores vão cheias.
- Se não há, o nível final multiplica os canais de cor e de temperatura.
- Se não há nenhum dos dois, o cadastro avisa que a intensidade não terá efeito.

A fumaça ignora o Geral, mas "Apagar tudo" a interrompe na hora.

### Endereços

- Cadastro em quantidade calcula endereços em sequência a partir do próximo livre.
- O app impede salvar um endereço que passe do canal 512 ou use canais de outro dispositivo na mesma saída, e diz qual é o conflito. Um número inválido digitado na edição não chega à saída DMX.

## 5. Tela

Palco e mesa ocupam 75% à esquerda; o painel de ajustes ocupa 25% à direita. No topo ficam o estado do Lumikit, Ajustes, Editar e Apagar tudo.

### Uso normal

- **Palco:** tocar seleciona ou tira; arrastar seleciona vários; tocar no vazio limpa.
- **Mesa:** mostra os controles configurados e, à direita, os fixos.
- **Tocar no nome de um controle** seleciona os dispositivos dele.
- **Painel:** mostra só ajustes que existem no palco. Cor, temperatura, disco, movimento e strobo agem sobre os selecionados.

### Regras dos faders

1. Cada fader é independente: guarda a própria posição e nunca se move sozinho (decisão de 2026-12-24).
2. Se um dispositivo está em vários controles, vale o fader mais alto. O nível só é recalculado quando alguém move um fader: editar, desfazer ou restaurar não muda a luz.
3. O Geral limita todas as luzes. Se todos os controles Geral forem excluídos, ele volta a 100%.

### Cenas (decisão de 2026-12-24)

- A cena é uma foto do palco todo: o estado de cada luz e a posição de cada fader. Geral, Blackout, Flash e fumaça ficam fora.
- Aplicar uma cena leva os faders junto, com transição de 0 a 10 segundos. É a única exceção à regra de que o fader nunca se move sozinho.
- O que alguém mexer durante a transição fica como a pessoa deixou; o resto segue até o fim.
- Luz apagada troca de cor e posição antes de acender. Disco e strobo trocam na hora.
- Grava-se no uso normal; nome, transição, ordem, regravar e excluir ficam na edição.

### Modo de edição

Um único botão habilita toda a edição: dispositivos, linhas, atalhos, controles e o que a mesa mostra. A barra do topo muda de cor enquanto ele está ativo. A saída DMX continua funcionando.

- **Linhas:** dispositivos encaixam ao chegar perto e acompanham a linha quando ela se move, gira ou muda de tamanho. "Distribuir por igual" acerta os espaços. Excluir a linha mantém os dispositivos.
- **Identificar:** enquanto pressionado, acende só aquele dispositivo e apaga as outras luzes. Na fumaça, não aparece.
- **Excluir:** sempre pede confirmação, com "Cancelar" em foco, e informa a consequência. "Todos" não pode ser excluído.
- **Desfazer:** até 60 passos, dentro da sessão.

### Primeiro uso

O palco começa vazio, só com o Geral nos fixos e o atalho "Todos", que aparece quando houver dispositivos. A tela oferece "Montar meu palco" e "Ver com exemplo". O exemplo só é oferecido enquanto a montagem está vazia.

## 6. Conexão com o Lumikit

Base: [manual do Lumikit PRO 2 RDM](https://www.lumikit.com.br/help.br/LumikitPRO2RDM(br).pdf). De fábrica: IP 192.168.0.30, máscara 255.255.255.0, universos 0 e 1, 44 quadros por segundo. No aparelho, os conectores são XLR 0 e XLR 1; o app mostra "Saída 1 (XLR 0)" e "Saída 2 (XLR 1)".

### Envio

- ArtDMX por unicast, porta UDP 6454, 40 quadros por segundo, os 2 universos sempre completos.
- Universos configuráveis de 0 a 255.

### Procura

1. Enviar ArtPoll em cada placa de rede ativa, para o broadcast da sub-rede e para 255.255.255.255.
2. Ler o IP real na resposta. O Lumikit da igreja provavelmente não está no IP de fábrica, porque o dot2 exige endereço 2.x ou 10.x.
3. Agir conforme o caso:

| Caso | O que o app faz |
|---|---|
| Respondeu e o PC alcança o IP | Mostra o aparelho e oferece "Conectar" |
| Respondeu de outra rede | Propõe um IP para o PC na rede do Lumikit |
| Ninguém respondeu e a placa do cabo não está em 192.168.0.x | Propõe 192.168.0.10, a rede de fábrica |
| Ninguém respondeu e a rede parece certa | Mostra o que conferir: energia, cabo, firewall e reset de fábrica |
| O Wi-Fi usa a mesma rede do Lumikit | Avisa que os pacotes podem sair pelo Wi-Fi e sugere desligá-lo para testar |
| Porta 6454 ocupada | Pede para fechar o dot2 ou outro programa de luz |

Informar o IP à mão funciona mesmo sem resposta à procura, porque o modelo da igreja pode não ser o da versão RDM.

### Ajuste da rede do PC

- O app mostra a placa e a mudança antes de aplicar. O Windows pede permissão de administrador só nessa ação.
- Preferência: **acrescentar** um IP à placa do cabo, sem trocar o existente, para o dot2 continuar funcionando.
- Risco: o comportamento do Windows ao acrescentar IP em placa com DHCP precisa ser testado no início da construção. Se não for confiável, o app troca o IP e guarda a configuração anterior.
- Antes de propor um IP, o app verifica se ele já está em uso.
- "Voltar a rede do PC como era" desfaz a mudança. O Wi-Fi nunca é alterado.

### Durante o uso

- O app consulta o Lumikit a cada 3 segundos. Depois de 10 segundos sem resposta, o topo mostra "Lumikit desconectado", e o envio continua.
- Com IP informado à mão e sem resposta à consulta, o estado é "Enviando, sem confirmação".
- Ao abrir, o app reconecta sozinho ao último Lumikit.

## 7. Abrir, fechar e falhas

- **Abrir normalmente:** intensidades em 0 e Geral em 100%. Cores e movimento voltam como estavam.
- **Abrir depois de uma falha:** intensidades, Geral e "Apagar tudo" também voltam, para o culto continuar. Botões pressionados e fumaça sempre começam em 0.
- **Minimizar:** nada muda na luz.
- **Fechar:** o app pergunta, avisando que as luzes se apagam. Ao confirmar, envia intensidade 0 por meio segundo, sem mexer em pan e tilt, e encerra.
- **Fumaça e Flash:** voltam a 0 ao soltar, ao perder o foco da janela ou se a tela parar de confirmar o botão por 500 ms.
- **PC suspenso:** o app impede a suspensão enquanto está conectado.
- **Uma instância só:** abrir de novo traz a janela existente para a frente.

## 8. Backup

- A montagem fica em um arquivo JSON com número de versão, na pasta de dados do app.
- A gravação é feita em arquivo temporário e depois trocada, para uma queda de energia não corromper a montagem.
- **Cópias automáticas:** ao concluir uma edição com mudanças, antes de importar e antes de restaurar. O app guarda as 10 últimas.
- **Exportar:** um arquivo `mesa-de-luz-AAAA-MM-DD.json`, onde a pessoa escolher.
- **Importar:** valida, mostra um resumo e pede confirmação. Arquivo inválido ou de versão mais nova é recusado sem mudar nada.
- Em outro PC, o app procura o Lumikit de novo. O ajuste de rede do PC não faz parte do arquivo.
- Se a montagem não abrir, o app preserva o arquivo com problema e oferece a cópia mais recente.

## 9. Testar sem o equipamento

- **Palco na tela:** funciona como simulador e mostra o resultado do `mixer`, não o valor do fader.
- **Diagnóstico**, em Ajustes: os 512 valores enviados em cada saída, a quem cada canal pertence e o registro de rede, com botão para salvar em arquivo.
- **Lumikit falso:** programa de teste que responde ao ArtPoll e confere os pacotes recebidos.

Testes automáticos:

- bytes de ArtDMX e ArtPoll, e leitura de ArtPollReply;
- `mixer`: cada função de canal, dispositivo sem Intensidade, Geral, Flash, apagar tudo e fumaça;
- conflito de endereços e limite de 512;
- faders independentes, com o mais alto valendo;
- exportar e importar sem perda, arquivo inválido e migração de versão;
- fluxos principais da tela: montar, selecionar, editar controle e excluir.

## 10. Instalação

Instalador único para Windows 10 e 11, que funciona sem internet: inclui o [WebView2 completo](https://v2.tauri.app/distribute/windows-installer/), cerca de 127 MB a mais. A atualização automática vem da base `poc-tauri`: o app baixa a versão nova quando há internet e só instala quando a pessoa pede, avisando que as luzes se apagam. Fechar a janela segue a seção 7, e não o comportamento da base, que esconde o app na bandeja. Sem assinatura digital, o Windows pode mostrar um aviso na instalação.

## 11. A confirmar na igreja

Anotar **antes** de mudar qualquer coisa:

- [ ] Modelo exato do Lumikit e versão do firmware
- [ ] IP, modo de funcionamento e universos do Lumikit (abrir o IP dele no navegador)
- [ ] IP e máscara da placa de rede do PC, e versão do Windows
- [ ] Marca, modelo, endereço e modo de canais de cada aparelho, com foto
- [ ] Em qual saída cada aparelho está ligado

Testar:

- [ ] O que as luzes fazem quando o sinal para: seguram ou apagam
- [ ] Valores das cores do disco dos beams
- [ ] Valor de strobo aberto de cada modelo
- [ ] Se a fumaça responde a 0 a 100% ou só liga e desliga
- [ ] Se o dot2 ainda funciona depois de usar o app

## Situação em 2026-12-23

Já no app: palco, mesa, cores, edição, conexão, backup e atualização. Ainda faltam o ajuste automático da rede do PC (depende do teste do IP adicional), a tela de Diagnóstico e o instalador com WebView2 embutido.

Decisão tomada na construção: ao abrir, o app só volta com as intensidades de antes se caiu há menos de 10 minutos. Depois disso, começa em 0.

Nome definido em 2026-12-24: **Croma**. Os textos acima ainda dizem "Mesa de Luz". O ícone sai de `src-tauri/app-icon.svg` (`npx tauri icon src-tauri/app-icon.svg`) e a abertura é `public/splash.html`.
