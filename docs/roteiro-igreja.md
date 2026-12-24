# Roteiro da igreja

Leve num pendrive: `sonda.exe` e este arquivo. A sonda não precisa ser instalada.
Para usar, abra a pasta do pendrive, clique com o botão direito em um espaço vazio e escolha "Abrir no Terminal".

## 1. Copiar o que o dot2 já sabe

É a fonte mais completa. Faça antes de mexer em qualquer coisa.

- [ ] Salve uma cópia do show do dot2 no pendrive
- [ ] Foto da lista de aparelhos (patch): tipo, modo, endereço e universo de cada um
- [ ] Foto das configurações de rede e de Art-Net
- [ ] Com as luzes acesas normalmente, foto dos valores DMX de um par, um canhão e um beam, se o dot2 mostrar
- [ ] Repita a foto do beam em cada cor do disco

## 2. Anotar o resto

- [ ] Foto da etiqueta do Lumikit, com o modelo
- [ ] Rede do PC: rode `.\sonda.exe redes` e fotografe
- [ ] Abra o IP do Lumikit no navegador e fotografe firmware, modo e universos. Não salve nada
- [ ] Foto da marca, do modelo, do endereço e do modo de um aparelho de cada tipo, para conferir com o dot2
- [ ] Em qual saída do Lumikit cada aparelho está ligado

## 3. Preparar

- [ ] Tire a máquina de fumaça da tomada
- [ ] Avise quem estiver no palco: beams podem se mexer e luzes podem piscar
- [ ] Feche o dot2

## 4. Procurar o Lumikit

- [ ] `.\sonda.exe procurar`. Se o Windows perguntar sobre o firewall, permita
- [ ] **Achou:** anote o IP e os universos
- [ ] **Não achou, mas a página dele abre no navegador:** siga usando esse IP
- [ ] **Não achou e a página não abre:** veja nas fotos do dot2 qual rede ele usa. O PC precisa de um IP que comece igual ao do Lumikit
- [ ] **Ninguém sabe o IP:** use o endereço geral da rede do cabo no lugar do IP. Se o PC for 2.0.0.5 com máscara 255.0.0.0, é 2.255.255.255. Se for 192.168.0.10 com máscara 255.255.255.0, é 192.168.0.255

## 5. Mapear um par

Troque `IP` pelo endereço do Lumikit. O universo costuma ser 0 na saída XLR 0 e 1 na XLR 1. No exemplo, o par começa no canal 1 e usa 7 canais.

- [ ] `.\sonda.exe acender IP 0 1=255 2=255 3=255 4=255`. O LED Art-Net do Lumikit parou de piscar? O par acendeu?
- [ ] `.\sonda.exe varrer IP 0 1`. Se cada canal já acende uma cor, o par não tem canal de intensidade
- [ ] Se nada acender, um canal precisa ficar ligado junto. Tente o primeiro: `.\sonda.exe varrer IP 0 1 --manter 1=255`
- [ ] Ainda nada? Troque o canal mantido por 2, 3 e assim por diante, até as cores aparecerem
- [ ] Anote o que cada canal faz e repita com um canhão

## 6. Mapear um beam

No exemplo, o beam começa no canal 101.

- [ ] Pelo manual ou pelas fotos do dot2, ache o canal de intensidade e o de strobo (shutter). Digamos que sejam 106 e 107
- [ ] `.\sonda.exe acender IP 0 106=255 107=255 10`. Acendeu sem piscar? Se não, teste 107 em 0, 10, 50, 100, 150 e 200. Anote o valor de luz aberta
- [ ] Com esses dois ligados, veja os outros: `.\sonda.exe varrer IP 0 101 --manter 106=255,107=255`
- [ ] No canal do disco, digamos 108, teste de 10 em 10: `.\sonda.exe acender IP 0 106=255 107=255 108=10 3`. Anote o valor de cada cor

A seta para cima repete o último comando, e aí basta trocar o número.

## 7. Últimos testes

- [ ] Com um par aceso, termine com `--sem-apagar`: `.\sonda.exe acender IP 0 1=255 2=255 5 --sem-apagar`. A luz segura ou apaga?
- [ ] Ligue a fumaça, espere aquecer e teste 80, 160 e 255 por 1 segundo: `.\sonda.exe acender IP 0 CANAL=80 1`. A quantidade muda?
- [ ] Abra o dot2 e confirme que ele ainda controla as luzes
