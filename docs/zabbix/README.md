# Templates do Zabbix para o HUB GTI

`hub_templates.yaml` traz dois templates para a aba **Hosts** separar os computadores pelo switch em que estão
ligados (ORGAO → switch → computadores):

| Template | Onde ligar | O que coleta |
|---|---|---|
| **HUB - Switch MAC table by SNMP** | Cada switch gerenciável, com interface SNMP | Tabela MAC (`walk[]` de Q-BRIDGE / BRIDGE-MIB + nome das portas) no item `hub.switch.fdb`, a cada 15 min |
| **HUB - Windows MAC** | Os computadores do grupo `PCs` | MAC das placas ativas (`wmi.getall … Win32_NetworkAdapterConfiguration`), a cada 1 h |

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

## Como o HUB decide a porta

- O computador fica na porta que vê **menos MACs**: a porta de acesso dele, não a ligação entre switches.
- Porta que vê **20 MACs ou mais** é tratada como ligação com outro switch (`UPLINK_MIN_MACS` em
  `backend/src/utils/switchMap.js`). Computador visto só em portas assim está num switch que o Zabbix não lê e
  fica no grupo do setor, sem switch.
- O switch esquece o MAC minutos depois de o computador desligar: o HUB guarda a última porta vista
  (`HostSwitchSeen`) e mantém o computador nela por até **30 dias**, com "visto por último em …".
- Switch no Zabbix sem o template aparece na lista com "sem tabela", e os computadores dele ficam no grupo do setor.

## Ainda a conferir no Zabbix da ORGAO

- Se os switches respondem à **Q-BRIDGE-MIB** (`1.3.6.1.2.1.17.7`). Os que só têm a BRIDGE-MIB antiga também
  funcionam, mas sem a VLAN; alguns Cisco só entregam a tabela de outras VLANs com a comunidade `comunidade@vlan`.
- O tamanho do texto do item em switches de core (milhares de MACs): o HUB lê o `lastvalue` do `item.get`.
