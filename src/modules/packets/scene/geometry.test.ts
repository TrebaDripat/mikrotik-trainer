import { describe, expect, it } from 'vitest'
import { SCENARIOS } from '../scenarios'
import type { NodeId } from '../scenarios/types'
import { CARD, COPY, litCables, OLD_LINE, pathTimes, route, sceneGeometry, type Box, type Point } from './geometry'

/** Телефон (прокрутка), ноутбук 1366, окно 1100, экран 1440 и широкий монитор. */
const SIZES = [
  [366, 564],
  [955, 548],
  [1045, 558],
  [1013, 656],
  [1500, 720],
] as const

const around = (center: Point, size: { w: number; h: number }): Box => ({ x: center.x - size.w / 2, y: center.y - size.h / 2, ...size })
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h

describe.each(SIZES)('сцена %i x %i', (width, height) => {
  const geo = sceneGeometry(width, height)
  const canvas: Box = { x: 0, y: 0, w: geo.w, h: geo.h }
  const outside = (Object.keys(geo.nodes) as NodeId[]).filter((node) => node !== 'router')

  it('посылка на стоянке не накрывает ни одного устройства и не вылезает за край', () => {
    for (const node of outside) {
      const card = around(geo.docks[node], CARD)
      expect(inside(card, canvas), node).toBe(true)
      for (const other of Object.keys(geo.nodes) as NodeId[]) expect(overlap(card, geo.nodes[other]), `${node} накрывает ${other}`).toBe(false)
    }
  })

  it('на столе роутера помещается и посылка с зачёркнутой строкой, не задевая адреса портов и тетрадь', () => {
    const card = around(geo.docks.router, { w: CARD.w, h: CARD.h + OLD_LINE })
    expect(inside(card, geo.desk)).toBe(true)
    expect(overlap(geo.desk, geo.header)).toBe(false)
    expect(overlap(geo.desk, geo.page)).toBe(false)
    for (const part of [geo.header, geo.desk, geo.page]) expect(inside(part, geo.nodes.router)).toBe(true)
  })

  it('копия у камеры не налезает на посылку у ноутбука', () => {
    const copy = around(geo.docks.camera, COPY)
    expect(overlap(copy, around(geo.docks.laptop, CARD))).toBe(false)
    for (const node of outside) expect(overlap(copy, geo.nodes[node])).toBe(false)
  })

  it('устройства не налезают друг на друга', () => {
    const nodes = Object.values(geo.nodes)
    nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)))
  })
})

describe('путь посылки', () => {
  const geo = sceneGeometry(1013, 656)
  const steps = SCENARIOS.flatMap((scenario) => scenario.steps)

  it('начинается у первого узла и кончается у последнего', () => {
    for (const { id, path } of steps) {
      const points = route(geo, path)
      expect(points[0], id).toEqual(geo.docks[path[0]!])
      expect(points.at(-1), id).toEqual(geo.docks[path.at(-1)!])
      expect(pathTimes(points).at(-1), id).toBe(path.length > 1 ? 1 : 0)
    }
  })

  it('сосед соседу отдаёт посылку мимо стола роутера', () => {
    expect(route(geo, ['laptop', 'camera']).every((point) => point.x < geo.left)).toBe(true)
  })

  it('крик светит кабели всех домашних устройств и не выходит в интернет', () => {
    for (const step of steps.filter((item) => item.shout)) {
      const lit = litCables(step.path, true).map((cable) => cable.id)
      expect(new Set(lit), step.id).toEqual(new Set(['laptop', 'camera']))
    }
  })
})
