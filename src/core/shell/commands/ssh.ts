import type { Manual } from '@/shared/bench/types'
import { randomFrom } from '@/shared/random'
import { isResult, notHere, parseArgs } from '../args'
import { absolute, exists, FS_TEXT, homeOf, isError, makeDir, parentOf, patchNode, readFile, textOf, writeFile } from '../fs'
import type { Command, Ctx, Result } from '../types'
import { commands as cluster } from './kubectl'

export const topic = 'Вход по ключу'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
/** Отпечаток учебного ключа: у одного и того же ключа он всегда одинаковый, как и у настоящего. */
function fingerprint(key: string): string {
  let seed = 0
  for (const letter of key) seed = Math.imul(seed ^ letter.charCodeAt(0), 16_777_619)
  const random = randomFrom(seed)
  return `SHA256:${Array.from({ length: 43 }, () => LETTERS[Math.floor(random() * 64)]).join('')}`
}

const KINDS: Record<string, { bits: number; label: string; head: string }> = {
  ed25519: { bits: 256, label: 'ED25519', head: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' },
  rsa: { bits: 3072, label: 'RSA', head: 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQAB' },
}

/** Отпечатки всех ключей файла, по строке на ключ. */
function prints({ m, user }: Ctx, path: string, shown: string): Result {
  const file = readFile(m, path, user)
  if (isError(file)) return { err: `ssh-keygen: ${shown}: ${FS_TEXT[file]}\n`, code: 255 }
  // У закрытого ключа отпечаток тот же, что у его открытой половины.
  const near = file.text.startsWith('-----BEGIN') ? readFile(m, `${path}.pub`, user) : file
  const keys = (isError(near) ? '' : near.text).split('\n').flatMap((line) => {
    const [type = '', key = '', ...name] = line.trim().split(/\s+/)
    const known = Object.values(KINDS).find((item) => item.head.startsWith(`${type} `))
    return known && key ? [`${known.bits} ${fingerprint(key)} ${name.join(' ') || 'no comment'} (${known.label})\n`] : []
  })
  return keys.length > 0 ? { out: keys.join('') } : { err: `${shown} is not a public key file.\n`, code: 255 }
}

const keygenManual: Manual = {
  about: 'создаёт пару ключей для входа без пароля и показывает их отпечатки',
  flags: { '-t': 'какого вида ключ: ed25519', '-C': 'подпись, чтобы узнать ключ среди других', '-f': 'какой файл', '-N': 'пароль на сам ключ', '-l': 'показать отпечаток', '-b': 'длина ключа' },
  takes: ['-t', '-C', '-f', '-N', '-b'],
}

const keygen: Command = {
  manual: keygenManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, keygenManual)
    if (isResult(opts)) return opts
    const { user, m } = ctx
    const kind = opts.get('-t') ?? 'ed25519'
    const { head } = KINDS[kind] ?? {}
    if (!head) return notHere(`ssh-keygen здесь делает ключи ed25519 и rsa, а не ${kind}`)
    const usual = `${homeOf(m, user)}/.ssh/id_${kind}`
    const typed = opts.get('-f')
    const path = absolute(m, typed ?? usual)
    if (opts.has('-l')) return prints(ctx, path, typed ?? path)

    let out = `Generating public/private ${kind} key pair.\n${typed ? '' : `Enter file in which to save the key (${usual}): \n`}`
    if (exists(m, path)) return { out: `${out}${path} already exists.\nOverwrite (y/n)? n\nтренажёр: ответили «n»: перезаписать значит навсегда потерять старый ключ. Другое имя даёт ключ -f\n`, code: 1 }
    let now = m
    const dir = parentOf(path)
    if (!exists(now, dir) && !typed) {
      const made = makeDir(now, dir, user, 0o700)
      if (isError(made)) return { err: `Could not create directory '${dir}' (${FS_TEXT[made]}).\n`, code: 1 }
      now = made
      out += `Created directory '${dir}'.\n`
    }
    const comment = opts.get('-C') ?? `${user}@${m.host}`
    const open = `${head}Uchebny${kind === 'rsa' ? 'Rsa' : ''}Klyuch${m.nextPid} ${comment}\n`
    const secret = writeFile(now, path, '-----BEGIN OPENSSH PRIVATE KEY-----\nучебный ключ, настоящего здесь нет\n-----END OPENSSH PRIVATE KEY-----\n', user)
    if (isError(secret)) return { out, err: `Saving key "${path}" failed: ${FS_TEXT[secret]}\n`, code: 1 }
    const both = writeFile(patchNode(secret, path, { mode: 0o600 }), `${path}.pub`, open, user)
    if (isError(both)) return { out, err: `Unable to save public key to ${path}.pub: ${FS_TEXT[both]}\n`, code: 1 }
    if (!opts.has('-N')) out += 'Enter passphrase (empty for no passphrase): \nEnter same passphrase again: \n'
    out += `Your identification has been saved in ${path}\nYour public key has been saved in ${path}.pub\nThe key fingerprint is:\n${fingerprint(open.split(' ')[1]!)} ${comment}\n`
    if (!typed || !opts.has('-N')) out += 'тренажёр: на вопросы ответили клавишей Enter. Файл .pub раздают серверам, второй не показывают никому\n'
    return { m: { ...both, nextPid: both.nextPid + 1 }, out }
  },
}

