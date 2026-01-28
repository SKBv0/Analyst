import YahooFinance from 'yahoo-finance2';
import { YFinanceData } from '../types';
import logger from './logger';
import { fetchYahooSearch, formatYahooError } from './yahooSearch';

interface YahooQuote {
  symbol?: string;
  quoteType?: string;
  longName?: string;
  shortName?: string;
  regularMarketPrice?: number;
  [key: string]: unknown;
}

interface YahooOwnershipData {
  symbol?: string;
  organization?: string;
  pctHeld?: number;
  position?: number;
  value?: number;
  [key: string]: unknown;
}

interface YahooNewsItem {
  uuid?: string;
  title?: string;
  link?: string;
  publisher?: string;
  providerPublishTime?: number;
  [key: string]: unknown;
}

interface YahooHistoryItem {
  date?: Date;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  [key: string]: unknown;
}

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

/**
 * Fetches comprehensive financial data for a ticker from Yahoo Finance
 * 
 * Features:
 * - Automatic ticker validation and resolution
 * - Asset type detection (equity, crypto, ETF, index)
 * - Dynamic module fetching based on asset type
 * - Parallel data requests for performance
 * - Data transformation and normalization
 * - Financial metric validation
 * 
 * @param ticker - Ticker symbol to analyze (e.g., "AAPL", "BTC-USD", "^GSPC")
 * @returns Structured financial data including profile, metrics, history, and analysis data
 * @throws Error if ticker not found or data fetch fails
 */
