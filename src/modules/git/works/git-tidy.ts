import { colleaguePushes } from '@/core/git'
import { ancestors } from '@/core/git/history'
import type { Machine } from '@/core/shell'
import { all, saw, type LearnDef } from '@/shared/bench'
import { APP, BASE, contains, currentBranch, onServer, PAGE, PRICES, README, repoOf, shopLaptop, tipOf } from '../story'

/** Своя ветка выросла два дня назад, а Илья с тех пор отдал в main два коммита. */
function start(): Machine {
  const m = shopLaptop({
    past: [
      ...BASE,
      { branch: 'pickup', message: 'Самовывоз', hoursAgo: 30, files: { 'README.md': `${README}Самовывоз: с 10 до 20\n` } },
      { branch: 'pickup', message: 'Адрес на странице', hoursAgo: 4, files: { 'index.html': PAGE.replace('</body>', '<p>Самовывоз: Речная, 5</p>\n</body>') } },
    ],
    shared: BASE.length,
  })
  return colleaguePushes(m, [
    { message: 'Пакет дошёл: 310', author: 'Илья', hoursAgo: 20, files: { 'prices.yml': PRICES.replace('290', '310') } },
    { message: 'Скидка в коде', author: 'Илья', hoursAgo: 3, files: { 'app.py': APP.replace('return sum(prices)', 'full = sum(prices)\n    return full * 0.9 if len(prices) >= 3 else full') } },
  ])
}

const ILYA = 'Скидка в коде'
/** Ветка стоит на конце main, и между ними нет узлов слияния. */
function straight(m: Machine, branch: string): boolean {
  const repo = repoOf(m)
  const [main, own] = [repo?.branches.main, repo?.branches[branch]]
  if (!repo || !main || !own) return false
  const line = ancestors(repo.commits, [own])
  return line.has(main) && [...line].every((id) => repo.commits[id]!.parents.length < 2)
}

export const work: LearnDef<Machine> = {
  id: 'git-tidy',
  kind: 'learn',
  intro: 'Второй день в ветке `pickup` делается самовывоз. За это время `main` ушла вперёд. Перенесём свои коммиты на её свежий конец: история выйдет ровной, без лишних узлов.',
  start,
  steps: [
    {
      id: 'look',
      ask: 'Посмотри, откуда растёт твоя ветка',
      why: 'До переноса полезно увидеть, что именно поедет: свои коммиты после развилки.',
      commands: ['git log --oneline --graph --all'],
      done: all(saw('Самовывоз'), saw('Адрес на странице')),
      saw: 'Твои два коммита стоят на том месте, где `main` была позавчера. А верхний ряд картинки показывает, что на сервере уже есть новое от Ильи.',
    },
    {
      id: 'fresh',
      ask: 'Обнови `main`',
      why: 'Переносить на старую `main` незачем, поэтому сначала забираем свежую. Своих коммитов в ней нет, значит, и соединять ничего не придётся.',
      commands: ['git switch main', 'git pull'],
      done: ({ state }) => contains(state, 'main', ILYA),
      saw: '`Fast-forward`: Git просто передвинул метку вперёд. Теперь развилка видна целиком: `main` ушла вправо, `pickup` растёт из старого места.',
      slip: (now) => (currentBranch(now.state) === 'pickup' && saw(/no tracking information/)(now) ? 'Ты на `pickup`, а у неё на сервере пары нет. Сначала `git switch main`.' : null),
    },
    {
      id: 'rebase',
      ask: 'Перенеси свою ветку на свежую `main`',
      why: '[[rebase|Rebase]] снимет твои коммиты, встанет на конец `main` и положит их сверху по одному. Команду дают, стоя на своей ветке.',
      commands: ['git switch pickup', 'git rebase main'],
      done: ({ state }) => straight(state, 'pickup') && contains(state, 'pickup', ILYA),
      saw: 'Твои правки стоят сразу за последним коммитом `main`. Бледные кружки — прежние коммиты. Git их не передвинул, а сделал новые копии с новыми номерами.',
      slip: ({ state, ran }) => {
        if (contains(state, 'main', 'Самовывоз') || contains(state, 'pickup', ILYA)) return 'Получилось слияние. Это тоже честный путь, но здесь тренируем перенос: выйди и начни задание заново.'
        return currentBranch(state) === 'main' && ran.some(({ line }) => /\brebase\b/.test(line)) ? 'Ты на `main`, а переносить надо свою ветку. Сначала `git switch pickup`.' : null
      },
    },
    {
      id: 'merge',
      ask: 'Влей ветку в `main`',
      why: 'Теперь `pickup` продолжает `main` по прямой, и слияние превращается в сдвиг метки.',
      commands: ['git switch main', 'git merge pickup'],
      done: ({ state }) => contains(state, 'main', 'Адрес на странице') && contains(state, 'main', ILYA),
      saw: 'Снова `Fast-forward`, без коммита слияния. История читается сверху вниз, как список дел.',
    },
    {
      id: 'push',
      ask: 'Отдай работу и убери ветку',
      why: 'На сервере появятся твои новые коммиты. Метка `pickup` больше не нужна: всё, что в ней было, уже в `main`.',
      commands: ['git push', 'git branch -d pickup'],
      done: ({ state }) => onServer(state, 'Адрес на странице') && onServer(state, ILYA) && tipOf(state) !== null && !('pickup' in (repoOf(state)?.branches ?? {})),
      saw: 'Верхний ряд совпал с нижним, линия одна. Бледные копии ещё полежат в твоём `git reflog` и со временем исчезнут сами.',
    },
  ],
  outro: [
    '`git merge` сохраняет развилку и добавляет узел. `git rebase` переписывает свои коммиты так, будто работа началась сегодня. Что выбрать, команда решает один раз для всех.',
    'Правило одно: переносят только то, чего ещё никто не забрал. У коммитов после `git rebase` новые номера, а у коллег останутся старые, и работа раздвоится.',
    'Конфликт посреди переноса решают как обычно: правка файла, `git add`, потом `git rebase --continue`. Передумать можно командой `git rebase --abort`.',
  ],
}
