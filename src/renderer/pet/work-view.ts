// The work menu's filter/sort model and its local-only preference store.
// Pure on purpose: no store, DOM or JSON runtime import, so scripts/tests can
// pin the ordering and persistence rules without a save or a browser.
import type { Good } from './data/goods'

/** Default table order, then the requested descending keys. */
export type WorkSort =
  | 'default'
  | 'yb'
  | 'charm'
  | 'intel'
  | 'strong'
  | 'charmReq'
  | 'intelReq'
  | 'strongReq'

export interface WorkView {
  sort: WorkSort
  /** Work panel: only list the jobs the pet currently qualifies for. */
  workOnly: boolean
}

export interface WorkSortOption {
  id: WorkSort
  label: string
}

/** 元宝 first, then reward attributes, then required attributes. */
export const WORK_SORT_OPTIONS: readonly WorkSortOption[] = [
  { id: 'default', label: '默认' },
  { id: 'yb', label: '元宝最多' },
  { id: 'charm', label: '魅力奖励最多' },
  { id: 'intel', label: '智力奖励最多' },
  { id: 'strong', label: '武力奖励最多' },
  { id: 'charmReq', label: '魅力要求最高' },
  { id: 'intelReq', label: '智力要求最高' },
  { id: 'strongReq', label: '武力要求最高' },
]

const WORK_SORTS = new Set<WorkSort>(WORK_SORT_OPTIONS.map((option) => option.id))

export const DEFAULT_WORK_VIEW: Readonly<WorkView> = { sort: 'default', workOnly: false }

export function defaultWorkView(): WorkView {
  return { sort: DEFAULT_WORK_VIEW.sort, workOnly: DEFAULT_WORK_VIEW.workOnly }
}

/** Checks an untrusted value (saved JSON) before it reaches the UI. */
export const isWorkSort = (value: unknown): value is WorkSort =>
  typeof value === 'string' && WORK_SORTS.has(value as WorkSort)

export const workSortLabel = (sort: WorkSort): string =>
  WORK_SORT_OPTIONS.find((option) => option.id === sort)?.label ?? WORK_SORT_OPTIONS[0]!.label

const valueOf: Record<Exclude<WorkSort, 'default'>, (job: Good) => number> = {
  yb: (job) => job.yb ?? 0,
  charm: (job) => job.charm ?? 0,
  intel: (job) => job.intel ?? 0,
  strong: (job) => job.strong ?? 0,
  charmReq: (job) => job.useArtt?.charm ?? 0,
  intelReq: (job) => job.useArtt?.intel ?? 0,
  strongReq: (job) => job.useArtt?.strong ?? 0,
}

/**
 * What the work panel draws: filter first, then sort a copy of the whole list.
 * Sorting happens before paging, so the order is global. Equal values keep the
 * original table order, and missing fields count as 0.
 */
export function viewWorkGoods(
  goods: readonly Good[],
  view: WorkView,
  qualifies: (job: Good) => boolean,
): Good[] {
  const kept = view.workOnly === true ? goods.filter(qualifies) : [...goods]
  if (!isWorkSort(view.sort) || view.sort === 'default') return kept
  const read = valueOf[view.sort]
  return kept
    .map((job, index) => ({ job, index, value: read(job) }))
    .sort((left, right) => right.value - left.value || left.index - right.index)
    .map((entry) => entry.job)
}

export const WORK_VIEW_STORAGE_KEY = 'qqpet:work-menu-view'

export interface WorkViewStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Preference storage is optional: blocked or unavailable localStorage must not break the menu. */
function browserStorage(): WorkViewStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Reads the saved view; corrupt or partial data falls back field by field. */
export function parseWorkView(raw: string | null): WorkView {
  if (!raw) return defaultWorkView()
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return defaultWorkView()
    const record = value as Record<string, unknown>
    return {
      sort: isWorkSort(record.sort) ? record.sort : 'default',
      workOnly: typeof record.workOnly === 'boolean' ? record.workOnly : false,
    }
  } catch {
    return defaultWorkView()
  }
}

/** Saves only the two known fields, normalizing invalid runtime values. */
export function serializeWorkView(view: WorkView): string {
  return JSON.stringify({
    sort: isWorkSort(view.sort) ? view.sort : 'default',
    workOnly: view.workOnly === true,
  })
}

export function loadWorkView(storage: Pick<WorkViewStorage, 'getItem'> | null = browserStorage()): WorkView {
  if (storage === null) return defaultWorkView()
  try {
    return parseWorkView(storage.getItem(WORK_VIEW_STORAGE_KEY))
  } catch {
    return defaultWorkView()
  }
}

export function saveWorkView(
  view: WorkView,
  storage: Pick<WorkViewStorage, 'setItem'> | null = browserStorage(),
): void {
  if (storage === null) return
  try {
    storage.setItem(WORK_VIEW_STORAGE_KEY, serializeWorkView(view))
  } catch {
    // Local presentation preference: a blocked/full storage must not block the menu.
  }
}
