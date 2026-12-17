import { describe, type Good, type GoodType } from '../pet/data/goods'
import { toolbarScaleFor } from '../../shared/layout'
import { inventoryGoods, onGoodsChange, pageOf } from '../pet/goods'
import { doctor, useItem } from '../pet/items'
import { describeStudy, describeWork, qualifies, study, studyGoods, work, workGoods } from '../pet/jobs'
import {
  WORK_SORT_OPTIONS,
  defaultWorkView,
  loadWorkView,
  saveWorkView,
  viewWorkGoods,
  workSortLabel,
  type WorkView,
} from '../pet/work-view'
import { info, onInfoChange, petSize, runtimeProjectionMode, save } from '../pet/store'
import { viewportSize } from './viewport'
import './css/control.css'
import { button, div, img, touch } from './dom'
import { openSheet } from './mobile/sheet'
import { phoneUI } from './mobile/sizing'
import { openCommunity } from './community'
import { openEmail } from './email'
import { openFarm } from './farm'
import { openFishing } from './fishing'
import { openGames } from './games'
import { openIslandRuntime } from './island-runtime'
import { openMstx } from './mstx'
import { openPetInfo } from './petinfo'
import { progress } from './progress'
import { openSetup } from './setup'
import { openShop } from './shop'
import { openSignIn } from './signin'
import { visitFriend } from './visit'
import { setBubbleLift } from './talk'
import { openTask } from './task'
import { openTravel } from './travel'

const ICONS = 'pet/control/icons/'
const BAR_HEIGHT = 180
/** The goods panel, the bar's widest part. */
const BAR_WIDTH = 314
const EDGE = 10
/** Where the penguin's head and feet sit in the pet box; the swf leaves the rest transparent. */
const HEAD = 0.4
const FEET = 0.95
/** A finger needs longer than a mouse to find the next button. */
const HIDE_MS = touch ? 5000 : 1500
const PAGE = 4

type Stat = 'hunger' | 'clean' | 'health' | 'mood'

/** A list of goods to pick from, 4 per page. */
interface Panel {
  icon: string
  /** The whole list before filtering/sorting and paging. */
  goods: () => Good[]
  lines: (g: Good) => string[]
  /** Returns true when the panel should close. */
  use: (g: Good) => boolean
  /** Everyday panels: the inventory type shown, with the bar of the stat it restores and a shop link. */
  type?: GoodType
  stat?: Stat
  /** 打工: filter/sort controls backed by the local work-menu preference. */
  work?: boolean
}

interface Entry {
  name: string
  icon: string
  run: () => void
}

const activeIcon = (n: number): string => `${ICONS}active/${n}.svg`

/** A real button, so Enter/Space activate it for free (the toolbar's divs do not). */
function controlButton(cls: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  b.textContent = label
  b.addEventListener('click', onClick)
  return b
}

const inventoryPanel = (type: GoodType, icon: number, stat: Stat): Panel => ({
  icon: activeIcon(icon),
  goods: () => inventoryGoods(type),
  lines: (g) => [...describe(g), `数量：${g.num}`],
  use: (g) => {
    useItem(g)
    return false
  },
  type,
  stat,
})

const PANELS = {
  food: inventoryPanel('food', 18, 'hunger'),
  clean: inventoryPanel('clean', 20, 'clean'),
  medicine: inventoryPanel('medicine', 22, 'health'),
  toy: inventoryPanel('toy', 28, 'mood'),
}

/**
 * 打工 / 学习: the same one-page inventory list as the everyday panels. They live
 * here so the desktop toolbar and the phone sheet share one definition; the phone
 * menu must not copy workGoods/describeWork to reach them (review 05-review-c §3).
 */
const WORK_PANEL: Panel = {
  icon: activeIcon(26),
  goods: workGoods,
  lines: describeWork,
  use: work,
  work: true,
}
const STUDY_PANEL: Panel = {
  icon: activeIcon(24),
  goods: studyGoods,
  lines: describeStudy,
  use: study,
}

