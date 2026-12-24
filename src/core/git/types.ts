/**
 * Хранилище Git: обычные данные, переживают JSON, меняются только целиком.
 * Рабочая папка - это файлы на диске учебного компьютера, здесь её нет: команда git читает их с диска и туда же пишет.
 */
export type Files = Record<string, string>

export interface Commit {
  /** 40 шестнадцатеричных знаков. */
  id: string
  /** Ноль, один или два родителя. */
  parents: string[]
  /** Снимок всех файлов проекта. */
  files: Files
  message: string
  author: string
  at: number
}

export type Head = { branch: string } | { commit: string }

/** Незаконченное дело, из-за которого git status говорит «You are currently…». */
export type Pending =
  /** Слияние остановилось на конфликте или ждёт коммита. from - как назвали вторую ветку. */
  | { kind: 'merge'; from: string; theirs: string; conflicts: string[]; message: string }
  /** rebase: что уже перенесено и что осталось. branch - чью ветку переносим, onto - куда. */
  | { kind: 'rebase'; branch: string; onto: string; original: string; left: string[]; current: string | null; conflicts: string[] }
  | { kind: 'cherry-pick'; commit: string; conflicts: string[] }
  | { kind: 'revert'; commit: string; conflicts: string[] }

export interface Repo {
  /** Все коммиты, которые есть в этой копии, в том числе потерянные: по ним и спасает reflog. */
  commits: Record<string, Commit>
  branches: Record<string, string>
  tags: Record<string, string>
  head: Head
  /** Индекс: что войдёт в следующий коммит. Без изменений равен снимку HEAD. */
  index: Files
  /** Что эта копия знает о ветках сервера: 'origin/main' - id коммита. Обновляется только fetch, pull и push. */
  tracking: Record<string, string>
  /** С какой веткой сервера связана своя: main - origin/main. */
  upstream: Record<string, string>
  pending: Pending | null
  stash: { base: string; files: Files; index: Files; message: string }[]
  /** Где побывал HEAD, новое впереди. */
  reflog: { commit: string; text: string }[]
  /** git bisect: где начали и какие коммиты уже отмечены. */
  bisect: { start: Head; good: string[]; bad: string | null } | null
}

/** Общий сервер, через который работают вместе. */
export interface Forge {
  /** Адрес, как его пишут в git remote: git@git.shop.example:shop/shop.git */
  url: string
  commits: Record<string, Commit>
  branches: Record<string, string>
  tags: Record<string, string>
  /** Ветки, в которые нельзя отдавать напрямую. */
  locked: string[]
}

/** Что рисует картинка: коммиты слева направо, свои и чужие метки на них. */
export interface GraphNode {
  id: string
  short: string
  message: string
  /** Колонка (время) и дорожка (ветка), с нуля. */
  column: number
  lane: number
  parents: string[]
  /** Метки: ветки, теги, HEAD, ветки сервера. */
  labels: { text: string; kind: 'branch' | 'remote' | 'tag' | 'head'; current?: boolean }[]
  /** До коммита уже не дойти ни от одной ветки: он виден бледным и жив только в reflog. */
  lost: boolean
}
