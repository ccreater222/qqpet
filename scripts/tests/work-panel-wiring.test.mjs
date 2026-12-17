import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path) => readFileSync(new URL(`../../src/renderer/${path}`, import.meta.url), 'utf8')
const control = source('ui/control.ts')
const controlCss = source('ui/css/control.css')
const phoneCss = source('ui/css/phone-panels.css')
const workView = source('pet/work-view.ts')

const rulesOf = (css) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: match[1].split(',').map((selector) => selector.trim()).filter(Boolean),
    body: match[2],
  }))
const ruleBody = (rules, selector) => {
  const found = rules.filter((rule) => rule.selectors.includes(selector))
  assert.ok(found.length > 0, `missing rule ${selector}`)
  return found.map((rule) => rule.body).join('\n')
}

/** The text between a declaration's opening brace and its matching close. */
function functionBody(text, signature) {
  const start = text.indexOf(signature)
  assert.ok(start >= 0, `missing ${signature}`)
  const open = text.indexOf('{', start)
  let depth = 0
  for (let at = open; at < text.length; at++) {
    if (text[at] === '{') depth++
    else if (text[at] === '}' && --depth === 0) return text.slice(open, at + 1)
  }
  assert.fail(`unbalanced body for ${signature}`)
}

test('work-view stays a pure model apart from guarded local preference storage', () => {
  assert.doesNotMatch(workView, /from ['"][^'"]*(?:store|\.json)['"]/, 'no runtime store or catalogue import')
  assert.doesNotMatch(workView, /\bdocument\b|\bwindow\b/, 'no DOM dependency')
  assert.match(workView, /from ['"]\.\/data\/goods['"]/)
  assert.match(workView, /import type .* from ['"]\.\/data\/goods['"]/, 'the catalogue import is type-only')
  assert.match(workView, /typeof localStorage === 'undefined'/, 'direct storage access is guarded')
})

test('work eligibility reuses jobs.qualifies instead of copying level/stat/diploma checks', () => {
  assert.match(control, /import \{[^}]*\bqualifies\b[^}]*\} from '\.\.\/pet\/jobs'/)
  assert.doesNotMatch(control, /\bneedLevel\b|\buseArtt\b|\beducation\b/, 'control.ts must not duplicate the job rules')
  const work = functionBody(control, 'const WORK_PANEL: Panel =')
  assert.match(work, /goods: workGoods/)
  assert.match(work, /work: true/)
  const panelGoods = functionBody(control, 'function panelGoods(')
  assert.match(panelGoods, /viewWorkGoods\(/)
  assert.match(panelGoods, /\bqualifies\b/, 'the shared predicate comes from jobs.ts')
})

test('both desktop and phone build their view before paging and keep the view while turning pages', () => {
  for (const signature of ['function openPhonePanel(', 'function openPanel(']) {
    const body = functionBody(control, signature)
    assert.match(body, /panelGoods\(/, `${signature} uses the shared view/paging source`)
    assert.match(body, /pageOf\(/, `${signature} pages the viewed list`)
    assert.ok(body.indexOf('panelGoods(') < body.indexOf('pageOf('), `${signature} filters/sorts before paging`)
  }
  const desktop = functionBody(control, 'function openPanel(')
  assert.match(desktop, /loadWorkView\(\)/, 'desktop work panel reads saved preferences when opened')
  assert.match(desktop, /openWorkTools|workTools\(/, 'desktop renders the work filter/sort controls')
  assert.match(desktop, /turn = \(d: number\)[\s\S]*openPanel\(p, current \+ d, currentView\)/, 'desktop paging preserves the view')
  const phone = functionBody(control, 'function openPhonePanel(')
  assert.match(phone, /loadWorkView\(\)/, 'phone work sheet reads saved preferences when opened')
  assert.match(phone, /qp-goods-tools/, 'phone renders the work filter/sort row')
})

test('changing filter or sort saves the view on both surfaces', () => {
  const desktop = functionBody(control, 'function workTools(')
  assert.match(desktop, /saveWorkView\(/, 'desktop saves the changed view')
  assert.match(desktop, /workOnly: !view\.workOnly/, 'desktop filter toggles workOnly')
  assert.match(desktop, /WORK_SORT_OPTIONS/, 'desktop sort menu lists every sort option')
  assert.match(desktop, /saveWorkView\(next\)/, 'desktop sort pick persists the chosen sort')

  const phone = functionBody(control, 'function openPhonePanel(')
  assert.match(phone, /saveWorkView\(/, 'phone saves the changed view')
  assert.match(phone, /workOnly: !view\.workOnly/, 'phone filter chip toggles workOnly')
  assert.match(phone, /WORK_SORT_OPTIONS/, 'phone sort picker lists every sort option')
  assert.match(phone, /openSheet\(/, 'phone sort picker is an in-page sheet, not a native select')
  assert.match(phone, /page = 1/, 'changing the view returns to page 1')
})

test('controls are real buttons with explicit pressed state and clear labels', () => {
  assert.match(control, /document\.createElement\('button'\)/)
  assert.match(control, /\.type = 'button'/)
  assert.match(control, /只看能打工的/)
  assert.match(control, /aria-pressed/)
  assert.match(control, /排序：\$\{workSortLabel\(/)
  assert.match(control, /没有能打工的工作/)
  assert.doesNotMatch(control, /localStorage/, 'preference storage stays inside work-view.ts')
})

test('desktop filter/sort controls fit the 25 px top bar and expose a scrollable option menu', () => {
  const rules = rulesOf(controlCss)
  const tools = ruleBody(rules, '.ui-control .goodTools')
  assert.match(tools, /position:\s*absolute/)
  assert.match(tools, /top:\s*0/)
  assert.match(tools, /height:\s*25px/)
  const left = Number(/left:\s*(\d+)px/.exec(tools)?.[1])
  assert.ok(left >= 26 && left <= 40, `controls start after the 25 px type icon (left: ${left})`)
  const button = ruleBody(rules, '.ui-control .goodTools button')
  assert.match(button, /height:\s*20px/)
  assert.match(button, /border:\s*0/)
  assert.match(button, /font-size:\s*11px/)
  assert.match(button, /font-family:\s*inherit/)
  const pressed = ruleBody(rules, ".ui-control .goodTools button[aria-pressed='true']")
  assert.match(pressed, /#ff7c02/i)
  const menu = ruleBody(rules, '.ui-control .goodSortMenu')
  assert.match(menu, /max-height:\s*\d+px/)
  assert.match(menu, /overflow-y:\s*auto/)
})

test('phone tools and the sort picker are 44 dp finger targets scoped to body.qp-phone', () => {
  const rules = rulesOf(phoneCss)
  const own = rules.filter((rule) => rule.selectors.some((selector) => selector.includes('qp-goods-tools') || selector.includes('qp-goods-sort-option')))
  assert.ok(own.length > 0, 'phone work menu styles are missing')
  for (const rule of own) {
    for (const selector of rule.selectors) {
      assert.ok(selector.startsWith('body.qp-phone'), `${selector} is not scoped to the phone body`)
    }
  }
  const chip = ruleBody(rules, 'body.qp-phone .qp-goods-tools .qp-goods-chip')
  assert.match(chip, /min-height:\s*var\(--qp-tap-sm\)/)
  assert.match(chip, /font-size:\s*var\(--qp-font-sm\)/)
  const pressed = ruleBody(rules, "body.qp-phone .qp-goods-tools .qp-goods-chip[aria-pressed='true']")
  assert.match(pressed, /var\(--qp-accent\)/)
  const option = ruleBody(rules, 'body.qp-phone .qp-goods-sort-option')
  assert.match(option, /min-height:\s*var\(--qp-tap-sm\)/)
})
