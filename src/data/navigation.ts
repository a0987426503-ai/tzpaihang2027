export interface NavChildItem {
  readonly label: string;
  readonly href: string;
  readonly note: string;
}

export interface PrimaryNavItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly description: string;
  readonly children: readonly NavChildItem[];
}

export interface FooterLinkItem {
  readonly label: string;
  readonly href: string;
  readonly isExternal?: boolean;
}

export interface FooterSection {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly links: readonly FooterLinkItem[];
}

export const PRIMARY_NAV: readonly PrimaryNavItem[] = [
  {
    id: 'rankings',
    label: '排行榜单',
    href: '/rankings/',
    description: '2027 核心 20 强机场索引席位与阶梯对比总表',
    children: [
      {
        label: '2027 完整 20 强总榜',
        href: '/rankings/',
        note: '按锁榜席位与专线类型筛选全部 20 家核心机场',
      },
      {
        label: '20 强品牌档案库',
        href: '/brands/',
        note: '逐一查看各品牌协议架构、套餐明细与专属优惠码',
      },
      {
        label: '多品牌并排横评',
        href: '/compare/',
        note: '横向对照不同梯队的月付门槛、专线制式与年付单价',
      },
    ],
  },
  {
    id: 'huanqiuti',
    label: '环球梯专题',
    href: '/huanqiuti/',
    description: '第 1 名锁榜品牌环球梯 10 档在售方案与专属优惠码 HQ66 深度拆解',
    children: [
      {
        label: '环球梯主推专题页',
        href: '/huanqiuti/',
        note: '学生年付、轻享月付至海量不限时包一站式导览',
      },
      {
        label: '环球梯品牌完整档案',
        href: '/brands/huanqiuti/',
        note: '查看 10 档在售套餐逐档单 GB 成本与 10 问精解',
      },
      {
        label: '月付 vs 年付精算专题',
        href: '/topics/monthly-vs-annual/',
        note: '量化测算月付灵活性与年付折合月费的盈亏平衡点',
      },
    ],
  },
  {
    id: 'plans-compare',
    label: '套餐与横评',
    href: '/plans/',
    description: '全站 78 档在售套餐按单 GB 成本、周期与流量上限实时排位',
    children: [
      {
        label: '78 档资费全量精算表',
        href: '/plans/',
        note: '覆盖月付、年付、不限时流量包与弹性年包全部在售档位',
      },
      {
        label: '重点梯队深度横评',
        href: '/compare/',
        note: '对比前排主力机场的协议兼容性与多端流媒体定位',
      },
      {
        label: '不限时备用流量包指南',
        href: '/topics/onetime-backup-plans/',
        note: '低频差旅与双机场容灾场景下的买断包性价比剖析',
      },
    ],
  },
  {
    id: 'tools',
    label: '精算工具',
    href: '/tools/calculator/',
    description: '用量化参数替代盲选，按月均流量与预算秒算最优机场',
    children: [
      {
        label: '单 GB 资费精算器',
        href: '/tools/calculator/',
        note: '输入月流量需求与使用周期，实时排序最省钱的在售套餐',
      },
      {
        label: '机场需求智能匹配器',
        href: '/tools/matcher/',
        note: '按预算区间、协议偏好与设备数量匹配候选品牌',
      },
      {
        label: '全站品牌与资费检索',
        href: '/search/',
        note: '即时检索 20 强品牌、优惠码、客户端指南与专题词条',
      },
    ],
  },
  {
    id: 'guides',
    label: '指南与客户端',
    href: '/topics/',
    description: '六大决策专题、八大主流客户端教程、200 篇已发布文章与全站 FAQ 中心',
    children: [
      {
        label: '六大核心选型专题',
        href: '/topics/',
        note: '专线原理、流媒体 AI 场景、优惠码台账与避坑清单',
      },
      {
        label: '八大主流客户端指南',
        href: '/clients/',
        note: 'Clash Verge Rev、Shadowrocket、sing-box 等导入要点',
      },
      {
        label: '200 篇正式文章库',
        href: '/articles/',
        note: 'PH-001 至 PH-200 共 200 篇正式文章已全部发布',
      },
      {
        label: '全站 FAQ 中心（2,256 条）',
        href: '/faq/',
        note: '分类直达文章、品牌、首页及通用采购排障问答',
      },
    ],
  },
  {
    id: 'methodology',
    label: '方法与联系',
    href: '/methodology/',
    description: '榜单编排逻辑、合规推广披露与 Telegram 唯一联系通道',
    children: [
      {
        label: '榜单编制方法论',
        href: '/methodology/',
        note: '了解商业排位锁定规则与资费精算口径',
      },
      {
        label: '全站常见问题总库',
        href: '/faq/',
        note: '集中解答选型决策、协议差异与计费规则疑问',
      },
      {
        label: '关于梯子排行2027',
        href: '/about/',
        note: '平台定位、历史停运档案收录原则与更新周期',
      },
      {
        label: '联系与勘误 (@swbl1100)',
        href: '/contact/',
        note: '唯一指定 Telegram 渠道与套餐信息修正反馈入口',
      },
    ],
  },
];

