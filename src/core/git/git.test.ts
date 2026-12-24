import { expect, it } from 'vitest'
import { bareServer } from '@/core/shell'
import { terminal } from './terminal.test-helper'

/**
 * Живой сценарий из docs/specs/trainer/facts/devops/live-git.txt: те же файлы и команды, что снимали на git 2.43.
 * Имена коммитов зависят от времени, поэтому вместо них в ответах стоят темы: {Скидка}. Имена файлов-объектов сверяем буква в букву.
 */
const FOLDER = '/tmp/facts-git/shop'

const price = (value: number) => `price = ${value}\ncurrency = "UAH"\n`

function begin() {
  const shell = terminal(bareServer(), FOLDER)
  shell.type(`mkdir -p ${FOLDER} && cd ${FOLDER}`, '')
  return shell
}

it('живой сценарий: от git init до первых коммитов', () => {
  const git = begin()
  git.type('git status', 'fatal: not a git repository (or any of the parent directories): .git\n', 128)
  git.type('git init', 'Initialized empty Git repository in /tmp/facts-git/shop/.git/\n')
  git.type('git status', 'On branch main\n\nNo commits yet\n\nnothing to commit (create/copy files and use "git add" to track)\n')
  git.write('README.md', '# Shop\n')
  git.type('git status', 'On branch main\n\nNo commits yet\n\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n\tREADME.md\n\nnothing added to commit but untracked files present (use "git add" to track)\n')
  git.type('git add README.md', '')
  git.type('git status', 'On branch main\n\nNo commits yet\n\nChanges to be committed:\n  (use "git rm --cached <file>..." to unstage)\n\tnew file:   README.md\n\n')
  git.type(
    'git commit -m "Первый коммит"',
    'Author identity unknown\n\n*** Please tell me who you are.\n\nRun\n\n  git config --global user.email "you@example.com"\n  git config --global user.name "Your Name"\n\nto set your account\'s default identity.\nOmit --global to set the identity only in this repository.\n\nfatal: empty ident name (for <deploy@shop-1.localdomain>) not allowed\n',
    128,
  )
  git.type('git config --global user.name Deploy && git config --global user.email deploy@shop.example', '')
  git.type('git commit -m "Первый коммит"', '[main (root-commit) {Первый коммит}] Первый коммит\n 1 file changed, 1 insertion(+)\n create mode 100644 README.md\n')
  git.type('git status', 'On branch main\nnothing to commit, working tree clean\n')
  git.type('git log | cat', 'commit {{Первый коммит}}\nAuthor: Deploy <deploy@shop.example>\nDate:   {дата}\n\n    Первый коммит\n')
})

/** Живая папка после двух первых коммитов. */
function two() {
  const git = begin()
  git.type('git init && git config --global user.name Deploy && git config --global user.email deploy@shop.example')
  git.write('README.md', '# Shop\n')
  git.type('git add . && git commit -m "Первый коммит"')
  git.write('app.py', price(100))
  git.type('git add app.py')
  git.type('git commit -m "Цена и валюта"', '[main {Цена и валюта}] Цена и валюта\n 1 file changed, 2 insertions(+)\n create mode 100644 app.py\n')
  return git
}

