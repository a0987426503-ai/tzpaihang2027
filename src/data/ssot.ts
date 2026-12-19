import { z } from 'zod';
import rankingsLockRaw from './rankings.lock.json';
import huanqiutiSsotRaw from './huanqiuti-ssot.json';
import brandsTier1Raw from './brands-1-10.json';
import brandsTier2Raw from './brands-11-20.json';
import historicalArchiveRaw from './historical-23-archive.json';

export const PlanCycleSchema = z.enum(['monthly', 'annual', 'onetime', 'custom']);
export type PlanCycle = z.infer<typeof PlanCycleSchema>;

export const LockRuleSchema = z.enum([
  'fixed_rank_1',
  'fixed_rank_2',
  'fixed_rank_3',
  'persisted_random_4_to_6',
  'fixed_rank_7',
  'fixed_rank_8',
  'fixed_rank_9',
  'persisted_random_10_to_20',
]);
export type LockRule = z.infer<typeof LockRuleSchema>;

export const PlanItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  cycle: PlanCycleSchema,
  priceCny: z.number().positive(),
  trafficGb: z.number().positive(),
  annualTotalGb: z.number().positive().optional(),
  billingNote: z.string().min(1),
});
export type PlanItem = z.infer<typeof PlanItemSchema>;

export const RankingEntrySchema = z.object({
  rank: z.number().int().min(1).max(20),
  slug: z.string().min(1),
  name: z.string().min(1),
  lockRule: LockRuleSchema,
});
export type RankingEntry = z.infer<typeof RankingEntrySchema>;

export const RankingsLockSchema = z.object({
  generatedAt: z.string().min(1),
  siteDomain: z.literal('https://tizipaihang2027.click/'),
  siteName: z.literal('机场排行2027'),
  policy: z.string().min(10),
  rankings: z.array(RankingEntrySchema).length(20),
});
export type RankingsLock = z.infer<typeof RankingsLockSchema>;

export const HuanqiutiSsotSchema = z.object({
  brandSlug: z.literal('huanqiuti'),
  brandName: z.literal('环球梯'),
  rank: z.literal(1),
  lockRule: z.literal('fixed_rank_1'),
  verifiedDate: z.literal('2026-12-19'),
  officialUrl: z.null(),
  affiliateUrl: z.literal('https://123pps01.huanqiutiaff.com/#/?code=j5VBUvw0'),
  inviteCode: z.literal('j5VBUvw0'),
  promoCode: z.literal('HQ66'),
  lineType: z.string().min(1),
  protocols: z.array(z.string().min(1)).min(1),
  banned15CnyPlanRemoved: z.literal(true),
  minMonthlyPriceCny: z.literal(19),
  activePlansCount: z.literal(10),
  activePlans: z.array(PlanItemSchema).length(10),
});
export type HuanqiutiSsot = z.infer<typeof HuanqiutiSsotSchema>;

export const BrandRawSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  rank: z.number().int().min(1).max(20),
  lockRule: LockRuleSchema,
  officialUrl: z.url().nullable(),
  affiliateUrl: z.url(),
  inviteCode: z.string().min(1),
  promoCode: z.string().min(1).nullable(),
  lineType: z.string().min(1),
  protocols: z.array(z.string().min(1)).min(1),
  tagline: z.string().min(10),
  summary: z.string().min(30),
  highlights: z.array(z.string().min(8)).min(3).max(4),
  cautions: z.array(z.string().min(8)).min(2),
  bestFor: z.array(z.string().min(8)).min(2).max(3),
  referenceDate: z.literal('2026-12'),
  plans: z.array(PlanItemSchema).min(1),
});
export type BrandRaw = z.infer<typeof BrandRawSchema>;

export const HistoricalArchiveSchema = z.object({
  schemaVersion: z.string().min(1),
  datasetVersion: z.literal('historical-23-archive'),
  isolated: z.literal(true),
  excludedFromActiveRankings: z.literal(true),
  activePromoInjectionAllowed: z.literal(false),
  policy: z.string().min(10),
  totalArchivedCount: z.literal(23),
  legacyExclusiveNames: z.array(z.string().min(1)).length(5),
  archivedBrands: z
    .array(
      z.object({
        historicalOrder: z.number().int().min(1).max(23),
        name: z.string().min(1),
        isolated: z.literal(true),
        excludedFromActiveRankings: z.literal(true),
      })
    )
    .length(23),
});
export type HistoricalArchive = z.infer<typeof HistoricalArchiveSchema>;

export interface EnrichedPlan extends PlanItem {
  brandSlug: string;
  brandName: string;
  rank: number;
  affiliateUrl: string;
  inviteCode: string;
  promoCode: string | null;
  lineType: string;
  protocols: string[];
  effectiveTotalGb: number;
  unitPriceCnyPerGb: number;
}

export interface BrandRecord extends Omit<BrandRaw, 'plans'> {
  plans: EnrichedPlan[];
  planCount: number;
  minMonthlyPrice: number | null;
  minAnnualPrice: number | null;
  minOnetimePrice: number | null;
  minUnitPricePerGb: number;
  maxTrafficGb: number;
}

