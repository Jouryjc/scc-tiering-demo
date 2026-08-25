/* ============================================================
   SCC 分级调度演示 —— 模拟数据层（全部为演示用虚构数据）
   ============================================================ */

// ---------- 层级 / 资源池元数据 ----------
const TIER_META = {
  L1: { name: '核心应用', color: '#F5A623', short: '金', desc: '资源预留 · 反亲和 · 故障秒级重建' },
  L2: { name: '一般应用', color: '#4C7FE8', short: '银', desc: '标准资源池 · 自动迁移恢复' },
  L3: { name: '测试开发', color: '#94A0B4', short: '铜', desc: '高密度超售 · 允许抢占降级' },
};

const POOL_META = {
  gold:   { name: '金池 · 高性能预留', color: '#F5A623', desc: 'L1 专属 · 预留资源 · 反亲和', util: 55 },
  silver: { name: '银池 · 标准资源',     color: '#4C7FE8', desc: 'L1 溢出 + L2 常规负载', util: 48 },
  bronze: { name: '铜池 · 高密度超售',   color: '#A87C4F', desc: 'L3 专属 · 超售比 1:4', util: 72 },
};

// ---------- 应用清单 ----------
const APPS = [
  { id: 'app01', name: '核心交易系统',   tier: 'L1', vms: 8  },
  { id: 'app02', name: '统一支付平台',   tier: 'L1', vms: 6  },
  { id: 'app03', name: '核心数据库集群', tier: 'L1', vms: 10 },
  { id: 'app04', name: '风控决策引擎',   tier: 'L1', vms: 4  },
  { id: 'app05', name: '订单中心',       tier: 'L2', vms: 6  },
  { id: 'app06', name: '客户关系管理',   tier: 'L2', vms: 4  },
  { id: 'app07', name: '供应链管理',     tier: 'L2', vms: 5  },
  { id: 'app08', name: '报表分析平台',   tier: 'L2', vms: 6  },
  { id: 'app09', name: '消息推送服务',   tier: 'L2', vms: 4  },
  { id: 'app10', name: '门户网站',       tier: 'L2', vms: 3  },
  { id: 'app11', name: '测试环境-交易',  tier: 'L3', vms: 8  },
  { id: 'app12', name: '开发环境-支付',  tier: 'L3', vms: 6  },
  { id: 'app13', name: 'UAT 验收环境',   tier: 'L3', vms: 5  },
  { id: 'app14', name: '数据探索沙箱',   tier: 'L3', vms: 4  },
  { id: 'app15', name: '自动化构建集群', tier: 'L3', vms: 6  },
];

// ---------- 演示关键设定 ----------
const FAULT_HOST_ID = 'silver-07';   // 演练目标宿主机

// 故意溢出到 silver-07 的负载（让演练有 L1/L2/L3 混合故事）
const SPILL_TO_FAULT_HOST = {
  '核心数据库集群': 2,   // L1 溢出
  '统一支付平台': 1,     // L1 溢出
  '订单中心': 2,         // L2
  '消息推送服务': 2,     // L2
  '测试环境-交易': 2,    // L3 溢出（抢占降级故事）
};

const UNGRADED = {
  hosts: 22, cpuUtil: 32, memUtil: 34,
  powerCostYear: 960000,      // 年电费（元）
  outageSeconds: 276,         // 4 分 36 秒
  outageLoss: 2180000,        // 预估损失（元）
  vmCostYear: 3100,           // 单 VM 年成本（元）
};
const GRADED = {
  hosts: 16, cpuUtil: 57, memUtil: 62,
  powerCostYear: 700000,
  outageSeconds: 0,
  outageLoss: 0,
  recoverL1Seconds: 2.3,
  vmCostYear: 2150,
  saveTotalYear: 1842000,
};

// ---------- 初始事件流 ----------
const INITIAL_EVENTS = [
  { t: '14:26:41', type: '迁移', app: '报表分析平台', tier: 'L2', from: 'silver-03', to: 'silver-09', reason: '资源均衡 · 银池负载重算' },
  { t: '14:21:07', type: '重算', app: '全量应用', tier: '—', from: '—', to: '—', reason: '策略变更：L3 超售比 1:3 → 1:4' },
  { t: '14:15:52', type: '抢占', app: '数据探索沙箱', tier: 'L3', from: 'bronze-02', to: '等待队列', reason: '银池资源紧张 · 低层级优先让路' },
  { t: '14:09:33', type: '迁移', app: '门户网站', tier: 'L2', from: 'silver-05', to: 'silver-08', reason: '宿主机计划维护' },
  { t: '13:58:19', type: '重建', app: '核心交易系统', tier: 'L1', from: 'gold-02', to: 'gold-03', reason: '宿主机异常 · L1 预留资源秒级重建' },
];

