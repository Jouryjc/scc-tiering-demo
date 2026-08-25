/* ============================================================
   SCC 分级调度演示 —— 交互逻辑层
   ============================================================ */

// ---------- 全局状态 ----------
let state = null;
let drillTimers = [];
let draggedAppId = null;

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => '¥' + Math.round(v).toLocaleString('zh-CN');
const wan = (v) => (v >= 10000 ? (v / 10000).toFixed(1) + ' 万' : money(v));

function later(fn, ms) {
  drillTimers.push(setTimeout(fn, ms));
}

// ---------- Toast ----------
function toast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = msg;
  $('#toastWrap').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2600);
}

// ---------- 数字滚动 ----------
function roll(el, from, to, dur = 800, fmt = (v) => Math.round(v).toLocaleString('zh-CN')) {
  const t0 = performance.now();
  function step(t) {
    const p = Math.min(1, (t - t0) / dur);
    const v = from + (to - from) * (1 - Math.pow(1 - p, 3));
    el.textContent = fmt(v);
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ---------- 路由 ----------
const SCREENS = { guide: '演示导览', overview: '全局总览', drill: '故障演练', cost: '成本对比', policy: '策略配置', audit: '调度记录' };

function switchScreen(id) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + id));
  $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.screen === id));
  $('#crumb').innerHTML = '智能调度中心 / <b>' + SCREENS[id] + '</b>';
  if (id === 'drill') $('#content').scrollTop = 0;
}

// ---------- 通用组件 ----------
function hostCardHTML(host, opts = {}) {
  const poolColor = POOL_META[host.pool].color;
  const counts = { L1: 0, L2: 0, L3: 0 };
  host.vms.forEach((v) => counts[v.tier]++);
  const chips = ['L1', 'L2', 'L3'].filter((t) => counts[t] > 0)
    .map((t) => '<span class="vmchip"><i style="background:' + TIER_META[t].color + '"></i>' + counts[t] + '</span>').join('');
  const failed = opts.failed ? ' failed' : '';
  const flag = opts.failed ? '<span class="fail-flag">已故障</span>' : '';
  const tag = opts.target && !opts.failed ? '<span class="tag"> · 演练目标</span>' : '';
  return '<div class="host-card' + failed + '" data-host="' + host.id + '">' + flag +
    '<div class="host-name">' + esc(host.id) + tag + '</div>' +
    '<div class="util-bar"><div class="util-fill" style="width:' + host.util + '%;background:' + poolColor + '"></div></div>' +
    '<div class="vm-dots">' + (chips || '<span class="muted" style="font-size:10px">空载</span>') + '</div></div>';
}

function makeGauge(valuePct) {
  const deg = -85 + valuePct * 1.7;
  return '<div class="gauge-wrap">' +
    '<svg viewBox="0 0 120 74" width="172">' +
    '<path d="M12,64 A46,46 0 0 1 108,64" fill="none" stroke="#EDF1F7" stroke-width="10" stroke-linecap="round"/>' +
    '<path d="M12,64 A46,46 0 0 1 108,64" fill="none" stroke="#23A55A" stroke-width="10" stroke-linecap="round" pathLength="100" stroke-dasharray="' + valuePct.toFixed(1) + ' 100"/>' +
    '<g class="gauge-needle" transform="rotate(' + deg.toFixed(1) + ' 60 64)"><line x1="60" y1="64" x2="60" y2="22" stroke="#1F2D3D" stroke-width="2.5" stroke-linecap="round"/></g>' +
    '<circle cx="60" cy="64" r="4.5" fill="#1F2D3D"/>' +
    '</svg>' +
    '<div class="gauge-value">' + valuePct.toFixed(2) + '%</div>' +
    '<div class="gauge-label">目标 SLA ≥ 99.95%</div></div>';
}

const TYPE_COLOR = { 重建: '#D63A3A', 迁移: '#2D5BC7', 抢占: '#B26A00', 重算: '#8E44AD', 完成: '#1E8B4C' };

function feedItemHTML(e) {
  const color = TYPE_COLOR[e.type] || '#5A6B82';
  const tier = e.tier && e.tier !== '—' ? '<span class="tier-tag ' + e.tier + '" style="margin-right:4px">' + e.tier + '</span>' : '';
  const route = (e.from === '—' && e.to === '—') ? '' : e.from + ' → ' + e.to + ' · ';
  return '<div class="feed-item"><span class="feed-time">' + e.t + '</span>' +
    '<span class="feed-type" style="color:' + color + '">' + e.type + '</span>' +
    '<span class="feed-text">' + tier + '<b>' + esc(e.app) + '</b> · ' + route + esc(e.reason) + '</span></div>';
}

