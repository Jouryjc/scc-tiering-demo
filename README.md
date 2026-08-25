# SCC 托管云 · 分级调度价值演示（UI/UX 稿）

深信服托管云 SCC「应用分层 × 虚拟机分级调度」价值展示的**可点击高保真 HTML 原型**。
面向客户路演/售前 + 管理层汇报，仿深信服信服云控制台风格。全部数据为演示模拟数据。

## 快速开始

```bash
# 方式一：直接双击打开
open index.html

# 方式二：本地服务（推荐，剪贴板复制等 API 更稳定）
python3 -m http.server 8321
# 浏览器打开 http://127.0.0.1:8321/
```

## 线上部署（Cloudflare Pages）

生产地址：**https://scc-tiering-demo.pages.dev/**

```bash
# 改完代码后重新构建 dist 并部署
cp -R index.html css js dist/
npx wrangler pages deploy dist --project-name scc-tiering-demo
```

- 项目名 `scc-tiering-demo`，账号 `jouryjc0409@gmail.com`
- `dist/` 为部署目录（与源码同步时注意覆盖更新）
- 已在 Cloudflare 面板中可查看部署记录与回滚

## 演示剧本（15 分钟）

| 幕 | 屏幕 | 讲解要点 |
|---|---|---|
| 第一幕 · 概念 | 全局总览 | L1/L2/L3 分层 + 金/银/铜资源池 |
| 第二幕 · 炸点 | 故障演练 ⭐ | 点「注入宿主机故障」：L1 秒级重建、L2 自动迁移、L3 排队；对比无分级的 4 分 36 秒中断与 218 万损失（快捷键：空格） |
| 第三幕 · 算账 | 成本对比 | 主机 22→16 台、利用率 32%→57%，ROI 计算器输入客户规模实时出报告 |
| 彩蛋 | 策略配置 | 拖一个 L2 应用到 L1，看平台秒级重算全局调度 |
| 可信度 | 调度记录 | 每条调度决策可追溯 |

## 操作提示

- 顶部「一键重置演示」恢复全部初始状态
- 故障演练结束后，再点按钮或按空格可重新演练
- 成本对比页可「生成对比报告」并复制文本，方便售前留档

## 目录结构

```
scc-tiering-demo/
├── index.html        # 应用壳与 6 屏结构
├── css/style.css     # 仿深信服控制台主题
└── js/
    ├── data.js       # 模拟数据（应用/主机/事件/ROI 公式）
    └── app.js        # 路由、渲染、动画、交互
```

## 定制要点（改稿时先看这里）

- **业务数据**：`js/data.js` 顶部 —— `APPS`（应用清单）、`FAULT_HOST_ID`（演练目标主机）、`SPILL_TO_FAULT_HOST`（溢出到故障机的负载）、`UNGRADED`/`GRADED`（A/B 对比数字）
- **品牌色**：`css/style.css` 的 `:root` 变量（`--primary` 等）
- **剧本话术**：`index.html` 导览页文案、`js/data.js` 的 `SCHEDULE_RULES` 与事件 `reason`
- 若需接入真实数据，替换 `data.js` 的 `buildState()` 与 `app.js` 的渲染函数即可，结构已按「数据层 / 渲染层」分离
