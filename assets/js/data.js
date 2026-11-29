/* ============================================================
   数据文件 —— 这是你每天唯一需要改的地方
   ------------------------------------------------------------
   加一天的内容 = 往 ENTRIES 数组末尾加一个对象，然后 git push。
   图片放 assets/img/ 下，用相对路径引用。
   ============================================================ */

/* ------------------------------------------------------------
   POSITIONS —— 手动坐标（可选）
   在页面上拖动卡片后，点左下角「复制布局」，把整段粘回这里，
   坐标就会连同内容一起进 Git，换设备打开也是同一张摆放好的画布。
   优先级：浏览器本地拖动 > 这里 > 条目自身的 pos > 自动布局
   ------------------------------------------------------------ */
const POSITIONS = {};

/* ------------------------------------------------------------
   LINKS —— 在页面上手动改过的连线（可选）
   删掉某条线、或在两张卡片之间拉过线之后，点「复制布局」，
   会把这一段一起复制出来，粘回这里即可进版本库。
   ------------------------------------------------------------ */
const LINKS = { added: [], removed: [] };

const SITE = {
  title: "无限画布",
  subtitle: "把每天做的事摊开在一张不会用完的纸上",
  author: "林枺羽",
  // 图片水印：图片文件本身已经用 tools/watermark.py 打过内置水印，
  // 这里只保留图下的署名条，避免和图内水印重影。
  watermark: {
    inside: false,
    outside: true,
    text: "妮雾米"
  },
  // 换成你自己的仓库地址
  repo: "https://github.com/llinok111/infinite-canvas-journal",
  startedAt: "2026-11-29",

  // 分类定义：键名会写进条目的 kind 字段
  kinds: {
    ship: { label: "产出", color: "#c2622f", desc: "做完并交付的东西" },
    idea: { label: "想法", color: "#3f6b7d", desc: "还没验证的念头" },
    asset: { label: "素材", color: "#6a7a3f", desc: "截图、参考、文件" },
    todo: { label: "待办", color: "#9a7526", desc: "下一步要做的事" },
    iteration: { label: "迭代", color: "#7a5470", desc: "对已有东西的改造" }
  },
  // 筛选栏的显示顺序
  kindOrder: ["ship", "idea", "asset", "todo", "iteration"],

  // 状态标记（可省略）
  statuses: {
    done: "已完成",
    wip: "进行中",
    open: "未开始",
    blocked: "卡住了"
  }
};

/* ------------------------------------------------------------
   ENTRIES —— 画布上的每一张纸片
   必填：id / date / kind / title
   可选：time / summary / body / tags / images / links /
        status / progress / related / pos
   ------------------------------------------------------------ */
const ENTRIES = [
  {
    id: "2026-11-29-bili",
    date: "2026-11-29",
    kind: "ship",
    title: "B 站发了条动态，六张图",
    summary: "视频来不及剪，就用一组图维持更新。",
    body: [
      "运营中的号，断更的代价比发得糙更大。",
      "",
      "今天没有整块时间剪视频，选了图文的轻量形式：**一次发六张图**，配一段话。",
      "",
      "六张都打了双层水印：外层五枚斜印加一条底部信息条，内层九枚隐形印，裁切、截图、二次压缩之后还能认出是谁的。",
      "",
      "这条路子快，但涨粉慢。当作维持活跃的底线动作，不指望它出爆款。"
    ].join("\n"),
    tags: ["运营", "B站"],
    images: [
      { src: "assets/img/2026-11-29/01-pixel-tavern.jpg", caption: "像素游戏 · 圆窗下的长桌夜谈" },
      { src: "assets/img/2026-11-29/02-oil-dusk.jpg", caption: "油画叙事 · 窗内窗外的黄昏" },
      { src: "assets/img/2026-11-29/03-garden-wind.jpg", caption: "日系幻想 · 花园里的风" },
      { src: "assets/img/2026-11-29/04-cloud-tea.jpg", caption: "Q 版 · 云朵上的环形茶会" },
      { src: "assets/img/2026-11-29/05-paper-moon.jpg", caption: "剪纸童话 · 对角线上的月亮阶梯" },
      { src: "assets/img/2026-11-29/06-hoodie-friends.jpg", caption: "Q 版 · 卫衣兜里的小伙伴" }
    ],
    status: "done"
  },
  {
    id: "2026-11-29-baijiahao",
    date: "2026-11-29",
    kind: "ship",
    title: "百家号照常更新",
    summary: "没有特别的动作，就是没断。",
    body: [
      "按时发了，没有额外动作。",
      "",
      "运营里的大部分日子都是这样：没有爆点，只是没断。",
      "记下来是为了以后能看到「连续」本身——断更很少是因为某天做得差，多半是因为某天干脆没做。"
    ].join("\n"),
    tags: ["运营", "百家号"],
    related: ["2026-11-29-bili"],
    status: "done"
  },
  {
    id: "2026-11-29-canvas",
    date: "2026-11-29",
    kind: "ship",
    title: "画布从零搭到上线，一天走完",
    summary: "从空文件变成一个能打开的网址。",
    body: [
      "今天主要时间都在这上面。从一张白纸，到有固定网址，中间全是一点点抠出来的。",
      "",
      "做完的：",
      "- 无限平移缩放，卡片随便拖，位置记在本地",
      "- 一天一块画布，顶部按日期切换，当天总结完就归档",
      "- 关键词搜索、类型与标签筛选，命中项聚光、其余压暗",
      "- 卡片之间能连线，线可以选中、改接、删除，拖卡片时跟着走",
      "- 图片双层水印：五枚看得见的斜印，加九枚看不见的",
      "- 挂上 GitHub Pages",
      "",
      "原本卡在「不知道怎么把仓库连到 GitHub」，现在链接能直接打开。",
      "下一步是攒几天真实记录，看看一天一块画布这个结构撑不撑得住。"
    ].join("\n"),
    tags: ["无限画布", "开发"],
    related: ["2026-11-29-baijiahao"],
    status: "done",
    progress: 100
  },
  {
    id: "2026-11-29-doubao",
    date: "2026-11-29",
    kind: "idea",
    title: "跟豆包聊了很久",
    summary: "没落成具体东西，但把一些事想清楚了。",
    body: [
      "今天在这上面花的时间比预期多。",
      "",
      "聊完没有直接产出，但思路清楚了一些。",
      "",
      "记一笔，是想看看这类对话在一天里的占比——它不产出文件，也不产出图，但它占时间。"
    ].join("\n"),
    tags: ["想法"],
    related: ["2026-11-29-canvas"],
    status: "done"
  }
];

