# 打工菜单过滤/排序与本地偏好持久化验收（2026-12-16）

> 结论：**PASS**。桌面端真实 Electron 探针 28/28 通过（含关闭面板重开、应用重启后仍保留过滤与排序）；新增纯模型/接线单测 18/18 通过；`npm run typecheck`、`npm run build`、`npm run test:docs`、`npm run check:docs` 退出码均为 0。

- 工作区：`/Users/ccreater/Desktop/work/qqpet`，分支 `main`，基线 HEAD `f42909c5`；本变更**未提交**（按仓库规则不直接提交受保护分支）。
- 未触碰工作区既有无关改动（`android/**` 删除、既有未跟踪验收报告与 audit 文件）。

## 1. 变更清单

| 文件 | 变更 | 说明 |
|---|---|---|
| `src/renderer/pet/work-view.ts` | 新增 | 纯模型：过滤复用外部 `qualifies`，排序键（元宝/魅力·智力·武力奖励/魅力·智力·武力要求）、稳定降序；本地偏好 `parse/serialize/load/save`，键 `qqpet:work-menu-view` |
| `src/renderer/pet/goods.ts` | +12/-4 | 抽出 `inventoryGoods()`，`listGoods()` 复用；工作面板需要全量列表而非当前页 |
| `src/renderer/ui/control.ts` | +187/-约25 | 桌面与手机共用 `WORK_PANEL`；`panelGoods()` 先过滤/排序再分页；桌面顶栏开关+排序菜单；手机 44 dp chip+排序选项 sheet；打开读取/切换保存偏好；空态文案 |
| `src/renderer/ui/css/control.css` | +84 | 桌面前 25px 顶栏内 20px 高控件与 8 项可滚动排序菜单 |
| `src/renderer/ui/css/phone-panels.css` | +59 | `body.qp-phone` 作用域的 44 dp chip 行与排序选项 sheet 样式 |
| `docs/architecture/mobile-ui.md` | 更新 | 记录行为、持久化键、验证命令与代码位置 |
| `scripts/tests/work-view.test.mjs` | 新增（11 项） | 过滤、全量排序、各字段降序、同值稳定、缺失值、偏好解析/序列化/存储异常 |
| `scripts/tests/work-panel-wiring.test.mjs` | 新增（7 项） | `qualifies` 复用、双端全量视图后分页、保存/读取接线、控件可访问性与尺寸作用域 |

## 2. 行为事实

- 过滤：`只看能打工的` 开关直接调用 `jobs.qualifies()`（等级、魅力/智力/武力要求、学历要求），不复制判定；关闭后恢复全部 24 个工作。
- 排序：`默认`、`元宝最多`、`魅力奖励最多`、`智力奖励最多`、`武力奖励最多`、`魅力要求最高`、`智力要求最高`、`武力要求最高`；全部降序，同值保持工作表原顺序，缺失字段按 0。元宝按单次工作元宝总额排序，不折算时长。
- 分页：过滤/排序在 `pageOf()` 之前对全量列表执行，跨页顺序全局一致；切换筛选/排序回到第 1 页。
- 持久化：只写设备本地 `localStorage`（键 `qqpet:work-menu-view`，值 `{sort, workOnly}`），不改存档、不随存档/同步跨设备；每次打开打工菜单（桌面/手机）读取，切换即写入；损坏 JSON 或非法字段逐字段回退默认，`localStorage` 读写抛错不阻塞菜单。
- 空态：筛选后 0 条显示「没有能打工的工作~~」，分页保持 1/1（桌面无页码）而不是 1/0。
- 界面：桌面 314×138 面板保持原尺寸，控件在 25 px 顶栏；排序菜单可向下超出面板以一次显示全部 8 项，`Esc` 或点外关闭；手机 chip 与选项行 44 dp，所有新增手机规则均以 `body.qp-phone` 开头。

## 3. 验证命令与退出码

