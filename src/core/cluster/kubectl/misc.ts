import type { Result } from '@/core/shell/types'
import { kindByName } from '../kinds'
import { grid, refuse, reply, type Call } from './call'

/** Справка о видах объектов и настройки самого kubectl. */

/** Что об этом виде говорит сам сервер. */
const SAYS: Record<string, string> = {
  Pod: 'Pod is a collection of containers that can run on a host. This resource is created by clients and scheduled onto hosts.',
  Deployment: 'Deployment enables declarative updates for Pods and ReplicaSets.',
  ReplicaSet: 'ReplicaSet ensures that a specified number of pod replicas are running at any given time.',
  ConfigMap: 'ConfigMap holds configuration data for pods to consume.',
  Secret: 'Secret holds secret data of a certain type.',
  Namespace: 'Namespace provides a scope for Names. Use of multiple namespaces is optional.',
  Node: 'Node is a worker node in Kubernetes.',
}

export function explain(call: Call): Result {
  const [word = ''] = call.words
  if (!word) return refuse(call, 'error: You must specify the type of resource to explain. Use "kubectl api-resources" for a complete list of supported resources.\n')
  const [name = '', ...path] = word.split('.')
  const info = kindByName(name)
  if (!info) return refuse(call, `error: the server doesn't have a resource type "${name}"\n`)
  const [version = '', group = ''] = info.apiVersion.split('/').reverse()
  const head = `${group ? `GROUP:      ${group}\n` : ''}KIND:       ${info.kind}\nVERSION:    ${version}\n\n`
  const about = SAYS[info.kind] ? `DESCRIPTION:\n    ${SAYS[info.kind]}\n\n` : ''
  return reply(call, { out: `${head}${about}тренажёр: по-русски и коротко: ${info.about}.${path.length > 0 ? ' О полях по одному здесь не рассказать.' : ''} Настоящий explain перечисляет ещё и все поля\n` })
}

export function config(call: Call): Result {
  const [verb = '', name] = call.words
  const context = 'dev@shop'
  if (verb === 'get-contexts') return reply(call, { out: grid([['CURRENT', 'NAME', 'CLUSTER', 'AUTHINFO', 'NAMESPACE'], ['*', context, 'shop', 'dev', '']]).replace(/ +$/gm, '') })
  if (verb === 'current-context') return reply(call, { out: `${context}\n` })
  if (verb === 'use-context') return name === context ? reply(call, { out: `Switched to context "${context}".\n` }) : refuse(call, `error: no context exists with the name: "${name ?? ''}"\n`)
  return refuse(call, 'тренажёр: kubectl config здесь знает get-contexts, current-context и use-context\n')
}

export const version = (call: Call): Result => reply(call, { out: `Client Version: v1.38.0\n${call.opts.has('--client') ? '' : 'Server Version: v1.38.0\n'}` })
export const clusterInfo = (call: Call): Result => reply(call, { out: "Kubernetes control plane is running at https://10.0.0.11:6443\nCoreDNS is running at https://10.0.0.11:6443/api/v1/namespaces/kube-system/services/kube-dns:dns/proxy\n\nTo further debug and diagnose cluster problems, use 'kubectl cluster-info dump'.\n" })