it('живой сценарий: три места и разница между ними', () => {
  const git = two()
  git.write('app.py', 'price = 120\n')
  git.type('git add app.py')
  git.write('app.py', 'price = 130\n')
  git.write('README.md', '# Shop\nline\n')
  git.write('new.txt', 'x\n')
  git.type(
    'git status',
    'On branch main\nChanges to be committed:\n  (use "git restore --staged <file>..." to unstage)\n\tmodified:   app.py\n\nChanges not staged for commit:\n  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)\n\tmodified:   README.md\n\tmodified:   app.py\n\nUntracked files:\n  (use "git add <file>..." to include in what will be committed)\n\tnew.txt\n\n',
  )
  git.type('git status -s', ' M README.md\nMM app.py\n?? new.txt\n')
  git.type(
    'git diff',
    'diff --git a/README.md b/README.md\nindex a00621b..c920ae9 100644\n--- a/README.md\n+++ b/README.md\n@@ -1 +1,2 @@\n # Shop\n+line\ndiff --git a/app.py b/app.py\nindex 1d7a4b2..88c4a68 100644\n--- a/app.py\n+++ b/app.py\n@@ -1 +1 @@\n-price = 120\n+price = 130\n',
  )
  git.type('git diff --staged', 'diff --git a/app.py b/app.py\nindex a66ec7a..1d7a4b2 100644\n--- a/app.py\n+++ b/app.py\n@@ -1,2 +1 @@\n-price = 100\n-currency = "UAH"\n+price = 120\n')
  git.type('git commit -m "x" --dry-run >/dev/null; echo', '\n')
  git.type('git restore --staged app.py', '')
  git.type('git restore app.py README.md', '')
  git.type('git status -s', '?? new.txt\n')
  expect(git.type('cat app.py')).toBe(price(100))
})

/** Живая история до спора за цену: скидка влита сдвигом метки, баннер - коммитом слияния. */
function banner() {
  const git = two()
  git.type('git switch -c discount', "Switched to a new branch 'discount'\n")
  git.write('app.py', price(90))
  git.type('git commit -am "Скидка"', '[discount {Скидка}] Скидка\n 1 file changed, 1 insertion(+), 1 deletion(-)\n')
  git.type('git switch main', "Switched to branch 'main'\n")
  git.type('git merge discount', 'Updating {Цена и валюта}..{Скидка}\nFast-forward\n app.py | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)\n')
  git.type('git merge discount', 'Already up to date.\n')
  git.type('git branch -d discount', 'Deleted branch discount (was {Скидка}).\n')
  // Снимали скриптом: оба коммита легли в одну секунду. Здесь ветку баннера записываем второй, чтобы порядок был тот же.
  git.type('git branch banner')
  git.write('app.py', price(95))
  git.type('git commit -am "Цена 95"')
  git.type('git switch banner')
  git.write('banner.html', '<b>Sale</b>\n')
  git.type('git add . && git commit -m "Баннер" && git switch main')
  return git
}

it('живой сценарий: ветки, слияние и рисунок истории', () => {
  const git = banner()
  git.type('git log --oneline --graph --all | cat', '* {Баннер} Баннер\n| * {Цена 95} Цена 95\n|/  \n* {Скидка} Скидка\n* {Цена и валюта} Цена и валюта\n* {Первый коммит} Первый коммит\n')
  git.type('git merge banner --no-edit', "Merge made by the 'ort' strategy.\n banner.html | 1 +\n 1 file changed, 1 insertion(+)\n create mode 100644 banner.html\n")
  git.type('git log --oneline --graph --all | cat', "*   {Merge branch 'banner'} Merge branch 'banner'\n|\\  \n| * {Баннер} Баннер\n* | {Цена 95} Цена 95\n|/  \n* {Скидка} Скидка\n* {Цена и валюта} Цена и валюта\n* {Первый коммит} Первый коммит\n")
  git.type('git branch', '  banner\n* main\n')
})

/** Спор: распродажа и новая цена в одной строке. */
function clash() {
  const git = banner()
  git.type('git merge banner --no-edit && git switch -c sale')
  git.write('app.py', price(70))
  git.type('git commit -am "Распродажа" && git switch main')
  git.write('app.py', price(99))
  git.type('git commit -am "Цена 99"')
  return git
}

