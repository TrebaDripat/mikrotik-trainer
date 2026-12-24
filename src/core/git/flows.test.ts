import { describe, expect, it } from 'vitest'
import { completeLine, MANUALS } from '@/core/shell'
import { explainLine } from '@/shared/bench/explain'
import type { Manual } from '@/shared/bench/types'
import { colleaguePushes, gitLaptop, type Past } from './build'
import { finishEdit } from './run'
import { terminal } from './terminal.test-helper'

const SHOP = '/home/dev/shop'
const prices = (server: number, packet = 290) => `server: ${server}\nold: 1\nold: 2\nold: 3\nold: 4\npacket: ${packet}\n`
const BASE: Past[] = [
  { message: 'Описание', files: { 'README.md': '# Shop\n' } },
  { message: 'Цены', files: { 'prices.yml': prices(340) }, tag: 'v1.4.1' },
]
const laptop = (past: Past[] = [], forge = false) => terminal(gitLaptop({ past: [...BASE, ...past], forge }), SHOP)

describe('своя работа', () => {
  it('rebase с конфликтом: спор разобрали, коммиты стоят поверх main, старые потеряны, но живы', () => {
    const git = laptop([
      { branch: 'sale', message: 'Распродажа', files: { 'prices.yml': prices(299) } },
      { message: 'Баннер', files: { 'banner.html': '<b>sale</b>\n' } },
      { branch: 'main', message: 'Дороже', files: { 'prices.yml': prices(360) } },
    ])
    expect(git.picture()).toEqual(['0 Описание', '0 Цены [v1.4.1]', '1 Распродажа', '1 Баннер [sale]', '0 Дороже [*main]'])
    git.type('git switch sale')
    expect(git.type('git rebase main')).toContain('CONFLICT (content): Merge conflict in prices.yml')
    expect(git.repo.pending).toMatchObject({ kind: 'rebase', branch: 'sale', conflicts: ['prices.yml'] })
    git.type('git rebase --continue', 'prices.yml: needs merge\nYou must edit all merge conflicts and then\nmark them as resolved using git add\n', 1)
    git.write('prices.yml', prices(320))
    git.type('git add prices.yml')
    git.type('git rebase --continue', '[detached HEAD {Распродажа}] Распродажа\n 1 file changed, 1 insertion(+), 1 deletion(-)\nSuccessfully rebased and updated refs/heads/sale.\n')
    expect(git.line('sale')).toEqual(['Баннер', 'Распродажа', 'Дороже', 'Цены', 'Описание'])
    expect(git.repo).toMatchObject({ pending: null, head: { branch: 'sale' } })
    expect(git.picture()).toEqual(['0 Описание', '0 Цены [v1.4.1]', '1 (Распродажа)', '1 (Баннер)', '0 Дороже [main]', '1 Распродажа', '1 Баннер [*sale]'])
  })

  it('reflog спасает: после reset --hard коммит бледнеет, а HEAD@{1} его возвращает', () => {
    const git = laptop([{ message: 'Важное', files: { 'app.py': 'x = 1\n' } }])
    git.type('git reset --hard HEAD~1', 'HEAD is now at {Цены} Цены\n')
    expect(git.picture()).toEqual(['0 Описание', '0 Цены [*main, v1.4.1]', '0 (Важное)'])
    expect(git.type('ls')).not.toContain('app.py')
    expect(git.type('git reflog')).toContain('{Важное} HEAD@{1}: commit: Важное')
    git.type('git reset --hard HEAD@{1}', 'HEAD is now at {Важное} Важное\n')
    expect(git.type('cat app.py')).toBe('x = 1\n')
    expect(git.picture().at(-1)).toBe('0 Важное [*main]')
  })

  it('коммит без ветки: git предупреждает, уходя, и коммит находят по reflog', () => {
    const git = laptop([{ message: 'Свежее', files: { 'app.py': 'x = 1\n' } }])
    git.type('git checkout v1.4.1')
    git.write('README.md', '# Shop 2\n')
    git.type('git commit -am "Правка"', '[detached HEAD {Правка}] Правка\n 1 file changed, 1 insertion(+), 1 deletion(-)\n')
    git.type('git status', 'HEAD detached from v1.4.1\nnothing to commit, working tree clean\n')
    expect(git.picture().at(-1)).toBe('1 Правка [*HEAD]')
    git.type('git switch main', "Warning: you are leaving 1 commit behind, not connected to\nany of your branches:\n\n  {Правка} Правка\n\nIf you want to keep it by creating a new branch, this may be a good time\nto do so with:\n\n git branch <new-branch-name> {Правка}\n\nSwitched to branch 'main'\n")
    git.type('git branch found HEAD@{1} && git switch found', "Switched to branch 'found'\n")
    expect(git.line('found')[0]).toBe('Правка')
  })

  it('bisect находит виноватого руками и сам, через run', () => {
    const past: Past[] = [1, 2, 3, 4, 5, 6].map((day) => ({ message: `День ${day}`, files: { 'app.py': day < 4 ? `right ${day}\n` : `wrong ${day}\n` } }))
    const git = laptop([{ message: 'Проверка', files: { 'check.sh': 'grep right app.py\n' }, tag: 'good' }, { message: 'День 0', files: { 'app.py': 'right 0\n' } }, ...past])
    git.type('git bisect start && git bisect bad && git bisect good good')
    for (let step = 0; step < 4 && git.repo.bisect; step++) {
      const said = git.type(`git bisect ${git.type('cat app.py').startsWith('right') ? 'good' : 'bad'}`)
      if (!said.includes('is the first bad commit')) continue
      expect(said).toBe('{{День 4}} is the first bad commit\ncommit {{День 4}}\nAuthor: Dev <dev@shop.example>\nDate:   {дата}\n\n    День 4\n\n app.py | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)\n')
      git.type('git bisect reset')
    }
    expect(git.repo).toMatchObject({ bisect: null, head: { branch: 'main' } })
    const auto = (git.type('git bisect start HEAD good'), git.type('git bisect run bash check.sh'))
    expect(auto).toMatch(/^running 'bash' 'check\.sh'\n[\s\S]*\{\{День 4\}\} is the first bad commit\n[\s\S]*\nbisect found first bad commit\n$/)
  })

  it('слияние: файл с правками в другом месте сливается сам, лишнего вопроса нет', () => {
    const git = laptop([
      { branch: 'sale', message: 'Пакет дешевле', files: { 'prices.yml': prices(340, 250) } },
      { branch: 'main', message: 'Сервер дороже', files: { 'prices.yml': prices(360) } },
    ])
    git.type('git merge sale --no-edit', "Auto-merging prices.yml\nMerge made by the 'ort' strategy.\n prices.yml | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)\n")
    expect(git.type('cat prices.yml')).toBe(prices(360, 250))
    git.type('git branch -d sale', 'Deleted branch sale (was {Пакет дешевле}).\n')
    expect(git.picture()).toEqual(['0 Описание', '0 Цены [v1.4.1]', '1 Пакет дешевле', '0 Сервер дороже', "0 Merge branch 'sale' [*main]"])
  })

  it('.gitignore прячет новое, но не действует на файл, который git уже знает', () => {
    const git = laptop([{ message: 'Лишнее', files: { '.env': 'A=1\n' } }])
    git.write('.gitignore', '.env\n*.log\n')
    git.write('app.log', 'x\n')
    git.write('.env', 'A=2\n')
    git.type('git status -s', ' M .env\n?? .gitignore\n')
    git.type('git rm --cached -f .env', "rm '.env'\n")
    git.type('git add . && git status -s', 'D  .env\nA  .gitignore\n')
    expect(git.type('cat .env')).toBe('A=2\n')
  })

  it('commit без -m ждёт редактор, пустая подпись коммит отменяет', () => {
    const git = laptop()
    git.write('README.md', '# Shop!\n')
    git.type('git commit -a', '')
    const path = `${SHOP}/.git/COMMIT_EDITMSG`
    git.write('.git/COMMIT_EDITMSG', '# одни пояснения\n')
    expect(finishEdit(git.m, path)).toMatchObject({ err: 'Aborting commit due to empty commit message.\n', code: 1 })
    git.write('.git/COMMIT_EDITMSG', 'Восклицаем\n\nТак просили.\n# пояснения\n')
    expect(finishEdit(git.m, path)?.out).toMatch(/^\[main [0-9a-f]{7}\] Восклицаем\n 1 file changed/)
    // Даже если о сохранении никто не сообщил, следующая команда git доделает дело.
    expect(git.type('git log --oneline -1')).toContain('Восклицаем')
    expect(git.line('main')).toEqual(['Восклицаем', 'Цены', 'Описание'])
  })

  it('подпись слияния можно поменять в редакторе, а можно закрыть его как есть', () => {
    const git = laptop([{ branch: 'sale', message: 'Баннер', files: { 'b.html': 'b\n' } }, { branch: 'main', message: 'Своё', files: { 'a.txt': 'a\n' } }])
    git.type('git merge sale')
    expect(git.line('main')[0]).toBe("Merge branch 'sale'")
    git.write('.git/MERGE_MSG', 'Влить распродажу\n')
    git.type('git status', 'On branch main\nnothing to commit, working tree clean\n'.replace(/^/, '[main {Влить распродажу}] Влить распродажу\n'))
    expect(git.line('main')).toEqual(['Влить распродажу', 'Своё', 'Цены', 'Описание'])
  })

  it('история живёт в .git: переезжает с папкой, копируется и пропадает вместе с ней', () => {
    const git = laptop()
    git.type('cd ~ && mv shop moved && cp -r moved copy && cd moved && git log --oneline | wc -l', '2\n')
    git.type('cd ../copy && git status', 'On branch main\nnothing to commit, working tree clean\n')
    git.type('rm -rf .git && git status', 'fatal: not a git repository (or any of the parent directories): .git\n', 128)
    expect(Object.keys(git.m.repos)).toEqual(['/home/dev/moved'])
  })
})