function renderFeed(container, events) {
  container.innerHTML = events.map(feedItemHTML).join('');
}

// ============ ① 导览页 ============
function renderGuide() {
  $('#conceptRow').innerHTML = CONCEPTS.map((c) =>
    '<div class="concept-item"><div class="c-head"><span class="dot" style="background:' + c.color + '"></span>' + c.name + '</div>' +
    '<div class="c-desc">' + c.desc + '</div></div>'
  ).join('');
}

// ============ ② 总览页 ============
function vmTotal() {
  return state.apps.reduce((s, a) => s + a.vms, 0);
}

function renderStats() {
  const tierCount = { L1: 0, L2: 0, L3: 0 };
  state.apps.forEach((a) => tierCount[a.tier]++);
  const stats = [
    { n: state.apps.length, label: '应用总数', sub: 'L1 ' + tierCount.L1 + ' · L2 ' + tierCount.L2 + ' · L3 ' + tierCount.L3, cls: '' },
    { n: vmTotal(), label: '虚拟机总数', sub: '按层级自动装箱', cls: '' },
    { n: state.hosts.length, label: '物理主机', sub: '金 ' + state.hosts.filter((h) => h.pool === 'gold').length + ' · 银 ' + state.hosts.filter((h) => h.pool === 'silver').length + ' · 铜 ' + state.hosts.filter((h) => h.pool === 'bronze').length, cls: '' },
    { n: GRADED.cpuUtil, label: '整体 CPU 利用率', sub: '无分级仅 ' + UNGRADED.cpuUtil + '%', cls: 'ok' },
    { n: GRADED.memUtil, label: '整体内存利用率', sub: '无分级仅 ' + UNGRADED.memUtil + '%', cls: 'ok' },
    { n: 99.99, label: '核心业务 SLA', sub: '目标 ≥ 99.95%', cls: 'ok' },
  ];
  $('#statRow').innerHTML = stats.map((s) =>
    '<div class="stat-card"><div class="stat-num ' + s.cls + '">' + s.n.toLocaleString('zh-CN') + (s.n === 99.99 ? '%' : '') + '</div>' +
    '<div class="stat-label">' + s.label + '</div><div class="stat-sub">' + s.sub + '</div></div>'
  ).join('');
}

function renderTierList() {
  $('#tierList').innerHTML = ['L1', 'L2', 'L3'].map((tier) => {
    const apps = state.apps.filter((a) => a.tier === tier);
    return '<div class="tier-block"><div class="tier-head">' +
      '<span class="dot" style="background:' + TIER_META[tier].color + '"></span>' + TIER_META[tier].name +
      '<span class="cnt">' + apps.length + ' 个应用</span></div>' +
      '<div class="tier-body ' + tier.toLowerCase() + '">' +
      apps.map((a) => '<div class="app-row"><span class="dot" style="background:' + TIER_META[tier].color + '"></span>' + esc(a.name) +
        '<span class="vm-count">' + a.vms + ' VM</span></div>').join('') +
      '</div></div>';
  }).join('');
}

function renderPoolView(container, opts = {}) {
  container.innerHTML = Object.keys(POOL_META).map((pool) => {
    const hosts = state.hosts.filter((h) => h.pool === pool);
    return '<div class="pool-block"><div class="pool-head">' +
      '<span class="dot" style="background:' + POOL_META[pool].color + '"></span>' + POOL_META[pool].name +
      '<span class="p-desc">' + POOL_META[pool].desc + '</span><span class="p-desc" style="margin-left:auto">利用率 ' + POOL_META[pool].util + '%</span></div>' +
      '<div class="host-grid">' + hosts.map((h) => hostCardHTML(h, {
        failed: opts.failed && h.id === FAULT_HOST_ID,
        target: opts.target && h.id === FAULT_HOST_ID && !state.faultInjected,
      })).join('') + '</div></div>';
  }).join('');
}