| 命令 | 退出码 | 结果 |
|---|---|---|
| `node --experimental-strip-types --test scripts/tests/work-view.test.mjs scripts/tests/work-panel-wiring.test.mjs` | 0 | 18/18 pass |
| `node --experimental-strip-types --test scripts/tests/phone-menu.test.mjs scripts/tests/phone-panels-css.test.mjs scripts/tests/control-submenu.test.mjs` | 0 | 16/16 pass |
| `npm run typecheck` | 0 | 四套 `tsc --noEmit` 全过 |
| `npm run build` | 0 | Electron main/preload/renderer 构建完成 |
| `npm run test:docs` | 0 | 106/106 pass |
| `npm run check:docs` | 0 | 文档检查通过 |
| `npm run test:compat` | 1 | 1253 tests：1247 pass / 3 skip / 3 fail；3 个失败均为既有工作区删除 `android/app/src/main/java/net/ankio/qqpet/PetService.kt` 导致的 `ENOENT`（`android-overlay.test.mjs`、`mobile-local-repository.test.mjs`、`renderer-c7-open-game.test.mjs`），与本变更无关；本变更新增测试全过 |
| 桌面真实 Electron 探针（`tmp/reports/work-menu-probe/probe.mjs`） | 0 | 28/28 pass |

### 3.1 Electron 探针覆盖

- 314×138 桌面面板初始默认顺序（前 4 项：搬砖/泥瓦工/花匠/园丁）。
- 过滤后仅剩「搬砖」，`aria-pressed=true`，localStorage 写入 `{"sort":"default","workOnly":true}`。
- 切换 `元宝最多` 后保存 `{"sort":"yb","workOnly":true}`，按钮文案为「排序：元宝最多」；关闭筛选后 24 项全局降序为：公务员/宠物王/科研人员/武道家/万人迷/建筑师/指挥家/摄影师/教官/教练/编辑/词曲者/警察/漫画家/歌手/律师/演员/保安/木匠/园丁/记者/花匠/泥瓦工/搬砖。
- `魅力奖励最多` 首项为花匠（10 魅力，同值保持表序）；`武力要求最高` 首项为公务员（15000 要求）。
- 排序菜单 8 项、`role=menu`/`menuitemradio`、当前项聚焦；`Esc` 关闭并恢复按钮焦点；菜单在视口内。
- 关闭面板重开保持「武力要求最高」；改选「武力奖励最多」并开启筛选后关闭应用、以同一 `QQPET_USER_DATA` 重启：localStorage、排序按钮文案、过滤 `aria-pressed`、过滤后的列表（仅搬砖）全部保持。
- 证据：`tmp/reports/work-menu-probe/result.json`、`tmp/reports/work-menu-probe/screenshots/`（`desktop-work-default.png`、`desktop-work-filtered.png`、`desktop-work-sort-menu.png`、`desktop-work-before-restart.png`、`desktop-work-after-restart.png`）。`tmp/` 被忽略，不提交。

## 4. 残留风险与未覆盖

1. **手机真实 WebView 未执行**：当前工作区既有删除导致 Android 源码无法构建，未运行模拟器/真机；手机分支由纯模型单测、源码接线测试、`body.qp-phone` CSS 作用域/44 dp 测试覆盖，且与桌面共用 `panelGoods()`/`viewWorkGoods()`。建议在有完整 Android 源码的环境补一次真机点按确认。
2. **过滤语义为“满足工作门槛”**：`qualifies()` 不检查当前是否生病/忙碌/暂停；这些情况点击工作仍由原有 `work()`/运行时命令给出原因。若希望过滤同时排除不可开工状态，需要另行扩展并同步文案。
3. **偏好为设备本地**：清除应用数据或 localStorage 会恢复默认；不随存档导出/导入或跨设备同步，这是按「本地保持设置」的需求有意设计。
4. **排序键为单次总额**：`元宝最多` 按 `yb` 总额降序，不按 `yb/时长`；需要时薪排序可再加一个选项。
