import { describe, expect, it } from 'vitest'
import { completeLine, MANUALS, runLine, textOf, type Machine } from '@/core/shell'
import { plain } from '@/shared/bench/ansi'
import { explainLine } from '@/shared/bench/explain'
import { emptyCluster, kubeLaptop, MANIFESTS, saveKube, setNode, shopCluster, tickMachine } from '.'
import { age } from './kubectl/call'

const API = 'registry.shop.example/api'

/** Набрать строки подряд, вернуть ноутбук и последний ответ. */
function type(m: Machine, ...lines: string[]) {
  let [state, out, code, edit] = [m, '', 0, undefined as ReturnType<typeof runLine>['edit']]
  for (const line of lines) {
    const result = runLine(state, line)
    state = result.state
    out = plain(result.out)
    code = result.code
    edit = result.edit
  }
  return { m: state, out, code, edit }
}
const file = (name: string, from: string | RegExp, to: string) => ({ [name]: MANIFESTS[name]!.replace(from, to) })

const shop = kubeLaptop({ cluster: shopCluster() })
const empty = kubeLaptop({ cluster: emptyCluster() })
const pods = (m: Machine, start = 'api-') => m.kube!.pods.filter((pod) => pod.name.startsWith(start) && pod.deletedAt === null)
const [first] = pods(shop)

describe('таблицы', () => {
  it('узлы: управляющий назван, колонки через три пробела', () => {
    expect(type(shop, 'kubectl get nodes').out).toBe('NAME     STATUS   ROLES           AGE   VERSION\nshop-1   Ready    control-plane   12d   v1.38.0\nshop-2   Ready    <none>          12d   v1.38.0\nshop-3   Ready    <none>          12d   v1.38.0\n')
  })

  it('поды: имя с хешем, по алфавиту, с -o wide видны адрес и узел', () => {
    const lines = type(shop, 'kubectl get pods').out.trim().split('\n')
    expect(lines[0]).toMatch(/^NAME +READY {3}STATUS {4}RESTARTS {3}AGE$/)
    expect(lines).toHaveLength(6)
    for (const line of lines.slice(1)) expect(line).toMatch(/^(api|web)-[4-9bcdf]{7,10}-[bcdfghjklmnpqrstvwxz2456789]{5} +1\/1 {5}Running {3}0 {10}3d$/)
    expect([...lines.slice(1)].sort()).toEqual(lines.slice(1))
    expect(type(shop, 'kubectl get pods -o wide').out).toMatch(/AGE {3}IP +NODE {5}NOMINATED NODE {3}READINESS GATES\n.*10\.244\.\d\.\d+ +shop-\d {3}<none> {11}<none>\n/)
  })

  it('Service, вход, список адресов и то, чего нет в get all', () => {
    expect(type(shop, 'kubectl get svc').out).toMatch(/^NAME +TYPE +CLUSTER-IP +EXTERNAL-IP {3}PORT\(S\) {3}AGE\napi +ClusterIP {3}10\.\d+\.\d+\.\d+ +<none> +80\/TCP +3d\nkubernetes +ClusterIP {3}10\.96\.0\.1 /)
    expect(type(shop, 'kubectl get endpointslices').out).toMatch(/\napi-\w{5} +IPv4 +8080 +(10\.244\.\d\.\d+,?){3} +3d\n/)
    expect(type(shop, 'kubectl get ingress').out).toBe('NAME   CLASS     HOSTS          ADDRESS        PORTS   AGE\nshop   traefik   shop.example   203.0.113.80   80      3d\n')
    const all = type(shop, 'kubectl get all').out
    expect(all).toMatch(/pod\/api-[\s\S]*service\/api[\s\S]*deployment\.apps\/api[\s\S]*replicaset\.apps\/api-/)
    expect(all).not.toMatch(/configmap|ingress/)
  })

  it('пусто, нет такого имени, нет такого вида, другой раздел', () => {
    expect(type(empty, 'kubectl get pods').out).toBe('No resources found in default namespace.\n')
    expect(type(shop, 'kubectl get pod api')).toMatchObject({ out: 'Error from server (NotFound): pods "api" not found\n', code: 1 })
    expect(type(shop, 'kubectl get deploy apl').out).toBe('Error from server (NotFound): deployments.apps "apl" not found\n')
    expect(type(shop, 'kubectl get pood').out).toBe('error: the server doesn\'t have a resource type "pood"\n')
    expect(type(shop, 'kubectl get pods -n shop').out).toMatch(/^тренажёр:/)
    expect(type(shop, 'kubectl gte pods').out).toBe('error: unknown command "gte" for "kubectl"\n\nDid you mean this?\n\tget\n')
  })

  it('возраст пишется, как в kubectl', () => {
    const s = 1000
    expect([45, 119, 125, 300, 179 * 60, 3 * 3600 + 300, 47 * 3600, 51 * 3600, 48 * 3600, 400 * 86_400, 765 * 86_400].map((value) => age(value * s))).toEqual(['45s', '119s', '2m5s', '5m', '179m', '3h5m', '47h', '2d3h', '2d', '400d', '2y35d'])
  })

  it('YAML, JSON и одно поле', () => {
    expect(type(shop, 'kubectl get deploy api -o yaml').out).toMatch(/^apiVersion: apps\/v1\nkind: Deployment\nmetadata:[\s\S]*\n {6}- envFrom:\n[\s\S]*image: registry\.shop\.example\/api:1\.4\.2\n/)
    expect(type(shop, "kubectl get secret api-secrets -o jsonpath='{.data.DB_PASSWORD}'").out.trim()).toBe(btoa('change-me'))
    expect(type(shop, "kubectl get secret api-secrets -o jsonpath='{.data.DB_PASSWORD}' | base64 -d").out).toBe('change-me')
    // Перевод строки от echo тоже попадает в запись: частая причина «пароль верный, а не подходит».
    expect(type(shop, 'echo change-me | base64').out).toBe(`${btoa('change-me\n')}\n`)
    expect(JSON.parse(type(shop, 'kubectl get svc api -o json').out)).toMatchObject({ kind: 'Service', spec: { selector: { app: 'api' }, ports: [{ port: 80, targetPort: 8080 }] } })
    expect(type(shop, 'kubectl get pods -o name -l app=web').out).toMatch(/^(pod\/web-\S+\n){2}$/)
  })
})

