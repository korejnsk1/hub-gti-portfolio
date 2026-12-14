# Simulador do Zabbix (testes locais)

Imita a API JSON-RPC do **Zabbix 7.0.5** nos métodos que o HUB usa (`apiinfo.version`, `hostgroup.get`,
`host.get`, `item.get`, `problem.get`, `trigger.get`, `history.get`, `trend.get`), para testar o **Monitoramento** no localhost sem estar na
rede da ORGAO. Só para desenvolvimento: não sobe no `docker compose up -d` normal.

## Subir

```bash
docker compose --profile mocks up -d --build mocks
```

No HUB, em **Configurações › Sistema › Zabbix / AD**:

| Campo | Valor |
|---|---|
| URL da API | `http://zabbix-mock:8080/api_jsonrpc.php` (o backend fala com ele pela rede do Docker) |
| Token | `hubgti-mock-token` (ou o que estiver em `ZABBIX_MOCK_TOKEN` no `.env`) |
| Grupos de hosts | `PCs` e `Servidores` (`Impressoras` existe, mas está vazio) |
| Nome técnico do servidor | `SRV-COOLIFY` |

Ligue o módulo Hosts na mesma aba e use **Testar conexão**. Do navegador ou do host, o simulador responde em
`http://localhost:8089`.

Parar: `docker compose --profile mocks stop mocks`.

Sem Docker (Node 20+): `cd mocks && npm install && npm start` (porta 8080; `PORT` muda). Nesse caso o backend
dentro do Docker não o alcança como `zabbix-mock`: use `http://host.docker.internal:8080/api_jsonrpc.php`.

## O que vem

- Servidor Ubuntu `SRV-COOLIFY` no grupo separado `Infraestrutura HUB`. Deixe esse grupo fora do mapa.
  A aba Servidor mostra Linux, rede, sensores, disco NVMe, contêineres e um aviso de espaço em `/dados`.
  O simulador gera amostras por minuto para 24 h e médias horárias para 7 dias em `src/server.js`.

- 31 computadores, 30 ativos (um está desativado no Zabbix, para provar o filtro `status: 0`), com hostnames
  que batem com setores do HUB: `ORG-GTI015`, `GTI-211`, `ORG-ASCOMM002` (vira ASCOM), `ORG-GTRANS001`
  (vira GTRAN), `ORG-PROT001`, `ORG-RCP001`, `PACLESTE-01`, `DESKTOP-7Q2K9LM`, servidores `SRV-AD01`, `SRV-FS01` e
  `SRV-ZBX01` (Linux), na faixa `10.20.x.x` (PAC Leste em `10.40.1.x`).
- Grupo `Switches` com 5 switches (`src/switches.js`): o core da sede (`SW-SEDE-CORE`, com a sub-rede 8 numa
  porta de acesso), três de andar (`SW-SEDE-1ANDAR`, `-2ANDAR`, `-TERREO`) com os computadores nas portas e a
  ligação com o core aprendendo tudo (para provar que a ligação entre switches não conta; o do térreo manda a
  tabela como texto do `show mac-address-table` no item `ssh.run[hub.switch.fdb]`, como os Intelbras sem
  BRIDGE-MIB), e o `SW-PACLESTE` sem
  o template do HUB e com SNMP sem resposta. Cada computador tem o MAC no item WMI do template *HUB - Windows MAC*.
- 4 desligados. Os de mais de 24h vêm sem últimos valores, como no Zabbix real.
- 5 com aviso de segurança, com as tags `scope=security`, `mitre_tactic` e `mitre_technique`. Os demais
  problemas (disco, CPU, memória, agente sem dados) aparecem como alerta da ficha.
- Login do Windows = `ORGAO\<CPF>`. Com `MOCK_HUB_DB_URL` (já configurado no compose), os CPFs são de
  usuários ativos do banco local, de preferência do mesmo setor do computador, e a ficha mostra a pessoa do
  HUB. Sem banco, os nomes e CPFs são gerados.
- Os dados são sempre os mesmos (semente fixa); o tempo ligado cresce com o relógio.
- Tombo, setor do Parqueamento e OS de manutenção vêm do próprio HUB: cadastre um ativo com o mesmo hostname
  para vê-los.

## Mudar o cenário ao vivo

O HUB guarda o resultado pelo intervalo configurado: use **Atualizar** na aba Hosts para ver na hora.

| Ação | Comando |
|---|---|
| Resumo (hosts, pessoas, problemas abertos) | `curl http://localhost:8089/mock` |
| Desligar / ligar um computador | `curl -X POST http://localhost:8089/mock/hosts/ORG-GTI015/offline` (ou `/online`) |
| Abrir um problema | `curl -X POST http://localhost:8089/mock/hosts/ORG-GTI015/problems -H "Content-Type: application/json" -d "{\"preset\":\"ransomware\"}"` |
| Resolver um problema | `curl -X DELETE http://localhost:8089/mock/problems/<eventid>` (o `eventid` está no resumo) |
| Voltar ao cenário inicial | `curl -X POST http://localhost:8089/mock/reset` |

Presets: `brute-force`, `mimikatz`, `ransomware`, `phishing`, `defender-off` (segurança, com MITRE);
`disk-full`, `cpu-high`, `mem-low` (alertas; `mem-low` é severidade Alta e deixa o computador em "Alerta");
`agent-down`.

No PowerShell, o `curl` é outro comando: use `curl.exe` ou `Invoke-RestMethod`.

## Conferir

```bash
cd mocks && npm run smoke
```

Faz as mesmas chamadas do backend (`backend/src/utils/zabbix.js`) e confere o formato das respostas. Contra
o container: `MOCK_URL=http://localhost:8089/api_jsonrpc.php npm run smoke`.

Se o backend passar a pedir outro método ou outro item do Zabbix, acrescente aqui também (`src/zabbix.js`
para métodos, `ITEM_KEYS` em `src/fleet.js` para itens) e atualize o `ITEM_PATTERNS` copiado no `smoke.js`.
