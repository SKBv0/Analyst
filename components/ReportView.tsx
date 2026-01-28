import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  ArrowLeft, Download, Printer,
  Activity, Target, Layers,
  Newspaper, BarChart3, PieChart, Calendar, Users, Wallet,
  ArrowUpRight, ArrowDownRight, Database, RefreshCcw, Settings
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip,
  CartesianGrid, BarChart, Bar, ComposedChart, Line
} from 'recharts';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AIReport, YFinanceData, AppConfig } from '../types';
import { downloadPDF } from '../services/pdfService';
import SettingsModal from './SettingsModal';
import logger from '../services/logger';
import { CHART_COLORS } from '../constants';

/**
 * Formats a number to fixed decimal places with fallback
 * @param value - Number to format
 * @param digits - Decimal places (default: 2)
 * @param fallback - Fallback string for invalid values (default: '-')
 * @returns Formatted number string or fallback
 */
const formatFixed = (value: number | null | undefined, digits = 2, fallback = '-') => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return value.toFixed(digits);
};

/**
 * ReportView Component Props
 */
interface ReportViewProps {
  ticker: string;
  cachedReport: AIReport | null;
  cachedData: YFinanceData | null;
  onBack: () => void;
  config: AppConfig;
  onUpdateConfig: (config: AppConfig) => void;
}

/**
 * ReportView Component
 * Full report display with data visualization and PDF export
 * 
 * Features:
 * - Comprehensive report sections (summary, technical, fundamental, risk, etc.)
 * - Interactive charts (price history, revenue, balance sheet)
 * - Financial data tables
 * - PDF export functionality
 * - Print optimization
 * - Settings configuration
 */
