# 无限画布 · 产出日志

一天一块画布的纯静态日志。每天的内容摊在自己那块画布上，总结完就归档；顶部按日期切换，要改哪天才回去。
没有后端、没有数据库、没有构建步骤。全部内容在 `assets/js/data.js` 一个文件里，提交到 GitHub 就完成更新。

- **一天一块画布**：顶部切换日期，每块画布有独立的视口位置
- 画布可无限平移、缩放，卡片可自由拖动，位置记在浏览器本地
- 关键词搜索、类型筛选、标签筛选，命中项聚光、其余压暗
- 卡片支持截图 / 图片，点开是大图灯箱，图片自动打水印
- 卡片之间可以连线，线能点选、改接、删除
- 版本变更记录（「变更」按钮）
- 深色 / 浅色两套主题，桌面与手机都能用
- 零依赖：不加载任何 CDN、字体或第三方脚本

## 本地打开

直接双击 `index.html` 就能看（数据用 JS 全局变量而不是 fetch，所以 `file://` 下不会被 CORS 拦）。

想在手机上预览，起一个静态服务：

```bash
python -m http.server 8080
# 然后访问 http://localhost:8080
```

## 每天怎么加一条

打开 `assets/js/data.js`，往 `ENTRIES` 数组末尾追加一个对象：

```js
{
  id: "2026-11-30-fix-scroll",       // 唯一，建议「日期-短名」
  date: "2026-11-30",
  time: "22:40",
  kind: "iteration",                  // ship / idea / asset / todo / iteration
  title: "修好了缩放到 40% 以下卡片边框消失的问题",
  summary: "一句话说清这条是什么，卡片上只显示这句。",
  body: [
    "正文可以多写一点，支持极简 Markdown：",
    "",
    "- **粗体**、`代码`、[链接](https://example.com)",
    "- 每行一条，空行分段"
  ].join("\n"),
  tags: ["交互", "画布"],
  images: [
    { src: "assets/img/2026-11-30/before.png", caption: "修复前" }
  ],
  status: "done",                     // done / wip / open / blocked
  related: ["2026-11-29-engine"]      // 可选：从来源条目拉一条带箭头的引线
}
```

必填只有 `id` / `date` / `kind` / `title`，其余都可以省。
`kind` 的取值和配色在同一个文件的 `SITE.kinds` 里，可以自己加新类型。

`related` 会在两张卡片之间画一条带箭头的引线，表示「这条承接自那条」。
跨列直接连；同一列且中间夹着别的卡片时，会贴着这一列的右侧绕过去，不压任何卡片。

## 连线可以直接编辑

连线是画布上的对象，不只是数据里的装饰：

- **点线**：选中，线变橙色，两端出现圆点
- **拖两端的圆点**：把这一端改接到别的卡片上
- **卡片右侧的圆形手柄**：按住拖到另一张卡片，松开就连上
- **选中后**：线上方浮出「反向 / 删除」
- **Delete 或 Backspace**：删掉选中的线
- **Esc**：取消选中

手动改动存在浏览器本地。点「复制布局」时会把坐标和连线一起导出成
`POSITIONS`、`LINKS` 两段，粘回 `data.js` 就能进版本库。

### 图片与水印

放在 `assets/img/` 下（建议按日期建子目录），用相对路径引用：

```
assets/img/2026-11-30/before.png
```

条目里这样写：

```js
images: [
  { src: "assets/img/2026-11-30/01.png", caption: "封面" },
  { src: "assets/img/2026-11-30/02.png", caption: "第二张" }
]
```

卡片上最多铺 4 张，第 4 张显示「+N」，点击进入灯箱，可以左右翻。

水印在 `SITE.watermark` 里配：

```js
watermark: {
  inside: true,     // 压在图里右下角，防搬运
  outside: true,    // 署在图下方（名字 + 日期 + 张数）
  text: "林枺羽"
}
```

哪一项设成 `false` 就关掉哪一项。灯箱里的大图同样带的是 `inside` 那层。

### 调整卡片位置

1. 在页面上拖动卡片
2. 点画布左下角的「复制布局」按钮
3. 粘回 `data.js` 里的 `POSITIONS`（整段替换）

这样坐标也进了 Git，换设备打开还是同一张摆好的画布。
不粘也可以，位置只存在当前浏览器，换设备会按日期重新排。

## 让助手帮你记

不用自己写代码。直接说「今天做完了 X，卡在 Y，明天先做 Z，配一张截图」，
助手会按上面的结构追加到 `ENTRIES`，同时更新 `RELEASES`，并执行提交。

## 每天怎么发

```bash
git add -A
git commit -m "log: 2026-11-30"
git push
```

GitHub Pages 会在推送后一两分钟内自动更新。

## 已经挂在 GitHub 上

- 线上地址：https://llinok111.github.io/infinite-canvas-journal/
- 仓库：https://github.com/llinok111/infinite-canvas-journal

推送到 `main` 之后，GitHub Pages 会自动重新发布，一两分钟生效。手机上直接打开那个网址就能记。

以后要换账号或换仓库，重来一遍：

```bash
git remote add origin https://github.com/<用户名>/<仓库名>.git
git branch -M main
git push -u origin main
```

然后仓库 **Settings → Pages**，Source 选 `Deploy from a branch`，分支 `main` / 根目录，保存。
注意 Free 账号的 Pages 只支持公开仓库。

`.nojekyll` 已经放好了，避免 GitHub 的 Jekyll 处理干扰静态文件。

## 版本记录

`RELEASES` 数组里记站点本身的改动，三条类型：`added` / `improved` / `fixed`。
新增一个版本时放在数组最前面，页面会自动按日期倒序展示。

## 目录结构

```
.
├── index.html              页面骨架
├── assets
│   ├── css/style.css       全部样式（含深/浅主题、响应式）
│   ├── js/data.js          ← 只改这个文件
│   ├── js/canvas.js        无限画布引擎（平移/缩放/拖拽/小地图）
│   ├── js/main.js          渲染、布局、筛选、面板、灯箱
│   └── img/                截图与素材
├── docs
│   ├── 日志.md             每天一行勾，记做了什么
│   └── 图片规范.md         水印怎么打
├── tools/watermark.py      双层水印脚本
├── .nojekyll
└── README.md
```

## 快捷键

| 键 | 作用 |
| --- | --- |
| `/` | 聚焦搜索 |
| `0` | 适应全部内容 |
| `+` / `-` | 放大 / 缩小 |
| `Esc` | 关闭灯箱或面板、取消选中连线、清空搜索 |
| `Delete` / `Backspace` | 删除选中的连线 |
| 滚轮 | 上下平移（Shift 可横向） |
| `⌘ / Ctrl` + 滚轮 | 以指针为中心缩放 |
| 点小地图 | 视口跳到该位置 |
## 设计说明

- 画布底 `#0B0D10`，纸片 `#F5F1E8`。深底上不用纯白，避免久看刺眼。
- 五个分类色只出现在圆点、卡片顶边和进度条上，不铺满卡片。
- 卡片分两栏错落 36px，是为了不像项目管理软件的甘特图。