describe('общий сервер', () => {
  /** У тебя свой коммит, а Илья уже отдал свой. */
  function apart() {
    const git = laptop([], true)
    git.write('README.md', '# Shop\nсуббота\n')
    git.type('git commit -am "Суббота"')
    git.m = colleaguePushes(git.m, [{ message: 'Дороже', files: { 'prices.yml': prices(360) } }])
    return git
  }
  const REFUSED = (why: string, tips: string) => `To git.shop.example:shop/shop.git\n ! [rejected]        main -> main (${why})\nerror: failed to push some refs to 'git.shop.example:shop/shop.git'\n${tips}hint: See the 'Note about fast-forwards' in 'git push --help' for details.\n`

  it('push отклонён, пока чужое не забрали и не соединили; fetch файлов не трогает', () => {
    const git = apart()
    git.type('git push', REFUSED('fetch first', "hint: Updates were rejected because the remote contains work that you do not\nhint: have locally. This is usually caused by another repository pushing to\nhint: the same ref. If you want to integrate the remote changes, use\nhint: 'git pull' before pushing again.\n"), 1)
    git.type('git fetch', 'From git.shop.example:shop/shop\n   {Цены}..{Дороже}  main       -> origin/main\n')
    expect(git.type('cat prices.yml')).toBe(prices(340))
    git.type('git status', "On branch main\nYour branch and 'origin/main' have diverged,\nand have 1 and 1 different commits each, respectively.\n  (use \"git pull\" if you want to integrate the remote branch with yours)\n\nnothing to commit, working tree clean\n")
    git.type('git push', REFUSED('non-fast-forward', "hint: Updates were rejected because the tip of your current branch is behind\nhint: its remote counterpart. If you want to integrate the remote changes,\nhint: use 'git pull' before pushing again.\n"), 1)
    expect(git.type('git pull')).toMatch(/^hint: You have divergent branches[\s\S]*\nhint:\nhint: {3}git config pull\.rebase false {2}# merge\n[\s\S]*\nfatal: Need to specify how to reconcile divergent branches\.\n$/)
    expect(git.picture()).toEqual(['0 Описание', '0 Цены [v1.4.1]', '1 Дороже [origin/main]', '0 Суббота [*main]'])
  })

  it('pull --no-rebase соединяет слиянием, pull --rebase ставит своё поверх', () => {
    const merged = apart()
    merged.type('git pull --no-rebase --no-edit')
    expect(merged.line('main')).toEqual(["Merge branch 'main' of git.shop.example:shop/shop", 'Суббота', 'Цены', 'Описание'])
    expect(merged.type('git push')).toMatch(/\nTo git\.shop\.example:shop\/shop\.git\n {3}\{Дороже\}\.\.\{Merge branch 'main' of git\.shop\.example:shop\/shop\} {2}main -> main\n$/)
    expect(merged.m.forge!.branches.main).toBe(merged.repo.branches.main)

    const flat = apart()
    flat.type('git pull --rebase', 'From git.shop.example:shop/shop\n   {Цены}..{Дороже}  main       -> origin/main\nSuccessfully rebased and updated refs/heads/main.\n')
    expect(flat.line('main')).toEqual(['Суббота', 'Дороже', 'Цены', 'Описание'])
    flat.type('git push')
    flat.type('git push', 'Everything up-to-date\n')
    flat.type('git pull origin main', 'From git.shop.example:shop/shop\n * branch            main       -> FETCH_HEAD\nAlready up to date.\n')
  })

  it('первый push новой ветки просит связать её с сервером', () => {
    const git = laptop([], true)
    git.type('git switch -c sale')
    git.type('git push', "fatal: The current branch sale has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream origin sale\n\nTo have this happen automatically for branches without a tracking\nupstream, see 'push.autoSetupRemote' in 'git help config'.\n\n", 128)
    git.write('b.html', 'b\n')
    git.type('git add . && git commit -m "Баннер"')
    expect(git.type('git push -u origin sale | cat')).toBe("To git.shop.example:shop/shop.git\n * [new branch]      sale -> sale\nbranch 'sale' set up to track 'origin/sale'.\n")
    git.type('git push origin --delete sale', 'To git.shop.example:shop/shop.git\n - [deleted]         sale\n')
    expect(git.m.forge!.branches).not.toHaveProperty('sale')
  })

  it('--force стирает чужое, --force-with-lease замечает, что ветку трогали', () => {
    const git = apart()
    git.type('git push --force-with-lease', "To git.shop.example:shop/shop.git\n ! [rejected]        main -> main (stale info)\nerror: failed to push some refs to 'git.shop.example:shop/shop.git'\n", 1)
    expect(git.type('git push --force')).toContain(' + {Дороже}...{Суббота} main -> main (forced update)\n')
    expect(git.m.forge!.branches.main).toBe(git.repo.branches.main)
  })

  it('в защищённую ветку напрямую не отдать', () => {
    const git = laptop([], true)
    git.m = { ...git.m, forge: { ...git.m.forge!, locked: ['main'] } }
    git.write('README.md', '# Shop 2\n')
    git.type('git commit -am "Мимо очереди"')
    expect(git.type('git push')).toMatch(/remote: GitLab: You are not allowed to push code to protected branches on this project\.\nTo git\.shop\.example:shop\/shop\.git\n ! \[remote rejected\] main -> main \(pre-receive hook declined\)\nerror: failed to push some refs to 'git\.shop\.example:shop\/shop\.git'\n$/)
    expect(git.m.forge!.branches.main).not.toBe(git.repo.branches.main)
  })

  it('clone приносит папку со всей историей', () => {
    const git = laptop([], true)
    expect(git.type('cd ~ && git clone git@git.shop.example:shop/shop.git copy')).toMatch(/^Cloning into 'copy'\.\.\.\nremote: Enumerating objects: \d+, done\.\n/)
    expect(git.m.repos['/home/dev/copy']).toMatchObject({ head: { branch: 'main' }, upstream: { main: 'origin/main' }, commits: git.repo.commits })
    expect(git.type('cat copy/prices.yml')).toBe(prices(340))
    git.type('git clone git@git.shop.example:shop/shop.git copy', "fatal: destination path 'copy' already exists and is not an empty directory.\n", 128)
    expect(git.type('git clone git@github.com:me/x.git')).toMatch(/^тренажёр: /)
  })
})

describe('справка', () => {
  const each = (manual: Manual, name: string): [string, Manual][] => [[name, manual], ...Object.entries(manual.sub ?? {}).flatMap(([word, inner]) => each(inner, `${name} ${word}`))]

  it('у каждой подкоманды есть слова, а ключ со значением описан', () => {
    for (const [name, { about, flags = {}, takes = [] }] of each(MANUALS.git!, 'git')) {
      expect(about, name).toMatch(/^[а-яё][^!]*[^.!]$/)
      expect(takes.filter((flag) => !flags[flag]), name).toEqual([])
    }
    expect(explainLine('git commit -am "Цена"', MANUALS).map(({ means }) => means).slice(0, 4).every(Boolean)).toBe(true)
  })

  it('чего git здесь не умеет, о том говорит прямо, а опечатку узнаёт', () => {
    const git = laptop()
    for (const line of ['git clean -fd', 'git rebase -i HEAD~2', 'git add -p', 'git bisect skip', 'git remote show origin', 'git stash branch x', 'git']) expect(git.type(line), line).toMatch(/^тренажёр: /)
    git.type('git stauts', "git: 'stauts' is not a git command. See 'git --help'.\n\nThe most similar command is\n\tstatus\n", 1)
  })

  it('Tab предлагает ветки там, где ждут ветку, и изменённые файлы там, где ждут файл', () => {
    const git = laptop([{ branch: 'sale', message: 'Баннер', files: { 'b.html': 'b\n' } }, { branch: 'main', message: 'Своё', files: { 'a.txt': 'a\n' } }])
    git.write('README.md', 'x\n')
    expect(completeLine(git.m, 'git switch ')).toEqual(['sale'])
    expect(completeLine(git.m, 'git add ')).toEqual(['README.md'])
    expect(completeLine(git.m, 'git st')).toEqual(['stash', 'status'])
  })
})
