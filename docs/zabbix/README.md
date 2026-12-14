# Templates do Zabbix para o HUB GTI

`hub_templates.yaml` traz três templates para a aba **Hosts** separar os computadores pelo switch em que estão
ligados (ORGAO → switch → computadores):

| Template | Onde ligar | O que coleta |
|---|---|---|
| **HUB - Switch MAC table by SNMP** | Cada switch gerenciável, com interface SNMP | Tabela MAC (`walk[]` de Q-BRIDGE / BRIDGE-MIB + nome das portas) no item `hub.switch.fdb`, a cada 15 min |
| **HUB - Switch MAC table by SSH** | Switches que não entregam a BRIDGE-MIB por SNMP (Intelbras SG 2404 MR) | O texto do `show mac-address all` (Intelbras; `show mac-address-table` em Cisco/Ruijie) no item `ssh.run[hub.switch.fdb]`, a cada 15 min |
| **HUB - Windows MAC** | Os computadores do grupo `PCs` | MAC das placas ativas (`wmi.getall … Win32_NetworkAdapterConfiguration`), a cada 1 h |

## Servidor (aba Monitoramento › Servidor)

1. No Ubuntu de Coolify/HUB/Zabbix (`10.0.4.98`), instale o pacote `zabbix-agent2` do repositório
   Zabbix 7.0 e o `smartmontools`. Configure `Server` com o endereço do servidor ou proxy que consulta o
   agente e `Hostname=SRV-COOLIFY`. Habilite e inicie o serviço `zabbix-agent2`. Confira o acesso dos plugins
   ao Docker e ao `smartctl` conforme as permissões locais.
2. No Zabbix, cadastre o host com esse nome técnico e interface de agente em `10.0.4.98:10050`.
   Use um grupo próprio, fora dos grupos do mapa. Vincule **Linux by Zabbix agent**, **Docker by Zabbix agent 2**
   e **SMART by Zabbix agent 2**. Verifique os valores em *Dados recentes*.
