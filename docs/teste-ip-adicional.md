# Teste: acrescentar um IP a uma placa com DHCP

Abra o PowerShell como administrador e troque `Ethernet` pelo nome mostrado em `sonda redes`.
Escolha a placa do cabo de verdade, não VPN nem Hyper-V. Se a sua rede já for 192.168.0.x, use 192.168.77.10 no lugar.

1. Estado inicial. Copie o resultado:

       netsh interface ipv4 show addresses "Ethernet"

2. Permitir IP fixo junto com o DHCP:

       netsh interface ipv4 set interface "Ethernet" dhcpstaticipcoexistence=enabled

3. Acrescentar o IP:

       netsh interface ipv4 add address "Ethernet" 192.168.0.10 255.255.255.0

4. Conferir de novo com o comando do item 1:
   - [ ] O IP original continua lá
   - [ ] O IP novo apareceu
   - [ ] A internet funciona
5. Tire o cabo, espere 10 segundos, ligue de novo e repita o item 4.
6. Reinicie o PC e repita o item 4.
7. Desfazer:

       netsh interface ipv4 delete address "Ethernet" 192.168.0.10
       netsh interface ipv4 set interface "Ethernet" dhcpstaticipcoexistence=disabled

8. Confira se voltou ao resultado do item 1. Se não voltou:

       netsh interface ipv4 set address "Ethernet" dhcp

## Resultado

Versão do Windows, data e o que aconteceu em cada item:
