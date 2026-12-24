/**
 * Хранилище Git: обычные данные, переживают JSON, меняются только целиком.
 * Рабочая папка - это файлы на диске учебного компьютера, здесь её нет: команда git читает их с диска и туда же пишет.
 */
export type Files = Record<string, string>

export interface Commit {
  /** 40 шестнадцатеричных знаков: тот же отпечаток, что посчитал бы настоящий git. */
  id: string
  /** Ноль, один или два родителя. */
  parents: string[]
  /** Снимок всех файлов проекта. */
  files: Files
  message: string
  /** Имя и почта, как в git log: «Илья <ilya@shop.example>». */
  author: string
  at: number
  /** Кто и когда записал коммит, если это не автор: бывает после rebase, cherry-pick и commit --amend. */
  committer?: string
  committedAt?: number
}

export type Head = { branch: string } | { commit: string }

/** Незаконченное дело, из-за которого git status говорит «You are currently…». */
export type Pending =
  /** Слияние остановилось на конфликте или ждёт коммита. from - как назвали вторую ветку, theirs - её коммит. */
  | { kind: 'merge'; from: string; theirs: string; conflicts: string[]; message: string }
  /**
   * rebase: что уже перенесено и что осталось. branch - чью ветку переносим, onto - коммит, на который переносим,
   * original - где ветка стояла до переноса, current - коммит, на котором остановились.
   */
  | { kind: 'rebase'; branch: string; onto: string; original: string; left: string[]; current: string | null; conflicts: string[] }
  /** left и original есть, когда просили несколько коммитов сразу: что ещё впереди и куда вернёт --abort. */
  | { kind: 'cherry-pick'; commit: string; conflicts: string[]; left?: string[]; original?: string }
  | { kind: 'revert'; commit: string; conflicts: string[]; left?: string[]; original?: string }

/** Три версии файла, который не удалось слить: общая, наша и чужая. null - файла там нет. */
export interface Clash {
  base: string | null
  ours: string | null
  theirs: string | null
}

export interface Stash {
  /** Коммит, на котором стояли, когда откладывали. */
  base: string
  files: Files
  index: Files
  message: string
  author?: string
  at?: number
}

export interface Repo {
  /** Все коммиты, которые есть в этой копии, в том числе потерянные: по ним и спасает reflog. */
  commits: Record<string, Commit>
  branches: Record<string, string>
  tags: Record<string, string>
  head: Head
  /** Индекс: что войдёт в следующий коммит. Без изменений равен снимку HEAD. У неразобранного файла здесь наша версия. */
  index: Files
  /** Что эта копия знает о ветках сервера: 'origin/main' - id коммита. Обновляется только fetch, pull и push. */
  tracking: Record<string, string>
  /** С какой веткой сервера связана своя: main - origin/main. */
  upstream: Record<string, string>
  pending: Pending | null
  stash: Stash[]
  /** Где побывал HEAD, новое впереди. */
  reflog: { commit: string; text: string }[]
  /** git bisect: где начали и какие коммиты уже отмечены. */
  bisect: { start: Head; good: string[]; bad: string | null } | null
  /** Неразобранные файлы: пути те же, что в pending.conflicts. Бывают и без незаконченного дела, после git stash pop. */
  clashes?: Record<string, Clash>
  /** Общие серверы: имя - адрес. */
  remotes?: Record<string, string>
  /** Главная ветка сервера после git clone: на неё показывает origin/HEAD. */
  remoteHead?: string
  /** Настройки только этого хранилища: git config без --global. */
  config?: Record<string, string>
  /** Где стоял HEAD до последнего reset, merge или rebase: ORIG_HEAD. */
  before?: string
  /** Подписи тегов, сделанных через git tag -a. */
  tagNotes?: Record<string, { message: string; author: string; at: number }>
  /** Открыт редактор с подписью: commit без неё не запишется, а при reword коммит уже есть и подпись можно поменять. */
  editing?: { kind: 'commit'; index: Files } | { kind: 'reword'; commit: string }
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
  /** Колонка (время) и дорожка (ветка), с нуля. У каждого коммита своя колонка, main всегда на нулевой дорожке. */
  column: number
  lane: number
  parents: string[]
  /** Метки: ветки, теги, HEAD, ветки сервера. HEAD отдельной меткой - только когда он не на ветке; иначе у ветки current. */
  labels: { text: string; kind: 'branch' | 'remote' | 'tag' | 'head'; current?: boolean }[]
  /** До коммита уже не дойти ни от одной ветки: он виден бледным и жив только в reflog. */
  lost: boolean
}
