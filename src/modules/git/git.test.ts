import { describe, expect, it } from 'vitest'
import type { WorkId } from '@/shared/devops/works'
import type { Machine } from '@/core/shell'
import { advance, fixState, play, type FixDef, type LearnDef } from '@/shared/bench'
import { testWorks } from '@/shared/bench/works.test-helper'
import { gitPrompt, useGit } from './bench'
import { freeShop, repoOf } from './story'

testWorks(useGit.config)

const defOf = (id: WorkId) => useGit.def(id)!
/** Пройти поломку этими командами: что не сошлось и что скажут о вредном ремонте. */
function repair(id: WorkId, ...lines: string[]) {
  const def = defOf(id) as FixDef<Machine>
  const start = def.start()
  const { state, ran } = play(useGit.config, start, lines)
  return { ...fixState(def, state, start), state, ran }
}

describe('поломки: честный ремонт любым способом, вредный не проходит', () => {
  it('не та ветка: работа переживает и обратный порядок, через reflog', () => {
    expect(repair('git-wrong-branch', 'git reset --hard origin/main', 'git switch -c regulars HEAD@{1}').ready).toBe(true)
    expect(repair('git-wrong-branch', 'git switch -c regulars', 'git branch -f main origin/main').ready).toBe(true)
  })
  it('не та ветка: отмена новыми коммитами и отправка в общую main не засчитываются', () => {
    expect(repair('git-wrong-branch', 'git branch regulars', 'git revert --no-edit HEAD', 'git revert --no-edit HEAD~2').ready).toBe(false)
    expect(repair('git-wrong-branch', 'git branch regulars', 'git push').ready).toBe(false)
  })

  it('коммит без ветки: годится cherry-pick, а main, переставленная на пропажу, теряет свежее', () => {
    expect(repair('git-detached', 'git cherry-pick HEAD@{1}').ready).toBe(true)
    expect(repair('git-detached', 'git reset --hard HEAD@{1}').failed).toHaveLength(2)
  })

  it('пароль: удалили новым коммитом, а в истории он остался', () => {
    const half = ['git rm --cached .env', 'echo .env >> .gitignore', 'git add .gitignore', 'git commit -m "Убрать пароль"']
    const { failed, careless, ran } = repair('git-secret', ...half, 'git show HEAD~1')
    expect(failed).toEqual([])
    expect(careless).toContain('git show HEAD~1')
    expect(ran.at(-1)!.out).toContain('kruzhka-2027')
    // То, что советует замечание, и правда лечит.
    expect(repair('git-secret', ...half, 'git reset --soft origin/main', 'git commit -m "Адрес базы"').ready).toBe(true)
    expect(repair('git-secret', ...half, 'git push').careless).toContain('меняют сам пароль')
  })

  it('скидка: поиск по check.sh называет «Порядок в ценах», а перезаписанная история не проходит', () => {
    const def = defOf('git-bad-release') as FixDef<Machine>
    const { ran } = play(useGit.config, def.start(), def.solution)
    const found = ran.find(({ out }) => out.includes('is the first bad commit'))!
    expect(found.out).toContain('Порядок в ценах')
    expect(ran.slice(0, ran.indexOf(found)).filter(({ line }) => line === 'bash check.sh')).toHaveLength(5)
    expect(repair('git-bad-release', 'git reset --hard v1.4.1', 'git push --force').failed.length).toBeGreaterThan(0)
    const rewritten = repair('git-bad-release', 'git revert --no-edit HEAD~6', 'git reset --soft v1.4.1', 'git commit -m "Всё сразу"', 'git push --force')
    expect(rewritten.failed).toEqual([])
    expect(rewritten.careless).toContain('git revert')
  })
})

describe('задания: засчитывается любой честный способ, промах получает подсказку', () => {
  const walk = (id: WorkId, lines: string[]) => {
    const def = defOf(id) as LearnDef<Machine>
    const start = def.start()
    let state = start
    let active = { id, step: 0, ran: [], before: start, start, hints: 0, saw: null, slip: null } as Parameters<typeof advance<Machine>>[1]
    for (const line of lines) {
      const played = play(useGit.config, state, [line])
      state = played.state
      active = advance(def, { ...active, ran: [...active.ran, ...played.ran] }, state).active
    }
    return { step: def.steps[active.step]?.id, slip: active.slip, state }
  }
  it('старые команды checkout годятся наравне с switch', () => {
    expect(walk('git-branch', ['git branch', 'git checkout -b sale', 'echo привет > banner.html', 'git add .', 'git commit -m "Баннер акции"', 'git checkout main', 'ls -la']).step).toBe('urgent')
  })
  it('commit без add: подсказка про индекс', () => {
    const lines = ['git init', 'git status', 'git add .', 'git commit -m "Раз"', "sed -i 's/340/360/' prices.yml", 'git diff']
    expect(walk('git-first', [...lines, 'git commit -m "Два"'])).toMatchObject({ step: 'second', slip: expect.stringContaining('git add prices.yml') })
  })
  it('pull без ключа: подсказка, как соединять', () => {
    expect(walk('git-team', ['git status', 'git push', 'git fetch', 'git show origin/main', 'git pull']).slip).toContain('--no-rebase')
  })
  it('push --force поверх коллеги не засчитывается', () => {
    expect(walk('git-team', ['git status', 'git push', 'git push --force'])).toMatchObject({ step: 'fetch', slip: expect.stringContaining('--force') })
  })
  it('rebase, набранный на main, ничего не переносит, и об этом сказано', () => {
    expect(walk('git-tidy', ['git log --oneline --graph --all', 'git switch main', 'git pull', 'git rebase main'])).toMatchObject({ step: 'rebase', slip: expect.stringContaining('git switch pickup') })
  })
  it('отменённое слияние возвращает к началу, и это не тупик', () => {
    const aborted = walk('git-clash', ['git log --oneline --graph --all', 'git merge sale', 'git merge --abort'])
    expect(aborted).toMatchObject({ step: 'markers', slip: expect.stringContaining('git merge sale') })
    expect(walk('git-clash', ['git log --oneline --graph --all', 'git merge sale', 'git merge --abort', 'git merge sale', 'cat prices.yml']).step).toBe('solve')
  })
})

describe('приглашение', () => {
  const after = (...lines: string[]) => gitPrompt(play(useGit.config, freeShop(), lines).state)
  it('показывает ветку, а без ветки начало номера', () => {
    expect(after()).toBe('dev@laptop:~/shop (main)$')
    expect(after('git switch sale')).toBe('dev@laptop:~/shop (sale)$')
    expect(after('git switch --detach HEAD~1')).toMatch(/^dev@laptop:~\/shop \(\([0-9a-f]{7}\.\.\.\)\)\$$/)
  })
  it('вне проекта ветки нет', () => {
    expect(after('cd ..')).toBe('dev@laptop:~$')
  })
})

it('свободный стенд: две ветки и сервер, на котором есть чужая новость', () => {
  const m = freeShop()
  expect(Object.keys(repoOf(m)!.branches).sort()).toEqual(['main', 'sale'])
  expect(play(useGit.config, m, ['git pull --no-rebase', 'git push', 'git status']).ran.at(-1)!.out).toContain('up to date')
})