describe('apply', () => {
  it('создано, без перемен, изменено; папка целиком', () => {
    const { m, out } = type(empty, 'kubectl apply -f .')
    expect(out).toBe('deployment.apps/api created\nconfigmap/api-config unchanged\nsecret/api-secrets unchanged\nhorizontalpodautoscaler.autoscaling/api created\ningress.networking.k8s.io/shop created\nservice/api created\ndeployment.apps/web created\nservice/web created\n')
    expect(type(m, "sed -i 's/replicas: 3/replicas: 5/' api.yaml", 'kubectl apply -f api.yaml').out).toBe('deployment.apps/api configured\n')
    expect(type(empty, 'kubectl apply -f nope.yaml')).toMatchObject({ out: 'error: the path "nope.yaml" does not exist\n', code: 1 })
    expect(type(empty, 'cat api.yaml | kubectl apply -f -').out).toBe('deployment.apps/api created\n')
  })

  it.each([
    ['отступ', 'api.yaml', '  replicas: 3', '   replicas: 3\n  paused: false', 'error: error parsing api.yaml: error converting YAML to JSON: yaml: line 7: did not find expected key'],
    ['двоеточие в значении', 'api.yaml', 'image: ', 'image: api: ', 'error: error parsing api.yaml: error converting YAML to JSON: yaml: line 22: mapping values are not allowed in this context'],
    ['табуляция', 'service.yaml', '  selector:', '\tselector:', 'error: error parsing service.yaml: error converting YAML to JSON: yaml: line 6: found character that cannot start any token'],
    ['опечатка в поле', 'api.yaml', 'replicas:', 'replica:', 'Error from server (BadRequest): error when creating "api.yaml": Deployment in version "v1" cannot be handled as a Deployment: strict decoding error: unknown field "spec.replica"'],
    ['слово вместо числа', 'api.yaml', 'replicas: 3', 'replicas: три', 'Error from server (BadRequest): error when creating "api.yaml": Deployment in version "v1" cannot be handled as a Deployment: json: cannot unmarshal string into Go struct field DeploymentSpec.spec.replicas of type int32'],
    ['число без кавычек', 'config.yaml', '"5432"', '5432', 'Error from server (BadRequest): error when patching "config.yaml": ConfigMap in version "v1" cannot be handled as a ConfigMap: json: cannot unmarshal number into Go struct field ConfigMap.data of type string'],
    ['метки разошлись', 'api.yaml', '      app: api\n  strategy', '      app: apl\n  strategy', 'The Deployment "api" is invalid: spec.template.metadata.labels: Invalid value: map[string]string{"app":"api"}: `selector` does not match template `labels`'],
    ['неверный вид', 'api.yaml', 'apiVersion: apps/v1', 'apiVersion: v1', 'error: resource mapping not found for name: "api" namespace: "" from "api.yaml": no matches for kind "Deployment" in version "v1"\nensure CRDs are installed first'],
    ['бронь больше предела', 'api.yaml', 'memory: 128Mi', 'memory: 512Mi', 'The Deployment "api" is invalid: spec.template.spec.containers[0].resources.requests: Invalid value: "512Mi": must be less than or equal to memory limit of 256Mi'],
    ['пароль не в base64', 'config.yaml', 'stringData', 'data', 'Error from server (BadRequest): error when patching "config.yaml": Secret in version "v1" cannot be handled as a Secret: illegal base64 data at input byte 6'],
  ])('ошибка в манифесте: %s', (_, name, from, to, message) => {
    const { out, code } = type(kubeLaptop({ cluster: emptyCluster(), files: file(name, from, to) }), `kubectl apply -f ${name}`)
    expect(out).toContain(`${message}\n`)
    expect(code).toBe(1)
  })

  it('настоящее поле, которого тренажёр не умеет, принято, и об этом сказано', () => {
    const { out, code } = type(kubeLaptop({ cluster: emptyCluster(), files: file('api.yaml', '      containers:', '      nodeSelector:\n        disk: ssd\n      containers:') }), 'kubectl apply -f api.yaml')
    expect(out).toBe('deployment.apps/api created\nтренажёр: spec.template.spec.nodeSelector: поле настоящее, но в учебном кластере ни на что не влияет\n')
    expect(code).toBe(0)
  })

  it('selector у живого Deployment не меняется, а дописанное командой переживает apply', () => {
    const other = kubeLaptop({ cluster: shopCluster(), files: { 'api.yaml': MANIFESTS['api.yaml']!.replaceAll('app: api', 'app: apl') } })
    expect(type(other, 'kubectl apply -f api.yaml').out).toContain('field is immutable')
    const { m } = type(shop, 'kubectl set env deployment/api PAYMENT_URL=https://pay.example', 'kubectl apply -f api.yaml')
    expect(m.kube!.deployments[0]!.template.container.env).toEqual([{ name: 'PAYMENT_URL', value: 'https://pay.example' }])
  })
})