function renderOverview() {
  renderStats();
  renderTierList();
  renderPoolView($('#poolView'));
  $('#ovGauge').innerHTML = makeGauge(99.99);
  $('#ovEventStats').innerHTML =
    '<div class="event-stat"><span>今日迁移</span><b style="color:#2D5BC7">12</b></div>' +
    '<div class="event-stat"><span>今日抢占降级</span><b style="color:#B26A00">3</b></div>' +
    '<div class="event-stat"><span>今日故障重建</span><b style="color:#D63A3A">1</b></div>';
  renderFeed($('#ovFeed'), state.events.slice(0, 5));
}

// ============ ③ 故障演练页 ============
function renderDrillCurve() {
  $('#drillCurve').innerHTML =
    '<div class="curve-wrap">' +
    '<div class="curve-legend">' +
    '<span class="lg-bad"><i></i>无分级调度（历史回放）</span>' +
    '<span class="lg-good"><i></i>分级调度（实时）</span></div>' +
    '<svg viewBox="0 0 600 240">' +
    // 网格
    [0, 1000, 2000, 3000, 4000].map((ms) => {
      const y = 215 - (ms / 4000) * 175;
      return '<line x1="20" y1="' + y + '" x2="580" y2="' + y + '" stroke="#EDF1F7" stroke-width="1"/>' +
        '<text x="10" y="' + (y + 3) + '" font-size="10" fill="#8A97A8" text-anchor="end">' + ms + '</text>';
    }).join('') +
    '<line class="curve-fault-line" x1="300" y1="20" x2="300" y2="215"/>' +
    '<text x="300" y="14" font-size="10" fill="#F54A4A" text-anchor="middle" font-weight="600">⚡ 宿主机故障</text>' +
    '<path class="curve-base" d="M20,210 L580,210" stroke="#C9D2E0" stroke-width="2" stroke-dasharray="5 4" fill="none"/>' +
    '<path class="curve-bad" d="M20,210 L294,210 L300,49 L330,78 L370,118 L430,168 L520,204 L580,210" stroke="#F54A4A" stroke-width="2.5" fill="none" stroke-linejoin="round"/>' +
    '<path class="curve-good" d="M20,210 L294,210 L300,204 L306,210 L580,210" stroke="#23A55A" stroke-width="2.5" fill="none" stroke-linejoin="round"/>' +
    '</svg></div>';
  if (state.faultInjected) revealCurves(false);
}

function revealCurves(animate = true) {
  $$('#drillCurve .curve-bad, #drillCurve .curve-good').forEach((p) => {
    const len = p.getTotalLength();
    p.style.strokeDasharray = len;
    p.style.opacity = 1;
    p.style.strokeDashoffset = len;
    if (animate) {
      p.style.transition = 'stroke-dashoffset 1.5s ease';
      requestAnimationFrame(() => requestAnimationFrame(() => { p.style.strokeDashoffset = 0; }));
    } else {
      p.style.strokeDashoffset = 0;
    }
  });
}

function renderDrillQueue() {
  $('#drillQueue').innerHTML = state.queue.length
    ? state.queue.map((v, i) =>
        '<div class="queue-item"><span class="pulse-dot"></span><b>' + esc(v.app) + '</b> · 实例 ' + (i + 1) +
        '<span class="q-note">排队等待资源回收（预计 3 分钟）</span></div>').join('')
    : '<div class="empty">暂无排队 —— 注入故障后，L3 将被抢占降级至此</div>';
}

function renderLoss() {
  $('#lossPanel').innerHTML =
    '<div class="loss-grid">' +
    '<div class="loss-card bad"><div class="loss-head">无分级调度（历史回放）</div>' +
    '<div class="loss-num">中断 4 分 36 秒</div>' +
    '<div class="loss-rows">预估业务损失 <b>' + money(UNGRADED.outageLoss) + '</b><br>全部应用争抢资源重建 · 核心业务受损</div></div>' +
    '<div class="loss-card good"><div class="loss-head">分级调度（实时）</div>' +
    '<div class="loss-num">L1 恢复 <span id="recoverNum">' + (state.faultDone ? '2.3' : '0.0') + '</span> 秒</div>' +
    '<div class="loss-rows">业务中断 <b>0 秒</b> · 损失 <b>¥0</b><br>L1 预留秒级重建 · L2 自动迁移 · L3 排队</div></div></div>';
}

