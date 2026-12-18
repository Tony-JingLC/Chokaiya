# 本地字体

字体全部随网站分发，不依赖第三方字体 CDN。为统一 iOS/Safari、Android 与桌面浏览器的字形和字重，站点仅使用 **TrueType 轮廓的可变字体**，并按站点实际用字做子集化；旧的 CFF2 OTF 可变字体已移除。

| 用途 | 页面字体名 | 本地文件 | 来源 |
| --- | --- | --- | --- |
| 简体中文 | `Chokai Serif CN` | `ChokaiSerifCN-VF.ttf.woff2`（2.66 MB） | Source Han Serif CN VF 2.003R，TrueType 可变字体子集 |
| 日文 | `Chokai Serif JP` | `ChokaiSerifJP-VF.ttf.woff2`（2.79 MB） | Source Han Serif JP VF 2.003R，TrueType 可变字体子集 |
| 韩文 | `Chokai Serif KR` | `ChokaiSerifKR-VF.ttf.woff2`（2.59 MB） | Source Han Serif KR VF 2.003R，TrueType 可变字体子集 |
| 西文正体 | `Noto Serif` | `NotoSerif-Variable.woff2`（0.76 MB） | Noto Serif 可变字体，由 TTF 转为 WOFF2 |
| 西文斜体 | `Noto Serif` | `NotoSerif-Italic-Variable.woff2`（1.00 MB） | Noto Serif Italic 可变字体，由 TTF 转为 WOFF2 |

- 字重轴范围保留在 `@font-face` 描述中（`400 700`）；全站只使用常规 400、半粗 600、粗体 700 三档，避免不同浏览器对 620/650/680 等小数权重合成不一致。
- `Chokai Serif` 是修改后的子集字体名称。Source Han Serif 的 OFL 声明包含 Reserved Font Name “Source”，因此子集字体重新命名，并保留原版权声明和 SIL OFL 1.1 许可（`OFL-Source-Han-Serif.txt`、`OFL-Noto-Serif.txt`）；Noto Serif 无保留名称限制。
- CJK 子集覆盖：ASCII、常用拉丁扩展、标点/箭头/数学符号，以及中文 GB2312、日文 Shift_JIS（JIS X 0208）、韩文 EUC-KR 常用字符集和当前站点全部文本字符。若以后上传的生僻字不在子集内，该字会按 CSS 字体栈回退到系统宋体/明朝体，不会显示为空白。
- 子集与重命名使用 `fonttools 4.69.1`（含 `brotli`）完成：从 [Adobe Source Han Serif release 的 Variable/WOFF2/TTF/Subset](https://github.com/adobe-fonts/source-han-serif/tree/release/Variable/WOFF2/TTF/Subset) 下载，实例化前保留 `fvar`/`gvar`，用 `fontTools.subset` 裁剪字符并重新压缩为 WOFF2，再改写 name 表。字体总计约 9.8 MB（此前 CFF2 + TTF 共约 25 MB）。
- 官方来源：
  - [Source Han Serif TrueType 可变字体](https://github.com/adobe-fonts/source-han-serif/tree/release/Variable/WOFF2/TTF/Subset)
  - [Noto Serif](https://github.com/google/fonts/tree/main/ofl/notoserif)
  - [Source Han Serif 许可](https://github.com/adobe-fonts/source-han-serif/blob/release/LICENSE.txt)
  - [Noto Serif 许可](https://github.com/google/fonts/blob/main/ofl/notoserif/OFL.txt)