describe('выкатка командами', () => {
  it('rollout status рассказывает по шагам и проматывает время', () => {
    const { m, out } = type(shop, `kubectl set image deployment/api api=${API}:1.5.1`, 'kubectl rollout status deployment/api')
    expect(out).toBe('Waiting for deployment "api" rollout to finish: 1 out of 3 new replicas have been updated...\nWaiting for deployment "api" rollout to finish: 2 out of 3 new replicas have been updated...\nWaiting for deployment "api" rollout to finish: 1 old replicas are pending termination...\ndeployment "api" successfully rolled out\n')
    expect(m.now).toBeGreaterThan(shop.now + 12_000)
    expect(m.kube!.now).toBe(m.now)
    expect(type(m, 'kubectl rollout history deployment/api').out).toBe('deployment.apps/api \nREVISION  CHANGE-CAUSE\n1         <none>\n2         <none>\n\n')
    expect(type(m, `kubectl set image deployment/api api=${API}:1.5.1`)).toMatchObject({ out: '', code: 0 })
    expect(type(m, `kubectl set image deployment/api app=${API}:1.5.1`).out).toBe('error: unable to find container named "app"\n')
  })

  it('битый тег: UP-TO-DATE 1, причина в событиях, через десять минут ошибка, откат лечит', () => {
    const { m } = type(shop, `kubectl set image deployment/api api=${API}:1.5.9`, 'sleep 20')
    expect(type(m, 'kubectl get pods').out).toMatch(/0\/1 {5}(ErrImagePull|ImagePullBackOff) /)
    expect(type(m, 'kubectl get deploy api').out).toMatch(/\napi {4}3\/3 {5}1 {12}3 {11}3d\n/)
    expect(type(m, 'kubectl events').out).toMatch(/Warning {3}Failed +Pod\/api-\S+ +Failed to pull image .*1\.5\.9: not found\n/)
    const stuck = type(m, 'kubectl rollout status deployment/api')
    expect(stuck.out).toMatch(/new replicas have been updated\.\.\.\nerror: deployment "api" exceeded its progress deadline\nтренажёр: ожидание промотано, в кластере прошло 9 мин/)
    expect(stuck.code).toBe(1)
    const back = type(stuck.m, 'kubectl rollout undo deployment/api', 'kubectl rollout status deployment/api', 'kubectl rollout history deployment/api')
    expect(back.out).toContain('\n2         <none>\n3         <none>\n')
    expect(pods(back.m).every((pod) => pod.ready && pod.spec.image.endsWith('1.4.2'))).toBe(true)
    expect(type(empty, 'kubectl apply -f api.yaml', 'kubectl rollout undo deployment/api').out).toBe('error: no rollout history found for deployment "api"\n')
  })

  it('программа падает: STATUS, журнал прошлой попытки и describe говорят об одном', () => {
    const { m } = type(shop, `kubectl set image deployment/api api=${API}:1.5.0`, 'sleep 60')
    const bad = pods(m).find((pod) => !pod.ready)!.name
    expect(type(m, 'kubectl get pods').out).toMatch(/0\/1 {5}CrashLoopBackOff {3}\d \(\d+s ago\)/)
    expect(type(m, `kubectl logs ${bad} --previous`).out).toMatch(/^Traceback \(most recent call last\):\n[\s\S]*KeyError: 'PAYMENT_URL'\n$/)
    const about = type(m, `kubectl describe pod ${bad}`).out
    expect(about).toMatch(/ {4}State: {10}Waiting\n {6}Reason: {7}CrashLoopBackOff\n {4}Last State: {5}Terminated\n {6}Reason: {7}Error\n {6}Exit Code: {4}1\n/)
    expect(about).toMatch(/ {2}Warning {2}BackOff {4}\d+s \(x\d over \d+s\) +kubelet +Back-off restarting failed container api in pod /)
    expect(type(m, `kubectl logs ${first!.name} --previous`).out).toBe(`Error from server (BadRequest): previous terminated container "api" in pod "${first!.name}" not found\n`)
  })

  it('ConfigMap читается только при старте: до restart переменной внутри нет', () => {
    const other = kubeLaptop({ cluster: shopCluster(), files: file('config.yaml', '\ndata:\n', '\ndata:\n  COLOR: red\n') })
    const { m } = type(other, 'kubectl apply -f config.yaml')
    expect(type(m, `kubectl exec ${first!.name} -- printenv COLOR`)).toMatchObject({ out: 'command terminated with exit code 1\n', code: 1 })
    const after = type(m, 'kubectl rollout restart deployment/api', 'kubectl rollout status deployment/api', 'kubectl exec deploy/api -- printenv COLOR')
    expect(after.out).toBe('red\n')
  })
})