export interface SsotSummary {
  siteName: string;
  siteDomain: string;
  verifiedDate: string;
  brandCount: number;
  planCount: number;
  huanqiutiPlanCount: number;
  huanqiutiMinMonthlyPrice: number;
  huanqiutiPromoCode: string;
  huanqiutiInviteCode: string;
  huanqiutiAffiliateUrl: string;
  historicalArchiveCount: number;
  minMonthlyPriceAcrossAll: number;
  minAnnualPriceAcrossAll: number;
  minUnitPriceAcrossAll: number;
}

export const RANKINGS_LOCK: RankingsLock = RankingsLockSchema.parse(rankingsLockRaw);
export const HUANQIUTI_SSOT: HuanqiutiSsot = HuanqiutiSsotSchema.parse(huanqiutiSsotRaw);
export const HISTORICAL_23_ARCHIVE: HistoricalArchive = HistoricalArchiveSchema.parse(historicalArchiveRaw);

const parsedTier1 = z.array(BrandRawSchema).length(10).parse(brandsTier1Raw);
const parsedTier2 = z.array(BrandRawSchema).length(10).parse(brandsTier2Raw);
const parsedAllBrandsRaw = [...parsedTier1, ...parsedTier2];

// Runtime invariants for ranking locks and brand integrity
if (RANKINGS_LOCK.rankings[0].slug !== 'huanqiuti' || RANKINGS_LOCK.rankings[0].name !== '环球梯') {
  throw new Error('SSOT invariant violation: Rank 1 must be 环球梯 (huanqiuti).');
}
if (RANKINGS_LOCK.rankings[1].slug !== 'dalaoyun') {
  throw new Error('SSOT invariant violation: Rank 2 must be dalaoyun.');
}
if (RANKINGS_LOCK.rankings[2].slug !== 'yunjixiexian') {
  throw new Error('SSOT invariant violation: Rank 3 must be yunjixiexian.');
}
const midTierSet = new Set(RANKINGS_LOCK.rankings.slice(3, 6).map((r) => r.slug));
for (const slug of ['shenxingjiasu', 'liulianyun', 'shandianshu']) {
  if (!midTierSet.has(slug)) {
    throw new Error(`SSOT invariant violation: Ranks 4-6 must include ${slug}.`);
  }
}
if (RANKINGS_LOCK.rankings[6].slug !== 'shanyue') {
  throw new Error('SSOT invariant violation: Rank 7 must be shanyue.');
}
if (RANKINGS_LOCK.rankings[7].slug !== 'jilianyun') {
  throw new Error('SSOT invariant violation: Rank 8 must be jilianyun.');
}
if (RANKINGS_LOCK.rankings[8].slug !== 'guangsuyun') {
  throw new Error('SSOT invariant violation: Rank 9 must be guangsuyun.');
}

const brandRawMap = new Map<string, BrandRaw>();
for (const brand of parsedAllBrandsRaw) {
  if (brandRawMap.has(brand.slug)) {
    throw new Error(`SSOT invariant violation: Duplicate brand slug "${brand.slug}".`);
  }
  brandRawMap.set(brand.slug, brand);
}

if (brandRawMap.size !== 20) {
  throw new Error(`SSOT invariant violation: Expected 20 unique brands, got ${brandRawMap.size}.`);
}

// Runtime invariant: Huanqiuti has 10 plans, minMonthlyPrice === 19, and NO 15 CNY plan
if (HUANQIUTI_SSOT.activePlans.length !== 10) {
  throw new Error('SSOT invariant violation: Huanqiuti must have exactly 10 active plans.');
}
for (const plan of HUANQIUTI_SSOT.activePlans) {
  if (plan.priceCny === 15) {
    throw new Error('SSOT invariant violation: Banned 15 CNY Huanqiuti plan detected.');
  }
}
const hqtMonthlyPrices = HUANQIUTI_SSOT.activePlans
  .filter((p) => p.cycle === 'monthly')
  .map((p) => p.priceCny);
const hqtMinMonthly = Math.min(...hqtMonthlyPrices);
if (hqtMinMonthly !== 19) {
  throw new Error(`SSOT invariant violation: Huanqiuti minMonthlyPrice must be 19, got ${hqtMinMonthly}.`);
}

export function getEffectiveTotalGb(
  plan: Pick<PlanItem, 'cycle' | 'trafficGb' | 'annualTotalGb'>
): number {
  if (plan.annualTotalGb && plan.annualTotalGb > 0) {
    return plan.annualTotalGb;
  }
  if (plan.cycle === 'annual') {
    return plan.trafficGb * 12;
  }
  return plan.trafficGb;
}

export function getUnitPriceCnyPerGb(
  plan: Pick<PlanItem, 'cycle' | 'priceCny' | 'trafficGb' | 'annualTotalGb'>
): number {
  const effectiveGb = getEffectiveTotalGb(plan);
  return Number((plan.priceCny / effectiveGb).toFixed(4));
}

