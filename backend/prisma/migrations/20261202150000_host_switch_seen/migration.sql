-- Última porta de switch em que cada computador foi visto (aba Hosts: bolhas dos switches).

CREATE TABLE `HostSwitchSeen` (
  `hostname` VARCHAR(100) NOT NULL,
  `switchId` INTEGER NOT NULL,
  `port` VARCHAR(64) NOT NULL,
  `vlan` INTEGER NULL,
  `mac` VARCHAR(17) NOT NULL,
  `seenAt` DATETIME(3) NOT NULL,

  PRIMARY KEY (`hostname`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
