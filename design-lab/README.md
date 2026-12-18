# Chōkaiya Design Lab · 主页方向稿

五个仅供挑选的主页视觉 demo。它们不接入 `build.mjs`，不替换正式首页，也不涉及上传、删除或留言功能；只使用网站当前真实内容（ToolsBox、`开站文章·Opening`、北京四张摄影）和真实截图。

打开 `index.html` 可以看总览并进入各方向；每个方向都是独立、可滚动、响应式的静态页面，带照片灯箱。

| 编号 | 目录 | 方向 | 一句话气质 | 参考来源（只取方法/配色，不复制原资产） |
|---|---|---|---|---|
| 01 | `01-daybreak/` | 天光 / DAYBREAK | 摄影主导、电影感，可切换四种天光 | X Design：Ercan `sky`、Polymet 日内渐变；Hallmark `photographic` 结构 |
| 02 | `02-nocturne/` | 夜航 / NOCTURNE | 暗色、黄铜仪器、圆形镜片与星野 | Hallmark `lumen` 夜工坊；X Design：Harshit Lapis stippled sunset、Flexoki 深色中性 |
| 03 | `03-playroom/` | 游乐场 / PLAYROOM | 奶油黄、多巴胺、贴纸拼贴、Bento | Hallmark `hum` 多强调色；X Design：Gem Opal/Citrine 的糖纸色、Bento 版式 |
| 04 | `04-folio/` | 刊 / FOLIO | 超大刊头的私人杂志、编辑设计 | Hallmark `catalogue` / `specimen` 的层级；X Design：Flexoki Paper、Pigment Cinnabar、宝石绿 |
| 05 | `05-signal/` | 信号 / SIGNAL | 钴蓝工程纸、配置代码、个人索引系统 | X Design：Cobalt 界面语言、Flexoki 的蓝/绿；Hallmark `cobalt` 的细线仪器感 |

## 文件

- 每个方向的 `index.html` 自带 CSS 与少量原生 JS（仅灯箱、天光切换、实时时钟）。
- `assets/photos/beijing-*.jpg` 是原摄影图的预览压缩版（长边 1800/1200、质量 84），不替代网站原图。
- `assets/fonts/` 是项目现有开源字体的副本，供设计稿独立预览。
- `previews/*.jpg` 是 1440×900 桌面全页/首屏截图，`overview.jpg` 是五方向总览。
- 正式网站仍由项目根目录的 `build.mjs` 生成；本文件夹只作为设计备选展示。

## 本地查看

```powershell
cd "D:\UserFolders\Documents\ChatGPT\个人页"
node preview.mjs
# http://127.0.0.1:4173/design-lab/
```

> 设计稿里的文章标题、统计数字和最近动态按 2026-12-18 的实际内容快照展示；正式接入时会从构建数据动态生成。