3. Dê ao usuário do token somente leitura no grupo. Além de `hostgroup.get`, `host.get`, `item.get`,
   `problem.get` e `trigger.get`, permita [history.get](https://www.zabbix.com/documentation/7.0/en/manual/api/reference/history/get)
   e [trend.get](https://www.zabbix.com/documentation/7.0/en/manual/api/reference/trend/get).
4. Em **Sistema › Zabbix / AD**, ligue o Monitoramento, mantenha a URL e o token existentes e informe o
   nome técnico em `serverHost` (`ZABBIX_SERVER_HOST`, até 128 caracteres). Use **Testar conexão** e salve.
   O teste retorna `server` com `found`, `available` e `itemCount` (itens habilitados e suportados com coleta).
   Nome vazio desconfigura a aba e o teste retorna `server: null`. Omitir o campo mantém o valor salvo.

Para ADMIN, `GET /api/monitoring/server` aceita `range=24h` (padrão, até 288 pontos por série) ou
`range=7d` (médias horárias). Cada ponto contém o instante em milissegundos desde a época Unix e o valor.
As séries de rede usam a interface física com maior soma de entrada e saída na última coleta.
Se não houver utilização de memória, o cálculo usa a memória disponível histórica e o total atual.
O cache segue o intervalo do mapa. A atualização manual com `refresh=1` é limitada a uma a cada 30 segundos.

## Passo a passo

1. **Importar**: Coleta de dados › Templates › Importar › `hub_templates.yaml`.
2. **Switches**: cadastre cada switch como host com interface **SNMP** (v2c com a comunidade de leitura, ou v3),
   no grupo de hosts **`Switches`**, e ligue o template *HUB - Switch MAC table by SNMP*. Pode manter o template
   do fabricante junto (portas, tráfego, CPU): o do HUB só acrescenta a tabela MAC.
3. **Computadores**: ligue *HUB - Windows MAC* nos PCs (dá para ligar no template que a GPO já usa, para todos
   receberem de uma vez). Se os PCs usam o agente ativo, troque o tipo do item, como nos outros itens WMI.
4. **HUB**: Configurações › Sistema › Zabbix / AD › **Grupos de switches** = `Switches` (o padrão) e
   **Testar conexão** (mostra quantos switches achou).
5. Confira em *Dados recentes* do switch que o item **Tabela MAC (FDB) para o HUB** tem linhas como
   `.1.3.6.1.2.1.17.7.1.2.2.1.2.10.0.80.86.163.95.18 = INTEGER: 7`.

O usuário da API do HUB não precisa de permissão nova (só `hostgroup.get`, `host.get` e `item.get`), mas
precisa enxergar o grupo `Switches` (permissão de leitura no grupo, na função ou no grupo de usuários dele).

## Switch sem BRIDGE-MIB (tabela pelo SSH)

Para saber se o switch entrega a tabela por SNMP, teste num item SNMP o OID `get[1.3.6.1.2.1.17.1.2.0]`: "No Such
Object" = não entrega (é o caso do Intelbras SG 2404 MR, mesmo com a view SNMP liberando tudo). Nesses switches:

1. Troque o template *HUB - Switch MAC table by SNMP* por *HUB - Switch MAC table by SSH* (o switch continua com a
   interface SNMP, que serve para o status e para o endereço do SSH).
2. Em **Macros** do host (ou do template, se o usuário for o mesmo em todos), preencha `{$HUB.SSH.USER}` e
   `{$HUB.SSH.PASSWORD}` (tipo *Secret text*). Use um usuário só de leitura, com o OK de quem cuida da rede.
3. Teste o item **Tabela MAC (FDB) para o HUB - SSH** (Test › Get value and test). Deve vir o texto com uma linha
   por MAC: VLAN, MAC, tipo e porta.

Se der erro:
- **Erro de chave/algoritmo** (`no match for method server host key algo`): o template já aceita `ssh-rsa` e as
  trocas de chave SHA-1 dos switches antigos (5º parâmetro da chave, `HostkeyAlgorithms=+ssh-rsa;KexAlgorithms=+…`). Se o
  switch oferecer outro método, acrescente-o ali.
- **Texto cortado em `--More--`**: o switch paginou. Troque o comando do item por `terminal length 0` numa linha e
  `show mac-address-table` na outra (ou o equivalente do modelo).
- **"exec request failed" ou vazio**: o switch não aceita comando direto pelo SSH; aí só firmware novo (com
  BRIDGE-MIB) resolve.

O HUB lê as linhas que têm um MAC (`00.17.c8.6b.f1.b9`, `0017.c86b.f1b9`, `00:17:…`) e uma porta
(`GigabitEthernet 0/9`, `Gi1/0/3`, `0/9`, `AggregatePort 1`); cabeçalho, prompt e linhas da CPU ficam de fora
(`parseMacTable` em `backend/src/utils/switchMap.js`). Se o switch tiver os dois itens, vale o coletado por último
com conteúdo.

## Intelbras SG 2404 MR: tabela pelo site do switch

Nesse modelo (firmware 1.00.74) nem o SNMP (sem BRIDGE-MIB) nem o SSH resolvem: o `show mac-address all` não existe no
modo `>` do SSH, e o switch derruba o comando direto (`ssh.run`: "Socket error: disconnected"). O HUB lê a tabela
pelo site, do mesmo jeito que a tela **Tabela MAC**:

1. Deixe o switch no grupo **Switches** do Zabbix (nome, IP e status continuam vindo de lá), sem template de tabela MAC.
2. No HUB, **Configurações › Sistema › Zabbix / AD › Switches pela web**: IPs dos switches, usuário e senha da web
   (conta de leitura, de preferência só do HUB) e **Testar**.
3. A cada 15 min o HUB entra, roda `show mac-address all` e sai. O painel do switch no mapa mostra "pelo site do switch"
   e, se falhar, o motivo.

O site é HTTP: a senha vai pela rede só com uma cifra de chave fixa (a mesma do navegador).

## Como o HUB decide a porta

- O computador fica na porta que vê **menos MACs**: a porta de acesso dele, não a ligação entre switches.
- Porta que vê **20 MACs ou mais** é tratada como ligação com outro switch (`UPLINK_MIN_MACS` em
  `backend/src/utils/switchMap.js`). Computador visto só em portas assim está num switch que o Zabbix não lê e
  fica no grupo do setor, sem switch.
- O switch esquece o MAC minutos depois de o computador desligar: o HUB guarda a última porta vista
  (`HostSwitchSeen`) e mantém o computador nela por até **30 dias**, com "visto por último em …".
- Switch no Zabbix sem o template aparece na lista com "sem tabela", e os computadores dele ficam no grupo do setor.

## Ainda a conferir no Zabbix da ORGAO

- Intelbras SG 2404 MR (10.0.2.2 e 10.0.2.3): sem BRIDGE-MIB pelo SNMP (`No Such Object`), tabela pelo SSH.
- O tamanho do texto do item em switches de core (milhares de MACs): o HUB lê o `lastvalue` do `item.get`.