const ReportView: React.FC<ReportViewProps> = React.memo(({
  ticker, cachedReport, cachedData, onBack, config, onUpdateConfig
}) => {
  const data = cachedData;
  const report = cachedReport;
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);


  // Force chart refresh on mount - optimized to avoid unnecessary re-renders
  const [chartKey, setChartKey] = useState(0);
  const [priceChartKey, setPriceChartKey] = useState(0);
  const prevTickerRef = useRef<string>('');
  const [selectedPeriod, setSelectedPeriod] = useState<'1d' | '5d' | '1m' | '3m' | '6m' | '1y' | '5y'>('6m');

  useEffect(() => {
    if (prevTickerRef.current !== ticker) {
      prevTickerRef.current = ticker;
      requestAnimationFrame(() => {
        setChartKey(prev => prev + 1);
        setPriceChartKey(prev => prev + 1);
      });
    }
  }, [ticker]);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (isMounted) {
      requestAnimationFrame(() => {
        setPriceChartKey(prev => prev + 1);
      });
    }
  }, [selectedPeriod, isMounted]);

  const chartData = useMemo(() => {
    let rawData: { date: string; price: number; fullDate: string }[] = [];
    
    if (data?.history && data.history.length > 0) {
      rawData = data.history.map(day => ({
        date: day.date,
        price: day.close,
        fullDate: day.date
      }));
    } else if (report?.historicalSim) {
      rawData = report.historicalSim.map((d) => ({
        date: d.date,
        price: d.price,
        fullDate: d.date
      }));
    }

    if (rawData.length === 0) return [];

    const now = Date.now();
    const periodMs: Record<string, number> = {
      '1d': 1 * 24 * 60 * 60 * 1000,
      '5d': 5 * 24 * 60 * 60 * 1000,
      '1m': 30 * 24 * 60 * 60 * 1000,
      '3m': 90 * 24 * 60 * 60 * 1000,
      '6m': 180 * 24 * 60 * 60 * 1000,
      '1y': 365 * 24 * 60 * 60 * 1000,
      '5y': 5 * 365 * 24 * 60 * 60 * 1000
    };

    const cutoff = now - periodMs[selectedPeriod];
    const filtered = rawData.filter(d => {
      const dateMs = new Date(d.fullDate).getTime();
      return dateMs >= cutoff;
    });

    return filtered.map(day => {
      const date = new Date(day.fullDate);
      let dateStr = '';
      
      if (selectedPeriod === '1d' || selectedPeriod === '5d') {
        dateStr = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      } else if (selectedPeriod === '1m') {
        dateStr = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      } else {
        dateStr = date.toLocaleDateString(undefined, { month: 'short', year: selectedPeriod === '5y' ? '2-digit' : undefined });
      }
      
      return {
        date: dateStr,
        price: day.price,
        fullDate: day.fullDate
      };
    });
  }, [data?.history, report?.historicalSim, selectedPeriod]);

  const priceVolumeData = useMemo(() => {
    if (!data?.history || data.history.length === 0) return [];
    
    const now = Date.now();
    const periodMs: Record<string, number> = {
      '1d': 1 * 24 * 60 * 60 * 1000,
      '5d': 5 * 24 * 60 * 60 * 1000,
      '1m': 30 * 24 * 60 * 60 * 1000,
      '3m': 90 * 24 * 60 * 60 * 1000,
      '6m': 180 * 24 * 60 * 60 * 1000,
      '1y': 365 * 24 * 60 * 60 * 1000,
      '5y': 5 * 365 * 24 * 60 * 60 * 1000
    };

    const cutoff = now - periodMs[selectedPeriod];
    const filtered = data.history.filter(d => {
      const dateMs = new Date(d.date).getTime();
      return dateMs >= cutoff;
    });

    const maxVolume = Math.max(...filtered.map(d => d.volume || 0));
    
    return filtered.slice(-30).map(day => {
      const date = new Date(day.date);
      let dateStr = '';
      
      if (selectedPeriod === '1d' || selectedPeriod === '5d') {
        dateStr = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      } else if (selectedPeriod === '1m') {
        dateStr = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      } else {
        dateStr = date.toLocaleDateString(undefined, { month: 'short', year: selectedPeriod === '5y' ? '2-digit' : undefined });
      }
      
      return {
        date: dateStr,
        price: day.close,
        volume: day.volume || 0,
        volumeNormalized: maxVolume > 0 ? ((day.volume || 0) / maxVolume) * 100 : 0
      };
    });
  }, [data?.history, selectedPeriod]);

  if (!data || !report) return null;

  const latestHistory = data.history?.[data.history.length - 1];
  const assetType = (data.assetType || 'EQUITY').toUpperCase();
  const isCrypto = assetType === 'CRYPTOCURRENCY';
  const isIndex = assetType === 'INDEX';
  const supportsFundamentals = !(isCrypto || isIndex);
  const supportsAnalyst = supportsFundamentals;
  const modeLabel = isCrypto ? 'CRYPTO' : isIndex ? 'INDEX' : assetType;
  const hasArray = (arr?: any[]) => Array.isArray(arr) && arr.length > 0;

  const hasConsensusTargets = Number.isFinite(data.analysts?.targetMean) && data.analysts.targetMean > 0;
  const showConsensusTargets = supportsAnalyst && hasConsensusTargets;
  const showPriceVolume = hasArray(data.history);
  const showAnnualPerformance = supportsFundamentals && hasArray(data.financialHistory);
  const showAnalystSentinel = supportsAnalyst && hasArray(data.recommendationTrend);
  const showBalanceSheet = supportsFundamentals && hasArray(data.balanceSheet);
  const showCashflow = supportsFundamentals && hasArray(data.cashflow);
  const showEarningsHistory = supportsFundamentals && hasArray(data.earningsHistory);
  const showAnalystActions = supportsAnalyst && hasArray(data.upgradeDowngradeHistory);
  const showInsiderActivity = supportsFundamentals && hasArray(data.insiderTransactions);
  const showOwnershipSection = supportsFundamentals && data.majorHolders && hasArray(data.holders?.institutional);
  const showESG = supportsFundamentals && !!data.esg && data.esg.totalScore > 0;
  const hasCalendarEvents = Boolean(
    data.calendarEvents?.earningsDate ||
    data.calendarEvents?.exDividendDate ||
    (data.calendarEvents?.dividend || 0) > 0
  );
  const showCalendarEvents = supportsFundamentals && hasCalendarEvents;
  const hasKeyFinancials = supportsFundamentals && Object.values(data.financials || {}).some((value) => value && value !== 'N/A');
  const showKeyFinancials = supportsFundamentals && hasKeyFinancials;

  const modeReason = isCrypto ? 'CRYPTO_MODE' : isIndex ? 'INDEX_MODE' : 'UNSUPPORTED';
  const missingReason = 'NO_DATA';
  const hiddenSections: { label: string; reason: string }[] = [];
  const addHidden = (label: string, supported: boolean, hasData: boolean) => {
    if (!supported) {
      hiddenSections.push({ label, reason: modeReason });
      return;
    }
    if (!hasData) {
      hiddenSections.push({ label, reason: missingReason });
    }
  };
  addHidden('Consensus Targets', supportsAnalyst, hasConsensusTargets);
  addHidden('Annual Performance', supportsFundamentals, hasArray(data.financialHistory));
  addHidden('Analyst Sentinel', supportsAnalyst, hasArray(data.recommendationTrend));
  addHidden('Balance Sheet', supportsFundamentals, hasArray(data.balanceSheet));
  addHidden('Cash Flow', supportsFundamentals, hasArray(data.cashflow));
  addHidden('Earnings Surprise', supportsFundamentals, hasArray(data.earningsHistory));
  addHidden('Key Financials', supportsFundamentals, hasKeyFinancials);
  addHidden('Analyst Actions', supportsAnalyst, hasArray(data.upgradeDowngradeHistory));
  addHidden('Insider Activity', supportsFundamentals, hasArray(data.insiderTransactions));
  addHidden('Ownership and Dominance', supportsFundamentals, !!data.majorHolders && hasArray(data.holders?.institutional));
  addHidden('ESG Score', supportsFundamentals, !!data.esg && data.esg.totalScore > 0);
  addHidden('Calendar Events', supportsFundamentals, hasCalendarEvents);

  const volatilityPct = (() => {
    const historyWindow = (data.history || []).slice(-20);
    if (historyWindow.length < 2) return null;
    const returns = historyWindow.slice(1).map((point, idx) => {
      const prev = historyWindow[idx].close;
      if (!prev) return 0;
      return (point.close - prev) / prev;
    });
    if (returns.length === 0) return null;
    const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    const variance = returns.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / returns.length;
    return Math.sqrt(variance) * 100;
  })();
  const betaValue = Number(data.financials?.beta);
  const showBeta = supportsFundamentals && Number.isFinite(betaValue) && betaValue > 0;

  const analysisTitles = isCrypto
    ? {
        technical: 'Price Action',
        fundamental: 'Fundamental Limits',
        operational: 'Network Notes',
        market: 'Market Catalysts',
        risk: 'Volatility and Risk'
      }
    : isIndex
      ? {
          technical: 'Index Momentum',
          fundamental: 'Constituent Breadth',
          operational: 'Macro Drivers',
          market: 'Market Catalysts',
          risk: 'Systemic Risk'
        }
      : {
          technical: 'Technical Outlook',
          fundamental: 'Fundamental Context',
          operational: 'Operational Strategy',
          market: 'Market Catalysts',
          risk: 'Risk Assessment'
        };

  const isPositive = data.price.changePercent >= 0;
  const signalColor = isPositive ? 'text-emerald-500' : 'text-rose-500';

  return (
    <div className="h-screen bg-[#09090b] text-slate-200 font-sans flex flex-col overflow-hidden">

      {/* HEADER BAR */}
      <header className="h-14 border-b border-white/5 bg-[#0c0c0f] flex-none flex items-center justify-between px-6 z-50">
        <div className="flex items-center gap-5">
          <button onClick={onBack} className="text-slate-500 hover:text-white transition-colors">
            <ArrowLeft size={18} />
          </button>

          <div className="h-5 w-px bg-white/10" />

          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-sm font-bold text-slate-500 relative overflow-hidden">
              {data.profile?.website ? (
                <img
                  src={`https://unavatar.io/${data.profile.website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}?fallback=false`}
                  alt="logo"
                  className="w-full h-full object-contain relative z-10"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.opacity = '0';
                    const fallback = e.currentTarget.nextSibling as HTMLElement;
                    if (fallback) fallback.style.display = 'flex';
                  }}
                />
              ) : (
                <img
                  src={`https://unavatar.io/${ticker}?fallback=false`}
                  alt="logo"
                  className="w-full h-full object-contain relative z-10"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.opacity = '0';
                    const fallback = e.currentTarget.nextSibling as HTMLElement;
                    if (fallback) fallback.style.display = 'flex';
                  }}
                />
              )}
              <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-slate-500 bg-white/5" style={{ display: 'none' }}>
                {ticker.charAt(0)}
              </div>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-white">{ticker}</h1>
                <span className="px-1.5 py-0.5 text-[9px] font-mono uppercase tracking-widest bg-white/5 border border-white/10 text-slate-400 rounded">
                  {modeLabel}
                </span>
              </div>
              <span className="text-xs text-slate-500 truncate max-w-[180px]">{data.profile.name}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-5">
          <button
            onClick={() => setShowSettings(true)}
            className="h-8 w-8 flex items-center justify-center rounded-lg bg-white/5 border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 transition-all"
          >
            <Settings size={16} />
          </button>
          <div className="text-right hidden sm:flex flex-col">
            <div className="flex items-center gap-2 justify-end">
              <div className={`h-2 w-2 rounded-full ${isPositive ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              <span className="text-sm font-mono font-semibold text-white">${formatFixed(data.price.current)}</span>
            </div>
            <span className={`text-xs font-mono ${signalColor}`}>
              {data.price.change > 0 ? '+' : ''}{formatFixed(data.price.change)} ({formatFixed(data.price.changePercent)}%)
            </span>
          </div>

          <div className="h-5 w-px bg-white/10" />

          <div className="flex gap-2">
            <button
              onClick={() => window.print()}
              className="h-8 w-8 flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#27272a] rounded transition-all"
              title="Print"
            >
              <Printer size={14} />
            </button>
            <button
              onClick={() => {
                if (!data || !report || isGeneratingPDF) return;
                setIsGeneratingPDF(true);
                const schedulePDF = () => {
                  downloadPDF(ticker, data, report).catch((error) => {
                    logger.error('PDF generation failed', error instanceof Error ? error : new Error(String(error)));
                    setPdfError('PDF oluşturulamadı. Lütfen tekrar deneyin.');
                    setTimeout(() => setPdfError(null), 4000);
                  }).finally(() => {
                    setIsGeneratingPDF(false);
                  });
                };
                if ('requestIdleCallback' in window) {
                  requestIdleCallback(schedulePDF, { timeout: 100 });
                } else {
                  setTimeout(schedulePDF, 0);
                }
              }}
              disabled={isGeneratingPDF}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isGeneratingPDF ? (
                <>
                  <RefreshCcw size={14} className="animate-spin" /> Generating...
                </>
              ) : (
                <>
                  <Download size={14} /> Export PDF
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto w-full">
        <div className="max-w-[1600px] mx-auto p-6 md:p-8 space-y-6">

          {(isIndex || isCrypto) && (
            <div className="border border-[#27272a] bg-[#101014] rounded-sm px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="px-2 py-1 text-[9px] font-mono uppercase tracking-widest bg-white/5 border border-white/10 text-slate-300 rounded">
                  Mode: {modeLabel}
                </div>
                <div className="text-xs text-slate-400">
                  Fundamentals hidden for {modeLabel.toLowerCase()} assets. Showing price action, volatility, and news.
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-[9px] text-slate-500">
                <span className="px-2 py-1 bg-white/5 rounded">Price History</span>
                <span className="px-2 py-1 bg-white/5 rounded">News</span>
                <span className="px-2 py-1 bg-white/5 rounded">{isCrypto ? 'Market Sentiment' : 'Index Pulse'}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 border border-[#27272a] bg-[#121214] rounded-sm">

            <div className="lg:col-span-8 border-r border-[#27272a] p-0 flex flex-col">
              <div className="flex items-center justify-between p-4 border-b border-[#27272a] bg-[#18181b]">
                <div className="flex gap-4">
                  <div className="text-label">Price Action</div>
                  <div className="text-label text-slate-500">Vol: {data.price.volume}</div>
                </div>
                <div className="flex items-center gap-1">
                  {(['1d', '5d', '1m', '3m', '6m', '1y', '5y'] as const).map((period) => (
                    <button
                      key={period}
                      onClick={() => setSelectedPeriod(period)}
                      className={`px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider transition-all ${
                        selectedPeriod === period
                          ? 'bg-blue-600 text-white border border-blue-500/50'
                          : 'bg-white/5 text-slate-400 hover:text-slate-200 hover:bg-white/10 border border-transparent'
                      } rounded`}
                    >
                      {period}
                    </button>
                  ))}
                </div>
              </div>

              <div className="price-chart-container h-[400px] w-full bg-[#121214] relative p-4 group overflow-hidden">
                <div className="absolute inset-0 opacity-[0.05] pointer-events-none" style={{
                  backgroundImage: `repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(255,255,255,0.03) 2px, rgba(255,255,255,0.03) 4px),
                                   repeating-linear-gradient(-45deg, transparent, transparent 2px, rgba(255,255,255,0.02) 2px, rgba(255,255,255,0.02) 4px)`,
                  backgroundSize: '8px 8px'
                }}></div>
                {isMounted && (
                <ResponsiveContainer width="100%" height="100%" key={`price-${priceChartKey}`} minHeight={400} debounce={150}>
                  <AreaChart data={chartData} margin={{ top: 10, right: 30, left: 10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="fillSimple" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={isPositive ? CHART_COLORS.UP_TREND : CHART_COLORS.DOWN_TREND} stopOpacity={0.1} />
                        <stop offset="95%" stopColor={isPositive ? CHART_COLORS.UP_TREND : CHART_COLORS.DOWN_TREND} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                    <XAxis
                      dataKey="date"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#52525b', fontSize: 10 }}
                      minTickGap={30}
                    />
                    <YAxis
                      orientation="right"
                      domain={['auto', 'auto']}
                      tick={{ fill: '#71717a', fontSize: 11, fontFamily: 'monospace' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val) => `$${val}`}
                    />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#09090b', borderColor: '#3f3f46', fontSize: '12px' }}
                      itemStyle={{ color: '#fff' }}
                      labelStyle={{ color: '#a1a1aa', marginBottom: '4px' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="price"
                      stroke={isPositive ? CHART_COLORS.UP_TREND : CHART_COLORS.DOWN_TREND}
                      strokeWidth={1.5}
                      fill="url(#fillSimple)"
                      activeDot={{ r: 4, fill: '#fff' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
                )}
              </div>

              <div className="grid grid-cols-4 divide-x divide-[#27272a] border-t border-[#27272a]">
                <MetricBox label="Open" value={formatFixed(latestHistory?.open)} />
                <MetricBox label="High" value={formatFixed(latestHistory?.high)} />
                <MetricBox label="Low" value={formatFixed(latestHistory?.low)} />
                <MetricBox label="Mkt Cap" value={data.price.marketCap} />
              </div>
            </div>

            <div className="lg:col-span-4 p-6 flex flex-col gap-6 bg-[#18181b]/50 max-h-[calc(400px+4rem+1px+3rem)]">
              <div className="flex flex-col flex-1 min-h-0">
                <div className="text-label mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Target size={12} className="text-blue-500" />
                    <span className="font-outfit font-bold tracking-wider">Summary</span>
                  </div>
                </div>
                <div className="flex items-center gap-4 mb-4">
                  <div className="h-12 w-12 rounded-sm bg-white/5 p-1.5 flex-none flex items-center justify-center border border-white/5 shadow-2xl relative">
                    {data.profile?.website ? (
                      <img
                        src={`https://unavatar.io/${data.profile.website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}?fallback=false`}
                        alt="logo"
                        className="w-full h-full object-contain relative z-10"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.opacity = '0';
                          const fallback = e.currentTarget.nextSibling as HTMLElement;
                          if (fallback) fallback.style.display = 'flex';
                        }}
                      />
                    ) : (
                      <img
                        src={`https://unavatar.io/${ticker}?fallback=false`}
                        alt="logo"
                        className="w-full h-full object-contain relative z-10"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.opacity = '0';
                          const fallback = e.currentTarget.nextSibling as HTMLElement;
                          if (fallback) fallback.style.display = 'flex';
                        }}
                      />
                    )}
                    <div className="absolute inset-0 flex items-center justify-center text-[18px] font-black text-slate-600 bg-slate-900 uppercase">
                      {ticker.charAt(0)}
                    </div>
                  </div>
                  <div className="text-3xl font-black text-white tracking-tighter italic uppercase flex items-center gap-3 font-outfit">
                    {(() => {
                      const firstWord = report.verdict?.split(/[\s.,!?;:]+/)[0]?.toUpperCase() || 'NEUTRAL';
                      return firstWord;
                    })()}
                    <div className="relative h-6 w-6">
                      <Activity size={24} className={isPositive ? 'text-emerald-500' : 'text-rose-500'} />
                      <div className={`absolute inset-0 rounded-full ${isPositive ? 'bg-emerald-500/20' : 'bg-rose-500/20'} animate-ping`} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between mb-4">
                  <div className="h-1.5 flex-1 bg-[#27272a] rounded-full overflow-hidden mr-4">
                    <div className="h-full bg-blue-600 w-3/4 animate-[pulse_2s_infinite]" />
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto pr-2 py-2 custom-scrollbar">
                  <div className="prose prose-invert prose-sm max-w-none text-slate-400">
                    {report.summary && report.summary.trim().length > 0 ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {report.summary}
                      </ReactMarkdown>
                    ) : (
                      <p className="text-rose-500 text-xs">⚠ AI analysis failed to generate summary</p>
                    )}
                  </div>
                </div>
              </div>

              {showConsensusTargets && (
                <div className="mt-auto pt-6 border-t border-[#27272a]">
                  <div className="text-label mb-3">Consensus Targets</div>
                  <div className="space-y-3">
                    <div className="flex justify-between items-end text-xs">
                      <span className="text-slate-500 font-mono">${data.analysts.targetLow.toLocaleString()}</span>
                      <span className="text-white font-mono font-medium">${data.analysts.targetMean.toLocaleString()}</span>
                      <span className="text-slate-500 font-mono">${data.analysts.targetHigh.toLocaleString()}</span>
                    </div>
                    <div className="relative h-1.5 w-full bg-[#27272a] rounded-full">
                      <div className="absolute top-0 bottom-0 bg-[#3f3f46] rounded-full" style={{ left: '10%', right: '10%' }} />
                      <div className="absolute top-[-2px] bottom-[-2px] w-1 bg-white shadow-[0_0_8px_white]" style={{
                        left: `${Math.max(10, Math.min(90, 10 + (80 * (data.price.current - data.analysts.targetLow) / (data.analysts.targetHigh - data.analysts.targetLow || 1))))}%`
                      }} />
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-600 uppercase tracking-widest">
                      <span>Conservative</span>
                      <span>Aggressive</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            {showAnnualPerformance && (
              <div className="annual-performance-chart border border-[#27272a] bg-[#18181b]/50 rounded-sm p-4 shadow-2xl">
                <div className="text-label mb-2">Annual Performance</div>
                <div className="h-[200px] w-full">
                  {isMounted && (
                  <ResponsiveContainer width="100%" height="100%" key={`ann-${chartKey}`} minHeight={200} debounce={150}>
                    <BarChart data={data.financialHistory} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: '#71717a', fontSize: 9 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#52525b', fontSize: 9 }} tickFormatter={(val) => val > 1000000000 ? (val / 1000000000).toFixed(1) + 'B' : (val / 1000000).toFixed(0) + 'M'} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', fontSize: '10px' }} />
                      <Bar dataKey="revenue" name="Rev" fill={CHART_COLORS.BAR_PRIMARY} radius={[2, 2, 0, 0]} barSize={20} />
                      <Bar dataKey="earnings" name="Net" fill={CHART_COLORS.BAR_SECONDARY} radius={[2, 2, 0, 0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}

            {showAnalystSentinel && (
              <div className="analyst-sentinel-chart border border-[#27272a] bg-[#18181b]/50 rounded-sm p-4 shadow-2xl">
                <div className="text-label mb-2">Analyst Sentinel</div>
                <div className="h-[200px] w-full">
                  {isMounted && (
                  <ResponsiveContainer width="100%" height="100%" key={`sent-${chartKey}`} minHeight={200} debounce={150}>
                    <BarChart data={data.recommendationTrend} layout="vertical" stackOffset="expand" margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <XAxis type="number" hide />
                      <YAxis dataKey="period" type="category" axisLine={false} tickLine={false} tick={{ fill: '#71717a', fontSize: 9 }} width={40} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', fontSize: '9px' }} />
                      <Bar dataKey="strongBuy" name="S_Buy" stackId="a" fill="#10b981" barSize={15} />
                      <Bar dataKey="buy" name="Buy" stackId="a" fill="#34d399" barSize={15} />
                      <Bar dataKey="hold" name="Hold" stackId="a" fill="#fbbf24" barSize={15} />
                      <Bar dataKey="sell" name="Sell" stackId="a" fill="#f43f5e" barSize={15} />
                      <Bar dataKey="strongSell" name="S_Sell" stackId="a" fill="#ef4444" radius={[0, 4, 4, 0]} barSize={15} />
                    </BarChart>
                  </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}

            {showBalanceSheet && (
              <div className="border border-[#27272a] bg-[#18181b]/50 rounded-sm p-4 shadow-2xl">
                <div className="text-label mb-2">Balance Sheet</div>
                <div className="h-[200px] w-full">
                  {isMounted && (
                  <ResponsiveContainer width="100%" height="100%" key={`bal-${chartKey}`} minHeight={200} debounce={150}>
                    <BarChart data={data.balanceSheet} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: '#71717a', fontSize: 9 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#52525b', fontSize: 9 }} tickFormatter={(val) => val > 1000000000 ? (val / 1000000000).toFixed(1) + 'B' : (val / 1000000).toFixed(0) + 'M'} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', fontSize: '10px' }} />
                      <Bar dataKey="cash" name="Cash" fill="#10b981" radius={[2, 2, 0, 0]} barSize={20} />
                      <Bar dataKey="debt" name="Debt" fill="#ef4444" radius={[2, 2, 0, 0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}

            {showCashflow && (
              <div className="border border-[#27272a] bg-[#18181b]/50 rounded-sm p-4 shadow-2xl">
                <div className="text-label mb-2">Cash Flow</div>
                <div className="h-[200px] w-full">
                  {isMounted && (
                  <ResponsiveContainer width="100%" height="100%" key={`cf-${chartKey}`} minHeight={200} debounce={150}>
                    <BarChart data={data.cashflow} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: '#71717a', fontSize: 9 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#52525b', fontSize: 9 }} tickFormatter={(val) => val > 1000000000 ? (val / 1000000000).toFixed(1) + 'B' : (val / 1000000).toFixed(0) + 'M'} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', fontSize: '10px' }} />
                      <Bar dataKey="operating" name="Ops" fill="#3b82f6" radius={[2, 2, 0, 0]} barSize={20} />
                      <Bar dataKey="free" name="Free" fill="#8b5cf6" radius={[2, 2, 0, 0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}

            {showPriceVolume && (
              <div className="border border-[#27272a] bg-[#18181b]/50 rounded-sm p-4 shadow-2xl">
                <div className="text-label mb-2">Price & Volume</div>
                <div className="h-[200px] w-full">
                  {isMounted && (
                  <ResponsiveContainer width="100%" height="100%" key={`pv-${priceChartKey}`} minHeight={200} debounce={150}>
                    <ComposedChart data={priceVolumeData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#71717a', fontSize: 9 }} />
                      <YAxis yAxisId="price" axisLine={false} tickLine={false} tick={{ fill: '#52525b', fontSize: 9 }} tickFormatter={(val) => `$${val.toFixed(0)}`} />
                      <YAxis yAxisId="volume" orientation="right" axisLine={false} tickLine={false} tick={{ fill: '#52525b', fontSize: 9 }} tickFormatter={() => ''} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', fontSize: '10px' }} />
                      <Bar yAxisId="volume" dataKey="volumeNormalized" name="Volume" fill="rgba(148, 163, 184, 0.2)" radius={[2, 2, 0, 0]} />
                      <Area yAxisId="price" type="monotone" dataKey="price" name="Price" stroke="#3b82f6" fill="rgba(59, 130, 246, 0.1)" strokeWidth={2} />
                    </ComposedChart>
                  </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}

            {showEarningsHistory && (
              <div className="border border-[#27272a] bg-[#18181b]/50 rounded-sm p-4 shadow-2xl">
                <div className="text-label mb-2">Earnings Surprise (EPS)</div>
                <div className="h-[200px] w-full">
                  {isMounted && (
                  <ResponsiveContainer width="100%" height="100%" key={`eps-${chartKey}`} minHeight={200} debounce={150}>
                    <BarChart data={data.earningsHistory} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#71717a', fontSize: 9 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#52525b', fontSize: 9 }} />
                      <Tooltip contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', fontSize: '10px' }} />
                      <Bar dataKey="estimate" name="Est" fill="#94a3b8" radius={[2, 2, 0, 0]} barSize={30} />
                      <Bar dataKey="actual" name="Act" fill="#3b82f6" radius={[2, 2, 0, 0]} barSize={30} />
                    </BarChart>
                  </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}
          </div>


          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

            <div className="lg:col-span-2 space-y-8">
              {(() => {
                const getF = (k: string) => (report as any)[k] || (report as any)[k.replace(/[A-Z]/g, l => `_${l.toLowerCase()}`)] || "";
                return (
                  <>
                    <AnalysisSection
                      title={analysisTitles.technical}
                      content={getF("technicalAnalysis")}
                      date={Date.now()}
                    />
                    <AnalysisSection
                      title={analysisTitles.fundamental}
                      content={getF("fundamentalAnalysis")}
                      date={Date.now()}
                    />
                    <AnalysisSection
                      title={analysisTitles.operational}
                      content={getF("operationalRoadmap")}
                      date={Date.now()}
                    />
                    <AnalysisSection
                      title={analysisTitles.market}
                      content={getF("marketTrends")}
                      date={Date.now()}
                    />
                    <AnalysisSection
                      title={analysisTitles.risk}
                      content={getF("riskAssessment")}
                      date={Date.now()}
                      danger
                    />
                  </>
                );
              })()}
            </div>

            <div className="space-y-6 lg:sticky lg:top-6 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto custom-scrollbar">

              {hiddenSections.length > 0 && (
                <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                  <div className="text-label mb-3 flex items-center gap-2">
                    <Database size={12} /> Hidden Panels
                  </div>
                  <div className="space-y-2">
                    {hiddenSections.map((item) => (
                      <div key={`${item.label}-${item.reason}`} className="flex items-start justify-between gap-4 text-[10px]">
                        <span className="text-slate-300">{item.label}</span>
                        <span className="text-slate-600 font-mono uppercase">{item.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="border border-blue-500/30 bg-blue-900/10 rounded-sm p-5 relative overflow-hidden group">
                <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
                  <Activity size={60} />
                </div>
                <div className="text-label text-blue-400 mb-4 flex items-center gap-2">
                  <Activity size={12} /> {isCrypto ? 'Crypto Pulse' : isIndex ? 'Index Pulse' : 'Market Metrics'}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-[10px] text-blue-300/60 uppercase font-mono">Beta</div>
                    <div className="text-lg font-mono font-bold text-white">
                      {data.financials?.beta && data.financials.beta !== 'N/A'
                        ? parseFloat(data.financials.beta).toFixed(2)
                        : 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-blue-300/60 uppercase font-mono">Day Change</div>
                    <div className={`text-lg font-mono font-bold ${data.price.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {data.price.changePercent >= 0 ? '+' : ''}{data.price.changePercent.toFixed(2)}%
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-4 border-t border-blue-500/20 text-[10px] text-blue-200/50 italic">
                  *Based on real-time market data from Yahoo Finance.
                </div>
              </div>

              {showCalendarEvents && (
                <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                  <div className="text-label mb-4 flex items-center gap-2">
                    <Calendar size={12} /> Upcoming Events
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">Earnings Date</span>
                      <span className="text-slate-200 font-medium">{data.calendarEvents.earningsDate}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">Ex-Dividend</span>
                      <span className="text-slate-200 font-medium">{data.calendarEvents.exDividendDate}</span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-500">Div. Rate</span>
                      <span className="text-slate-200 font-medium">
                        {data.calendarEvents?.dividend && data.calendarEvents.dividend > 0
                          ? `$${formatFixed(data.calendarEvents.dividend)}`
                          : '-'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {data.news && data.news.length > 0 && (
                <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                  <div className="text-label mb-4 flex items-center gap-2">
                    <Newspaper size={12} /> News Wire
                  </div>
                  <div className="space-y-4">
                    {data.news.map((item, i) => (
                      <a key={i} href={item.link} target="_blank" rel="noopener noreferrer" className="block group">
                        <h4 className="text-xs font-medium text-slate-300 group-hover:text-blue-400 leading-snug transition-colors mb-1">
                          {item.title}
                        </h4>
                        <div className="flex justify-between items-center text-[9px] text-slate-500 uppercase">
                          <span>{item.publisher}</span>
                          <span>{item.providerPublishTime > 0 ? new Date(item.providerPublishTime * 1000).toLocaleDateString() : 'N/A'}</span>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {showAnalystActions && (
                <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                  <div className="text-label mb-4 flex items-center gap-2">
                    <Target size={12} /> Recent Analyst Actions
                  </div>
                  <div className="space-y-3">
                    {data.upgradeDowngradeHistory.map((action, i) => (
                      <div key={i} className="flex justify-between items-start text-xs border-b border-[#27272a] last:border-0 pb-2 last:pb-0">
                        <div>
                          <div className="font-medium text-slate-200">{action.firm}</div>
                          <div className="text-[9px] text-slate-500">{action.date}</div>
                        </div>
                        <div className="flex items-center gap-1.5 text-right">
                          <span className="text-[10px] text-slate-400 capitalize">{action.toGrade || action.action}</span>
                          {(action.action.toLowerCase().includes('up') || action.action.toLowerCase().includes('init')) ? (
                            <ArrowUpRight size={12} className="text-emerald-500" />
                          ) : (
                            <ArrowDownRight size={12} className="text-rose-500" />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showInsiderActivity && (
                <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                  <div className="text-label mb-4">Insider Activity</div>
                  <div className="space-y-3">
                    {data.insiderTransactions.map((t, i) => (
                      <div key={i} className="flex justify-between items-start text-xs border-b border-[#27272a] last:border-0 pb-2 last:pb-0">
                        <div>
                          <div className="font-medium text-slate-200">{t.name}</div>
                          <div className="text-[9px] text-slate-500">{t.relation} • {t.date}</div>
                        </div>
                        <div className="text-right">
                          <div className={`font-mono font-bold ${t.transaction.includes('Buy') ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {t.transaction.includes('Buy') ? '+' : '-'}{t.shares.toLocaleString()}
                          </div>
                          <div className="text-[9px] text-slate-500">${t.value.toLocaleString()}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showESG && (
                <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                  <div className="text-label mb-2">ESG Risk Rating</div>
                  <div className="flex items-end gap-2 mb-4">
                    <span className="text-3xl font-bold text-white">{data.esg.totalScore}</span>
                    <span className="text-xs font-medium text-slate-500 mb-1">Total Score</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Env: {data.esg.environmentScore}</span>
                    <span>Soc: {data.esg.socialScore}</span>
                    <span>Gov: {data.esg.governanceScore}</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#27272a] rounded-full mt-2 overflow-hidden">
                    <div className="h-full bg-slate-400" style={{ width: `${Math.min(100, (data.esg.totalScore / 50) * 100)}%` }} />
                  </div>
                </div>
              )}

              <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                <div className="text-label mb-4 flex items-center gap-2">
                  <Activity size={12} /> Tech & Quant Matrix
                </div>
                <div className="grid grid-cols-2 gap-2 mb-6">
                  <div className="p-3 bg-black/20 border border-[#27272a] rounded">
                    <div className="text-[9px] text-slate-500 uppercase">RSI (Stable)</div>
                    <div className="text-sm font-mono font-bold text-white">
                      {(() => {
                        const prices = data.history.slice(-14).map(h => h.close);
                        if (prices.length < 2) return "50.00";
                        let gains = 0, losses = 0;
                        for (let i = 1; i < prices.length; i++) {
                          const diff = prices[i] - prices[i - 1];
                          if (diff > 0) gains += diff; else losses -= diff;
                        }
                        const rs = (gains / 14) / (losses / 14 || 1);
                        return (100 - (100 / (1 + rs))).toFixed(2);
                      })()}
                    </div>
                  </div>
                  <div className="p-3 bg-black/20 border border-[#27272a] rounded">
                    <div className="text-[9px] text-slate-500 uppercase">Trend Signal</div>
                    <div className={`text-sm font-mono font-bold ${data.price.changePercent > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {data.price.changePercent > 0 ? 'BULLISH' : 'BEARISH'}
                    </div>
                  </div>
                  <div className="p-3 bg-black/20 border border-[#27272a] rounded">
                    <div className="text-[9px] text-slate-500 uppercase">{showBeta ? 'Beta' : 'Volatility'}</div>
                    <div className="text-sm font-mono font-bold text-white">
                      {showBeta ? betaValue.toFixed(2) : volatilityPct !== null ? `${volatilityPct.toFixed(2)}%` : 'N/A'}
                    </div>
                  </div>
                  <div className="p-3 bg-black/20 border border-[#27272a] rounded">
                    <div className="text-[9px] text-slate-500 uppercase">Day Range</div>
                    <div className="text-[10px] font-mono font-bold text-slate-400">
                      {((data.price.current - (data.history[data.history.length - 1]?.low || 0)) / ((data.history[data.history.length - 1]?.high - data.history[data.history.length - 1]?.low) || 1) * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>

                {showOwnershipSection && (
                  <>
                    <div className="text-label mb-4 flex items-center gap-2">
                      <Users size={12} /> Ownership & Dominance
                    </div>
                    <div className="mb-6 space-y-3">
                      <div>
                        <div className="flex justify-between text-[10px] mb-1">
                          <span className="text-slate-500">Insiders</span>
                          <span className="text-slate-200 font-mono">{(data.majorHolders.insidersPercent * 100).toFixed(2)}%</span>
                        </div>
                        <div className="h-1 w-full bg-[#27272a] rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, data.majorHolders.insidersPercent * 100)}%` }} />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-[10px] mb-1">
                          <span className="text-slate-500">Institutions</span>
                          <span className="text-slate-200 font-mono">{(data.majorHolders.institutionsPercent * 100).toFixed(2)}%</span>
                        </div>
                        <div className="h-1 w-full bg-[#27272a] rounded-full overflow-hidden">
                          <div className="h-full bg-purple-500" style={{ width: `${Math.min(100, data.majorHolders.institutionsPercent * 100)}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="text-label mb-3 text-[10px] text-slate-500 uppercase tracking-widest">Top Institutions</div>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-500 text-left border-b border-[#27272a]">
                          <th className="pb-2 font-medium">Holder</th>
                          <th className="pb-2 font-medium text-right">Stake</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#27272a]">
                        {data.holders.institutional.slice(0, 5).map((h, i) => (
                          <tr key={i} className="group">
                            <td className="py-2.5 flex items-center gap-2 text-slate-300 group-hover:text-white truncate max-w-[140px]">
                              <div className="w-4 h-4 rounded-full bg-[#27272a] flex items-center justify-center text-[8px] font-bold text-slate-500 flex-none uppercase">
                                {h.name.charAt(0)}
                              </div>
                              {h.name}
                            </td>
                            <td className="py-2.5 text-right font-mono text-slate-400">{h.share}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </div>

              {showKeyFinancials && (
                <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                  <div className="text-label mb-4">Key Financials (TTM)</div>
                  <div className="space-y-3">
                    <KeyMetricRow label="P/E Ratio" value={data.financials.peRatio} />
                    <KeyMetricRow label="EPS (Diluted)" value={data.financials.eps} />
                    <KeyMetricRow label="Beta" value={data.financials.beta} />
                    <KeyMetricRow label="Div Yield" value={data.financials.dividendYield || '-'} />
                  </div>
                </div>
              )}

              {/* Market Intelligence / News */}
              <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                <div className="text-label mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Newspaper size={12} /> Market Intelligence
                  </div>
                </div>
                <div className="space-y-4">
                  {data.news && data.news.length > 0 ? (
                    data.news.slice(0, 5).map((n, i) => (
                      <div key={i} className="group cursor-pointer">
                        <a href={n.link} target="_blank" rel="noreferrer" className="block">
                          <div className="text-[10px] text-slate-500 mb-1 flex justify-between">
                            <span>{n.publisher}</span>
                            <span>{new Date(n.providerPublishTime * 1000).toLocaleDateString()}</span>
                          </div>
                          <h4 className="text-[11px] font-medium text-slate-300 group-hover:text-blue-400 transition-colors line-clamp-2 leading-relaxed">
                            {n.title}
                          </h4>
                        </a>
                      </div>
                    ))
                  ) : (
                    <div className="text-[10px] text-slate-600 italic">No recent news available.</div>
                  )}
                </div>
              </div>

              <div className="border border-[#27272a] bg-[#121214] rounded-sm p-5">
                <div className="text-label mb-4">Citations</div>
                <div className="space-y-2">
                  {report.sources?.map((s, i) => (
                    <a key={i} href={s.uri} target="_blank" rel="noreferrer" className="block text-xs text-blue-400 hover:text-blue-300 hover:underline truncate">
                      [{i + 1}] {s.title}
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-white/5 py-4 flex items-center justify-between text-xs text-slate-500">
            <span>Report generated {new Date(report.generatedAt).toLocaleString()}</span>
            <span>Financial Analysis Report</span>
          </div>

        </div>
      </main>

      <SettingsModal
        config={config}
        onUpdateConfig={onUpdateConfig}
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
      />

      {/* Error Toast */}
      {pdfError && (
        <div className="fixed bottom-6 right-6 z-50 bg-red-600 text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 animate-fade-in">
          <span className="text-sm">{pdfError}</span>
          <button
            onClick={() => setPdfError(null)}
            className="text-white/80 hover:text-white"
          >
            &times;
          </button>
        </div>
      )}
    </div>
  );
}, (prevProps, nextProps) => {
  return prevProps.ticker === nextProps.ticker &&
    prevProps.cachedReport === nextProps.cachedReport &&
    prevProps.cachedData === nextProps.cachedData &&
    prevProps.config === nextProps.config &&
    prevProps.onUpdateConfig === nextProps.onUpdateConfig;
});

interface MetricBoxProps {
  label: string;
  value: string | number;
}

const MetricBox = ({ label, value }: MetricBoxProps) => (
  <div className="p-4 flex flex-col gap-1 items-start bg-[#121214]">
    <div className="text-label">{label}</div>
    <div className="text-sm font-mono font-medium text-white">{typeof value === 'number' ? value.toFixed(2) : value}</div>
  </div>
);

interface AnalysisSectionProps {
  title: string;
  content: string;
  date: number;
  danger?: boolean;
}

const AnalysisSection = ({ title, content, date, danger }: AnalysisSectionProps) => {
  if (!content || content.trim().length === 0) {
    return null;
  }
  
  return (
    <section className="border border-[#27272a] bg-[#121214] rounded-sm p-6 relative overflow-hidden group">
      <div className="absolute top-0 right-0 p-4 opacity-[0.02] group-hover:opacity-5 transition-opacity">
        <Layers size={80} />
      </div>
      <div className="flex items-center justify-between mb-6 border-b border-[#27272a] pb-4">
        <div className="flex items-center gap-3">
          <div className={`h-2 w-2 rounded-full ${danger ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]' : 'bg-blue-500 shadow-[0_0_8px_#3b82f6]'}`} />
          <h3 className={`text-xs font-black uppercase tracking-[0.2em] ${danger ? 'text-rose-500' : 'text-slate-200'}`}>{title}</h3>
        </div>
        <span className="text-[9px] font-mono text-slate-600">{new Date(date).toLocaleTimeString()}</span>
      </div>
      <div className="prose prose-invert prose-sm max-w-none">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {content}
        </ReactMarkdown>
      </div>
    </section>
  );
};

interface KeyMetricRowProps {
  label: string;
  value: string | number;
  dim?: boolean;
}

const KeyMetricRow = ({ label, value, dim }: KeyMetricRowProps) => (
  <div className="flex justify-between items-center text-xs">
    <span className="text-slate-500">{label}</span>
    <span className={`font-mono font-medium ${dim ? 'text-slate-600' : 'text-slate-200'}`}>{value}</span>
  </div>
);


export default ReportView;
