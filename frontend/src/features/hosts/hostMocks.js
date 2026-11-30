// Dados fictícios até existir coleta real (agente nas máquinas ou importação do parqueamento).

export const CENTER = {
  name: "ORGAO",
  description: "Núcleo central da rede",
  ip: "10.20.0.1",
  gateway: "10.20.0.1",
  network: "10.20.0.0/22",
};

export const ACCESSORY_LABEL = {
  MONITOR: "Monitor",
  KEYBOARD: "Teclado",
  MOUSE: "Mouse",
  PRINTER: "Impressora",
  HEADSET: "Headset",
  WEBCAM: "Webcam",
  SPEAKER: "Caixa de som",
};

export const KIND_LABEL = { DESKTOP: "Desktop", NOTEBOOK: "Notebook", SERVER: "Servidor" };

const acc = (type, model, extra = {}) => ({ type, model, connection: "USB", ...extra });

const BASE_HOSTS = [
  {
    id: 1, hostname: "ORGAO-GTI-01", ip: "10.20.1.11", mac: "3C:52:82:1A:4F:01", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:42:00Z", department: "GTI", nucleo: "NMT", user: "ricardo.costa",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i7-12700", ram: 16, disk: { total: 512, used: 231, type: "SSD" },
    tombo: "014522", uptime: "3d 4h",
    accessories: [acc("MONITOR", "Dell P2422H", { connection: "HDMI" }), acc("MONITOR", "Dell P2422H", { connection: "DisplayPort" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90"), acc("HEADSET", "Logitech H390")],
  },
  {
    id: 2, hostname: "ORGAO-GTI-02", ip: "10.20.1.12", mac: "3C:52:82:1A:4F:02", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:41:00Z", department: "GTI", nucleo: "NIR", user: "ana.souza",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i5-12400", ram: 16, disk: { total: 256, used: 198, type: "SSD" },
    tombo: "014523", uptime: "12h",
    accessories: [acc("MONITOR", "LG 24MK430H", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90")],
  },
  {
    id: 3, hostname: "ORGAO-SRV-AD", ip: "10.20.0.10", mac: "D0:94:66:7B:22:10", kind: "SERVER",
    status: "online", lastSeen: "2026-11-30T13:42:00Z", department: "Data center", nucleo: "NSS", user: null,
    os: "Windows Server 2022", cpu: "Intel Xeon Silver 4310", ram: 64, disk: { total: 2048, used: 870, type: "SSD RAID 1" },
    tombo: "009871", uptime: "41d 7h",
    accessories: [],
  },
  {
    id: 4, hostname: "ORGAO-ASCOM-01", ip: "10.20.2.21", mac: "3C:52:82:1A:5A:21", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:40:00Z", department: "ASCOM", nucleo: "NMT", user: "joao.lima",
    os: "Windows 10 Pro 22H2", cpu: "Intel Core i7-10700", ram: 32, disk: { total: 1024, used: 812, type: "SSD" },
    tombo: "012310", uptime: "1d 2h",
    accessories: [acc("MONITOR", "Samsung S27R650", { connection: "HDMI" }), acc("KEYBOARD", "Microsoft Wired 600"), acc("MOUSE", "Logitech M100"), acc("WEBCAM", "Logitech C920"), acc("SPEAKER", "Edifier R1000T4", { connection: "P2" })],
  },
  {
    id: 5, hostname: "ORGAO-GAB-01", ip: "10.20.2.30", mac: "3C:52:82:1A:5A:30", kind: "NOTEBOOK",
    status: "offline", lastSeen: "2026-11-28T21:12:00Z", department: "Gabinete", nucleo: "NMT", user: "maria.alves",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i5-1335U", ram: 16, disk: { total: 512, used: 140, type: "SSD" },
    tombo: "015001", uptime: null,
    accessories: [acc("MOUSE", "Logitech M170", { connection: "Sem fio" }), acc("HEADSET", "Jabra Evolve 20")],
  },
  {
    id: 6, hostname: "ORGAO-RH-01", ip: "10.20.3.14", mac: "3C:52:82:1A:6B:14", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:39:00Z", department: "Recursos Humanos", nucleo: "NIR", user: "carla.mendes",
    os: "Windows 10 Pro 22H2", cpu: "Intel Core i3-10100", ram: 8, disk: { total: 256, used: 233, type: "SSD" },
    tombo: "011207", uptime: "6h",
    accessories: [acc("MONITOR", "AOC 22B1HS", { connection: "VGA" }), acc("KEYBOARD", "Multilaser TC193"), acc("MOUSE", "Multilaser MO300"), acc("PRINTER", "HP LaserJet M428")],
  },
  {
    id: 7, hostname: "ORGAO-RH-02", ip: "10.20.3.15", mac: "3C:52:82:1A:6B:15", kind: "DESKTOP",
    status: "warning", lastSeen: "2026-11-30T13:20:00Z", department: "Recursos Humanos", nucleo: "NIR", user: "pedro.rocha",
    os: "Windows 10 Pro 21H2", cpu: "Intel Core i3-7100", ram: 4, disk: { total: 500, used: 471, type: "HD" },
    tombo: "008840", uptime: "18d 1h", alert: "Disco quase cheio e sistema sem atualização há 90 dias",
    accessories: [acc("MONITOR", "AOC 19\"", { connection: "VGA" }), acc("KEYBOARD", "Multilaser TC193"), acc("MOUSE", "Multilaser MO300")],
  },
  {
    id: 8, hostname: "ORGAO-FIN-01", ip: "10.20.4.10", mac: "3C:52:82:1A:7C:10", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:42:00Z", department: "Financeiro", nucleo: "NSS", user: "lucas.ferreira",
    os: "Windows 11 Pro 23H2", cpu: "AMD Ryzen 5 5600G", ram: 16, disk: { total: 512, used: 302, type: "SSD" },
    tombo: "014900", uptime: "2d 9h",
    accessories: [acc("MONITOR", "Dell E2222H", { connection: "HDMI" }), acc("MONITOR", "Dell E2222H", { connection: "VGA" }), acc("KEYBOARD", "Dell KB216"), acc("MOUSE", "Dell MS116"), acc("PRINTER", "Epson L3250", { connection: "Wi-Fi" })],
  },
  {
    id: 9, hostname: "ORGAO-PROT-01", ip: "10.20.4.22", mac: "3C:52:82:1A:7C:22", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:41:00Z", department: "Protocolo", nucleo: "NSS", user: "beatriz.nunes",
    os: "Windows 10 Pro 22H2", cpu: "Intel Core i5-9400", ram: 8, disk: { total: 256, used: 120, type: "SSD" },
    tombo: "010455", uptime: "4h",
    accessories: [acc("MONITOR", "LG 22MK400H", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90"), acc("PRINTER", "Brother DCP-L5652DN")],
  },
  {
    id: 10, hostname: "ORGAO-JUR-01", ip: "10.20.5.11", mac: "3C:52:82:1A:8D:11", kind: "NOTEBOOK",
    status: "online", lastSeen: "2026-11-30T13:38:00Z", department: "Jurídico", nucleo: "NMT", user: "fernanda.dias",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i7-1355U", ram: 16, disk: { total: 512, used: 288, type: "SSD" },
    tombo: "015120", uptime: "9h",
    accessories: [acc("MONITOR", "Philips 243V7", { connection: "HDMI" }), acc("KEYBOARD", "Logitech MK270", { connection: "Sem fio" }), acc("MOUSE", "Logitech MK270", { connection: "Sem fio" }), acc("WEBCAM", "Logitech C270")],
  },
  {
    id: 11, hostname: "ORGAO-DH-01", ip: "10.20.6.10", mac: "3C:52:82:1A:9E:10", kind: "DESKTOP",
    status: "offline", lastSeen: "2026-11-25T18:03:00Z", department: "Direitos Humanos", nucleo: "NIR", user: "rafael.gomes",
    os: "Windows 10 Pro 22H2", cpu: "Intel Core i5-8400", ram: 8, disk: { total: 240, used: 96, type: "SSD" },
    tombo: "009932", uptime: null,
    accessories: [acc("MONITOR", "Samsung LF22T350", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90")],
  },
  {
    id: 12, hostname: "ORGAO-CID-01", ip: "10.20.6.25", mac: "3C:52:82:1A:9E:25", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:42:00Z", department: "Cidadania", nucleo: "NSS", user: "juliana.prado",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i5-12400", ram: 16, disk: { total: 512, used: 175, type: "SSD" },
    tombo: "014611", uptime: "1d 6h",
    accessories: [acc("MONITOR", "LG 24MK430H", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90"), acc("HEADSET", "Logitech H390")],
  },
];

const MORE_HOSTS = [
  {
    id: 13, hostname: "ORGAO-RH-03", ip: "10.20.3.16", mac: "3C:52:82:1A:6B:16", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:40:00Z", department: "Recursos Humanos", nucleo: "NIR", user: "tatiane.reis",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i5-12400", ram: 16, disk: { total: 512, used: 208, type: "SSD" },
    tombo: "014702", uptime: "5h",
    accessories: [acc("MONITOR", "LG 24MK430H", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90")],
  },
  {
    id: 14, hostname: "ORGAO-OUV-01", ip: "10.20.7.10", mac: "3C:52:82:1A:AF:10", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:41:00Z", department: "Ouvidoria", nucleo: "NMT", user: "marcos.vieira",
    os: "Windows 10 Pro 22H2", cpu: "Intel Core i5-10400", ram: 8, disk: { total: 256, used: 151, type: "SSD" },
    tombo: "011880", uptime: "2d 1h",
    accessories: [acc("MONITOR", "AOC 24B2XH", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90"), acc("HEADSET", "Logitech H390")],
  },
  {
    id: 15, hostname: "ORGAO-LIC-01", ip: "10.20.8.11", mac: "3C:52:82:1A:B0:11", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:35:00Z", department: "Licitações", nucleo: "NSS", user: "paulo.santos",
    os: "Windows 10 Pro 22H2", cpu: "Intel Core i3-9100", ram: 8, disk: { total: 240, used: 190, type: "SSD" },
    tombo: "010120", uptime: "1h",
    maintenanceOs: { number: "20261127-0031", tipo: "Manutenção de computador", status: "EM_ANDAMENTO", openedAt: "2026-11-27T14:10:00Z", technician: "Equipe NSS", reason: "Lentidão e travamentos ao abrir o sistema de compras" },
    accessories: [acc("MONITOR", "Dell E2222H", { connection: "VGA" }), acc("KEYBOARD", "Dell KB216"), acc("MOUSE", "Dell MS116")],
  },
  {
    id: 16, hostname: "ORGAO-LIC-02", ip: "10.20.8.12", mac: "3C:52:82:1A:B0:12", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:42:00Z", department: "Licitações", nucleo: "NSS", user: "renata.moura",
    os: "Windows 11 Pro 23H2", cpu: "AMD Ryzen 5 5600G", ram: 16, disk: { total: 512, used: 233, type: "SSD" },
    tombo: "014955", uptime: "3d 2h",
    accessories: [acc("MONITOR", "Dell E2222H", { connection: "HDMI" }), acc("MONITOR", "Dell E2222H", { connection: "DisplayPort" }), acc("KEYBOARD", "Dell KB216"), acc("MOUSE", "Dell MS116"), acc("PRINTER", "HP LaserJet M428")],
  },
  {
    id: 17, hostname: "ORGAO-ALM-01", ip: "10.20.9.10", mac: "3C:52:82:1A:C1:10", kind: "DESKTOP",
    status: "warning", lastSeen: "2026-11-30T13:30:00Z", department: "Almoxarifado", nucleo: "NIR", user: "edson.prado",
    os: "Windows 10 Pro 21H2", cpu: "Intel Core i3-6100", ram: 4, disk: { total: 500, used: 402, type: "HD" },
    tombo: "007712", uptime: "9d 3h", alert: "Antivírus desativado e sistema sem atualização há 120 dias",
    maintenanceOs: { number: "20261129-0004", tipo: "Manutenção de computador", status: "ABERTA", openedAt: "2026-11-29T11:25:00Z", technician: null, reason: "Formatar e reinstalar após alerta de segurança" },
    accessories: [acc("MONITOR", "AOC 19 pol.", { connection: "VGA" }), acc("KEYBOARD", "Multilaser TC193"), acc("MOUSE", "Multilaser MO300"), acc("PRINTER", "Zebra ZD220")],
  },
  {
    id: 18, hostname: "ORGAO-TRANSP-01", ip: "10.20.9.21", mac: "3C:52:82:1A:C1:21", kind: "NOTEBOOK",
    status: "offline", lastSeen: "2026-11-27T17:48:00Z", department: "Transporte", nucleo: "NIR", user: "jorge.batista",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i5-1235U", ram: 8, disk: { total: 256, used: 99, type: "SSD" },
    tombo: "014388", uptime: null,
    accessories: [acc("MOUSE", "Logitech M170", { connection: "Sem fio" })],
  },
  {
    id: 19, hostname: "ORGAO-REC-01", ip: "10.20.1.40", mac: "3C:52:82:1A:4F:40", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:39:00Z", department: "Recepção", nucleo: "NMT", user: "aline.costa",
    os: "Windows 10 Pro 22H2", cpu: "Intel Core i3-10100", ram: 8, disk: { total: 240, used: 87, type: "SSD" },
    tombo: "012904", uptime: "7h",
    maintenanceOs: { number: "20261130-0012", tipo: "Manutenção de computador", status: "ABERTA", openedAt: "2026-11-30T12:02:00Z", technician: null, reason: "Leitor de código de barras não reconhecido" },
    accessories: [acc("MONITOR", "Samsung LF22T350", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90"), acc("WEBCAM", "Logitech C270")],
  },
  {
    id: 20, hostname: "ORGAO-SRV-FS", ip: "10.20.0.20", mac: "D0:94:66:7B:22:20", kind: "SERVER",
    status: "online", lastSeen: "2026-11-30T13:42:00Z", department: "Data center", nucleo: "NSS", user: null,
    os: "Windows Server 2019", cpu: "Intel Xeon E-2236", ram: 32, disk: { total: 8192, used: 6120, type: "HD RAID 5" },
    tombo: "009872", uptime: "63d 2h",
    accessories: [],
  },
  {
    id: 21, hostname: "ORGAO-PLAN-01", ip: "10.20.5.30", mac: "3C:52:82:1A:8D:30", kind: "NOTEBOOK",
    status: "online", lastSeen: "2026-11-30T13:37:00Z", department: "Planejamento", nucleo: "NMT", user: "vanessa.luz",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i7-1255U", ram: 16, disk: { total: 512, used: 260, type: "SSD" },
    tombo: "015210", uptime: "1d 1h",
    accessories: [acc("MONITOR", "Dell P2422H", { connection: "USB-C" }), acc("KEYBOARD", "Logitech MK270", { connection: "Sem fio" }), acc("MOUSE", "Logitech MK270", { connection: "Sem fio" })],
  },
  {
    id: 22, hostname: "ORGAO-GAB-02", ip: "10.20.2.31", mac: "3C:52:82:1A:5A:31", kind: "DESKTOP",
    status: "online", lastSeen: "2026-11-30T13:42:00Z", department: "Gabinete", nucleo: "NMT", user: "sergio.melo",
    os: "Windows 11 Pro 23H2", cpu: "Intel Core i7-12700", ram: 32, disk: { total: 1024, used: 410, type: "SSD" },
    tombo: "015002", uptime: "4d 8h",
    accessories: [acc("MONITOR", "Dell P2722H", { connection: "HDMI" }), acc("KEYBOARD", "Logitech K120"), acc("MOUSE", "Logitech M90"), acc("WEBCAM", "Logitech C920"), acc("SPEAKER", "Edifier R1000T4", { connection: "P2" })],
  },
];

// OS de manutenção abertas nos computadores que já existiam (os novos trazem a delas no próprio objeto)
const MAINTENANCE = {
  7: { number: "20261126-0018", tipo: "Manutenção de computador", status: "EM_ANDAMENTO", openedAt: "2026-11-26T15:40:00Z", technician: "Equipe NIR", reason: "Trocar HD por SSD e atualizar o Windows" },
  11: { number: "20261125-0009", tipo: "Recolhimento de equipamento", status: "EM_ANDAMENTO", openedAt: "2026-11-25T18:20:00Z", technician: "Equipe NIR", reason: "Fonte queimada; máquina recolhida para o laboratório" },
};

export const HOSTS = [...BASE_HOSTS, ...MORE_HOSTS].map((h) => (MAINTENANCE[h.id] ? { ...h, maintenanceOs: MAINTENANCE[h.id] } : h));

// ── Zabbix: problemas de segurança mapeados para o MITRE ATT&CK ──────────────────────────────────
// severity segue o Zabbix: 1 Informação · 2 Atenção · 3 Média · 4 Alta · 5 Desastre

const TACTIC = {
  TA0001: "Acesso inicial", TA0002: "Execução", TA0003: "Persistência", TA0004: "Escalada de privilégio",
  TA0005: "Evasão de defesa", TA0006: "Acesso a credenciais", TA0007: "Descoberta", TA0008: "Movimento lateral",
  TA0011: "Comando e controle", TA0040: "Impacto",
};
const z = (eventId, severity, name, tacticId, technique, at, extra = {}) => ({
  eventId, severity, name, at, status: "PROBLEM", tactic: { id: tacticId, name: TACTIC[tacticId] }, technique, ...extra,
});
const T = (id, name) => ({ id, name });

export const ZABBIX_ALERTS = {
  3: [
    z(88121, 4, "Muitas falhas de login no controlador de domínio (evento 4625) em 5 min", "TA0006", T("T1110.001", "Brute Force: Password Guessing"), "2026-11-30T12:58:00Z", { detail: "312 falhas para 41 contas diferentes vindas de 10.20.7.10" }),
    z(88140, 5, "Pedido de replicação do AD vindo de máquina que não é controlador de domínio", "TA0006", T("T1003.006", "OS Credential Dumping: DCSync"), "2026-11-30T13:05:00Z", { detail: "DRSUAPI GetNCChanges a partir de 10.20.7.10 (ORGAO-OUV-01)" }),
    z(87002, 2, "Conta de serviço com senha que não expira", "TA0003", T("T1078.002", "Valid Accounts: Domain Accounts"), "2026-11-22T09:00:00Z", { status: "RESOLVED", resolvedAt: "2026-11-24T10:30:00Z" }),
  ],
  4: [
    z(86510, 3, "PowerShell com comando codificado (-EncodedCommand)", "TA0002", T("T1059.001", "Command and Scripting Interpreter: PowerShell"), "2026-11-28T16:22:00Z", { status: "RESOLVED", resolvedAt: "2026-11-28T17:05:00Z", detail: "Falso positivo: script de backup da ASCOM" }),
  ],
  7: [
    z(88010, 3, "Proteção em tempo real do Defender desativada", "TA0005", T("T1562.001", "Impair Defenses: Disable or Modify Tools"), "2026-11-29T08:14:00Z"),
    z(88011, 2, "Sistema sem atualizações de segurança há mais de 90 dias", "TA0001", T("T1190", "Exploit Public-Facing Application"), "2026-11-29T08:15:00Z"),
  ],
  13: [
    z(88090, 4, "Anexo do Office abriu um processo filho (cmd.exe)", "TA0001", T("T1566.001", "Phishing: Spearphishing Attachment"), "2026-11-30T10:47:00Z", { detail: "WINWORD.EXE → cmd.exe → powershell.exe; anexo Contracheque_Nov.docm" }),
  ],
  14: [
    z(88118, 5, "Ferramenta de extração de credenciais detectada (mimikatz)", "TA0006", T("T1003.001", "OS Credential Dumping: LSASS Memory"), "2026-11-30T12:51:00Z", { detail: "Acesso ao processo lsass.exe por rundll32.exe" }),
    z(88119, 4, "Varredura de portas na rede interna", "TA0007", T("T1046", "Network Service Discovery"), "2026-11-30T12:40:00Z", { detail: "Conexões para 445/3389 em 180 endereços em 2 min" }),
    z(88125, 4, "Acesso remoto (RDP) a servidor fora do horário", "TA0008", T("T1021.001", "Remote Services: Remote Desktop Protocol"), "2026-11-30T12:55:00Z"),
  ],
  17: [
    z(88060, 4, "Muitos arquivos renomeados com extensão nova em pouco tempo", "TA0040", T("T1486", "Data Encrypted for Impact"), "2026-11-29T10:58:00Z", { detail: "1.240 arquivos .xlsx viraram .lock3 na pasta do usuário; máquina isolada da rede" }),
    z(88061, 3, "Antivírus desativado por política local", "TA0005", T("T1562.001", "Impair Defenses: Disable or Modify Tools"), "2026-11-29T10:41:00Z"),
  ],
  20: [
    z(88131, 4, "Conta comum acessando compartilhamentos administrativos (C$, ADMIN$)", "TA0008", T("T1021.002", "Remote Services: SMB/Windows Admin Shares"), "2026-11-30T13:02:00Z", { detail: "Conta marcos.vieira a partir de 10.20.7.10" }),
    z(87950, 1, "Tarefa agendada nova criada", "TA0003", T("T1053.005", "Scheduled Task/Job: Scheduled Task"), "2026-11-27T22:10:00Z", { status: "RESOLVED", resolvedAt: "2026-11-28T08:40:00Z", detail: "Backup noturno cadastrado pela GTI" }),
  ],
};
