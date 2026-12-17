import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DEFAULT_WORK_VIEW,
  WORK_SORT_OPTIONS,
  WORK_VIEW_STORAGE_KEY,
  defaultWorkView,
  loadWorkView,
  parseWorkView,
  saveWorkView,
  serializeWorkView,
  viewWorkGoods,
  workSortLabel,
} from '../../src/renderer/pet/work-view.ts'

const catalogue = JSON.parse(readFileSync(new URL('../../src/renderer/pet/data/goods.json', import.meta.url), 'utf8'))
const jobs = Object.values(catalogue.work).map((job) => ({ ...job, num: 1 }))
const ids = (list) => list.map((job) => job.id)
const monotonicDesc = (values) => values.every((value, index) => index === 0 || values[index - 1] >= value)

const memoryStorage = (seed = {}) => {
  const entries = new Map(Object.entries(seed))
  return {
    getItem(key) {
      return entries.has(key) ? entries.get(key) : null
    },
    setItem(key, value) {
      entries.set(key, String(value))
    },
    dump() {
      return Object.fromEntries(entries)
    },
  }
}

test('work-only filter keeps the original order and switches back to every job', () => {
  const eligible = new Set(['bz', 'hj', 'ls'])
  const qualifies = (job) => eligible.has(job.id)

  const filtered = viewWorkGoods(jobs, { sort: 'default', workOnly: true }, qualifies)
  assert.deepEqual(ids(filtered), jobs.filter(qualifies).map((job) => job.id))
  assert.ok(filtered.length > 0 && filtered.length < jobs.length, 'the real catalogue covers both sides of the filter')

  const all = viewWorkGoods(jobs, { sort: 'default', workOnly: false }, () => false)
  assert.deepEqual(ids(all), ids(jobs), 'filter off ignores the eligibility predicate')
  assert.notEqual(all, jobs, 'the view never returns the caller-owned array')
})

test('money sort orders the whole job list by 元宝 descending and never mutates the input', () => {
  const before = JSON.stringify(jobs)
  const frozen = Object.freeze(jobs.map((job) => Object.freeze(job)))
  const viewed = viewWorkGoods(frozen, { sort: 'yb', workOnly: false }, () => true)

  assert.equal(viewed.length, jobs.length)
  assert.ok(monotonicDesc(viewed.map((job) => job.yb ?? 0)), '元宝 is monotonic descending')
  assert.equal(viewed[0].id, 'spg', '公务员 is the highest-paying job in the shipped catalogue')
  assert.equal(viewed.at(-1).id, 'bz', '搬砖 is the lowest-paying job in the shipped catalogue')
  assert.equal(JSON.stringify(jobs), before, 'input is untouched')
})

test('every attribute sort (reward and requirement) reads the matching field and is descending', () => {
  const cases = [
    ['charm', (job) => job.charm ?? 0],
    ['intel', (job) => job.intel ?? 0],
    ['strong', (job) => job.strong ?? 0],
    ['charmReq', (job) => job.useArtt?.charm ?? 0],
    ['intelReq', (job) => job.useArtt?.intel ?? 0],
    ['strongReq', (job) => job.useArtt?.strong ?? 0],
  ]
  for (const [sort, value] of cases) {
    const viewed = viewWorkGoods(jobs, { sort, workOnly: false }, () => true)
    assert.deepEqual(viewed.map((job) => job.id).sort(), jobs.map((job) => job.id).sort(), `${sort} keeps every job`)
    assert.ok(monotonicDesc(viewed.map(value)), `${sort} is monotonic descending`)
  }
  assert.equal(viewWorkGoods(jobs, { sort: 'charm', workOnly: false }, () => true)[0].id, 'hj', '花匠 gives 10 charm and stays first on a tie')
  assert.equal(viewWorkGoods(jobs, { sort: 'intel', workOnly: false }, () => true)[0].id, 'yd', '园丁 gives 10 intelligence and stays first on a tie')
  assert.equal(viewWorkGoods(jobs, { sort: 'strong', workOnly: false }, () => true)[0].id, 'ba', '保安 gives 10 strength and stays first on a tie')
  assert.equal(viewWorkGoods(jobs, { sort: 'charmReq', workOnly: false }, () => true)[0].id, 'spg', '公务员 requires the most charm')
  assert.equal(viewWorkGoods(jobs, { sort: 'intelReq', workOnly: false }, () => true)[0].id, 'spg', '公务员 requires the most intelligence')
  assert.equal(viewWorkGoods(jobs, { sort: 'strongReq', workOnly: false }, () => true)[0].id, 'spg', '公务员 requires the most strength')
})

test('sort ties keep the original table order; missing values count as zero', () => {
  const list = [
    { id: 'b', name: 'b', type: 'work', url: '', num: 1, yb: 10, charm: 5 },
    { id: 'a', name: 'a', type: 'work', url: '', num: 1, yb: 10, charm: 5 },
    { id: 'c', name: 'c', type: 'work', url: '', num: 1, yb: 10, charm: 5 },
    { id: 'none', name: 'none', type: 'work', url: '', num: 1 },
    { id: 'top', name: 'top', type: 'work', url: '', num: 1, yb: 20, charm: 9 },
  ]
  assert.deepEqual(ids(viewWorkGoods(list, { sort: 'yb', workOnly: false }, () => true)), ['top', 'b', 'a', 'c', 'none'])
  assert.deepEqual(ids(viewWorkGoods(list, { sort: 'charm', workOnly: false }, () => true)), ['top', 'b', 'a', 'c', 'none'])
  assert.deepEqual(ids(viewWorkGoods(list, { sort: 'strongReq', workOnly: false }, () => true)), ['b', 'a', 'c', 'none', 'top'])
})