/* ------------------------------------------------------------
   RELEASES —— 站点本身的版本变更
   items.type：added 新增 / improved 改进 / fixed 修复
   ------------------------------------------------------------ */
const RELEASES = [
  {
    version: "v1.3.0",
    date: "2026-11-29",
    title: "图片双层水印",
    items: [
      { type: "added", text: "tools/watermark.py：外层五枚斜印（左2中1右2）+ 底部信息条" },
      { type: "added", text: "内层九枚隐形斜印，3×3 平铺，靠提亮 9 个灰阶实现，肉眼不可见" },
      { type: "added", text: "EXIF 写入作者、版权、描述，中文名走 UserComment（UTF-16）" },
      { type: "added", text: "六张壁纸入库，卡片铺四张、灯箱翻全部" },
      { type: "improved", text: "缩略图比例改成 16:10，壁纸少裁一点" }
    ]
  },
  {
    version: "v1.2.0",
    date: "2026-11-29",
    title: "改成一天一块画布",
    items: [
      { type: "added", text: "顶部日期切换：一天一块独立画布，视口位置分开记，总结完就归档" },
      { type: "added", text: "画布上的大日期标题：年 / 月.日 / 星期 / 当天条数" },
      { type: "added", text: "图片水印：图内右下角压一层，图下再署一条，可在 SITE.watermark 里开关" },
      { type: "improved", text: "当天卡片按条数分列铺开，连线走水平方向，不再挤成一列" },
      { type: "fixed", text: "手机端一列排布，不再为了塞两列把字缩到看不清" }
    ]
  },
  {
    version: "v1.1.0",
    date: "2026-11-29",
    title: "连线可编辑",
    items: [
      { type: "added", text: "连线可点选、拖端点改接、从卡片右侧拉新线、删除与反向" },
      { type: "added", text: "选中后浮出操作条，快捷键 Delete 删除、Esc 取消" },
      { type: "fixed", text: "跨多列的连线会穿过中间卡片，改为从卡片上方绕行" },
      { type: "improved", text: "拖动卡片时连线实时跟随，不再黏在原地" }
    ]
  },
  {
    version: "v1.0.0",
    date: "2026-11-29",
    title: "画布跑通",
    items: [
      { type: "added", text: "无限画布：滚轮平移、⌘/Ctrl + 滚轮缩放、卡片自由拖动" },
      { type: "added", text: "按日期自动分列，时间从左往右；手动摆的位置存在浏览器本地" },
      { type: "added", text: "关键词搜索与标签筛选，命中聚光、其余压暗" },
      { type: "added", text: "版本变更记录侧板、图片灯箱、深浅双主题" },
      { type: "improved", text: "卡片改成暖白纸片，深色画布上久看不累" }
    ]
  },
  {
    version: "v0.2.0",
    date: "2026-11-28",
    title: "布局与视觉定稿",
    items: [
      { type: "added", text: "三种布局原型对比，选定「日期列 + 列内交错」" },
      { type: "improved", text: "分类色只出现在圆点和徽章上，避免整张卡片变花" },
      { type: "fixed", text: "缩放后文字发虚 —— 改为整层 transform，不再逐字改字号" }
    ]
  },
  {
    version: "v0.1.0",
    date: "2026-11-27",
    title: "数据骨架",
    items: [
      { type: "added", text: "ENTRIES / RELEASES 两个数组的结构定稿" },
      { type: "added", text: "五个分类：产出、想法、素材、待办、迭代" }
    ]
  }
];