it('живой сценарий: конфликт и как из него выходят', () => {
  const git = clash()
  git.type('git merge sale', 'Auto-merging app.py\nCONFLICT (content): Merge conflict in app.py\nAutomatic merge failed; fix conflicts and then commit the result.\n', 1)
  git.type('git status', 'On branch main\nYou have unmerged paths.\n  (fix conflicts and run "git commit")\n  (use "git merge --abort" to abort the merge)\n\nUnmerged paths:\n  (use "git add <file>..." to mark resolution)\n\tboth modified:   app.py\n\nno changes added to commit (use "git add" and/or "git commit -a")\n')
  git.type('cat app.py', '<<<<<<< HEAD\nprice = 99\n=======\nprice = 70\n>>>>>>> sale\ncurrency = "UAH"\n')
  git.type('git diff', 'diff --cc app.py\nindex e1b5003,227629a..0000000\n--- a/app.py\n+++ b/app.py\n@@@ -1,2 -1,2 +1,6 @@@\n++<<<<<<< HEAD\n +price = 99\n++=======\n+ price = 70\n++>>>>>>> sale\n  currency = "UAH"\n')
  git.type('git commit -m "x"', "U\tapp.py\nerror: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.\n", 128)
  git.type('git merge --abort', '')
  git.type('git status -s; cat app.py', price(99))
  git.type('git branch -d sale', "error: the branch 'sale' is not fully merged.\nIf you are sure you want to delete it, run 'git branch -D sale'\n", 1)
  git.type('git merge sale', undefined, 1)
  git.write('app.py', price(80))
  git.type('git add app.py', '')
  git.type('git status', 'On branch main\nAll conflicts fixed but you are still merging.\n  (use "git commit" to conclude merge)\n\nChanges to be committed:\n\tmodified:   app.py\n\n')
  git.type('git commit --no-edit', "[main {Merge branch 'sale'}] Merge branch 'sale'\n")
  expect(git.repo.commits[git.repo.branches.main!]!.parents).toHaveLength(2)
})

/** Ветка feature отошла от main, а в main тем временем срочная правка. */
function feature() {
  const git = clash()
  git.type('git merge sale')
  git.write('app.py', price(80))
  git.type('git commit -a --no-edit && git switch -c feature')
  git.write('f.txt', '1\n')
  git.type('git add . && git commit -m "Фича 1"')
  git.write('f.txt', '1\n2\n')
  git.type('git commit -am "Фича 2" && git switch main')
  git.write('README.md', '# Shop\nhot\n')
  git.type('git commit -am "Срочная правка"')
  return git
}

it('живой сценарий: rebase переносит коммиты, а спор разбирают по шагам', () => {
  const git = feature()
  const tail = "*   {Merge branch 'sale'} Merge branch 'sale'\n|\\  \n| * {Распродажа} Распродажа\n* | {Цена 99} Цена 99\n|/  \n"
  // Живой снимок сделан, когда времена совпали: там первой идёт feature. По времени первой стоит последняя правка.
  git.type('git log --oneline --graph --all -6 | cat', `* {Срочная правка} Срочная правка\n| * {Фича 2} Фича 2\n| * {Фича 1} Фича 1\n|/  \n${tail}`)
  const old = git.repo.branches.feature!
  git.type('git switch feature && git rebase main', "Switched to branch 'feature'\nSuccessfully rebased and updated refs/heads/feature.\n")
  git.type('git log --oneline --graph --all -6 | cat', `* {Фича 2} Фича 2\n* {Фича 1} Фича 1\n* {Срочная правка} Срочная правка\n${tail}`)
  expect(git.repo.branches.feature).not.toBe(old)
  expect(git.repo.commits[old], 'старые коммиты остаются: их ещё можно найти').toBeDefined()

  git.write('app.py', 'price = 1\n')
  git.type('git commit -am "Цена 1" && git switch main')
  git.write('app.py', 'price = 2\n')
  git.type('git commit -am "Цена 2" && git switch feature')
  git.type(
    'git rebase main',
    'Auto-merging app.py\nCONFLICT (content): Merge conflict in app.py\nerror: could not apply {Цена 1}... Цена 1\nhint: Resolve all conflicts manually, mark them as resolved with\nhint: "git add/rm <conflicted_files>", then run "git rebase --continue".\nhint: You can instead skip this commit: run "git rebase --skip".\nhint: To abort and get back to the state before "git rebase", run "git rebase --abort".\nCould not apply {Цена 1}... Цена 1\n',
    1,
  )
  git.type(
    'git status',
    'interactive rebase in progress; onto {Цена 2}\nLast commands done (3 commands done):\n   pick {Фича 2} Фича 2\n   pick {Цена 1} Цена 1\n  (see more in file .git/rebase-merge/done)\nNo commands remaining.\nYou are currently rebasing branch \'feature\' on \'{Цена 2}\'.\n  (fix conflicts and then run "git rebase --continue")\n  (use "git rebase --skip" to skip this patch)\n  (use "git rebase --abort" to check out the original branch)\n\nUnmerged paths:\n  (use "git restore --staged <file>..." to unstage)\n  (use "git add <file>..." to mark resolution)\n\tboth modified:   app.py\n\nno changes added to commit (use "git add" and/or "git commit -a")\n',
  )
  git.type('git rebase --abort', '')
  git.type('git status', 'On branch feature\nnothing to commit, working tree clean\n')
  expect(git.type('cat app.py')).toBe('price = 1\n')
})

