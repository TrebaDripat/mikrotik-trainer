/** Три среды и пять ошибок. Что поймает репетиция, зависит от того, насколько стейдж похож на прод. */
export type Place = 'dev' | 'staging' | 'prod'
export type TraitId = 'version' | 'rows' | 'env'

export interface Trait {
  id: TraitId
  name: string
  dev: string
  /** Каким стейдж бывает, если за ним не следят. */
  loose: string
  prod: string
}
export const TRAITS: readonly Trait[] = [
  { id: 'version', name: 'Версия PostgreSQL', dev: '18', loose: '18', prod: '16' },
  { id: 'rows', name: 'Строк в таблице просмотров', dev: '20', loose: '100', prod: '30 млн' },
  { id: 'env', name: 'Откуда переменные', dev: 'руками', loose: 'руками', prod: 'из Git' },
]
/** Чем стейдж сейчас повторяет прод. */
export type Same = readonly TraitId[]
export const flip = (same: Same, id: TraitId): Same => (same.includes(id) ? same.filter((other) => other !== id) : [...same, id])
export const onStaging = (trait: Trait, same: Same) => (same.includes(trait.id) ? trait.prod : trait.loose)

export interface Bug {
  id: 'typo' | 'function' | 'lock' | 'variable' | 'crowd'
  name: string
  /** Что на стейдже должно совпасть с продом, чтобы ошибка всплыла там. nothing - видна и в черновике, never - только у людей. */
  needs: TraitId | 'nothing' | 'never'
  caught: string
  missed: string
}
export const BUGS: readonly Bug[] = [
  {
    id: 'typo',
    name: 'Опечатка в коде',
    needs: 'nothing',
    caught: 'Программа не запустилась уже на ноутбуке, и Илья увидел это через минуту. Такие ошибки до репетиции не доходят.',
    missed: '',
  },
  {
    id: 'function',
    name: 'Функция из новой базы',
    needs: 'version',
    caught: 'На стейдже та же версия 16, что и на проде. База ещё на репетиции ответила: `function uuidv7() does not exist`.',
    missed: 'На ноутбуке и на стейдже PostgreSQL 18, там функция `uuidv7()` есть. На проде 16, и ошибку получил покупатель: `function uuidv7() does not exist`.',
  },
  {
    id: 'lock',
    name: 'Тяжёлая правка таблицы',
    needs: 'rows',
    caught: 'На такой же большой таблице правка шла несколько минут. Это заметили на репетиции и разбили её на куски.',
    missed: 'На ста строках правка прошла мгновенно. На тридцати миллионах она закрыла таблицу на минуты, и все, кто открывал товар, ждали вместе с ней.',
  },
  {
    id: 'variable',
    name: 'Забытая переменная',
    needs: 'env',
    caught: 'Стейдж берёт переменные из Git, как и прод. `MAIL_FROM` там нет, поэтому новая версия упала на репетиции, а не у людей.',
    missed: "На стейдж `MAIL_FROM` когда-то вписали руками. На проде её нет, и новая версия упала сразу после запуска: `KeyError: 'MAIL_FROM'`.",
  },
  {
    id: 'crowd',
    name: 'Двести покупателей разом',
    needs: 'never',
    caught: '',
    missed: 'На репетиции магазин открывал один Илья. Толпу можно изобразить программой, но живые люди всё равно поступят по-своему. Поэтому новую версию сначала дают немногим и держат наготове откат.',
  },
]

export function placeOf(bug: Bug, same: Same): Place {
  if (bug.needs === 'nothing') return 'dev'
  return bug.needs !== 'never' && same.includes(bug.needs) ? 'staging' : 'prod'
}
export const told = (bug: Bug, same: Same) => (placeOf(bug, same) === 'prod' ? bug.missed : bug.caught)
/** Сколько ошибок найдут покупатели. */
export const reached = (same: Same) => BUGS.filter((bug) => placeOf(bug, same) === 'prod').length