function renderDrillBanner() {
  const b = $('#drillBanner');
  const running = state.faultInjected && !state.faultDone;
  const done = state.faultDone;
  b.classList.toggle('done', done);
  $('#drillStatus').innerHTML = done
    ? '✅ 演练完成 · 核心业务零中断'
    : (running ? '🔴 故障注入中…' : '⚪ 演练就绪');
  $('#injectBtn').innerHTML = done
    ? '↺ 重新演练'
    : (running ? '🔄 演练进行中…' : '⚡ 注入宿主机故障');
  $('#injectBtn').disabled = running;
  b.querySelector('.drill-banner-left p').innerHTML = done
    ? '演练结果：<b>L1 秒级重建（2.3s）· L2 自动迁移 · L3 排队等待</b> —— 核心业务曲线零抖动'
    : '目标宿主机 <b id="drillTarget">' + FAULT_HOST_ID + '</b>（银池，承载 L1 溢出 + L2 + L3 混合负载）';
}

function renderDrill() {
  renderDrillBanner();
  renderPoolView($('#drillPools'), { failed: true, target: true });
  renderDrillQueue();
  renderDrillCurve();
  $('#drillGauge').innerHTML = makeGauge(99.99);
  renderLoss();
  // 演练进行中时，故障事件由动画序列逐条插入，先只渲染历史事件
  const skip = state.faultInjected ? FAULT_EVENTS.length : 0;
  renderFeed($('#drillFeed'), state.events.slice(skip, skip + 6));
}

// ---------- 飞迁动画 ----------
function flyDot(fromRect, toRect, color) {
  const d = document.createElement('div');
  d.className = 'fly-dot';
  d.style.background = color;
  d.style.color = color;
  const sx = fromRect.left + fromRect.width / 2 - 6.5;
  const sy = fromRect.top + fromRect.height / 2 - 6.5;
  const tx = toRect.left + toRect.width / 2 - 6.5;
  const ty = toRect.top + toRect.height / 2 - 6.5;
  d.style.left = sx + 'px';
  d.style.top = sy + 'px';
  $('#flyLayer').appendChild(d);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    d.style.transform = 'translate(' + (tx - sx) + 'px,' + (ty - sy) + 'px) scale(.4)';
    d.style.opacity = '.9';
  }));
  setTimeout(() => d.remove(), 720);
}

// ---------- 故障注入 ----------
function injectFault() {
  if (state.faultInjected) { resetDemo(true); return; }
  state.faultInjected = true;
  state.faultDone = false;

  // 1. 标记故障宿主机，收集其负载
  const fHost = state.hosts.find((h) => h.id === FAULT_HOST_ID);
  const victims = fHost.vms.slice();
  fHost.vms = [];
  const goldHosts = state.hosts.filter((h) => h.pool === 'gold');
  const silverHosts = state.hosts.filter((h) => h.pool === 'silver' && h.id !== FAULT_HOST_ID);
  const moves = [];
  let g = 0, s = 0;
  victims.forEach((vm) => {
    if (vm.tier === 'L1') { const t = goldHosts[g++ % goldHosts.length]; t.vms.push(vm); moves.push({ vm, toId: t.id }); }
    else if (vm.tier === 'L2') { const t = silverHosts[s++ % silverHosts.length]; t.vms.push(vm); moves.push({ vm, toId: t.id }); }
    else { state.queue.push(vm); moves.push({ vm, toId: 'QUEUE' }); }
  });

  // 2. 事件流更新（按时间正序逐个 unshift，最终最新事件在队首）
  FAULT_EVENTS.forEach((e) => state.events.unshift({ ...e }));

  // 3. 重绘
  renderDrill();
  revealCurves(true);

  // 4. 飞迁动画（按层级先后）
  const srcEl = $('#drillPools .host-card[data-host="' + FAULT_HOST_ID + '"]');
  const srcRect = srcEl.getBoundingClientRect();
  const flyByTier = { L1: 250, L2: 600, L3: 950 };
  moves.forEach((m) => {
    later(() => {
      let targetRect;
      if (m.toId === 'QUEUE') {
        targetRect = $('#drillQueue').getBoundingClientRect();
      } else {
        const el = $('#drillPools .host-card[data-host="' + m.toId + '"]');
        targetRect = el && el.getBoundingClientRect();
      }
      if (targetRect) flyDot(srcRect, targetRect, TIER_META[m.vm.tier].color);
    }, flyByTier[m.vm.tier]);
  });

  // 5. SLA 指针微动
  later(() => {
    const needle = $('#drillGauge .gauge-needle');
    if (needle) needle.setAttribute('transform', 'rotate(78 60 64)');
  }, 300);
  later(() => {
    const needle = $('#drillGauge .gauge-needle');
    if (needle) needle.setAttribute('transform', 'rotate(84.98 60 64)');
  }, 1300);

  // 6. 事件流逐条刷新（按时间顺序逐个 prepend，最终最新事件在顶部）
  FAULT_EVENTS.forEach((e, i) => {
    later(() => {
      const feed = $('#drillFeed');
      const item = document.createElement('div');
      item.innerHTML = feedItemHTML(e);
      feed.insertBefore(item.firstChild, feed.firstChild);
    }, 500 + i * 400);
  });

  // 7. 收尾
  later(() => {
    state.faultDone = true;
    renderDrillBanner();
    const rn = $('#recoverNum');
    if (rn) roll(rn, 0, 2.3, 900, (v) => v.toFixed(1));
    renderFeed($('#ovFeed'), state.events.slice(0, 5));
    renderAudit();
    toast('<b>演练完成</b>：L1 秒级重建 · L2 自动迁移 · L3 排队等待，核心业务零中断', 'ok');
  }, 2900);
}