describe('внутри и снаружи пода', () => {
  it('curl до соседа по имени, мимо порта и по неизвестному имени', () => {
    const exec = (rest: string) => type(shop, `kubectl exec ${first!.name} -- ${rest}`)
    expect(exec('curl -s http://api/api/version').out).toBe('{"version":"1.4.2"}\n')
    expect(exec('curl -s -o /dev/null -w "%{http_code}" http://web.default.svc.cluster.local/').out.trim()).toBe('200')
    expect(exec('curl http://apl/').out).toBe('curl: (6) Could not resolve host: apl\ncommand terminated with exit code 6\n')
    expect(exec('env').out).toMatch(/\nDB_HOST=10\.0\.0\.21\n/)
    expect(exec('sh').out).toMatch(/^тренажёр:/)
    expect(type(shop, `kubectl exec ${first!.name} env`).out).toContain('is not supported anymore')
    const lost = type(shop, "sed -i 's/app: api/app: apl/' service.yaml", 'kubectl apply -f service.yaml')
    expect(type(lost.m, 'kubectl get endpointslices').out).toMatch(/\napi-\w+ +IPv4 +<unset> +<unset> /)
    expect(type(lost.m, 'kubectl describe svc api').out).toMatch(/\nSelector: +app=apl\n[\s\S]*\nEndpoints: *\n/)
    expect(type(lost.m, `kubectl exec ${first!.name} -- curl -s -S http://api/`)).toMatchObject({ out: "curl: (7) Failed to connect to api port 80 after 1 ms: Couldn't connect to server\ncommand terminated with exit code 7\n", code: 7 })
  })

  it('журнал, пока контейнер не стартовал, и журнал с нескольких подов', () => {
    const { m } = type(empty, `kubectl create deployment api --image=${API}:9.9`, 'sleep 10')
    const [pod] = pods(m)
    expect(type(m, `kubectl logs ${pod!.name}`).out).toBe(`Error from server (BadRequest): container "api" in pod "${pod!.name}" is waiting to start: trying and failing to pull image\n`)
    expect(type(shop, 'kubectl logs deploy/api --tail=1').out).toMatch(/^Found 3 pods, using pod\/api-\S+\n.*" 200 -\n$/)
    expect(type(shop, 'kubectl logs -l app=api').out.trim().split('\n')).toHaveLength(30)
    expect(type(shop, 'kubectl logs nope').out).toBe('error: error from server (NotFound): pods "nope" not found in namespace "default"\n')
  })
})

describe('узлы', () => {
  it('drain: без ключа отказ, с ключом поды переезжают, узел закрыт до uncordon', () => {
    expect(type(shop, 'kubectl drain shop-2')).toMatchObject({ code: 1, out: expect.stringMatching(/^node\/shop-2 cordoned\nerror: unable to drain node "shop-2" due to error: cannot delete DaemonSet-managed Pods /) })
    const { m, out } = type(shop, 'kubectl drain shop-2 --ignore-daemonsets')
    expect(out).toMatch(/^node\/shop-2 cordoned\nWarning: ignoring DaemonSet-managed Pods: .*\nevicting pod default\/api-[\s\S]*\npod\/api-\S+ evicted\n[\s\S]*node\/shop-2 drained\n$/)
    expect(type(m, 'kubectl get nodes').out).toMatch(/shop-2 {3}Ready,SchedulingDisabled {3}/)
    expect(tickMachine(m, 20_000).kube!.pods.every((pod) => pod.node !== 'shop-2' && pod.ready)).toBe(true)
    expect(type(m, 'kubectl uncordon shop-2', 'kubectl uncordon shop-2').out).toBe('node/shop-2 already uncordoned\n')
  })

  it('пропавший сервер: сначала 1/1 Running, потом Terminating и замена', () => {
    const lost = pods(shop).at(-1)!
    const dark: Machine = { ...shop, kube: setNode(shop.kube!, lost.node!, false) }
    const soon = type(dark, 'sleep 60', 'kubectl get pods')
    expect(soon.out).toMatch(new RegExp(`${lost.name} +1/1 +Running`))
    expect(type(soon.m, 'kubectl get nodes').out).toMatch(new RegExp(`${lost.node} {3}NotReady`))
    expect(type(soon.m, 'kubectl get deploy api').out).toMatch(/\napi {4}2\/3 /)
    expect(type(soon.m, `kubectl logs ${lost.name}`).out).toContain('connect: no route to host')
    const later = type(soon.m, 'kubectl rollout status deployment/api', 'kubectl get pods')
    expect(later.out).toMatch(new RegExp(`${lost.name} +1/1 +Terminating`))
    expect(pods(later.m).filter((pod) => pod.ready)).toHaveLength(3)
  })

  it('без управляющего узла kubectl молчит, но настройки ноутбука показывает', () => {
    const headless: Machine = { ...shop, kube: setNode(shop.kube!, 'shop-1', false) }
    expect(type(headless, 'kubectl get pods')).toMatchObject({ out: 'Unable to connect to the server: dial tcp 10.0.0.11:6443: i/o timeout\n', code: 1 })
    expect(type(headless, 'kubectl config get-contexts').out).toBe('CURRENT   NAME       CLUSTER   AUTHINFO   NAMESPACE\n*         dev@shop   shop      dev\n')
  })

  it('top показывает расход', () => {
    expect(type(shop, 'kubectl top nodes').out).toMatch(/^NAME {5}CPU\(cores\) {3}CPU\(%\) {3}MEMORY\(bytes\) {3}MEMORY\(%\)\nshop-1 {3}\d+m +\d+% +\d+Mi +\d+%\n/)
    expect(type(shop, 'kubectl top pods -l app=api').out).toMatch(/^NAME +CPU\(cores\) {3}MEMORY\(bytes\)\n(api-\S+ +\d+m +1[45]\dMi\n){3}$/)
  })
})

describe('создать, поправить, удалить', () => {
  it('create, expose, scale и заготовка манифеста', () => {
    const made = type(empty, `kubectl create deployment api --image=${API}:1.4.2 --replicas=2`, 'kubectl expose deployment api --port=80 --target-port=8080')
    expect(made.out).toBe('service/api exposed\n')
    expect(made.m.kube!.services[0]).toMatchObject({ selector: { app: 'api' }, port: 80, targetPort: 8080 })
    expect(type(made.m, 'kubectl scale deployment api --replicas=4').out).toBe('deployment.apps/api scaled\n')
    expect(type(made.m, `kubectl create deployment api --image=${API}:1.4.2`).out).toBe('error: failed to create deployment: deployments.apps "api" already exists\n')
    const draft = type(empty, `kubectl create deployment api --image=${API}:1.4.2 --dry-run=client -o yaml > new.yaml`, 'kubectl apply -f new.yaml')
    expect(draft.out).toBe('deployment.apps/api created\n')
    expect(textOf(draft.m, '/home/dev/shop-k8s/new.yaml')).toMatch(/^apiVersion: apps\/v1\nkind: Deployment\n/)
  })

  it('delete: под вернётся, Deployment уносит с собой всё', () => {
    const { m, out } = type(shop, `kubectl delete pod ${first!.name}`)
    expect(out).toBe(`pod "${first!.name}" deleted from default namespace\n`)
    expect(m.kube!.pods.some((pod) => pod.name === first!.name)).toBe(false)
    expect(pods(m)).toHaveLength(3)
    const gone = type(shop, 'kubectl delete deployment api', 'kubectl get pods -l app=api')
    expect(gone.out).toBe('No resources found in default namespace.\n')
    expect(gone.m.kube!.replicaSets.some((set) => set.deployment === 'api')).toBe(false)
  })

  it('edit открывает YAML объекта, после сохранения правка уходит в кластер', () => {
    const { m, edit } = type(shop, 'kubectl edit deployment api')
    expect(edit).toMatchObject({ path: expect.stringMatching(/^\/tmp\/kubectl-edit-\d+\.yaml$/), fresh: false })
    const saved = saveKube(m, edit!.path, edit!.text.replace('replicas: 3', 'replicas: 5'))
    expect(saved.out).toBe('deployment.apps/api edited\n')
    expect(saved.state.kube!.deployments.find((dep) => dep.name === 'api')!.replicas).toBe(5)
    expect(saveKube(m, edit!.path, edit!.text).out).toBe('Edit cancelled, no changes made.\n')
    expect(saveKube(m, edit!.path, edit!.text.replace('image:', 'imge:')).out).toMatch(/unknown field "spec\.template\.spec\.containers\[0\]\.imge"[\s\S]*тренажёр:/)
    // Обычный файл остаётся обычным файлом.
    expect(textOf(saveKube(m, '/home/dev/shop-k8s/a.txt', 'раз').state, '/home/dev/shop-k8s/a.txt')).toBe('раз')
  })
})

describe('справка', () => {
  it('каждое слово ходовых команд объяснено', () => {
    const lines = ['kubectl get pods -o wide', 'kubectl get deploy api -o yaml', 'kubectl describe pod api-1', 'kubectl logs -f deploy/api --tail 20', 'kubectl apply -f api.yaml', 'kubectl delete pod api-1', 'kubectl create deployment api --image=nginx --replicas=3', 'kubectl expose deployment api --port=80 --target-port=8080', 'kubectl scale deployment/api --replicas=5', 'kubectl set image deployment/api api=nginx', 'kubectl set env deployment/api A=1', 'kubectl rollout status deployment/api', 'kubectl rollout undo deployment/api --to-revision=2', 'kubectl exec -it api-1 -- env', 'kubectl port-forward svc/api 8080:80', 'kubectl top pods', 'kubectl drain shop-2 --ignore-daemonsets', 'kubectl config get-contexts', 'kubectl get svc -l app=api --show-labels']
    const dumb = lines.flatMap((line) => explainLine(line, MANUALS).filter((part) => !part.means).map((part) => `${line}: ${part.text}`))
    expect(dumb).toEqual([])
  })

  it('Tab предлагает виды, имена и подкоманды, после -f - файлы', () => {
    expect(completeLine(shop, 'kubectl ro')).toEqual(['rollout'])
    expect(completeLine(shop, 'kubectl get no')).toEqual(['no', 'node', 'nodes'])
    expect(completeLine(shop, 'kubectl logs api-')).toHaveLength(3)
    expect(completeLine(shop, 'kubectl rollout status dep')).toEqual(['deployment/api', 'deployment/web'])
    expect(completeLine(shop, 'kubectl apply -f ap')).toEqual(['api.yaml'])
  })
})
