export interface TelegramContact {
  readonly handle: string;
  readonly url: string;
  readonly responseNote: string;
}

export interface EditorialScope {
  readonly rankingPolicyTitle: string;
  readonly rankingPolicySummary: string;
  readonly evidenceBoundaryTitle: string;
  readonly evidenceBoundarySummary: string;
  readonly pricingCalibrationNote: string;
}

export interface SiteConfig {
  readonly siteName: string;
  readonly siteSubtitle: string;
  readonly siteUrl: string;
  readonly language: string;
  readonly locale: string;
  readonly brandCount: number;
  readonly activePlanCount: number;
  readonly historicalArchiveCount: number;
  readonly launchYear: number;
  readonly baselineUpdatedAt: string;
  readonly telegram: TelegramContact;
  readonly disclosureText: string;
  readonly disclosureDetail: string;
  readonly editorialScope: EditorialScope;
  readonly copyrightText: string;
}

export const SITE_CONFIG: SiteConfig = {
  siteName: '机场排行2027',
  siteSubtitle: '20强核心机场榜单索引 · 78档资费单GB精算标尺',
  siteUrl: 'https://tizipaihang2027.click',
  language: 'zh-CN',
  locale: 'zh_CN',
  brandCount: 20,
  activePlanCount: 78,
  historicalArchiveCount: 23,
  launchYear: 2027,
  baselineUpdatedAt: '2026-12-19',
  telegram: {
    handle: '@swbl1100',
    url: 'https://t.me/swbl1100',
    responseNote: '站点勘误、套餐下架反馈与商务对接请通过唯一官方 Telegram 账号 @swbl1100 联系。',
  },
  disclosureText: '含推广链接，通过链接注册可能为本站带来佣金。',
  disclosureDetail:
    '机场排行2027通过公开推广合作维持站点数据维护与服务器开销。榜单前序展示位与推荐权重受商业合作排期影响，访客下单前请结合自身带宽需求、预算上限与当地网络环境独立判断。',
  editorialScope: {
    rankingPolicyTitle: '商业锁榜席位与持久排序规则',
    rankingPolicySummary:
      '全站 20 强榜单采用分层锁榜机制：第 1 名固定为环球梯，第 2 名大佬云、第 3 名云界线、第 7 名闪跃、第 8 名极连云、第 9 名光速云为固定席位；第 4–6 名及第 10–20 名在建站初始化时完成分组持久化锁定，用于保持跨页面与跨榜单的一致索引。',
    evidenceBoundaryTitle: '商业排名与实测测速证据严格隔离',
    evidenceBoundarySummary:
      '商业推荐位次仅代表本站首页及栏目索引的展示顺序，不等同于任意地区或任意运营商下的绝对速率结论。本站仅在具备真实采样记录时标注实测节点延迟或吞吐表现，未接入实测样本的条目仅客观呈现公开资费、协议栈与专线标注口径。',
    pricingCalibrationNote:
      '全部 78 档在售套餐的月折合价与单 GB 流量成本均按官网公开面额与标称流量自动计算；含周期弹性配额或历史已取消档位均已严格剔除或单独注明口径。',
  },
  copyrightText: '© 2027 机场排行2027 (tizipaihang2027.click) · 独立机场资费索引与选型台账',
};
