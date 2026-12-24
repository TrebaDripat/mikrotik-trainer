import { COMMAND_CARDS } from '../data/commands'
import { PROGRAMS, type CommandCard, type ProgramId } from '../data/types'
import { lineOf } from './line'
import { search, type Found } from './search'

const TITLES = Object.fromEntries(PROGRAMS.map(({ id, title }) => [id, title])) as Record<ProgramId, string>
export const programTitle = (id: ProgramId) => TITLES[id]

/** Где искать, от главного к остальному: дело, синонимы, сами строки, пояснения. */
const fieldsOf = (card: CommandCard) => [
  card.task,
  `${card.words} ${TITLES[card.program]}`,
  [card.run, ...(card.more ?? []).map((line) => line.run)].map((line) => lineOf(line)).join(' '),
  [card.look, card.care ?? '', ...(card.more ?? []).map((line) => line.text), ...card.parts.flat()].join(' '),
]

export const findCommands = (query: string, program: 'all' | ProgramId): Found<CommandCard> => search(program === 'all' ? COMMAND_CARDS : COMMAND_CARDS.filter((card) => card.program === program), fieldsOf, query)