export const FOOTER_SECTIONS: readonly FooterSection[] = [
  {
    id: 'brand-positioning',
    title: '品牌索引与定位',
    summary: '平台编辑边界与核心品牌目录',
    links: [
      { label: '关于梯子排行2027', href: '/about/' },
      { label: '榜单方法论与披露', href: '/methodology/' },
      { label: '2027 核心 20 强总榜', href: '/rankings/' },
      { label: '全部 20 家品牌档案', href: '/brands/' },
    ],
  },
  {
    id: 'locked-rankings',
    title: '2027 锁定榜单',
    summary: '固定前列席位快速直达',
    links: [
      { label: '20 强梯队完整排位', href: '/rankings/' },
      { label: 'No.1 环球梯档案', href: '/brands/huanqiuti/' },
      { label: 'No.2 大佬云档案', href: '/brands/dalaoyun/' },
      { label: 'No.3 云界线档案', href: '/brands/yunjixiexian/' },
    ],
  },
  {
    id: 'huanqiuti-pillar',
    title: '环球梯主推专题',
    summary: '第 1 名全系 10 档套餐精解',
    links: [
      { label: '环球梯主推专题页', href: '/huanqiuti/' },
      { label: '环球梯 10 档资费详情', href: '/brands/huanqiuti/' },
      { label: '月付 vs 年付精算策略', href: '/topics/monthly-vs-annual/' },
      { label: '不限时备用流量包专题', href: '/topics/onetime-backup-plans/' },
    ],
  },
  {
    id: 'pricing-compare',
    title: '资费比较与横评',
    summary: '78 档套餐透明折算与折扣口令',
    links: [
      { label: '78 档资费全量表', href: '/plans/' },
      { label: '20 强核心横评对照', href: '/compare/' },
      { label: '优惠码与口令核验台账', href: '/topics/promo-codes-ledger/' },
      { label: 'No.7 闪跃弹性套餐档案', href: '/brands/shanyue/' },
    ],
  },
  {
    id: 'calculators-tools',
    title: '选型精算工具',
    summary: '量化算账与交互筛选辅助',
    links: [
      { label: '单 GB 资费精算器', href: '/tools/calculator/' },
      { label: '需求智能选型器', href: '/tools/matcher/' },
      { label: '全站关键词检索', href: '/search/' },
      { label: '流媒体与 AI 使用指南', href: '/topics/ai-streaming-guide/' },
    ],
  },
  {
    id: 'clients-network',
    title: '客户端与线路指南',
    summary: '主流客户端与专线协议解析',
    links: [
      { label: '八大客户端适配总览', href: '/clients/' },
      { label: 'IEPL 与 IPLC 专线解析', href: '/topics/iepl-iplc-lines/' },
      { label: '机场避坑与风控清单', href: '/topics/airport-risk-checklist/' },
      { label: '六大深度专题目录', href: '/topics/' },
    ],
  },
  {
    id: 'content-roadmap',
    title: '200篇规划与问答',
    summary: '内容蓝图与细分性价比品牌',
    links: [
      { label: '200 篇正式文章库', href: '/articles/' },
      { label: '全站高频问答中心', href: '/faq/' },
      { label: 'No.8 极连云入门月付', href: '/brands/jilianyun/' },
      { label: 'No.9 光速云官网档案', href: '/brands/guangsuyun/' },
    ],
  },
  {
    id: 'contact-compliance',
    title: '联系与合规声明',
    summary: '官方 Telegram @swbl1100 与披露',
    links: [
      { label: '站点联系与纠错页', href: '/contact/' },
      { label: 'Telegram @swbl1100', href: 'https://t.me/swbl1100', isExternal: true },
      { label: '编辑口径与推广披露', href: '/methodology/' },
      { label: '平台定位与免责声明', href: '/about/' },
    ],
  },
];
