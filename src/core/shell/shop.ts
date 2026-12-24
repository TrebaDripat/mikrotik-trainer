/**
 * Учебный магазин: одни и те же части, имена и числа во всём направлении DevOps - на сервере, в контейнерах,
 * в конвейере, в кластере и на дежурстве. Адреса внешнего мира взяты из диапазонов для документации.
 */
export const SHOP = {
  domain: 'shop.example',
  /** Адрес, на который смотрит домен. */
  publicIp: '203.0.113.80',
  server: { name: 'shop-1', ip: '10.0.0.11', user: 'deploy' },
  registry: 'registry.shop.example',
  versions: { old: '1.4.1', now: '1.4.2', next: '1.5.0' },
  ports: { http: 80, https: 443, api: 8080, db: 5432, cache: 6379 },
  /** Части магазина: как называются и чем заняты. */
  parts: {
    web: 'витрина: nginx отдаёт страницы и картинки',
    api: 'программа магазина: каталог, корзина, заказы',
    worker: 'отправляет письма о заказах',
    db: 'база: товары и заказы',
    cache: 'быстрая память: то, что спрашивают чаще всего',
  },
  database: { name: 'shop', user: 'shop', password: 'kruzhka-2027' },
  products: [
    { id: 1, name: 'Кружка «Сервер»', price: 340 },
    { id: 2, name: 'Кружка «Пакет дошёл»', price: 290 },
    { id: 3, name: 'Кружка «Работает, не трогай»', price: 410 },
  ],
  /** Сколько заказов в базе с самого начала. */
  orders: 2048,
} as const

/** Программа магазина целиком: её показывает cat /opt/shop/app.py. */
export const APP_PY = (version: string) => `import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from shop.db import connect
from shop.routes import handle

VERSION = "${version}"

DATABASE_URL = os.environ["DATABASE_URL"]
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8080"))


class Api(BaseHTTPRequestHandler):
    def do_GET(self):
        handle(self, connect(DATABASE_URL))

    do_POST = do_GET


if __name__ == "__main__":
    print(f"shop-api {VERSION} слушает {HOST}:{PORT}", flush=True)
    HTTPServer((HOST, PORT), Api).serve_forever()
`

export interface ApiWorld {
  version: string
  /** База отвечает; если нет - последняя строка ошибки, как её пишет драйвер. */
  dbError: string | null
  /** Место кончилось: читать база ещё может, писать нет. */
  diskFull: boolean
  orders: number
}
export interface Answer {
  status: number
  body: string
  type: 'application/json' | 'text/html'
  /** Что программа записала в свой журнал. */
  log: string[]
  /** Заказ сохранён. */
  saved?: true
}

const json = (status: number, value: unknown, log: string[] = [], saved?: true): Answer => ({ status, body: JSON.stringify(value), type: 'application/json', log, saved })

/** Как отвечает api: одинаково на сервере, в контейнере и в кластере. */
export function answerApi(world: ApiWorld, method: string, path: string): Answer {
  const route = path.split('?')[0]!.replace(/\/$/, '')
  if (route === '/api/health' || route === '/health') return world.dbError ? json(503, { status: 'error', db: 'down', version: world.version }) : json(200, { status: 'ok', db: 'up', version: world.version })
  if (route === '/api/version') return json(200, { version: world.version })
  if (route !== '/api/products' && route !== '/api/orders') return json(404, { error: 'not found' })
  if (world.dbError) return json(500, { error: 'internal server error' }, [`ERROR ${method} ${route} 500`, world.dbError])
  if (route === '/api/products') return json(200, SHOP.products)
  if (method !== 'POST') return json(200, { count: world.orders })
  if (world.diskFull) return json(500, { error: 'internal server error' }, [`ERROR ${method} ${route} 500`, 'psycopg.errors.DiskFull: could not extend file "base/16384/16412": No space left on device', 'HINT:  Check free disk space.'])
  return json(201, { id: world.orders + 1, status: 'created' }, [], true)
}