// ============ ④ 成本对比页 ============
function renderCost() {
  const rows = [
    { label: '物理主机数量', bad: UNGRADED.hosts, good: GRADED.hosts, max: UNGRADED.hosts, fmt: (n) => n + ' 台' },
    { label: '整体 CPU 利用率', bad: UNGRADED.cpuUtil, good: GRADED.cpuUtil, max: 100, fmt: (n) => n + '%' },
    { label: '整体内存利用率', bad: UNGRADED.memUtil, good: GRADED.memUtil, max: 100, fmt: (n) => n + '%' },
    { label: '年电费', bad: UNGRADED.powerCostYear / 10000, good: GRADED.powerCostYear / 10000, max: UNGRADED.powerCostYear / 10000, fmt: (n) => '¥' + n.toFixed(1) + ' 万' },
    { label: '单虚拟机年成本', bad: UNGRADED.vmCostYear, good: GRADED.vmCostYear, max: UNGRADED.vmCostYear, fmt: (n) => '¥' + n.toLocaleString('zh-CN') },
  ];
  $('#costCompare').innerHTML = '<table class="cmp-table"><tbody>' + rows.map((r, i) =>
    '<tr><td class="metric">' + r.label + '</td>' +
    '<td class="bar-cell"><div class="cmp-bar bad"><i data-w="' + (r.bad / r.max * 100) + '"></i></div></td>' +
    '<td class="cmp-num bad">' + r.fmt(r.bad) + '</td>' +
    '<td class="bar-cell"><div class="cmp-bar good"><i data-w="' + (r.good / r.max * 100) + '"></i></div></td>' +
    '<td class="cmp-num good">' + r.fmt(r.good) + '</td></tr>'
  ).join('') + '</tbody></table>' +
    '<div class="cmp-table" style="display:flex;justify-content:space-between;padding-top:10px">' +
    '<span class="muted" style="padding-left:96px">◀ 无分级调度</span><span class="muted">分级调度 ▶</span></div>';

  $('#hostChart').innerHTML =
    '<div class="host-chart">' +
    '<div class="host-bar-col"><div class="host-bar"><i class="bad" data-h="120"></i></div><div class="host-bar-num bad">' + UNGRADED.hosts + '</div><div class="host-bar-label">无分级 · 台</div></div>' +
    '<div class="host-bar-col"><div class="host-bar"><i class="good" data-h="87"></i></div><div class="host-bar-num good">' + GRADED.hosts + '</div><div class="host-bar-label">分级调度 · 台</div></div>' +
    '</div>';

  // 触发柱状动画
  requestAnimationFrame(() => requestAnimationFrame(() => {
    $$('#costCompare .cmp-bar i').forEach((el) => { el.style.width = el.dataset.w + '%'; });
    $$('#hostChart .host-bar i').forEach((el) => { el.style.height = el.dataset.h + 'px'; });
  }));

  const saved = GRADED.saveTotalYear;
  $('#saveNum').textContent = money(saved);
  $('#saveSub').innerHTML = '主机 ' + UNGRADED.hosts + ' → ' + GRADED.hosts + ' 台 · 整体 CPU 利用率 ' + UNGRADED.cpuUtil + '% → ' + GRADED.cpuUtil + '%';
  roll($('#saveNum'), 0, saved, 1000, money);
}