/** Every good of a panel with the active work filter/sort applied. */
function panelGoods(panel: Panel, view: WorkView): Good[] {
  const goods = panel.goods()
  return panel.work ? viewWorkGoods(goods, view, qualifies) : goods
}

/** On a phone the icon bar is gone: the same inventory opens as a bottom sheet. */
const PHONE_GOODS_TITLES: Record<keyof typeof PANELS, string> = {
  food: '喂养',
  clean: '清洁',
  medicine: '吃药',
  toy: '玩耍',
}

interface PhoneGoods {
  /** Set for the everyday inventory panels, whose sheet repaints on that inventory change. */
  type?: keyof typeof PANELS
  draw: () => void
  close: () => void
}

/** The open phone goods sheet, so an inventory change repaints it in place. */
let phoneGoods: PhoneGoods | null = null

/**
 * The everyday goods panel as a phone sheet: one 64 dp row per good (40 dp icon,
 * 15 px name, 13 px description), 44 dp paging, 去购物 kept at the bottom.
 * A tap uses the good at once instead of the toolbar's tap-to-preview dance.
 * Also serves 打工/学习, which are ordinary panels on the desktop toolbar.
 */
function openPhonePanel(panel: Panel, title: string, type?: keyof typeof PANELS): void {
  phoneGoods?.close()
  let page = 1
  let view: WorkView = panel.work ? loadWorkView() : defaultWorkView()
  let sheet: ReturnType<typeof openSheet> | null = null
  let self: PhoneGoods | null = null
  const content = div('qp-goods')

  function setView(next: WorkView): void {
    view = next
    saveWorkView(view)
    page = 1
    draw()
  }

  function openSortPicker(): void {
    const list = div('qp-goods-sort-list')
    let picker: ReturnType<typeof openSheet> | null = null
    const choose = (sort: WorkView['sort']): void => {
      picker?.close()
      setView({ ...view, sort })
    }
    for (const option of WORK_SORT_OPTIONS) {
      const row = controlButton('qp-row qp-goods-sort-option', option.label, () => choose(option.id))
      row.setAttribute('aria-pressed', String(option.id === view.sort))
      if (option.id === view.sort) {
        const check = document.createElement('span')
        check.className = 'qp-goods-sort-check'
        check.textContent = '✓'
        row.append(check)
      }
      list.append(row)
    }
    picker = openSheet({ title: '打工排序', body: list })
  }

  function phoneWorkTools(): HTMLElement {
    const row = div('qp-goods-tools')
    const filter = controlButton('qp-goods-chip qp-goods-filter', '只看能打工的', () => {
      setView({ ...view, workOnly: !view.workOnly })
    })
    filter.title = '只显示当前满足等级、属性和学历要求的工作'
    filter.setAttribute('aria-pressed', String(view.workOnly))
    const sort = controlButton('qp-goods-chip qp-goods-sort', `排序：${workSortLabel(view.sort)}`, openSortPicker)
    sort.title = '按赚的钱或某项属性排序'
    sort.setAttribute('aria-haspopup', 'dialog')
    row.append(filter, sort)
    return row
  }

  function draw(): void {
    const all = panelGoods(panel, view)
    const totalPage = Math.ceil(all.length / PAGE)
    page = Math.min(Math.max(page, 1), Math.max(totalPage, 1))
    const goods = pageOf(all, page, PAGE).list
    const rows = goods.map((g) => {
      const row = div('qp-row qp-goods-row')
      row.setAttribute('role', 'button')
      row.tabIndex = 0
      row.append(
        img('qp-goods-icon', g.url),
        div('qp-goods-main', div('qp-goods-name', g.name), ...panel.lines(g).map((line) => div('qp-goods-line', line))),
      )
      const use = (): void => {
        if (!self) return
        if (panel.use(g)) return void sheet?.close()
        draw()
      }
      row.addEventListener('click', use)
      row.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        use()
      })
      return row
    })
    const prev = button('qp-btn qp-btn-ghost qp-goods-page', () => {
      if (page > 1) {
        page -= 1
        draw()
      }
    }, '上一页')
    const next = button('qp-btn qp-btn-ghost qp-goods-page', () => {
      if (page < totalPage) {
        page += 1
        draw()
      }
    }, '下一页')
    if (page <= 1) prev.setAttribute('aria-disabled', 'true')
    if (page >= totalPage) next.setAttribute('aria-disabled', 'true')
    const pager = div(
      'qp-goods-pager',
      prev,
      div('qp-goods-pageinfo', totalPage ? `第 ${page} / ${totalPage} 页` : '暂无物品'),
      next,
    )
    const stat = panel.stat
      ? (() => {
          const max = save.petComputedlInfo[`${panel.stat}Max`]
          return div(
            'qp-goods-stat',
            div('qp-goods-stat-label', '当前'),
            progress(info[panel.stat], max),
            div('qp-goods-stat-value', `${Math.round(info[panel.stat])} / ${max}`),
          )
        })()
      : null
    const toolRow = panel.work ? phoneWorkTools() : null
    const empty = panel.work && view.workOnly ? '没有能打工的工作~~' : '空空如也~~'
    content.replaceChildren(
      ...(stat ? [stat] : []),
      ...(toolRow ? [toolRow] : []),
      ...(rows.length ? rows : [div('qp-goods-none', empty)]),
      pager,
    )
  }
  const footer = panel.stat
    ? div(
        'qp-footer',
        button('qp-btn', () => {
          sheet?.close()
          openShop()
        }, '去购物'),
      )
    : undefined
  const handle = openSheet({
    title,
    body: content,
    footer,
    onClose: () => {
      if (phoneGoods === self) phoneGoods = null
    },
  })
  sheet = handle
  self = { type, draw, close: () => handle.close() }
  phoneGoods = self
  draw()
}

