/** Виды объектов: как их пишут в манифесте, как называет kubectl и что это такое. */
export type KindId = 'pods' | 'deployments' | 'replicasets' | 'services' | 'endpointslices' | 'endpoints' | 'ingresses' | 'configmaps' | 'secrets' | 'hpas' | 'nodes' | 'namespaces' | 'events'

export interface KindInfo {
  id: KindId
  kind: string
  apiVersion: string
  /** Имя в ответах: deployment.apps/api */
  one: string
  /** Имя в ошибках: deployments.apps "api" not found */
  many: string
  /** Как его зовут в командах; первое - полное. */
  names: string[]
  about: string
}

const kind = (id: KindId, name: string, apiVersion: string, names: string[], about: string): KindInfo => {
  const group = apiVersion.includes('/') ? `.${apiVersion.split('/')[0]}` : ''
  return { id, kind: name, apiVersion, one: `${name.toLowerCase()}${group}`, many: `${names[0]}${group}`, names, about }
}

export const KINDS: KindInfo[] = [
  kind('pods', 'Pod', 'v1', ['pods', 'pod', 'po'], 'поды: запущенные копии программ'),
  kind('deployments', 'Deployment', 'apps/v1', ['deployments', 'deployment', 'deploy'], 'Deployment: сколько копий какой версии держать'),
  kind('replicasets', 'ReplicaSet', 'apps/v1', ['replicasets', 'replicaset', 'rs'], 'ReplicaSet: считает копии одной версии'),
  kind('services', 'Service', 'v1', ['services', 'service', 'svc'], 'Service: постоянный адрес перед подами'),
  kind('endpointslices', 'EndpointSlice', 'discovery.k8s.io/v1', ['endpointslices', 'endpointslice'], 'адреса подов, которые нашёл Service'),
  kind('endpoints', 'Endpoints', 'v1', ['endpoints', 'ep'], 'то же самое по-старому'),
  kind('ingresses', 'Ingress', 'networking.k8s.io/v1', ['ingresses', 'ingress', 'ing'], 'Ingress: вход в кластер с улицы'),
  kind('configmaps', 'ConfigMap', 'v1', ['configmaps', 'configmap', 'cm'], 'ConfigMap: настройки отдельно от образа'),
  kind('secrets', 'Secret', 'v1', ['secrets', 'secret'], 'Secret: пароли и ключи'),
  kind('hpas', 'HorizontalPodAutoscaler', 'autoscaling/v2', ['horizontalpodautoscalers', 'horizontalpodautoscaler', 'hpa'], 'HPA: сам меняет число копий по загрузке'),
  kind('nodes', 'Node', 'v1', ['nodes', 'node', 'no'], 'узлы: серверы кластера'),
  kind('namespaces', 'Namespace', 'v1', ['namespaces', 'namespace', 'ns'], 'пространства имён: отдельные полки внутри кластера'),
  kind('events', 'Event', 'v1', ['events', 'event', 'ev'], 'события: что случилось за последний час'),
]

/** po, pods, deployment.apps -> вид; undefined - такого здесь нет. */
export const kindByName = (word: string) => KINDS.find((item) => item.names.includes(word.toLowerCase()) || item.one === word || item.many === word)
export const kindOf = (id: KindId) => KINDS.find((item) => item.id === id)!

/** Настоящие виды, которых в учебном кластере нет: о них говорим честно, а не «такого не бывает». */
export const ABROAD = /^(statefulsets?|sts|daemonsets?|ds|jobs?|cronjobs?|cj|persistentvolumeclaims?|pvc|persistentvolumes?|pv|storageclass(es)?|sc|networkpolic(y|ies)|netpol|serviceaccounts?|sa|roles?|rolebindings?|clusterroles?|clusterrolebindings?|poddisruptionbudgets?|pdb|customresourcedefinitions?|crds?|gateways?|httproutes?|gatewayclass(es)?|certificates?|resourcequotas?|limitranges?|leases?)$/i