function calcROI() {
  const vms = +$('#roiSliderVms').value;
  const core = +$('#roiSliderCore').value;
  const price = +$('#roiSliderPrice').value;
  $('#roiVms').textContent = vms.toLocaleString('zh-CN');
  $('#roiCore').textContent = core;
  $('#roiPrice').textContent = price.toFixed(2);

  const hostsU = Math.ceil(vms / 45);
  const density = 60 - Math.max(0, core - 20) * 0.5;
  const hostsG = Math.ceil(vms / density);
  const savedHosts = Math.max(0, hostsU - hostsG);
  const power = savedHosts * 0.4 * 8760 * price;
  const hw = savedHosts * 60000;
  const total = power + hw;

  $('#roiHosts').textContent = savedHosts;
  $('#roiTotal').textContent = wan(total);
  $('#roiPower').textContent = wan(power);
  window._roiResult = { vms, core, price, hostsU, hostsG, savedHosts, power, hw, total };
}

function renderROI() {
  $('#roiForm').innerHTML =
    '<div class="roi-row"><label>云主机规模（台）<b id="roiVms">2,000</b></label><input type="range" id="roiSliderVms" min="200" max="10000" step="100" value="2000"></div>' +
    '<div class="roi-row"><label>核心应用占比（%）<b id="roiCore">20</b></label><input type="range" id="roiSliderCore" min="5" max="40" step="1" value="20"></div>' +
    '<div class="roi-row"><label>电费单价（元/kWh）<b id="roiPrice">0.70</b></label><input type="range" id="roiSliderPrice" min="0.5" max="1.2" step="0.05" value="0.7"></div>';
  $('#roiOutput').innerHTML =
    '<div class="roi-item"><div class="v" id="roiHosts">-</div><div class="l">预计节省主机（台）</div></div>' +
    '<div class="roi-item"><div class="v" id="roiTotal">-</div><div class="l">年省总成本</div></div>' +
    '<div class="roi-item"><div class="v" id="roiPower">-</div><div class="l">其中年省电费</div></div>';
  ['roiSliderVms', 'roiSliderCore', 'roiSliderPrice'].forEach((id) => {
    $('#' + id).addEventListener('input', calcROI);
  });
  calcROI();
}

function showReport() {
  const r = window._roiResult;
  if (!r) return;
  $('#reportBody').innerHTML =
    '<div class="report-grid">' +
    '<div class="report-item"><div class="k">客户规模</div><div class="v blue">' + r.vms.toLocaleString('zh-CN') + ' 台</div></div>' +
    '<div class="report-item"><div class="k">核心应用占比</div><div class="v blue">' + r.core + '%</div></div>' +
    '<div class="report-item"><div class="k">预计节省主机</div><div class="v good">' + r.savedHosts + ' 台</div></div>' +
    '<div class="report-item"><div class="k">主机数变化</div><div class="v">' + r.hostsU + ' → ' + r.hostsG + ' 台</div></div>' +
    '<div class="report-item"><div class="k">年省电费</div><div class="v good">' + wan(r.power) + '</div></div>' +
    '<div class="report-item"><div class="k">年省总成本</div><div class="v good">' + wan(r.total) + '</div></div>' +
    '</div>' +
    '<div class="report-note">说明：按演示模型估算 —— 分级调度提升装箱密度（45 → ' + (r.hostsG ? (r.vms / r.hostsG).toFixed(0) : 60) + ' VM/主机），核心应用专属预留保障 SLA 99.99%；低层级高密度合并 + 超售回收空闲资源。核心占比越高，可超售的低层级资源越少，节省幅度相应收窄。实际收益以客户环境评估为准。</div>';
  $('#reportMask').classList.add('show');
}

function copyReport() {
  const r = window._roiResult;
  if (!r) return;
  const text = [
    '【SCC 托管云 · 分级调度价值对比报告】（演示数据）',
    '客户规模：' + r.vms.toLocaleString('zh-CN') + ' 台云主机，核心应用占比 ' + r.core + '%',
    '预计节省物理主机：' + r.savedHosts + ' 台（' + r.hostsU + ' → ' + r.hostsG + ' 台）',
    '年省电费：' + wan(r.power) + '，年省硬件折旧：' + wan(r.hw),
    '年省总成本：' + wan(r.total),
    '核心业务 SLA 保障：99.99%（资源预留 + 反亲和 + 故障秒级重建）',
  ].join('\n');
  const done = () => toast('报告已复制到剪贴板', 'ok');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); done(); } catch (e) { toast('复制失败，请手动选择文本', 'warn'); }
  ta.remove();
}