/** feature после отменённого rebase: Фича 1, Фича 2, Цена 1; на main своя «Цена 2». */
function late() {
  const git = feature()
  git.type('git switch feature && git rebase main')
  git.write('app.py', 'price = 1\n')
  git.type('git commit -am "Цена 1" && git switch main')
  git.write('app.py', 'price = 2\n')
  git.type('git commit -am "Цена 2" && git switch feature')
  return git
}

it('живой сценарий: reset, reflog, revert и stash', () => {
  const git = late()
  git.type('git reset --soft HEAD~1', '')
  git.type('git status -s', 'M  app.py\n')
  git.type('git commit -m "Цена снова"')
  git.type('git reset HEAD~1', 'Unstaged changes after reset:\nM\tapp.py\n')
  git.type('git commit -am "Цена ещё раз"')
  git.type('git reset --hard HEAD~1', 'HEAD is now at {Фича 2} Фича 2\n')
  git.type('git reflog -4 | cat', '{Фича 2} HEAD@{0}: reset: moving to HEAD~1\n{Цена ещё раз} HEAD@{1}: commit: Цена ещё раз\n{Фича 2} HEAD@{2}: reset: moving to HEAD~1\n{Цена снова} HEAD@{3}: commit: Цена снова\n')
  git.type('git revert --no-edit HEAD', '[feature {Revert "Фича 2"}] Revert "Фича 2"\n Date: {дата}\n 1 file changed, 1 deletion(-)\n')
  git.write('README.md', '# Shop\nhot\nmore\n')
  git.type('git stash', 'Saved working directory and index state WIP on feature: {Revert "Фича 2"} Revert "Фича 2"\n')
  git.type('git status -s', '')
  git.type('git stash list', 'stash@{0}: WIP on feature: {Revert "Фича 2"} Revert "Фича 2"\n')
  expect(git.type('git stash pop')).toMatch(/^On branch feature\nChanges not staged for commit:\n {2}\(use "git add <file>\.\.\." to update what will be committed\)\n {2}\(use "git restore <file>\.\.\." to discard changes in working directory\)\n\tmodified: {3}README\.md\n\nno changes added to commit \(use "git add" and\/or "git commit -a"\)\nDropped refs\/stash@\{0\} \([0-9a-f]{40}\)\n$/)
  git.type('git switch main', "Switched to branch 'main'\nM\tREADME.md\n")
  git.write('app.py', 'price = 3\n')
  git.type('git switch feature', 'error: Your local changes to the following files would be overwritten by checkout:\n\tapp.py\nPlease commit your changes or stash them before you switch branches.\nAborting\n', 1)
})

const ADVICE = `Note: switching to 'HEAD~1'.

You are in 'detached HEAD' state. You can look around, make experimental
changes and commit them, and you can discard any commits you make in this
state without impacting any branches by switching back to a branch.

If you want to create a new branch to retain commits you create, you may
do so (now or later) by using -c with the switch command. Example:

  git switch -c <new-branch-name>

Or undo this operation with:

  git switch -

Turn off this advice by setting config variable advice.detachedHead to false

HEAD is now at {Срочная правка} Срочная правка
`