function openPhoneGoods(type: keyof typeof PANELS): void {
  openPhonePanel(PANELS[type], PHONE_GOODS_TITLES[type], type)
}

/**
 * 打工 and 学习: the icon toolbar's panels, exported so the phone menu can open the
 * very same panel data as a bottom sheet instead of duplicating the job/lesson logic.
 */
export function openWorkPanel(): void {
  if (phoneUI()) return openPhonePanel(WORK_PANEL, '打工')
  showControl()
  openPanel(WORK_PANEL)
}

export function openStudyPanel(): void {
  if (phoneUI()) return openPhonePanel(STUDY_PANEL, '学习')
  showControl()
  openPanel(STUDY_PANEL)
}

/** A menu group opens its children on hover, or runs `run` on click. */
const MENU: { name: string; icon: string; children?: Entry[]; run?: () => void }[] = [
  {
    name: '日常',
    icon: 'richang.png',
    children: [
      { name: '食物', icon: 'weishi.png', run: () => openPanel(PANELS.food) },
      { name: '清洁', icon: 'qingjie.png', run: () => openPanel(PANELS.clean) },
      { name: '吃药', icon: 'zhibing.png', run: () => openPanel(PANELS.medicine) },
      { name: '玩具', icon: 'wanshua.png', run: () => openPanel(PANELS.toy) },
    ],
  },
  {
    name: '交互',
    icon: 'chongwu.png',
    children: [
      {
        name: '打工',
        icon: 'dagong.png',
        run: openWorkPanel,
      },
      {
        name: '学习',
        icon: 'xuexi.png',
        run: openStudyPanel,
      },
      { name: '旅游', icon: 'lvyou.png', run: openTravel },
      { name: '看病', icon: 'zhibing.png', run: doctor },
    ],
  },
  {
    name: '工具',
    icon: 'renwu.png',
    children: [
      { name: '邮箱', icon: 'haoyou.png', run: openEmail },
      { name: '任务', icon: 'renwu1.png', run: openTask },
      { name: '签到', icon: 'juanzhou00.png', run: openSignIn },
      { name: '设置', icon: 'guanli.png', run: openSetup },
    ],
  },
  {
    name: '活动',
    icon: 'gonggao.png',
    children: [
      { name: '池塘', icon: 'fish01.png', run: openFishing },
      { name: '农场', icon: 'nongchang01.png', run: openFarm },
      { name: '游戏', icon: 'game.svg', run: openGames },
      { name: '密室', icon: 'mstx.png', run: openMstx },
      { name: '社区', icon: 'shequ.png', run: openCommunity },
    ],
  },
  { name: '档案', icon: 'dangan.png', run: openPetInfo },
]