export const ORDERED_BRANDS: BrandRecord[] = RANKINGS_LOCK.rankings.map((lockEntry) => {
  const raw = brandRawMap.get(lockEntry.slug);
  if (!raw) {
    throw new Error(`SSOT invariant violation: Missing brand record for "${lockEntry.slug}".`);
  }
  if (raw.rank !== lockEntry.rank || raw.lockRule !== lockEntry.lockRule || raw.name !== lockEntry.name) {
    throw new Error(`SSOT invariant violation: Mismatch between rankings.lock.json and brand "${lockEntry.slug}".`);
  }

  // Always source Huanqiuti plans from huanqiuti-ssot.json
  const sourcePlans = raw.slug === 'huanqiuti' ? HUANQIUTI_SSOT.activePlans : raw.plans;

  const enrichedPlans: EnrichedPlan[] = sourcePlans.map((plan) => ({
    ...plan,
    brandSlug: raw.slug,
    brandName: raw.name,
    rank: raw.rank,
    affiliateUrl: raw.slug === 'huanqiuti' ? HUANQIUTI_SSOT.affiliateUrl : raw.affiliateUrl,
    inviteCode: raw.slug === 'huanqiuti' ? HUANQIUTI_SSOT.inviteCode : raw.inviteCode,
    promoCode: raw.slug === 'huanqiuti' ? HUANQIUTI_SSOT.promoCode : raw.promoCode,
    lineType: raw.lineType,
    protocols: raw.protocols,
    effectiveTotalGb: getEffectiveTotalGb(plan),
    unitPriceCnyPerGb: getUnitPriceCnyPerGb(plan),
  }));

  const monthlyPrices = enrichedPlans.filter((p) => p.cycle === 'monthly').map((p) => p.priceCny);
  const annualPrices = enrichedPlans
    .filter((p) => p.cycle === 'annual' || p.cycle === 'custom')
    .map((p) => p.priceCny);
  const onetimePrices = enrichedPlans.filter((p) => p.cycle === 'onetime').map((p) => p.priceCny);
  const unitPrices = enrichedPlans.map((p) => p.unitPriceCnyPerGb);
  const trafficPool = enrichedPlans.map((p) => p.trafficGb);

  return {
    ...raw,
    plans: enrichedPlans,
    planCount: enrichedPlans.length,
    minMonthlyPrice: monthlyPrices.length > 0 ? Math.min(...monthlyPrices) : null,
    minAnnualPrice: annualPrices.length > 0 ? Math.min(...annualPrices) : null,
    minOnetimePrice: onetimePrices.length > 0 ? Math.min(...onetimePrices) : null,
    minUnitPricePerGb: Math.min(...unitPrices),
    maxTrafficGb: Math.max(...trafficPool),
  };
});

export const ALL_PLANS: EnrichedPlan[] = ORDERED_BRANDS.flatMap((brand) => brand.plans);

if (ORDERED_BRANDS.length !== 20) {
  throw new Error(`SSOT invariant violation: Expected 20 ordered brands, got ${ORDERED_BRANDS.length}.`);
}
if (ALL_PLANS.length !== 78) {
  throw new Error(`SSOT invariant violation: Expected 78 total plans across 20 brands, got ${ALL_PLANS.length}.`);
}

export function getOrderedBrands(): BrandRecord[] {
  return ORDERED_BRANDS;
}

export function getBrandBySlug(slug: string): BrandRecord | undefined {
  return ORDERED_BRANDS.find((brand) => brand.slug === slug);
}

export function getAllPlansWithBrand(): EnrichedPlan[] {
  return ALL_PLANS;
}

export function getSsotSummary(): SsotSummary {
  const allMonthly = ALL_PLANS.filter((p) => p.cycle === 'monthly').map((p) => p.priceCny);
  const allAnnual = ALL_PLANS.filter((p) => p.cycle === 'annual' || p.cycle === 'custom').map((p) => p.priceCny);
  const allUnits = ALL_PLANS.map((p) => p.unitPriceCnyPerGb);

  return {
    siteName: RANKINGS_LOCK.siteName,
    siteDomain: RANKINGS_LOCK.siteDomain,
    verifiedDate: HUANQIUTI_SSOT.verifiedDate,
    brandCount: ORDERED_BRANDS.length,
    planCount: ALL_PLANS.length,
    huanqiutiPlanCount: HUANQIUTI_SSOT.activePlans.length,
    huanqiutiMinMonthlyPrice: HUANQIUTI_SSOT.minMonthlyPriceCny,
    huanqiutiPromoCode: HUANQIUTI_SSOT.promoCode,
    huanqiutiInviteCode: HUANQIUTI_SSOT.inviteCode,
    huanqiutiAffiliateUrl: HUANQIUTI_SSOT.affiliateUrl,
    historicalArchiveCount: HISTORICAL_23_ARCHIVE.totalArchivedCount,
    minMonthlyPriceAcrossAll: Math.min(...allMonthly),
    minAnnualPriceAcrossAll: Math.min(...allAnnual),
    minUnitPriceAcrossAll: Math.min(...allUnits),
  };
}