it('живой сценарий: без ветки, метки и чужой коммит', () => {
  const git = late()
  git.type('git switch main')
  git.type('git switch --detach HEAD~1', 'HEAD is now at {Срочная правка} Срочная правка\n')
  git.type('git status', 'HEAD detached at {Срочная правка}\nnothing to commit, working tree clean\n')
  git.type('git switch main', "Previous HEAD position was {Срочная правка} Срочная правка\nSwitched to branch 'main'\n")
  git.type('git checkout HEAD~1', ADVICE)
  git.type('git switch -', "Previous HEAD position was {Срочная правка} Срочная правка\nSwitched to branch 'main'\n")
  git.type('git tag v1.0.0; git tag', 'v1.0.0\n')
  git.type('git blame app.py', undefined)
  expect(git.type('git blame app.py')).toBe(`${git.repo.branches.main!.slice(0, 8)} (Deploy {дата} 1) price = 2\n`.replace(git.repo.branches.main!.slice(0, 7), '{Цена 2}'))
  git.type('git switch nobranch', 'fatal: invalid reference: nobranch\n', 128)
  git.type('git checkout nobranch', "error: pathspec 'nobranch' did not match any file(s) known to git\n", 1)
  git.type(
    'git cherry-pick feature~1',
    'CONFLICT (modify/delete): f.txt deleted in HEAD and modified in {Фича 2} (Фича 2).  Version {Фича 2} (Фича 2) of f.txt left in tree.\nerror: could not apply {Фича 2}... Фича 2\nhint: After resolving the conflicts, mark them with\nhint: "git add/rm <pathspec>", then run\nhint: "git cherry-pick --continue".\nhint: You can instead skip this commit with "git cherry-pick --skip".\nhint: To abort and get back to the state before "git cherry-pick",\nhint: run "git cherry-pick --abort".\n',
    1,
  )
  git.write('.env', 'A=1\n')
  git.type('git add .env')
  git.write('.env', 'A=1\nB=2\n')
  git.write('.gitignore', '*.log\n')
  git.type('git status -s', 'AM .env\nDU f.txt\n?? .gitignore\n')
  git.type('git rm --cached .env', 'error: the following file has staged content different from both the\nfile and the HEAD:\n    .env\n(use -f to force removal)\n', 1)
  git.type('rm .gitignore && git add .')
  git.type('git commit -m "Убрать .env"')
  git.type('git show --stat HEAD | cat', 'commit {{Убрать .env}}\nAuthor: Deploy <deploy@shop.example>\nDate:   {дата}\n\n    Убрать .env\n\n .env  | 2 ++\n f.txt | 2 ++\n 2 files changed, 4 insertions(+)\n')
  git.type('git log --oneline -3 | cat', '{Убрать .env} Убрать .env\n{Цена 2} Цена 2\n{Срочная правка} Срочная правка\n')
  expect(git.type('git cat-file -p HEAD')).toMatch(/^tree [0-9a-f]{40}\nparent \{\{Цена 2\}\}\nauthor Deploy <deploy@shop\.example> \d+ \+0000\ncommitter Deploy <deploy@shop\.example> \d+ \+0000\n\nУбрать \.env\n$/)

  git.type('git bisect start; git bisect bad; git bisect good HEAD~4', "status: waiting for both good and bad commits\nstatus: waiting for good commit(s), bad commit known\nBisecting: 2 revisions left to test after this (roughly 1 step)\n[{{Merge branch 'sale'}}] Merge branch 'sale'\n")
  git.type('git bisect good', 'Bisecting: 0 revisions left to test after this (roughly 1 step)\n[{{Цена 2}}] Цена 2\n')
  git.type('git bisect bad', 'Bisecting: 0 revisions left to test after this (roughly 0 steps)\n[{{Срочная правка}}] Срочная правка\n')
  git.type('git bisect reset', "Previous HEAD position was {Срочная правка} Срочная правка\nSwitched to branch 'main'\n")
})

it('состояние переживает JSON, а .git на диске говорит то же, что хранилище', () => {
  const git = late()
  expect(JSON.parse(JSON.stringify(git.m))).toEqual(git.m)
  git.type('cat .git/HEAD', 'ref: refs/heads/feature\n')
  git.type('cat .git/refs/heads/main', '{{Цена 2}}\n')
})