// ============ ⑤ 策略配置页 ============
function renderPolicy() {
  $('#policyCols').innerHTML = ['L1', 'L2', 'L3'].map((tier) => {
    const apps = state.apps.filter((a) => a.tier === tier);
    return '<div class="policy-col" data-tier="' + tier + '">' +
      '<div class="col-head"><span class="dot" style="background:' + TIER_META[tier].color + '"></span>' + TIER_META[tier].name +
      '<span class="cnt">' + apps.length + ' 个</span></div>' +
      '<div style="font-size:10px;color:#8A97A8;margin-bottom:8px">' + TIER_META[tier].desc + '</div>' +
      apps.map((a) =>
        '<div class="app-card" draggable="true" data-app="' + a.id + '" style="border-left-color:' + TIER_META[tier].color + '">' +
        '<div class="ac-head"><span class="dot" style="background:' + TIER_META[tier].color + '"></span>' + esc(a.name) +
        '<span class="grip">⠿</span></div><div class="ac-vm">' + a.vms + ' 台虚拟机</div></div>'
      ).join('') + '</div>';
  }).join('');

  // 拖拽事件
  $$('#policyCols .app-card').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      draggedAppId = card.dataset.app;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
  });
  $$('#policyCols .policy-col').forEach((col) => {
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      if (draggedAppId) moveAppTier(draggedAppId, col.dataset.tier);
      draggedAppId = null;
    });
  });
}

function moveAppTier(appId, newTier) {
  const app = state.apps.find((a) => a.id === appId);
  if (!app || app.tier === newTier) return;
  const oldTier = app.tier;
  app.tier = newTier;

  // 重新装箱：把该应用的所有 VM 迁到新层级对应资源池
  const poolOf = { L1: 'gold', L2: 'silver', L3: 'bronze' };
  const poolNameOf = { L1: '金池', L2: '银池', L3: '铜池' };
  const poolHosts = state.hosts.filter((h) => h.pool === poolOf[newTier]);
  const moved = [];
  state.hosts.forEach((h) => { h.vms = h.vms.filter((v) => { if (v.app === app.name) moved.push(v); return v.app !== app.name; }); });
  let i = 0;
  moved.forEach((vm) => poolHosts[i++ % poolHosts.length].vms.push(vm));

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const t = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
  state.events.unshift({ t, type: '重算', app: app.name, tier: newTier, from: '—', to: '—', reason: '策略变更：' + oldTier + ' → ' + newTier + '，触发全局重算' });
  if (moved.length) {
    state.events.unshift({ t, type: '迁移', app: app.name, tier: newTier, from: poolNameOf[oldTier], to: poolNameOf[newTier], reason: '按新层级重新装箱 · ' + moved.length + ' 台 VM' });
  }

  toast('<b>已调整「' + esc(app.name) + '」</b> ' + oldTier + ' → ' + newTier + '，正在重算全局调度方案…', 'warn');
  later(() => {
    toast('重算完成 · 生成 <b>' + moved.length + '</b> 条调度指令，策略已生效', 'ok');
  }, 1100);

  renderPolicy();
  renderTierList();
  renderStats();
  renderPoolView($('#poolView'));
  renderPoolView($('#drillPools'), { failed: true, target: true });
  renderAudit();
}