/** Runtime mode exposes converted panels only: fishing, farm, games, the command-driven island and LAN visits. */
const runtimeMenu = MENU.map((group) =>
  group.name === '活动'
    ? {
        ...group,
        children: [
          ...(group.children
            ?.map((child) => (child.name === '社区' ? { ...child, name: '企鹅岛', run: openIslandRuntime } : child))
            .filter((child) => child.name === '池塘' || child.name === '游戏' || child.name === '企鹅岛' || child.name === '农场') ?? []),
          { name: '找朋友玩', icon: 'chongwu.png', run: visitFriend },
        ],
      }
    : group,
).filter((group) => group.children === undefined || group.children.length > 0)
const visibleMenu = runtimeProjectionMode ? runtimeMenu : MENU

const control = div('control')
control.dataset.hit = ''
document.body.appendChild(div('ui-control', control))

let shown = false
let hideTimer = 0
let introTimer = 0
let open: (Panel & { page: number; view: WorkView }) | null = null

/**
 * Visible page box the bar must stay inside. Desktop uses the overlay size; when Android zooms the
 * layout viewport above what is shown, prefer the visual viewport so the panel is not clipped (#124 #103).
 */
function screenBox(): { left: number; top: number; width: number; height: number } {
  const base = touch ? { width: innerWidth, height: innerHeight } : viewportSize()
  const vv = window.visualViewport
  if (vv && vv.scale > 1.01) {
    return {
      left: vv.offsetLeft,
      top: vv.offsetTop,
      width: Math.min(vv.width, base.width),
      height: Math.min(vv.height, base.height),
    }
  }
  return { left: 0, top: 0, width: base.width, height: base.height }
}

/**
 * Centered under the pet's feet; when there is no room below, mirrored above its head. Kept on screen.
 * Native iPads use the original toolbar size; other touch hosts grow it with the pet.
 */
function place(): void {
  const size = petSize()
  const box = screenBox()
  const scale = toolbarScaleFor(size, (box.width - 2 * EDGE) / BAR_WIDTH, touch, window.qqpet.deviceKind)
  const height = BAR_HEIGHT * scale
  const half = (BAR_WIDTH * scale) / 2 + EDGE
  const feet = info.lastY + size * FEET
  const onTop = feet > box.top + box.height - EDGE - height
  control.classList.toggle('up', onTop)
  // Prefer the pet's center, then clamp so the 314px goods panel (scaled) stays fully visible (#124).
  const center = Math.min(Math.max(info.lastX + size / 2, box.left + half), box.left + box.width - half)
  control.style.left = `${center}px`
  control.style.top = `${onTop ? info.lastY + size * HEAD : feet}px`
  control.style.transform = `scale(${scale})`
  setBubbleLift(shown && onTop ? Math.max(height - size * HEAD, 0) : 0)
  // Tooltips and submenus can still stick out: nudge after layout if children overflow the visible box.
  requestAnimationFrame(() => {
    if (!shown) return
    let minL = center
    let maxR = center
    for (const child of control.children) {
      const r = (child as HTMLElement).getBoundingClientRect()
      if (r.width <= 0 && r.height <= 0) continue
      minL = Math.min(minL, r.left)
      maxR = Math.max(maxR, r.right)
    }
    let shift = 0
    if (maxR > box.left + box.width - EDGE) shift = box.left + box.width - EDGE - maxR
    if (minL + shift < box.left + EDGE) shift = box.left + EDGE - minL
    if (shift) control.style.left = `${center + shift}px`
    control.classList.toggle('nearRight', center + shift > box.left + box.width / 2)
  })
}