const ssh: Command = {
  manual: { about: 'входит на другой сервер', args: ['куда: пользователь@адрес'] },
  run: (ctx) => {
    const { m, args } = ctx
    // На стенде с кластером серверов несколько, и ходить между ними умеет он сам.
    if (m.kube && cluster.ssh) return cluster.ssh.run(ctx)
    const target = args.find((word) => !word.startsWith('-'))
    const own = target === undefined || target.includes(m.host) || target.includes(m.ip)
    return notHere(own && m.host !== 'laptop' ? `ты уже на сервере ${m.host}, вход позади. Со своего компьютера сюда заходят так: ssh deploy@${m.ip}` : `до ${target ?? 'другого сервера'} отсюда не зайти: в тренажёре один сервер, и терминал уже на нём`)
  },
}

const KNOWN = /^(Include|Port|PermitRootLogin|PasswordAuthentication|KbdInteractiveAuthentication|PubkeyAuthentication|UsePAM|AllowUsers|X11Forwarding|MaxAuthTries|PrintMotd|AcceptEnv|Subsystem|ListenAddress|ClientAliveInterval)$/i
const CONFIG = '/etc/ssh/sshd_config'

const sshd: Command = {
  manual: { about: 'сама служба входа; руками её зовут, чтобы проверить настройки', flags: { '-t': 'проверить файл настроек: молчит, если всё верно', '-T': 'показать, что действует на самом деле' } },
  run: ({ m, args: [flag], user }) => {
    if (user !== 'root') return { err: 'sshd: no hostkeys available -- exiting.\n', code: 1 }
    const lines = textOf(m, CONFIG).split('\n').map((line, index) => ({ words: line.replace(/#.*/, '').trim().split(/\s+/), number: index + 1 })).filter(({ words }) => words[0])
    const bad = lines.find(({ words }) => !KNOWN.test(words[0]!))
    if (bad) return { err: `${CONFIG}: line ${bad.number}: Bad configuration option: ${bad.words[0]}\n${CONFIG}: terminating, 1 bad configuration options\n`, code: 255 }
    if (flag === '-t') return {}
    if (flag !== '-T') return notHere('sshd здесь только проверяет настройки: sudo sshd -t или sudo sshd -T')
    return { out: lines.filter(({ words }) => words[0] !== 'Include').map(({ words }) => `${words.join(' ').toLowerCase().replace('prohibit-password', 'without-password')}\n`).join('') }
  },
}

export const commands: Record<string, Command> = { ssh, sshd, 'ssh-keygen': keygen }