function renderStrategies() {
  const tiers = [
    { t: 'L1', rows: '<div class="strat-row"><span>资源预留比例</span><input type="range" min="10" max="50" value="20"><span class="v">20%</span></div>' +
      '<div class="strat-row"><span>反亲和部署</span><label class="switch"><input type="checkbox" checked><i></i></label></div>' +
      '<div class="strat-row"><span>故障优先恢复</span><label class="switch"><input type="checkbox" checked><i></i></label></div>' },
    { t: 'L2', rows: '<div class="strat-row"><span>自动迁移</span><label class="switch"><input type="checkbox" checked><i></i></label></div>' +
      '<div class="strat-row"><span>资源配额保护</span><label class="switch"><input type="checkbox" checked><i></i></label></div>' },
    { t: 'L3', rows: '<div class="strat-row"><span>允许抢占降级</span><label class="switch"><input type="checkbox" checked><i></i></label></div>' +
      '<div class="strat-row"><span>超售比</span><select><option>1:2</option><option>1:3</option><option selected>1:4</option></select></div>' +
      '<div class="strat-row"><span>空闲资源回收</span><label class="switch"><input type="checkbox" checked><i></i></label></div>' },
  ];
  $('#tierStrategies').innerHTML = tiers.map((s) =>
    '<div class="strategy-card"><div class="strategy-head"><span class="dot" style="background:' + TIER_META[s.t].color + '"></span>' + TIER_META[s.t].name +
    '<span class="s-desc">' + TIER_META[s.t].desc + '</span></div><div class="strategy-body">' + s.rows + '</div></div>'
  ).join('');

  $$('#tierStrategies input[type=range]').forEach((r) => {
    r.addEventListener('input', () => { r.parentElement.querySelector('.v').textContent = r.value + '%'; });
  });
  $$('#tierStrategies select, #tierStrategies input[type=checkbox]').forEach((el) => {
    el.addEventListener('change', () => toast('策略已保存，调度器将在下个调度周期生效', 'ok'));
  });

  $('#ruleList').innerHTML = SCHEDULE_RULES.map((r) =>
    '<div class="rule-item"><div class="rule-code">IF <span class="kw">' + esc(r.if) + '</span> THEN <span class="ac">' + esc(r.then) + '</span></div></div>'
  ).join('');
}

// ============ ⑥ 调度记录页 ============
const AUDIT_TYPES = ['全部', '迁移', '重建', '抢占', '重算', '完成'];
const TYPE_CHIP_CLS = { 迁移: 't-migrate', 重建: 't-rebuild', 抢占: 't-preempt', 重算: 't-replan', 完成: 't-done' };
let auditFilter = '全部';

function renderAudit() {
  $('#auditFilters').innerHTML = AUDIT_TYPES.map((t) => {
    const n = t === '全部' ? state.events.length : state.events.filter((e) => e.type === t).length;
    return '<span class="filter-chip' + (auditFilter === t ? ' active' : '') + '" data-type="' + t + '">' + t + ' <b>' + n + '</b></span>';
  }).join('');
  $$('#auditFilters .filter-chip').forEach((c) => {
    c.addEventListener('click', () => { auditFilter = c.dataset.type; renderAudit(); });
  });

  const list = state.events.filter((e) => auditFilter === '全部' || e.type === auditFilter);
  $('#auditBody').innerHTML = list.map((e) =>
    '<tr><td>' + e.t + '</td>' +
    '<td><span class="type-chip ' + (TYPE_CHIP_CLS[e.type] || '') + '">' + e.type + '</span></td>' +
    '<td><b>' + esc(e.app) + '</b></td>' +
    '<td>' + (e.tier === '—' ? '—' : '<span class="tier-tag ' + e.tier + '">' + e.tier + '</span>') + '</td>' +
    '<td class="muted">' + esc(e.from) + ' → ' + esc(e.to) + '</td>' +
    '<td class="muted">' + esc(e.reason) + '</td></tr>'
  ).join('');
}

// ============ 初始化 / 重置 ============
function renderAll() {
  renderGuide();
  renderOverview();
  renderDrill();
  renderCost();
  renderROI();
  renderPolicy();
  renderStrategies();
  renderAudit();
}

function resetDemo(keepDrillScreen) {
  drillTimers.forEach(clearTimeout);
  drillTimers = [];
  state = buildState();
  auditFilter = '全部';
  renderAll();
  if (keepDrillScreen) switchScreen('drill');
  toast('演示数据已重置', 'ok');
}

function bindEvents() {
  $$('#nav .nav-item').forEach((n) => n.addEventListener('click', () => switchScreen(n.dataset.screen)));
  $('#resetBtn').addEventListener('click', () => resetDemo(false));
  $('#injectBtn').addEventListener('click', injectFault);
  $('#reportBtn').addEventListener('click', showReport);
  $('#reportClose').addEventListener('click', () => $('#reportMask').classList.remove('show'));
  $('#reportCopy').addEventListener('click', copyReport);
  $('#reportMask').addEventListener('click', (e) => { if (e.target === $('#reportMask')) $('#reportMask').classList.remove('show'); });

  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) switchScreen(go.dataset.goto);
  });

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && $('#screen-drill').classList.contains('active') &&
        !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
      e.preventDefault();
      injectFault();
    }
  });
}

function init() {
  state = buildState();
  renderAll();
  bindEvents();
  switchScreen('guide');
}

init();