/** A tap leaves its menu hovered, children shown: on touch the bar goes once a child is picked, unless it opened a goods panel. */
function pick(run: () => void): void {
  run()
  if (touch && !open) hide()
}

const icons: HTMLElement[] = []
const menus = div(
  'menus fcc',
  ...visibleMenu.map((g) => {
    const icon = div('menuItemIconBox', img('menuItemIcon', ICONS + g.icon))
    icons.push(icon)
    const item = div(
      'menuItem fcc focusPress',
      div('menuTip', g.name),
      icon,
      ...(g.children
        ? [div('childrenMenu', ...g.children.map((c) => button('childrenMenuItem fc', () => pick(c.run), img('childrenMenuItemIcon', ICONS + c.icon), ` ${c.name}`)))]
        : []),
    )
    if (g.run) item.addEventListener('click', g.run)
    item.addEventListener('mouseenter', () => {
      clearTimeout(introTimer)
      highlight(-1)
      clearTimeout(hideTimer)
    })
    item.addEventListener('mouseleave', scheduleHide)
    return item
  }),
)
control.appendChild(menus)

const highlight = (n: number): void => icons.forEach((icon, i) => icon.classList.toggle('hoverMenuItemIcon', i === n))

/** Lights the menu icons up one after another when the bar appears. */
function intro(n = 0): void {
  highlight(n)
  if (n < icons.length) introTimer = window.setTimeout(() => intro(n + 1), 150)
}

/** Pressing the pet shows the bar. */
export function showControl(): void {
  if (save.isBury) return
  clearTimeout(hideTimer)
  if (shown) return
  shown = true
  control.classList.add('showControl')
  place()
  intro()
}

/** Shows the bar with an everyday goods panel open; on a phone the panel is a bottom sheet instead. */
export function openGoods(type: keyof typeof PANELS): void {
  if (phoneUI()) return openPhoneGoods(type)
  showControl()
  openPanel(PANELS[type])
}

/** The bar hides 1.5 s (5 s on touch screens) after the pointer leaves it, unless an inventory panel is open. */
export function scheduleHide(): void {
  clearTimeout(hideTimer)
  if (open) return
  hideTimer = window.setTimeout(hide, HIDE_MS)
}

function hide(): void {
  shown = false
  control.classList.remove('showControl')
  place()
}

let list: HTMLElement | null = null
/** The stat bar of the open panel, updated in place so a tick does not rebuild the goods under a finger. */
let bar: HTMLElement | null = null
/** The good a touch already previewed; it survives rebuilds of the same panel (a count change, a page turn). */
let picked: string | null = null

/** Removes the open sort menu and its document listeners, if any. */
let sortMenuCleanup: ((focusButton?: boolean) => void) | null = null

function dismissSortMenu(focusButton = false): void {
  const cleanup = sortMenuCleanup
  sortMenuCleanup = null
  cleanup?.(focusButton)
}

/**
 * The compact top-bar controls for 打工: the "只看能打工的" toggle and a sort
 * menu. Both are real <button>s between the 25 px type icon and 去购物/关闭.
 */
function workTools(view: WorkView, redraw: (next: WorkView) => void): HTMLElement {
  const tools = div('goodTools')
  const apply = (next: WorkView): void => {
    saveWorkView(next)
    redraw(next)
  }
  const filter = controlButton('goodFilter', '只看能打工的', () => {
    apply({ ...view, workOnly: !view.workOnly })
  })
  filter.title = '只显示当前满足等级、属性和学历要求的工作'
  filter.setAttribute('aria-pressed', String(view.workOnly))

  const sort = controlButton('goodSort', `排序：${workSortLabel(view.sort)}`, () => {
    if (sort.getAttribute('aria-expanded') === 'true') return dismissSortMenu()
    dismissSortMenu()
    const menu = div('goodSortMenu')
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', '打工排序方式')
    for (const option of WORK_SORT_OPTIONS) {
      const item = controlButton(option.id === view.sort ? 'goodSortOption on' : 'goodSortOption', option.label, () => {
        dismissSortMenu()
        apply({ ...view, sort: option.id })
      })
      item.setAttribute('role', 'menuitemradio')
      item.setAttribute('aria-checked', String(option.id === view.sort))
      menu.append(item)
    }
    const onPointerDown = (event: Event): void => {
      if (tools.contains(event.target as Node)) return
      dismissSortMenu()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      dismissSortMenu(true)
    }
    sortMenuCleanup = (focusButton = false): void => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
      menu.remove()
      sort.setAttribute('aria-expanded', 'false')
      if (focusButton) sort.focus()
    }
    tools.append(menu)
    sort.setAttribute('aria-expanded', 'true')
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    menu.querySelector<HTMLButtonElement>('.goodSortOption.on')?.focus({ preventScroll: true })
  })
  sort.title = '按赚的钱或某项属性排序'
  sort.setAttribute('aria-haspopup', 'menu')
  sort.setAttribute('aria-expanded', 'false')
  tools.append(filter, sort)
  return tools
}