export const fetchFinancialData = async (ticker: string): Promise<YFinanceData> => {
    try {
        let resolvedTicker = ticker;

        try {
            const q = await yahooFinance.quote(resolvedTicker);
            logger.debug('Quote check', { ticker: resolvedTicker, exists: !!q });
            if (!q || !q.regularMarketPrice) {
                throw new Error('Invalid quote');
            }
        } catch (e) {
            logger.debug('Ticker not found, searching', { ticker });
            const searchResults = await yahooFinance.search(ticker);
            if (searchResults.quotes && searchResults.quotes.length > 0) {
                const validTypes = ['EQUITY', 'CRYPTOCURRENCY', 'ETF', 'MUTUALFUND', 'INDEX'];
                const bestMatch = searchResults.quotes.find(q =>
                    validTypes.includes(q.quoteType as string) && ((q as any).symbol as string)?.toUpperCase() === ticker.toUpperCase()
                ) || searchResults.quotes.find(q =>
                    validTypes.includes(q.quoteType as string)
                ) || searchResults.quotes[0];
                resolvedTicker = (bestMatch as any).symbol;
                logger.info('Ticker resolved via search', { 
                    original: ticker, 
                    resolved: resolvedTicker, 
                    type: (bestMatch as any).quoteType 
                });
            } else {
                throw new Error(`Symbol not found: ${ticker}`);
            }
        }

        const quote = await yahooFinance.quote(resolvedTicker);

        const assetType = (quote as YahooQuote).quoteType || 'EQUITY';
        const isEquity = assetType === 'EQUITY';
        const isIndex = assetType === 'INDEX';
        const isFund = assetType === 'ETF' || assetType === 'MUTUALFUND';
        logger.debug('Asset type detected', { ticker: resolvedTicker, assetType });

        const coreModules = [
            'price',
            'summaryDetail',
            'summaryProfile',
            'assetProfile',
            'quoteType'
        ];
        const equityModules = [
            'defaultKeyStatistics',
            'financialData',
            'earnings',
            'earningsHistory',
            'earningsTrend',
            'calendarEvents',
            'institutionOwnership',
            'fundOwnership',
            'insiderHolders',
            'insiderTransactions',
            'majorHoldersBreakdown',
            'majorDirectHolders',
            'netSharePurchaseActivity',
            'recommendationTrend',
            'upgradeDowngradeHistory',
            'sectorTrend',
            'industryTrend',
            'indexTrend',
            'secFilings'
        ];
        const fundModules = [
            'defaultKeyStatistics',
            'fundProfile',
            'fundPerformance',
            'topHoldings',
            'fundOwnership'
        ];
        const indexModules = [
            'indexTrend'
        ];
        const modulesToFetch = Array.from(new Set([
            ...coreModules,
            ...(isEquity ? equityModules : []),
            ...(isFund ? fundModules : []),
            ...(isIndex ? indexModules : [])
        ]));

        logger.info('Data request plan', {
            ticker: resolvedTicker,
            assetType,
            modules: modulesToFetch,
            fetchFundamentals: isEquity,
            fetchFundamentalsQuarterly: isEquity,
            fetchChart: true,
            fetchNews: true
        });

        const [summaryProfile, tsAnnualResult, tsQuarterlyResult, chartResult, newsData, optionsData, insightsData] = await Promise.all([
            yahooFinance.quoteSummary(resolvedTicker, {
                modules: modulesToFetch as any
            }).catch(e => {
                logger.warn('quoteSummary failed', { 
                    ticker: resolvedTicker, 
                    error: e instanceof Error ? e.message : String(e) 
                });
                return {} as any;
            }),
            isEquity ? yahooFinance.fundamentalsTimeSeries(resolvedTicker, {
                period1: '2020-01-01',
                type: 'annual',
                module: 'all'
            } as any, {
                validateResult: false
            }).catch(e => {
                logger.warn('fundamentalsTimeSeries failed', { 
                    ticker: resolvedTicker, 
                    error: e instanceof Error ? e.message : String(e) 
                });
                return [];
            }) : Promise.resolve([]),
            isEquity ? yahooFinance.fundamentalsTimeSeries(resolvedTicker, {
                period1: '2020-01-01',
                type: 'quarterly',
                module: 'all'
            } as any, {
                validateResult: false
            }).catch(e => {
                logger.warn('fundamentalsTimeSeries quarterly failed', { 
                    ticker: resolvedTicker, 
                    error: e instanceof Error ? e.message : String(e) 
                });
                return [];
            }) : Promise.resolve([]),
            yahooFinance.chart(resolvedTicker, {
                period1: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
                interval: '1d'
            }).catch(e => {
                logger.warn('chart fetch failed', { 
                    ticker: resolvedTicker, 
                    error: e instanceof Error ? e.message : String(e) 
                });
                return { quotes: [] } as any;
            }),
            fetchYahooSearch(resolvedTicker, { quotesCount: 0, newsCount: 5 })
                .catch(e => {
                    logger.warn('news search failed', { 
                        ticker: resolvedTicker, 
                        error: formatYahooError(e)
                    });
                    return { news: [] } as any;
                }),
            isEquity ? yahooFinance.options(resolvedTicker).catch(e => {
                logger.debug('options fetch failed (may not have options)', { 
                    ticker: resolvedTicker, 
                    error: e instanceof Error ? e.message : String(e) 
                });
                return null;
            }) : Promise.resolve(null),
            isEquity ? yahooFinance.insights(resolvedTicker).catch(e => {
                logger.debug('insights fetch failed (may not have insights)', { 
                    ticker: resolvedTicker, 
                    error: e instanceof Error ? e.message : String(e) 
                });
                return null;
            }) : Promise.resolve(null)
        ]);

        const historyData = chartResult.quotes || [];
        const moduleKeyMap: Record<string, string> = {
            price: 'price',
            summaryDetail: 'summaryDetail',
            summaryProfile: 'summaryProfile',
            assetProfile: 'assetProfile',
            defaultKeyStatistics: 'defaultKeyStatistics',
            quoteType: 'quoteType',
            financialData: 'financialData',
            incomeStatementHistory: 'incomeStatementHistory',
            incomeStatementHistoryQuarterly: 'incomeStatementHistoryQuarterly',
            balanceSheetHistory: 'balanceSheetHistory',
            balanceSheetHistoryQuarterly: 'balanceSheetHistoryQuarterly',
            cashflowStatementHistory: 'cashflowStatementHistory',
            cashflowStatementHistoryQuarterly: 'cashflowStatementHistoryQuarterly',
            earnings: 'earnings',
            earningsHistory: 'earningsHistory',
            earningsTrend: 'earningsTrend',
            calendarEvents: 'calendarEvents',
            institutionOwnership: 'institutionOwnership',
            fundOwnership: 'fundOwnership',
            insiderHolders: 'insiderHolders',
            insiderTransactions: 'insiderTransactions',
            majorHoldersBreakdown: 'majorHoldersBreakdown',
            majorDirectHolders: 'majorDirectHolders',
            netSharePurchaseActivity: 'netSharePurchaseActivity',
            topHoldings: 'topHoldings',
            recommendationTrend: 'recommendationTrend',
            upgradeDowngradeHistory: 'upgradeDowngradeHistory',
            sectorTrend: 'sectorTrend',
            industryTrend: 'industryTrend',
            indexTrend: 'indexTrend',
            secFilings: 'secFilings',
            fundProfile: 'fundProfile',
            fundPerformance: 'fundPerformance'
        };

        const hasModuleData = (value: any) => {
            if (Array.isArray(value)) return value.length > 0;
            if (value && typeof value === 'object') return Object.keys(value).length > 0;
            return Boolean(value);
        };

        const moduleStatus = modulesToFetch.reduce((acc, moduleName) => {
            const key = moduleKeyMap[moduleName] || moduleName;
            const value = (summaryProfile as any)?.[key];
            if (hasModuleData(value)) {
                acc.ok.push(moduleName);
            } else {
                acc.missing.push(moduleName);
            }
            return acc;
        }, { ok: [] as string[], missing: [] as string[] });

        logger.info('Data request results', {
            ticker: resolvedTicker,
            assetType,
            modulesRequested: modulesToFetch,
            modulesOk: moduleStatus.ok,
            modulesMissing: moduleStatus.missing,
            chartPoints: historyData.length,
            newsCount: newsData?.news?.length || 0,
            fundamentalsAnnualCount: Array.isArray(tsAnnualResult) ? tsAnnualResult.length : 0,
            fundamentalsQuarterlyCount: Array.isArray(tsQuarterlyResult) ? tsQuarterlyResult.length : 0
        });

        const assetProfile = summaryProfile.assetProfile || {} as any;
        const profile = assetProfile.maxAge ? assetProfile : (summaryProfile.summaryProfile || {});
        const financials = summaryProfile.financialData || {} as any;
        const stats = summaryProfile.defaultKeyStatistics || {} as any;
        const details = summaryProfile.summaryDetail || {} as any;
        const priceData = summaryProfile.price || {} as any;
        const quoteTypeData = summaryProfile.quoteType || {} as any;
        const ownership = summaryProfile.institutionOwnership?.ownershipList || [];
        const fundOwnershipData = summaryProfile.fundOwnership?.ownershipList || [];
        const majorHolders = summaryProfile.majorHoldersBreakdown || {} as any;
        const topHoldingsData = summaryProfile.topHoldings?.holdings || [];
        const fundProfileData = summaryProfile.fundProfile || {} as any;
        const fundPerformanceData = summaryProfile.fundPerformance || {} as any;
        
        const secFilings = summaryProfile.secFilings || {} as any;
        const incomeQuarterly = summaryProfile.incomeStatementHistoryQuarterly || {} as any;
        const balanceQuarterly = summaryProfile.balanceSheetHistoryQuarterly || {} as any;
        const cashflowQuarterly = summaryProfile.cashflowStatementHistoryQuarterly || {} as any;
        const earningsTrend = summaryProfile.earningsTrend || {} as any;
        const earnings = summaryProfile.earnings || {} as any;
        const netShareActivity = summaryProfile.netSharePurchaseActivity || {} as any;
        const sectorTrend = summaryProfile.sectorTrend || {} as any;
        const industryTrend = summaryProfile.industryTrend || {} as any;
        const insiderHolders = summaryProfile.insiderHolders || {} as any;
        const majorDirectHolders = summaryProfile.majorDirectHolders || {} as any;
        const indexTrend = summaryProfile.indexTrend || {} as any;

        const val = (obj: any): string | null => {
            if (obj === undefined || obj === null) return null;
            if (typeof obj === 'object') {
                if ('raw' in obj && obj.raw !== undefined && obj.raw !== null && Number.isFinite(obj.raw)) {
                    return String(obj.raw);
                }
                if ('fmt' in obj && obj.fmt !== undefined && obj.fmt !== null && obj.fmt !== '') {
                    return String(obj.fmt);
                }
                return null;
            }
            const str = String(obj);
            return str === '' ? null : str;
        };

        const raw = (obj: any) => {
            if (typeof obj === 'number') return obj;
            if (obj && typeof obj === 'object' && 'raw' in obj) return obj.raw || 0;
            return 0;
        };

        const toDate = (value: unknown) => {
            if (value instanceof Date) return value;
            if (typeof value === 'number') {
                return new Date(value < 1000000000000 ? value * 1000 : value);
            }
            if (typeof value === 'string') {
                const parsed = new Date(value);
                return isNaN(parsed.getTime()) ? null : parsed;
            }
            return null;
        };

        const normalizeSustainabilityScore = (value: number) => {
            if (!Number.isFinite(value) || value <= 0) return 0;
            if (value <= 1) return Math.round(value * 100);
            if (value <= 10) return Math.round(value * 10);
            return Math.round(value);
        };

        const data: YFinanceData = {
            assetType: assetType || quoteTypeData.quoteType || 'EQUITY',
            profile: {
                name: quote.longName || quote.shortName || profile.name || assetProfile.name || ticker,
                sector: profile.sector || assetProfile.sector || assetProfile.sectorDisp || 'N/A',
                industry: profile.industry || assetProfile.industry || assetProfile.industryDisp || 'N/A',
                summary: profile.longBusinessSummary || assetProfile.longBusinessSummary || assetProfile.description || 'N/A',
                employees: profile.fullTimeEmployees?.toString() || assetProfile.fullTimeEmployees?.toString() || 'N/A',
                website: profile.website || assetProfile.website || assetProfile.irWebsite || 'N/A'
            },
            price: {
                current: priceData.regularMarketPrice || quote.regularMarketPrice || 0,
                change: priceData.regularMarketChange || quote.regularMarketChange || 0,
                changePercent: priceData.regularMarketChangePercent || quote.regularMarketChangePercent || 0,
                high52: priceData.fiftyTwoWeekHigh || quote.fiftyTwoWeekHigh || details.fiftyTwoWeekHigh || 0,
                low52: priceData.fiftyTwoWeekLow || quote.fiftyTwoWeekLow || details.fiftyTwoWeekLow || 0,
                volume: val(priceData.regularMarketVolume)
                    ?? val(details.volume)
                    ?? (quote.regularMarketVolume !== undefined && quote.regularMarketVolume !== null ? String(quote.regularMarketVolume) : '0'),
                avgVolume: val(priceData.averageDailyVolume10Day)
                    ?? val(details.averageVolume)
                    ?? (quote.averageDailyVolume3Month !== undefined && quote.averageDailyVolume3Month !== null ? String(quote.averageDailyVolume3Month) : '0'),
                marketCap: (() => {
                    const result = val(priceData.marketCap) ?? val(details.marketCap) ?? (quote.marketCap !== undefined && quote.marketCap !== null ? String(quote.marketCap) : 'N/A');
                    if (result === 'N/A') {
                        logger.debug('marketCap missing', { ticker: resolvedTicker, priceData: !!priceData.marketCap, details: !!details.marketCap, quote: !!quote.marketCap });
                    }
                    return result;
                })()
            },
            financials: {
                revenue: val(financials.totalRevenue) ?? 'N/A',
                grossMargin: val(financials.grossMargins) ?? 'N/A',
                ebitda: val(financials.ebitda) ?? 'N/A',
                netIncome: val(financials.netIncomeToCommon) ?? val(stats.netIncomeToCommon) ?? 'N/A',
                eps: val(stats.trailingEps) ?? (quote.trailingEps !== undefined && quote.trailingEps !== null ? String(quote.trailingEps) : 'N/A'),
                peRatio: (() => {
                    const result = val(details.trailingPE) ?? val(stats.trailingPE) ?? (quote.trailingPE !== undefined && quote.trailingPE !== null ? String(quote.trailingPE) : 'N/A');
                    if (result === 'N/A') {
                        logger.debug('peRatio missing', { ticker: resolvedTicker, details: !!details.trailingPE, stats: !!stats.trailingPE, quote: !!quote.trailingPE });
                    }
                    return result;
                })(),
                pegRatio: val(stats.pegRatio) ?? 'N/A',
                dividendYield: val(details.dividendYield)
                    ?? val(stats.dividendYield)
                    ?? (quote.dividendYield !== undefined && quote.dividendYield !== null ? String(quote.dividendYield / 100) : 'N/A'),
                debtToEquity: (() => {
                    const result = val(financials.debtToEquity) ?? 'N/A';
                    if (result === 'N/A') {
                        logger.debug('debtToEquity missing', { ticker: resolvedTicker, financials: !!financials.debtToEquity });
                    }
                    return result;
                })(),
                freeCashFlow: val(financials.freeCashflow) ?? 'N/A',
                beta: val(stats.beta) ?? 'N/A'
            },
            holders: {
                institutional: [...ownership, ...fundOwnershipData].slice(0, 10).map((h: any) => ({
                    name: h.organization || h.name || 'Unknown',
                    share: val(h.position) ?? val(h.holdings) ?? 'N/A',
                    change: val(h.pctHeld?.change) ?? 'N/A'
                })),
                topHoldings: topHoldingsData.slice(0, 10).map((h: any) => ({
                    name: h.name || h.symbol || 'Unknown',
                    symbol: h.symbol || 'N/A',
                    holdingPercent: raw(h.holdingPercent) || 0,
                    holdingValue: raw(h.holdingValue) || 0
                }))
            },
            analysts: {
                consensus: (() => {
                    const result = financials.recommendationKey?.replace('_', ' ').toUpperCase() || 'N/A';
                    if (result === 'N/A') {
                        logger.debug('consensus missing', { ticker: resolvedTicker, financials: !!financials.recommendationKey });
                    }
                    return result;
                })(),
                targetHigh: Math.round(raw(financials.targetHighPrice) * 100) / 100,
                targetLow: Math.round(raw(financials.targetLowPrice) * 100) / 100,
                targetMean: (() => {
                    const result = Math.round(raw(financials.targetMeanPrice) * 100) / 100;
                    if (result === 0) {
                        logger.debug('targetMean missing', { ticker: resolvedTicker, financials: !!financials.targetMeanPrice, raw: raw(financials.targetMeanPrice) });
                    }
                    return result;
                })()
            },
        history: Array.isArray(historyData) ? historyData.map((day: any) => ({
                date: day.date instanceof Date ? day.date.toISOString().split('T')[0] : day.date,
                open: day.open,
                high: day.high,
                low: day.low,
                close: day.close,
                volume: day.volume
            })) : [],
            news: (newsData.news || []).map((n: any) => {
                const ts = n.providerPublishTime;
                const dateObj = ts ? (ts > 10000000000 ? new Date(ts) : new Date(ts * 1000)) : null;
                return {
                    title: n.title,
                    link: n.link,
                    publisher: n.publisher,
                    providerPublishTime: dateObj ? dateObj.getTime() / 1000 : 0
                };
            }),
            recommendationTrend: (summaryProfile?.recommendationTrend?.trend || []).slice(0, 4).map((r: any) => ({
                period: r.period,
                strongBuy: r.strongBuy || 0,
                buy: r.buy || 0,
                hold: r.hold || 0,
                sell: r.sell || 0,
                strongSell: r.strongSell || 0
            })),
            financialHistory: (() => {
                const ts = tsAnnualResult || [];
                if (ts.length === 0) {
                    return (summaryProfile?.incomeStatementHistory?.incomeStatementHistory || []).reverse().map((item: any) => ({
                        year: item.endDate ? new Date(item.endDate).getFullYear().toString() : 'N/A',
                        revenue: raw(item.totalRevenue),
                        earnings: raw(item.netIncome)
                    }));
                }

                return ts.slice(-4).map((item: any) => ({
                    year: (() => {
                        const dateObj = toDate(item.date);
                        return dateObj ? dateObj.getFullYear().toString() : 'N/A';
                    })(),
                    revenue: item.totalRevenue || 0,
                    earnings: item.netIncome || 0
                }));
            })(),
            esg: (() => {
                const sustainabilityRaw = raw(insightsData?.companySnapshot?.company?.sustainability);
                const sustainabilityScore = normalizeSustainabilityScore(sustainabilityRaw);
                if (!sustainabilityScore) return null;
                logger.info('ESG derived from insights sustainability', {
                    ticker: resolvedTicker,
                    rawScore: sustainabilityRaw,
                    normalizedScore: sustainabilityScore
                });
                return {
                    totalScore: sustainabilityScore,
                    environmentScore: 0,
                    socialScore: 0,
                    governanceScore: 0,
                    riskLevel: 'N/A'
                };
            })(),
            insiderTransactions: (summaryProfile?.insiderTransactions?.transactions || []).slice(0, 5).map((t: any) => ({
                name: t.filerName || 'Unknown',
                relation: t.filerRelation || 'Insider',
                transaction: t.transactionText || '',
                shares: raw(t.shares),
                value: raw(t.value),
                date: t.startDate ? new Date(t.startDate).toLocaleDateString() : 'N/A'
            })),
            majorHolders: {
                insidersPercent: raw(majorHolders.insidersPercentHeld),
                institutionsPercent: raw(majorHolders.institutionsPercentHeld)
            },
            earningsHistory: (summaryProfile?.earningsHistory?.history || []).slice(0, 4).map((e: any) => ({
                date: e.quarter?.fmt || e.period || 'N/A',
                estimate: raw(e.epsEstimate),
                actual: raw(e.epsActual),
                surprise: Math.round(raw(e.surprisePercent) * 10000) / 100
            })),
            calendarEvents: {
                earningsDate: (() => {
                    const earningsDateValue = summaryProfile?.calendarEvents?.earnings?.earningsDate?.[0];
                    if (earningsDateValue) {
                        if (typeof earningsDateValue === 'string') {
                            return new Date(earningsDateValue).toLocaleDateString();
                        }
                        if (earningsDateValue instanceof Date) {
                            return earningsDateValue.toLocaleDateString();
                        }
                        if (earningsDateValue.fmt) {
                            return earningsDateValue.fmt;
                        }
                        if (earningsDateValue.raw) {
                            return new Date(earningsDateValue.raw * 1000).toLocaleDateString();
                        }
                    }
                    const earningsModuleDate = earnings?.earningsChart?.earningsDate?.[0];
                    if (earningsModuleDate) {
                        if (earningsModuleDate instanceof Date) {
                            return earningsModuleDate.toLocaleDateString();
                        }
                        if (typeof earningsModuleDate === 'string') {
                            return new Date(earningsModuleDate).toLocaleDateString();
                        }
                    }
                    if ((quote as any).earningsTimestamp) {
                        const ts = (quote as any).earningsTimestamp;
                        if (ts instanceof Date) {
                            return ts.toLocaleDateString();
                        }
                        if (typeof ts === 'number') {
                            return new Date(ts * 1000).toLocaleDateString();
                        }
                        return new Date(ts).toLocaleDateString();
                    }
                    return 'N/A';
                })(),
                exDividendDate: (() => {
                    const exDivDate = summaryProfile?.calendarEvents?.exDividendDate;
                    if (exDivDate) {
                        if (exDivDate instanceof Date) {
                            return exDivDate.toLocaleDateString();
                        }
                        if (typeof exDivDate === 'string') {
                            return new Date(exDivDate).toLocaleDateString();
                        }
                        if (exDivDate.fmt) {
                            return exDivDate.fmt;
                        }
                        if (exDivDate.raw) {
                            return new Date(exDivDate.raw * 1000).toLocaleDateString();
                        }
                    }
                    const detailExDiv = details.exDividendDate;
                    if (detailExDiv) {
                        if (detailExDiv instanceof Date) {
                            return detailExDiv.toLocaleDateString();
                        }
                        if (typeof detailExDiv === 'string') {
                            return new Date(detailExDiv).toLocaleDateString();
                        }
                        if (detailExDiv.fmt) {
                            return detailExDiv.fmt;
                        }
                        if (detailExDiv.raw) {
                            return new Date(detailExDiv.raw * 1000).toLocaleDateString();
                        }
                    }
                    return 'N/A';
                })(),
                dividend: raw(details.dividendRate) || raw(details.trailingAnnualDividendRate) || 0
            },
            upgradeDowngradeHistory: (summaryProfile?.upgradeDowngradeHistory?.history || []).slice(0, 5).map((h: any) => {
                const ts = h.epochGradeDate;
                let dateStr = 'N/A';
                if (ts) {
                    const dateObj = ts > 10000000000 ? new Date(ts) : new Date(ts * 1000);
                    dateStr = dateObj.toLocaleDateString();
                }
                return {
                    firm: h.firm || 'Unknown',
                    toGrade: h.toGrade || '',
                    fromGrade: h.fromGrade || '',
                    action: h.action || 'main',
                    date: dateStr
                };
            }),
            balanceSheet: (() => {
                const ts = tsAnnualResult || [];
                if (ts.length === 0) {
                    return (summaryProfile?.balanceSheetHistory?.balanceSheetStatements || []).reverse().map((b: any) => ({
                        year: b.endDate ? new Date(b.endDate).getFullYear().toString() : 'N/A',
                        cash: raw(b.cash),
                        debt: raw(b.longTermDebt),
                        assets: raw(b.totalAssets),
                        liabilities: raw(b.totalLiab)
                    }));
                }

                return ts.slice(-4).map((item: any) => ({
                    year: (() => {
                        const dateObj = toDate(item.date);
                        return dateObj ? dateObj.getFullYear().toString() : 'N/A';
                    })(),
                    cash: item.cashAndCashEquivalents || 0,
                    debt: item.totalDebt || 0,
                    assets: item.totalAssets || 0,
                    liabilities: item.totalLiabilitiesNetMinorityInterest || 0
                }));
            })(),
            cashflow: (() => {
                const ts = tsAnnualResult || [];
                if (ts.length === 0) {
                    return (summaryProfile?.cashflowStatementHistory?.cashflowStatements || []).reverse().map((c: any) => ({
                        year: c.endDate ? new Date(c.endDate).getFullYear().toString() : 'N/A',
                        operating: raw(c.totalCashFromOperatingActivities),
                        free: raw(c.totalCashFromOperatingActivities) - raw(c.capitalExpenditures)
                    }));
                }

                return ts.slice(-4).map((item: any) => ({
                    year: (() => {
                        const dateObj = toDate(item.date);
                        return dateObj ? dateObj.getFullYear().toString() : 'N/A';
                    })(),
                    operating: item.operatingCashFlow || 0,
                    free: item.freeCashFlow || 0
                }));
            })(),
            secFilings: (secFilings?.filings || []).slice(0, 10).map((f: any) => ({
                date: f.date ? new Date(f.date).toISOString().split('T')[0] : 'N/A',
                type: f.type || 'N/A',
                title: f.title || 'N/A',
                url: f.url || f.edgarUrl || 'N/A'
            })),
            financialHistoryQuarterly: (() => {
                const ts = tsQuarterlyResult || [];
                if (ts.length === 0) {
                    return (incomeQuarterly?.incomeStatementHistory || []).reverse().slice(0, 8).map((item: any) => {
                        const endDate = item.endDate ? new Date(item.endDate) : null;
                        const quarter = endDate ? `${endDate.getFullYear()}-Q${Math.ceil((endDate.getMonth() + 1) / 3)}` : 'N/A';
                        return {
                            quarter,
                            revenue: raw(item.totalRevenue),
                            earnings: raw(item.netIncome)
                        };
                    });
                }
                return ts.slice(-8).map((item: any) => {
                    const dateObj = toDate(item.date);
                    const quarter = dateObj ? `${dateObj.getFullYear()}-Q${Math.ceil((dateObj.getMonth() + 1) / 3)}` : 'N/A';
                    return {
                        quarter,
                        revenue: item.totalRevenue || 0,
                        earnings: item.netIncome || 0
                    };
                });
            })(),
            balanceSheetQuarterly: (() => {
                const ts = tsQuarterlyResult || [];
                if (ts.length === 0) {
                    return (balanceQuarterly?.balanceSheetStatements || []).reverse().slice(0, 8).map((b: any) => {
                        const endDate = b.endDate ? new Date(b.endDate) : null;
                        const quarter = endDate ? `${endDate.getFullYear()}-Q${Math.ceil((endDate.getMonth() + 1) / 3)}` : 'N/A';
                        return {
                            quarter,
                            cash: raw(b.cash),
                            debt: raw(b.longTermDebt),
                            assets: raw(b.totalAssets),
                            liabilities: raw(b.totalLiab)
                        };
                    });
                }
                return ts.slice(-8).map((item: any) => {
                    const dateObj = toDate(item.date);
                    const quarter = dateObj ? `${dateObj.getFullYear()}-Q${Math.ceil((dateObj.getMonth() + 1) / 3)}` : 'N/A';
                    return {
                        quarter,
                        cash: item.cashAndCashEquivalents || 0,
                        debt: item.totalDebt || 0,
                        assets: item.totalAssets || 0,
                        liabilities: item.totalLiabilitiesNetMinorityInterest || 0
                    };
                });
            })(),
            cashflowQuarterly: (() => {
                const ts = tsQuarterlyResult || [];
                if (ts.length === 0) {
                    return (cashflowQuarterly?.cashflowStatements || []).reverse().slice(0, 8).map((c: any) => {
                        const endDate = c.endDate ? new Date(c.endDate) : null;
                        const quarter = endDate ? `${endDate.getFullYear()}-Q${Math.ceil((endDate.getMonth() + 1) / 3)}` : 'N/A';
                        return {
                            quarter,
                            operating: raw(c.totalCashFromOperatingActivities),
                            free: raw(c.totalCashFromOperatingActivities) - raw(c.capitalExpenditures)
                        };
                    });
                }
                return ts.slice(-8).map((item: any) => {
                    const dateObj = toDate(item.date);
                    const quarter = dateObj ? `${dateObj.getFullYear()}-Q${Math.ceil((dateObj.getMonth() + 1) / 3)}` : 'N/A';
                    return {
                        quarter,
                        operating: item.operatingCashFlow || 0,
                        free: item.freeCashFlow || 0
                    };
                });
            })(),
            earningsTrend: (earningsTrend?.trend || []).slice(0, 4).map((t: any) => {
                const estimate = raw(t.estimate);
                let trend: 'up' | 'down' | 'stable' = 'stable';
                const trendText = typeof t.trend === 'string' ? t.trend.toLowerCase() : '';
                if (trendText.includes('up')) {
                    trend = 'up';
                } else if (trendText.includes('down')) {
                    trend = 'down';
                } else {
                    const growth = raw(t.growth);
                    if (Number.isFinite(growth) && growth !== 0) {
                        if (growth > 0.05) trend = 'up';
                        else if (growth < -0.05) trend = 'down';
                    } else {
                        const previousEstimate = raw(t.previousEstimate);
                        if (previousEstimate > 0) {
                            if (estimate > previousEstimate * 1.05) trend = 'up';
                            else if (estimate < previousEstimate * 0.95) trend = 'down';
                        }
                    }
                }
                return {
                    period: t.period || 'N/A',
                    estimate,
                    trend,
                    consensus: raw(t.estimate) || 0
                };
            }),
            earnings: earnings.earningsDate ? {
                earningsDate: earnings.earningsDate?.[0]?.fmt || 'N/A',
                earningsCallDate: earnings.earningsCallDate?.[0]?.fmt || 'N/A',
                earningsAverage: raw(earnings.earningsAverage),
                earningsLow: raw(earnings.earningsLow),
                earningsHigh: raw(earnings.earningsHigh),
                revenueAverage: raw(earnings.revenueAverage),
                revenueLow: raw(earnings.revenueLow),
                revenueHigh: raw(earnings.revenueHigh)
            } : undefined,
            netSharePurchaseActivity: netShareActivity.maxAge ? {
                period: netShareActivity.period || 'N/A',
                netPercentInsiderShares: raw(netShareActivity.netPercentInsiderShares) || 0,
                netPercentInstitutionalShares: raw(netShareActivity.netPercentInstitutionalShares) || 0,
                netInfoCount: raw(netShareActivity.netInfoCount) || 0,
                totalInsiderShares: raw(netShareActivity.totalInsiderShares) || 0,
                totalInstitutionalShares: raw(netShareActivity.totalInstitutionalShares) || 0
            } : undefined,
            sectorTrend: sectorTrend.maxAge ? {
                period: sectorTrend.period || 'N/A',
                maxAge: sectorTrend.maxAge || 0,
                symbol: sectorTrend.symbol || 'N/A',
                peRatio: raw(sectorTrend.peRatio) || 0,
                pegRatio: raw(sectorTrend.pegRatio) || 0,
                estimates: (sectorTrend.estimates || []).map((e: any) => ({
                    period: e.period || 'N/A',
                    growth: raw(e.growth) || 0
                }))
            } : undefined,
            industryTrend: industryTrend.maxAge ? {
                period: industryTrend.period || 'N/A',
                maxAge: industryTrend.maxAge || 0,
                symbol: industryTrend.symbol || 'N/A',
                peRatio: raw(industryTrend.peRatio) || 0,
                pegRatio: raw(industryTrend.pegRatio) || 0,
                estimates: (industryTrend.estimates || []).map((e: any) => ({
                    period: e.period || 'N/A',
                    growth: raw(e.growth) || 0
                }))
            } : undefined,
            insiderHolders: (insiderHolders?.holders || []).slice(0, 10).map((h: any) => ({
                name: h.name || 'Unknown',
                relation: h.relation || 'N/A',
                transactionDescription: h.transactionDescription || 'N/A',
                position: raw(h.position) || 0,
                positionDirect: raw(h.positionDirect) || 0,
                positionDirectDate: h.positionDirectDate || 0,
                positionIndirect: raw(h.positionIndirect) || 0,
                positionIndirectDate: h.positionIndirectDate || 0
            })),
            majorDirectHolders: (majorDirectHolders?.holders || []).slice(0, 10).map((h: any) => ({
                name: h.name || 'Unknown',
                position: raw(h.position) || 0,
                value: raw(h.value) || 0,
                shares: raw(h.shares) || 0
            })),
            indexTrend: indexTrend.maxAge ? {
                period: indexTrend.period || 'N/A',
                symbol: indexTrend.symbol || 'N/A',
                peRatio: raw(indexTrend.peRatio) || 0,
                pegRatio: raw(indexTrend.pegRatio) || 0
            } : undefined,
            options: optionsData ? {
                expirationDates: optionsData.expirationDates?.map((d: any) => 
                    d instanceof Date ? d.toISOString().split('T')[0] : String(d)
                ) || [],
                strikes: optionsData.strikes || [],
                underlyingPrice: optionsData.quote?.regularMarketPrice || 0,
                options: (optionsData.options || []).slice(0, 5).map((opt: any) => ({
                    expirationDate: opt.expirationDate instanceof Date 
                        ? opt.expirationDate.toISOString().split('T')[0] 
                        : String(opt.expirationDate),
                    calls: (opt.calls || []).slice(0, 10).map((call: any) => ({
                        contractSymbol: call.contractSymbol || 'N/A',
                        strike: call.strike || 0,
                        lastPrice: call.lastPrice || 0,
                        bid: call.bid || 0,
                        ask: call.ask || 0,
                        volume: call.volume || 0,
                        openInterest: call.openInterest || 0,
                        impliedVolatility: call.impliedVolatility || 0,
                        inTheMoney: call.inTheMoney || false
                    })),
                    puts: (opt.puts || []).slice(0, 10).map((put: any) => ({
                        contractSymbol: put.contractSymbol || 'N/A',
                        strike: put.strike || 0,
                        lastPrice: put.lastPrice || 0,
                        bid: put.bid || 0,
                        ask: put.ask || 0,
                        volume: put.volume || 0,
                        openInterest: put.openInterest || 0,
                        impliedVolatility: put.impliedVolatility || 0,
                        inTheMoney: put.inTheMoney || false
                    }))
                }))
            } : undefined,
            insights: insightsData ? {
                recommendation: insightsData.recommendation ? {
                    rating: insightsData.recommendation.rating || 'N/A',
                    targetPrice: insightsData.recommendation.targetPrice || undefined,
                    provider: insightsData.recommendation.provider || 'N/A'
                } : undefined,
                reports: (insightsData.reports || []).slice(0, 5).map((r: any) => ({
                    reportTitle: r.reportTitle || 'N/A',
                    provider: r.provider || 'N/A',
                    reportDate: r.reportDate instanceof Date 
                        ? r.reportDate.toISOString().split('T')[0] 
                        : String(r.reportDate || 'N/A'),
                    investmentRating: r.investmentRating || undefined,
                    targetPrice: r.targetPrice || undefined
                })),
                sigDevs: (insightsData.sigDevs || []).slice(0, 10).map((dev: any) => ({
                    date: dev.date instanceof Date 
                        ? dev.date.toISOString().split('T')[0] 
                        : String(dev.date || 'N/A'),
                    headline: dev.headline || 'N/A',
                    source: dev.source || 'N/A'
                })),
                companySnapshot: insightsData.companySnapshot ? {
                    company: {
                        innovativeness: insightsData.companySnapshot.company?.innovativeness || undefined,
                        hiring: insightsData.companySnapshot.company?.hiring || undefined,
                        sustainability: insightsData.companySnapshot.company?.sustainability || undefined
                    },
                    sector: {
                        innovativeness: insightsData.companySnapshot.sector?.innovativeness || undefined,
                        hiring: insightsData.companySnapshot.sector?.hiring || undefined,
                        sustainability: insightsData.companySnapshot.sector?.sustainability || undefined
                    }
                } : undefined
            } : undefined
        };

        logger.debug('Data fetch summary', {
            ticker: resolvedTicker,
            summaryProfile: summaryProfile && Object.keys(summaryProfile).length > 0,
            insiderTransactions: summaryProfile?.insiderTransactions?.transactions?.length || 0,
            earningsHistory: summaryProfile?.earningsHistory?.history?.length || 0,
            balanceSheet: summaryProfile?.balanceSheetHistory?.balanceSheetStatements?.length || 0,
            historicalData: historyData.length,
            news: newsData?.news?.length || 0,
            premiumModules: {
                secFilings: data.secFilings?.length || 0,
                quarterlyIncome: data.financialHistoryQuarterly?.length || 0,
                quarterlyBalance: data.balanceSheetQuarterly?.length || 0,
                quarterlyCashflow: data.cashflowQuarterly?.length || 0,
                earningsTrend: data.earningsTrend?.length || 0,
                earnings: !!data.earnings,
                netShareActivity: !!data.netSharePurchaseActivity,
                sectorTrend: !!data.sectorTrend,
                industryTrend: !!data.industryTrend,
                insiderHolders: data.insiderHolders?.length || 0,
                majorDirectHolders: data.majorDirectHolders?.length || 0,
                indexTrend: !!data.indexTrend
            },
            additionalAPIs: {
                options: !!data.options,
                optionsExpirations: data.options?.expirationDates?.length || 0,
                insights: !!data.insights,
                insightsReports: data.insights?.reports?.length || 0,
                insightsSigDevs: data.insights?.sigDevs?.length || 0
            }
        });

        const validateFinancials = () => {
            const warnings: string[] = [];

            const debtToEquity = parseFloat(data.financials.debtToEquity);
            const peRatio = parseFloat(data.financials.peRatio);
            const eps = parseFloat(data.financials.eps);

            if (!isNaN(debtToEquity)) {
                if (debtToEquity < 0) {
                    warnings.push(`debtToEquity is negative (${debtToEquity}), setting to N/A`);
                    data.financials.debtToEquity = 'N/A';
                } else if (debtToEquity > 100) {
                    warnings.push(`debtToEquity unusually high (${debtToEquity}), may be percentage format`);
                }
            }

            if (!isNaN(peRatio)) {
                if (peRatio < 0) {
                    warnings.push(`peRatio is negative (${peRatio}), company may have losses`);
                } else if (peRatio > 1000) {
                    warnings.push(`peRatio unusually high (${peRatio}), verify data accuracy`);
                }
            }

            const latestBalance = data.balanceSheet?.[data.balanceSheet.length - 1];
            if (latestBalance && latestBalance.cash > latestBalance.assets && latestBalance.assets > 0) {
                warnings.push(`cash (${latestBalance.cash}) exceeds assets (${latestBalance.assets}), data may be inconsistent`);
            }

            if (warnings.length > 0) {
                logger.warn('Financial data validation warnings', {
                    ticker,
                    warnings,
                    debtToEquity: data.financials.debtToEquity,
                    peRatio: data.financials.peRatio
                });
            }
        };

        validateFinancials();

        return data;
    } catch (error) {
        logger.error('Fatal error fetching financial data', {
            ticker,
            error: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined
        });
        throw error;
    }
};
