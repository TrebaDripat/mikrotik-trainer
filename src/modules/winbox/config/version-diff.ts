/** Где искать одно и то же в двух версиях RouterOS. Сначала то, что видно в самом макете. */
export interface VersionDiffRow {
  task: string
  v6: string
  v7: string
}

/** Сводка «Что изменилось» после переключения версии. */
export const VERSION_DIFF: VersionDiffRow[] = [
  { task: 'Wi-Fi в левом меню', v6: 'Wireless, а CAPsMAN отдельным пунктом', v7: 'WiFi, и CAPsMAN тоже внутри него' },
  { task: 'Пароль Wi-Fi', v6: 'Wireless > Security Profiles', v7: 'WiFi > Security' },
  { task: 'Добавить Wi-Fi в мост', v6: 'Bridge > Ports, руками', v7: 'WiFi > Datapath, поле Bridge: порт появится сам' },
  { task: 'Окно IP > Routes', v6: 'Вкладки Routes, Nexthops, Rules, VRF', v7: 'Остались маршруты. Rules — в меню Routing, VRF — в меню IP' },
  { task: 'Флаги маршрутов', v6: 'DAC, DAS, AS', v7: 'DAc, DAd, As' },
  // В ранних v7 срок был ещё старый, точной версии отчёт не называет.
  { task: 'Lease Time в DHCP Setup', v6: '00:10:00', v7: '00:30:00 в свежих версиях' },
  { task: 'WireGuard', v6: 'Нет', v7: 'Свой пункт в левом меню' },
  { task: 'IPv6', v6: 'Появляется, когда включён пакет ipv6', v7: 'Есть сразу' },
]

export const VERSION_DIFF_NOTES: string[] = [
  'Адреса, DHCP, NAT и Firewall настраиваются так же. Сильнее всего изменились Wi-Fi и раздел Routing. Wi-Fi здесь придётся настроить заново: у меню WiFi другой драйвер.',
  'Если на роутере с v7 стоит старый пакет wireless, меню Wireless останется на месте.',
  'В WinBox 4 пути в меню те же, а кнопки подписаны словами: New, Enable, Remove.',
]