test('filtering and sorting compose; sort applies to the filtered list, not per page', () => {
  const qualifies = (job) => (job.needLevel ?? 0) <= 12
  const viewed = viewWorkGoods(jobs, { sort: 'yb', workOnly: true }, qualifies)
  assert.ok(viewed.length > 0 && viewed.length < jobs.length)
  assert.ok(viewed.every(qualifies))
  assert.ok(monotonicDesc(viewed.map((job) => job.yb ?? 0)))
  assert.ok(viewed[0].yb >= viewed[1].yb)
})

test('sort options cover money, every reward attribute and every required attribute', () => {
  assert.deepEqual(WORK_SORT_OPTIONS.map((option) => option.id), [
    'default',
    'yb',
    'charm',
    'intel',
    'strong',
    'charmReq',
    'intelReq',
    'strongReq',
  ])
  assert.equal(WORK_SORT_OPTIONS[0].label, workSortLabel('default'))
  for (const option of WORK_SORT_OPTIONS) {
    assert.equal(typeof option.label, 'string')
    assert.ok(option.label.length > 0)
    assert.equal(workSortLabel(option.id), option.label)
  }
  assert.match(workSortLabel('yb'), /元宝/)
  for (const label of [workSortLabel('charm'), workSortLabel('intel'), workSortLabel('strong')]) {
    assert.match(label, /奖励/)
  }
  for (const label of [workSortLabel('charmReq'), workSortLabel('intelReq'), workSortLabel('strongReq')]) {
    assert.match(label, /要求/)
  }
})

test('default view is unfiltered and in table order', () => {
  assert.deepEqual({ ...DEFAULT_WORK_VIEW }, { sort: 'default', workOnly: false })
  assert.deepEqual({ ...defaultWorkView() }, { ...DEFAULT_WORK_VIEW })
  assert.notEqual(defaultWorkView(), defaultWorkView(), 'callers get a fresh object')
  assert.deepEqual(ids(viewWorkGoods(jobs, defaultWorkView(), () => true)), ids(jobs))
})

test('parsing local preferences keeps valid fields and falls back on corrupt or unknown data', () => {
  assert.deepEqual(parseWorkView(null), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(parseWorkView(''), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(parseWorkView('not json'), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(parseWorkView('null'), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(parseWorkView('[]'), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(parseWorkView('{"sort":"bogus","workOnly":"yes"}'), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(parseWorkView('{"sort":"yb"}'), { sort: 'yb', workOnly: false })
  assert.deepEqual(parseWorkView('{"workOnly":true}'), { sort: 'default', workOnly: true })
  assert.deepEqual(parseWorkView('{"sort":"strongReq","workOnly":true,"ignored":1}'), {
    sort: 'strongReq',
    workOnly: true,
  })
  assert.deepEqual(parseWorkView('{"sort":"yb","workOnly":"true"}'), { sort: 'yb', workOnly: false })
})

test('serializing preferences round-trips and normalizes unknown values', () => {
  const view = { sort: 'charmReq', workOnly: true }
  assert.deepEqual(parseWorkView(serializeWorkView(view)), view)
  assert.deepEqual(parseWorkView(serializeWorkView({ sort: 'nope', workOnly: true })), { sort: 'default', workOnly: true })
  assert.deepEqual(parseWorkView(serializeWorkView({ sort: 'yb', workOnly: 1 })), { sort: 'yb', workOnly: false })
})

test('local storage round-trip uses a stable qqpet key and survives malformed data', () => {
  assert.equal(WORK_VIEW_STORAGE_KEY, 'qqpet:work-menu-view')
  const storage = memoryStorage()
  const view = { sort: 'intelReq', workOnly: true }
  saveWorkView(view, storage)
  assert.deepEqual(storage.dump(), { [WORK_VIEW_STORAGE_KEY]: JSON.stringify(view) })
  assert.deepEqual(loadWorkView(storage), view)

  const corrupt = memoryStorage({ [WORK_VIEW_STORAGE_KEY]: '{broken' })
  assert.deepEqual(loadWorkView(corrupt), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(loadWorkView(memoryStorage()), { ...DEFAULT_WORK_VIEW })
  assert.deepEqual(loadWorkView(null), { ...DEFAULT_WORK_VIEW })
})

test('storage failures never break the menu; preferences simply fall back or skip saving', () => {
  const throwingRead = {
    getItem() {
      throw new Error('storage blocked')
    },
  }
  assert.deepEqual(loadWorkView(throwingRead), { ...DEFAULT_WORK_VIEW })

  let writes = 0
  const throwingWrite = {
    setItem() {
      writes++
      throw new Error('quota')
    },
  }
  assert.doesNotThrow(() => saveWorkView({ sort: 'yb', workOnly: true }, throwingWrite))
  assert.equal(writes, 1)
  assert.doesNotThrow(() => saveWorkView({ sort: 'yb', workOnly: true }, null))
})
