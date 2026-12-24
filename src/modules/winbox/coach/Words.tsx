/** Имя или адрес: bridge-lan, ether1-wan, 192.168.20.1/24. Скобки нужны split: найденное остаётся в списке. */
const NAME = /([A-Za-z0-9.]+(?:[-/][A-Za-z0-9.]+)+)/
/** Длиннее в узкую колонку одной строкой уже не влезет, например диапазон адресов. */
const LONGEST = 20

/** Текст тренера, где браузер не рвёт имена на дефисе и косой черте: «bridge-» на одной строке и «lan» на другой сбивают новичка. */
export const Words = ({ children }: { children: string }) =>
  children.split(NAME).map((part, index) =>
    index % 2 === 1 && part.length <= LONGEST ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  )