// 故障注入后追加的事件
const FAULT_EVENTS = [
  { t: '14:32:05', type: '重建', app: '核心数据库集群', tier: 'L1', from: 'silver-07', to: 'gold-01', reason: '宿主机故障 · L1 预留资源秒级重建' },
  { t: '14:32:05', type: '重建', app: '核心数据库集群', tier: 'L1', from: 'silver-07', to: 'gold-02', reason: '宿主机故障 · L1 预留资源秒级重建' },
  { t: '14:32:06', type: '重建', app: '统一支付平台', tier: 'L1', from: 'silver-07', to: 'gold-03', reason: '宿主机故障 · L1 预留资源秒级重建' },
  { t: '14:32:12', type: '迁移', app: '订单中心', tier: 'L2', from: 'silver-07', to: 'silver-11', reason: '宿主机故障 · L2 自动迁移' },
  { t: '14:32:12', type: '迁移', app: '消息推送服务', tier: 'L2', from: 'silver-07', to: 'silver-10', reason: '宿主机故障 · L2 自动迁移' },
  { t: '14:32:18', type: '抢占', app: '测试环境-交易', tier: 'L3', from: 'silver-07', to: '等待队列', reason: '资源紧张 · L3 排队等待回收' },
  { t: '14:32:21', type: '完成', app: '核心业务集群', tier: '—', from: '—', to: '—', reason: '演练完成 · 核心业务零中断 · SLA 99.99%' },
];

// ---------- 调度规则示例 ----------
const SCHEDULE_RULES = [
  { if: '应用层级 = L1', then: '预留 20% 资源 · 反亲和部署 · 故障秒级重建' },
  { if: '宿主机故障', then: 'L1 秒级重建 → L2 自动迁移 → L3 排队等待' },
  { if: '资源紧张', then: '抢占 L3 低优先级 · 保障 L1/L2 配额' },
  { if: '负载高峰（CPU > 80%）', then: 'L3 超售比自动收紧 · 触发全局重算' },
];

// ---------- 概念速览 ----------
const CONCEPTS = [
  { name: 'L1 核心应用', color: '#F5A623', desc: '交易/支付/数据库，预留资源，故障优先恢复' },
  { name: 'L2 一般应用', color: '#4C7FE8', desc: '订单/CRM 等，标准资源池，自动迁移' },
  { name: 'L3 测试开发', color: '#94A0B4', desc: '高密度合并 + 超售，允许抢占降级' },
  { name: '金池', color: '#F5A623', desc: '高性能主机，为 L1 预留专属资源' },
  { name: '银池', color: '#4C7FE8', desc: '标准主机，承载 L1 溢出与 L2 负载' },
  { name: '铜池', color: '#A87C4F', desc: '高密度主机，L3 专属，超售比 1:4' },
];

// ---------- 确定性伪随机（主机利用率等） ----------
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hostUtil(hostId, pool) {
  const rand = mulberry32(hostId.split('').reduce((a, c) => a + c.charCodeAt(0) * 7, 131));
  const range = { gold: [48, 64], silver: [38, 56], bronze: [64, 82] }[pool];
  return Math.round(range[0] + rand() * (range[1] - range[0]));
}

// ---------- 构建初始状态 ----------
function buildState() {
  const hosts = [];
  const makeHost = (id, pool) => ({ id, pool, util: hostUtil(id, pool), vms: [] });
  for (let i = 1; i <= 3; i++) hosts.push(makeHost('gold-0' + i, 'gold'));
  for (let i = 1; i <= 8; i++) hosts.push(makeHost('silver-0' + i, 'silver'));
  for (let i = 1; i <= 5; i++) hosts.push(makeHost('bronze-0' + i, 'bronze'));

  const poolOf = { L1: 'gold', L2: 'silver', L3: 'bronze' };
  const idx = { gold: 0, silver: 0, bronze: 0 };

  APPS.forEach((app) => {
    let spillLeft = SPILL_TO_FAULT_HOST[app.name] || 0;
    for (let i = 0; i < app.vms; i++) {
      let host;
      if (spillLeft > 0) {
        host = hosts.find((h) => h.id === FAULT_HOST_ID);
        spillLeft--;
      } else {
        const pool = poolOf[app.tier];
        const poolHosts = hosts.filter((h) => h.pool === pool);
        host = poolHosts[idx[pool]++ % poolHosts.length];
      }
      host.vms.push({ app: app.name, tier: app.tier });
    }
  });

  return {
    apps: APPS.map((a) => ({ ...a })),
    hosts,
    events: INITIAL_EVENTS.map((e) => ({ ...e })),
    queue: [],
    faultInjected: false,
    faultDone: false,
  };
}