function openPanel(p: Panel, page = 1, view?: WorkView): void {
  dismissSortMenu()
  if (open?.type !== p.type || open?.icon !== p.icon) picked = null
  const currentView = p.work ? (view ?? loadWorkView()) : defaultWorkView()
  const all = panelGoods(p, currentView)
  const totalPage = Math.ceil(all.length / PAGE)
  const current = Math.min(Math.max(page, 1), Math.max(totalPage, 1))
  open = { ...p, page: current, view: currentView }
  bar = null
  menus.style.display = 'none'
  const goods = pageOf(all, current, PAGE).list
  const turn = (d: number) => (): void => {
    if (current + d >= 1 && current + d <= totalPage) openPanel(p, current + d, currentView)
  }
  const items = goods.map((g: Good) =>
    div(
      'goodItem',
      div(
        'goodItemIconBox fcc',
        div('goodInfo', div('goodName', g.name), ...p.lines(g).map((l) => div('goodDatas', l))),
        Object.assign(img('goodItemIcon', g.url), {
          onclick: () => {
            // A tap hovers what it touches: the first one shows the good's info, the next uses it.
            if (touch && picked !== g.id) return void (picked = g.id)
            picked = null
            if (p.use(g)) closePanel()
          },
        }),
      ),
    ),
  )
  const tools = p.work ? [workTools(currentView, (next) => openPanel(p, 1, next))] : []
  const empty = p.work && currentView.workOnly ? '没有能打工的工作~~' : ' 空空如也~~ '
  const next = div(
    'goodList focusPress',
    img('goodTypeIcon', p.icon),
    ...tools,
    ...(p.stat ? [button('toShoppingMall', openShop, '去购物')] : []),
    button('goodClose', closePanel),
    div(
      'goodListMain fcc',
      button('toLeft', turn(-1)),
      div(
        'goods f1 fC h100',
        div('fc f1', ...(items.length ? items : [div('goodsNone tc w100', empty)])),
        ...(p.stat ? [(bar = div('progress', progress(info[p.stat], save.petComputedlInfo[`${p.stat}Max`])))] : []),
      ),
      button('toRight', turn(1)),
    ),
  )
  if (list) list.replaceWith(next)
  else control.appendChild(next)
  list = next
  place()
}

function closePanel(): void {
  dismissSortMenu()
  open = null
  list?.remove()
  list = null
  bar = null
  picked = null
  menus.style.display = ''
  scheduleHide()
}

onInfoChange((key) => {
  if (key === 'lastX' || key === 'lastY' || key === 'growth') place()
  // 只换进度条：整块重建会丢掉手指刚点过的预览，第二下又变成预览，物品用不出去
  if (open?.stat && key === open.stat && bar) {
    const next = div('progress', progress(info[open.stat], save.petComputedlInfo[`${open.stat}Max`]))
    bar.replaceWith(next)
    bar = next
  }
})
onGoodsChange((type) => {
  if (phoneGoods?.type === type) phoneGoods.draw()
  if (open?.type === type) openPanel(open, open.page, open.view)
})
