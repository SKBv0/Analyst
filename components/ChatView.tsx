
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronLeft, ArrowUp, RefreshCcw, LayoutDashboard, Settings, XCircle } from 'lucide-react';
import { AreaChart, Area, ResponsiveContainer, YAxis } from 'recharts';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChatMessage, YFinanceData, AIReport, AppConfig } from '../types';
import { getFinancialDataAndAnalysis, chatWithAnalysis } from '../services/aiService';
import SettingsModal from './SettingsModal';
import logger from '../services/logger';
import { LIMITS, LOADING_STEPS } from '../constants';

/**
 * ChatView Component Props
 */
interface ChatViewProps {
  initialQuery: string;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onViewReport: () => void;
  onBack: () => void;
  onDataLoaded?: (data: YFinanceData, report: AIReport) => void;
  config: AppConfig;
  onUpdateConfig: (config: AppConfig) => void;
  existingData?: YFinanceData;
  existingReport?: AIReport;
}

/**
 * Generates fallback sparkline data when historical data unavailable
 * Creates synthetic price variation around current price
 * @param currentPrice - Current asset price
 * @returns Array of price points for visualization
 */
const generateSparklineFallback = (currentPrice: number) => {
  return Array.from({ length: SPARKLINE_POINTS }, (_, i) => ({
    price: +(currentPrice - (Math.random() * currentPrice * 0.05) + (Math.random() * currentPrice * 0.05)).toFixed(2),
  }));
};

/**
 * Extracts sparkline data from available sources
 * Priority: Historical data → Report simulation → Fallback generation
 * @param data - Financial data object
 * @param report - Optional AI report with historical simulation
 * @returns Array of price data points for sparkline chart
 */
const getSparklineData = (data: YFinanceData, report?: AIReport): { price: number }[] => {
  if (data.history && data.history.length > 0) {
    const recentHistory = data.history.slice(-15).map(day => ({
      price: day.close
    }));
    const prices = recentHistory.map(d => d.price);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    if (maxPrice - minPrice > MIN_PRICE_VARIATION) {
      return recentHistory;
    }
  }
  
  if (report?.historicalSim && report.historicalSim.length > 0) {
    const prices = report.historicalSim.map(d => d.price);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    if (maxPrice - minPrice > MIN_PRICE_VARIATION) {
      return report.historicalSim.map(d => ({ price: d.price }));
    }
  }
  
  return generateSparklineFallback(data.price.current);
};

const toNumber = (value: string | number | undefined): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (!value) return null;
  const cleaned = String(value).replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const MIN_PRICE_VARIATION = 0.01;
const SPARKLINE_POINTS = 15;
const PROGRESS_LIMIT = 98;
const PROGRESS_INTERVAL_MS = 50;
const STEP_DELAY_MS = 300;
const LOADING_STEP_DELAY_MS = 200;
const MIN_STEP_DURATION_MS = 400;

/**
 * ChatView Component
 * Main analysis interface with interactive chat and report preview
 * 
 * Features:
 * - Automatic analysis generation on mount
 * - Real-time progress indicators
 * - Interactive Q&A with AI
 * - Report preview cards
 * - Message history persistence
 * - Settings configuration
 */
const ChatView: React.FC<ChatViewProps> = ({ initialQuery, messages, setMessages, onViewReport, onBack, onDataLoaded, config, onUpdateConfig, existingData, existingReport }) => {
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [currentAnalysis, setCurrentAnalysis] = useState<{ data: YFinanceData, report: AIReport } | null>(null);
  const [loadingStep, setLoadingStep] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [showProgress, setShowProgress] = useState(false);
  const [loadingSteps, setLoadingSteps] = useState<Array<{ title: string, description: string }>>([]);
  const [showSettings, setShowSettings] = useState(false);
  const loadingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const stepProgressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentStepRef = useRef<number>(0);
  const inlineIntervalsRef = useRef<NodeJS.Timeout[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const isUnmountingRef = useRef(false);

  useEffect(() => {
    if (existingData && existingReport) {
      setCurrentAnalysis({ data: existingData, report: existingReport });
    }
  }, [existingData, existingReport]);

  useEffect(() => {
    mountedRef.current = true;
    isUnmountingRef.current = false;
    logger.info('Component mounted', { component: 'ChatView' });
    return () => {
      isUnmountingRef.current = true;
      mountedRef.current = false;
      logger.info('Component unmounted', { component: 'ChatView' });
      
      setTimeout(() => {
        if (isUnmountingRef.current && abortControllerRef.current) {
          abortControllerRef.current.abort();
          abortControllerRef.current = null;
        }
      }, 100);
      
      if (loadingTimerRef.current) {
        clearInterval(loadingTimerRef.current);
        loadingTimerRef.current = null;
      }
      if (stepProgressTimerRef.current) {
        clearInterval(stepProgressTimerRef.current);
        stepProgressTimerRef.current = null;
      }
      // Clean up inline intervals from progress animation loop
      inlineIntervalsRef.current.forEach(clearInterval);
      inlineIntervalsRef.current = [];
    };
  }, []);

  const performAnalysis = useCallback(async (ticker: string, force = false) => {
    if (!mountedRef.current || isUnmountingRef.current) {
      logger.info('Analysis skipped - component not mounted', { ticker });
      return;
    }
    
    // Abort previous request if exists
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setIsTyping(true);
    setShowProgress(true);
    setLoadingStep(0);
    setStepProgress(0);
    currentStepRef.current = 0;
    const steps = LOADING_STEPS.getSteps(ticker);
    setLoadingSteps(steps);
    logger.info('Analysis started', { ticker, force, provider: config.provider, model: config.model });

    if (loadingTimerRef.current) {
      clearInterval(loadingTimerRef.current);
    }
    if (stepProgressTimerRef.current) {
      clearInterval(stepProgressTimerRef.current);
    }

    const analysisStartTime = Date.now();
    const stepStartTime = Date.now();

    const startStepProgress = () => {
      if (stepProgressTimerRef.current) {
        clearInterval(stepProgressTimerRef.current);
      }
      setStepProgress(0);
      
      stepProgressTimerRef.current = setInterval(() => {
        if (!mountedRef.current) return;
        setStepProgress(prev => {
          if (prev >= 95) {
            return 95;
          }
          return prev + Math.random() * 3 + 1;
        });
      }, LOADING_STEP_DELAY_MS);
    };

    startStepProgress();
    
    loadingTimerRef.current = setInterval(() => {
      if (!mountedRef.current) return;
      currentStepRef.current += 1;
      setLoadingStep(prev => {
        const nextStep = prev + 1;
        if (nextStep >= steps.length) {
          if (loadingTimerRef.current) {
            clearInterval(loadingTimerRef.current);
            loadingTimerRef.current = null;
          }
          return steps.length - 1;
        }
        setStepProgress(0);
        startStepProgress();
        return nextStep;
      });
    }, 2000);

    try {
      const { data, report } = await getFinancialDataAndAnalysis(ticker, config, abortController.signal);
      
      if (!mountedRef.current) return;

      const totalElapsed = Date.now() - analysisStartTime;
      const currentStep = currentStepRef.current;
      
      if (loadingTimerRef.current) {
        clearInterval(loadingTimerRef.current);
        loadingTimerRef.current = null;
      }
      if (stepProgressTimerRef.current) {
        clearInterval(stepProgressTimerRef.current);
        stepProgressTimerRef.current = null;
      }
      
      setStepProgress(100);
      await new Promise(resolve => setTimeout(resolve, STEP_DELAY_MS));
      if (!mountedRef.current) return;
      
      if (currentStep < steps.length - 1) {
        const avgTimePerStep = totalElapsed / (currentStep + 1);

        for (let i = currentStep + 1; i < steps.length; i++) {
          if (!mountedRef.current) return;
          setLoadingStep(i);
          setStepProgress(0);

          const stepStart = Date.now();
          const progressInterval = setInterval(() => {
            if (!mountedRef.current) return;
            const elapsed = Date.now() - stepStart;
            const progress = Math.min(PROGRESS_LIMIT, (elapsed / avgTimePerStep) * 100);
            setStepProgress(progress);

            if (progress >= PROGRESS_LIMIT) {
              clearInterval(progressInterval);
              inlineIntervalsRef.current = inlineIntervalsRef.current.filter(id => id !== progressInterval);
            }
          }, PROGRESS_INTERVAL_MS);

          inlineIntervalsRef.current.push(progressInterval);

          await new Promise(resolve => setTimeout(resolve, Math.max(MIN_STEP_DURATION_MS, avgTimePerStep)));
          clearInterval(progressInterval);
          inlineIntervalsRef.current = inlineIntervalsRef.current.filter(id => id !== progressInterval);
          if (!mountedRef.current) return;
          setStepProgress(100);
          await new Promise(resolve => setTimeout(resolve, LOADING_STEP_DELAY_MS));
        }
      }
      
      if (!mountedRef.current) return;

      setShowProgress(false);
      setCurrentAnalysis({ data, report });
      logger.info('Analysis completed', {
        ticker,
        price: data.price.current,
        changePercent: data.price.changePercent
      });

      const newMsg: ChatMessage = {
        id: 'data-' + Date.now(),
        role: 'assistant',
        content: '',
        type: 'report-preview',
        timestamp: Date.now(),
        data: data,
        report: report
      };

      setMessages(prev => [...prev, newMsg]);
      if (onDataLoaded) onDataLoaded(data, report);
    } catch (err) {
      if (abortController.signal.aborted) {
        logger.info('Analysis aborted', { ticker });
        return;
      }
      if (!mountedRef.current) return;
      if (err instanceof Error && err.name === 'AbortError') {
        logger.info('Analysis aborted', { ticker });
        return;
      }

      if (loadingTimerRef.current) {
        clearInterval(loadingTimerRef.current);
        loadingTimerRef.current = null;
      }
      if (stepProgressTimerRef.current) {
        clearInterval(stepProgressTimerRef.current);
        stepProgressTimerRef.current = null;
      }
      setShowProgress(false);
      logger.error('Analysis failed', err instanceof Error ? err : new Error(String(err)), { ticker });
      const errorMessage = err instanceof Error ? err.message : String(err);
      const isBackendError = errorMessage.includes('Backend fetch failed') || errorMessage.includes('400');
      const errorContent = isBackendError
        ? `**Backend Connection Error**\n\nUnable to fetch data for **${ticker}**. This may be due to:\n\n- Invalid ticker symbol\n- Backend server not running\n- Network connectivity issues\n\nPlease verify the ticker symbol and ensure the backend server is running on port 3001.`
        : `**Data Access Error**\n\n${errorMessage}\n\nPlease check the ticker symbol and try again.`;
      setMessages(prev => [...prev, { 
        id: 'err-' + Date.now(), 
        role: 'assistant', 
        content: errorContent, 
        timestamp: Date.now(),
        type: 'error'
      }]);
    } finally {
      if (mountedRef.current) {
        if (loadingTimerRef.current) {
          clearInterval(loadingTimerRef.current);
          loadingTimerRef.current = null;
        }
        if (stepProgressTimerRef.current) {
          clearInterval(stepProgressTimerRef.current);
          stepProgressTimerRef.current = null;
        }
        setIsTyping(false);
        setLoadingStep(0);
        setStepProgress(0);
        abortControllerRef.current = null;
      }
    }
  }, [config, onDataLoaded, setMessages]);



  const handleSend = async () => {
    if (!input.trim() || isTyping || !currentAnalysis) return;
    
    const userMsg = input.trim().slice(0, LIMITS.MAX_INPUT_LENGTH);
    if (userMsg.length !== input.trim().length) {
      logger.warn(`Input truncated to ${LIMITS.MAX_INPUT_LENGTH} characters`);
    }
    logger.info('Chat query', {
      asset: currentAnalysis.data.profile.name,
      length: userMsg.length
    });
    
    setInput('');
    setMessages(prev => [...prev, { id: Date.now().toString(), role: 'user', content: userMsg, timestamp: Date.now() }]);

    setIsTyping(true);
    try {
      const response = await chatWithAnalysis(userMsg, currentAnalysis.data, currentAnalysis.report, config);
      if (!mountedRef.current) return;
      
      logger.info('Chat response', {
        asset: currentAnalysis.data.profile.name,
        length: response.length
      });
      setMessages(prev => [...prev, { id: 'ai-' + Date.now(), role: 'assistant', content: response, timestamp: Date.now() }]);
    } catch (e) {
      if (!mountedRef.current) return;
      logger.error('Chat response failed', e instanceof Error ? e : new Error(String(e)), {
        asset: currentAnalysis.data.profile.name
      });
      setMessages(prev => [...prev, { 
        id: 'err-chat-' + Date.now(), 
        role: 'assistant', 
        content: "**Connection Error**\n\nUnable to connect to the AI service. Please check your configuration and try again.", 
        timestamp: Date.now(),
        type: 'error'
      }]);
    } finally {
      if (mountedRef.current) {
        setIsTyping(false);
      }
    }
  };

  const hasFetchedRef = useRef<string | null>(null);
  const performAnalysisRef = useRef(performAnalysis);
  
  useEffect(() => {
    performAnalysisRef.current = performAnalysis;
  }, [performAnalysis]);

  useEffect(() => {
    if (initialQuery && messages.length === 0 && hasFetchedRef.current !== initialQuery) {
      hasFetchedRef.current = initialQuery;
      performAnalysisRef.current(initialQuery.toUpperCase());
    }
  }, [initialQuery, messages.length]);

  useEffect(() => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    });
  }, [messages, isTyping]);

  return (
    <div className="flex flex-col h-screen bg-surface-dark">
      <nav className="flex-none flex items-center justify-between px-6 py-3 border-b border-white/5 bg-[#0c0c0f]">
        <button onClick={onBack} className="flex items-center gap-2 text-slate-500 hover:text-white transition-colors text-sm">
          <ChevronLeft className="h-4 w-4" /> Back
        </button>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[10px] font-mono text-slate-600 uppercase tracking-widest">Market Terminal // Active</span>
          </div>
          <button
            onClick={() => setShowSettings(true)}
            className="h-8 w-8 flex items-center justify-center rounded-lg bg-white/5 border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 transition-all"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </nav>

      <div className="flex-1 overflow-y-auto no-scrollbar p-6" ref={scrollRef}>
        <div className="max-w-3xl mx-auto space-y-8 flex flex-col items-start">
          {messages.map((msg) => {
            const price = msg.data?.price;
            const high52 = price?.high52 ?? 0;
            const low52 = price?.low52 ?? 0;
            const rangePosition = price && high52 > low52
              ? clamp(((price.current - low52) / (high52 - low52)) * 100, 0, 100)
              : null;
            const volume = toNumber(price?.volume);
            const avgVolume = toNumber(price?.avgVolume);
            const volumeRatio = volume && avgVolume && volume > 0 && avgVolume > 0 ? volume / avgVolume : null;
            const debtToEquityRaw = msg.data?.financials?.debtToEquity;
            const debtToEquity = debtToEquityRaw && debtToEquityRaw !== 'N/A' && debtToEquityRaw !== '0' ? toNumber(debtToEquityRaw) : null;
            
            if (msg.type === 'report-preview') {
              logger.debug('Quick report data parsing', {
                ticker: msg.data.profile?.name || 'Unknown',
                marketCap: msg.data.price.marketCap,
                peRatio: msg.data.financials.peRatio,
                targetMean: msg.data.analysts.targetMean,
                consensus: msg.data.analysts.consensus,
                volume,
                avgVolume,
                volumeRatio,
                debtToEquityRaw,
                debtToEquity,
                esgScore: msg.data?.esg?.totalScore,
                showMarketCap: !!(msg.data.price.marketCap && msg.data.price.marketCap !== 'N/A' && msg.data.price.marketCap !== '0'),
                showPeRatio: !!(msg.data.financials.peRatio && msg.data.financials.peRatio !== 'N/A' && msg.data.financials.peRatio !== '0'),
                showTargetMean: !!(msg.data.analysts.targetMean && msg.data.analysts.targetMean > 0),
                showConsensus: !!(msg.data.analysts.consensus && msg.data.analysts.consensus !== 'N/A'),
                showVolume: !!(volume && avgVolume && volume > 0 && avgVolume > 0 && volumeRatio),
                showRiskQuality: !!((debtToEquity !== null && debtToEquity !== undefined) || msg.data?.esg?.totalScore)
              });
            }
            
            const debtLabel = debtToEquity === null
              ? 'N/A'
              : debtToEquity > 150
                ? 'High Leverage'
                : debtToEquity > 80
                  ? 'Elevated'
                  : 'Balanced';
            const debtTone = debtToEquity === null
              ? 'text-slate-500'
              : debtToEquity > 150
                ? 'text-rose-400'
                : debtToEquity > 80
                  ? 'text-amber-400'
                  : 'text-emerald-400';
            const esgScore = msg.data?.esg?.totalScore ? msg.data.esg.totalScore : null;
            const trendLabel = price?.changePercent !== undefined
              ? price.changePercent >= 0
                ? 'Momentum: Up'
                : 'Momentum: Down'
              : 'Momentum: N/A';
            
            const momentumColor = price?.changePercent !== undefined
              ? price.changePercent >= 0
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-400'
              : 'border-slate-500/40 bg-slate-500/15 text-slate-400';
            
            const consensus = msg.data?.analysts?.consensus || 'N/A';
            const consensusUpper = consensus.toUpperCase();
            const consensusColor = consensusUpper.includes('STRONG BUY') || consensusUpper === 'BUY'
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
              : consensusUpper === 'HOLD' || consensusUpper.includes('NEUTRAL')
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                : consensusUpper.includes('SELL') || consensusUpper.includes('STRONG SELL')
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                  : 'border-blue-500/40 bg-blue-500/15 text-blue-400';
            
            const assetType = msg.data?.assetType || 'N/A';
            const assetColor = assetType === 'EQUITY'
              ? 'border-blue-500/40 bg-blue-500/15 text-blue-400'
              : assetType === 'CRYPTOCURRENCY'
                ? 'border-purple-500/40 bg-purple-500/15 text-purple-400'
                : assetType === 'INDEX'
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-400'
                  : 'border-slate-500/40 bg-slate-500/15 text-slate-400';

            return (
              <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div className="flex justify-between w-full mb-1.5 px-1 max-w-[85%]">
                <span className="text-[9px] font-mono text-blue-500/80 tracking-[0.2em] uppercase">
                  {msg.role === 'user' ? 'User' : 'Assistant'}
                </span>
                <span className="text-[9px] font-mono text-slate-700">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>

              <div className="max-w-[85%] w-full space-y-4">
                {msg.content && msg.type !== 'report-preview' && (
                  <div className={`rounded-xl border font-sans ${msg.role === 'user'
                    ? 'p-4 text-[13px] leading-relaxed bg-blue-600/10 border-blue-500/30 text-blue-100 shadow-[0_0_20px_rgba(37,99,235,0.05)] ml-auto min-w-[300px]'
                    : msg.type === 'error'
                      ? 'p-5 text-[13px] sm:text-[14px] leading-[1.7] bg-rose-950/20 border-rose-500/30 text-rose-100 shadow-[0_20px_50px_rgba(220,38,38,0.15)] relative overflow-hidden'
                      : 'p-5 text-[13px] sm:text-[14px] leading-[1.7] bg-[#111114] border-[#27272a] text-slate-200 shadow-[0_20px_50px_rgba(0,0,0,0.35)]'
                    }`}>
                    {msg.type === 'error' && (
                      <div className="absolute top-0 left-0 w-1 h-full bg-rose-500" />
                    )}
                    {msg.type === 'error' && (
                      <div className="flex items-center gap-2 mb-3 pb-3 border-b border-rose-500/20">
                        <XCircle className="h-4 w-4 text-rose-400 flex-shrink-0" />
                        <span className="text-xs font-mono font-bold text-rose-400 uppercase tracking-wider">Error</span>
                      </div>
                    )}
                    <div className={`chat-markdown ${msg.role === 'user' ? 'chat-markdown-user' : msg.type === 'error' ? 'chat-markdown-error' : 'chat-markdown-assistant'}`}>
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}

                {msg.type === 'report-preview' && msg.data && (
                  <div className="bg-[#0a0a0d] border border-[#27272a] rounded-sm overflow-hidden shadow-2xl animate-fade-in mb-4">
                    <div className="p-5 border-b border-white/5 bg-[#18181b]">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded bg-blue-600/20 flex items-center justify-center font-black text-blue-500 border border-blue-500/20 relative overflow-hidden">
                            {msg.data.profile.website && (
                              <img
                                src={`https://unavatar.io/${msg.data.profile.website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}?fallback=false`}
                                alt="logo"
                                className="w-full h-full object-contain relative z-10"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.opacity = '0';
                                }}
                              />
                            )}
                            <div className="absolute inset-0 flex items-center justify-center text-blue-500 font-black text-lg uppercase">
                              {msg.data.profile.name[0]}
                            </div>
                          </div>
                          <div>
                            <div className="text-sm font-black text-white tracking-tight italic uppercase font-outfit">{msg.data.profile.name}</div>
                            <div className="text-[10px] font-mono text-blue-400/80 mt-0.5">{initialQuery}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-base font-mono font-bold text-white tracking-tighter">${msg.data.price.current.toFixed(2)}</div>
                          <div className={`text-[9px] font-black uppercase tracking-wider ${msg.data.price.changePercent >= 0 ? 'text-emerald-500' : 'text-rose-500'
                            }`}>
                            {msg.data.price.changePercent >= 0 ? '+' : ''}{msg.data.price.changePercent.toFixed(2)}%
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-2 text-[8px] font-mono uppercase tracking-[0.2em]">
                        <span className={`px-2 py-1 rounded border font-bold ${assetColor}`}>
                          Asset: {assetType}
                        </span>
                        <span className={`px-2 py-1 rounded border font-bold ${consensusColor}`}>
                          Consensus: {consensus}
                        </span>
                        <span className="px-2 py-1 rounded border border-purple-500/40 bg-purple-500/15 text-purple-400 font-bold">
                          EPS: {msg.data.financials.eps || 'N/A'}
                        </span>
                        <span className={`px-2 py-1 rounded border font-bold ${momentumColor}`}>
                          {trendLabel}
                        </span>
                      </div>
                    </div>

                    <div className="h-24 w-full bg-[#0d0d11] border-y border-white/5 relative p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={getSparklineData(msg.data, msg.report)}>
                          <defs>
                            <linearGradient id={`gradient-${msg.id}`} x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor={msg.data.price.changePercent >= 0 ? '#10b981' : '#f43f5e'} stopOpacity={0.2} />
                              <stop offset="95%" stopColor={msg.data.price.changePercent >= 0 ? '#10b981' : '#f43f5e'} stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <YAxis hide domain={['auto', 'auto']} />
                          <Area
                            type="monotone"
                            dataKey="price"
                            stroke={msg.data.price.changePercent >= 0 ? '#10b981' : '#f43f5e'}
                            strokeWidth={1.5}
                            fillOpacity={1}
                            fill={`url(#gradient-${msg.id})`}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 border-b border-white/5 bg-[#0a0a0d]">
                      {msg.data.price.marketCap && msg.data.price.marketCap !== 'N/A' && msg.data.price.marketCap !== '0' && (
                        <div>
                          <div className="text-[8px] text-slate-600 font-bold uppercase tracking-wider mb-1">Mkt Cap</div>
                          <div className="text-[10px] font-mono font-bold text-slate-400">{msg.data.price.marketCap}</div>
                        </div>
                      )}
                      {msg.data.financials.peRatio && msg.data.financials.peRatio !== 'N/A' && msg.data.financials.peRatio !== '0' && (
                        <div>
                          <div className="text-[8px] text-slate-600 font-bold uppercase tracking-wider mb-1">P/E Ratio</div>
                          <div className="text-[10px] font-mono font-bold text-slate-300">{msg.data.financials.peRatio}</div>
                        </div>
                      )}
                      {msg.data.analysts.targetMean && msg.data.analysts.targetMean > 0 && (
                        <div>
                          <div className="text-[8px] text-slate-600 font-bold uppercase tracking-wider mb-1">Target Mean</div>
                          <div className="text-[10px] font-mono font-bold text-blue-400">${msg.data.analysts.targetMean}</div>
                        </div>
                      )}
                      {msg.data.analysts.consensus && msg.data.analysts.consensus !== 'N/A' && (
                        <div>
                          <div className="text-[8px] text-slate-600 font-bold uppercase tracking-wider mb-1">Consensus</div>
                          <div className="text-[10px] font-black text-primary-DEFAULT uppercase tracking-tighter">{msg.data.analysts.consensus}</div>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 border-b border-white/5 bg-[#0f0f13]">
                      {low52 > 0 && high52 > low52 && (
                        <div className="space-y-2">
                          <div className="text-[8px] text-slate-600 font-bold uppercase tracking-wider">52W Range Position</div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                            <span>${low52.toFixed(2)}</span>
                            <span className="text-slate-200">{rangePosition !== null ? `${Math.round(rangePosition)}%` : '—'}</span>
                            <span>${high52.toFixed(2)}</span>
                          </div>
                          <div className="relative h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500/70 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                              style={{ width: `${rangePosition !== null ? rangePosition : 0}%` }}
                            />
                          </div>
                        </div>
                      )}
                      {volume && avgVolume && volume > 0 && avgVolume > 0 && volumeRatio && (
                        <div className="space-y-2">
                          <div className="text-[8px] text-slate-600 font-bold uppercase tracking-wider">Volume vs Avg</div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                            <span>{msg.data.price.volume}</span>
                            <span className={volumeRatio >= 1 ? 'text-emerald-400' : 'text-amber-400'}>
                              x{volumeRatio.toFixed(2)}
                            </span>
                          </div>
                          <div className="text-[9px] text-slate-500">
                            {volumeRatio >= 1 ? 'Above average activity' : 'Below average activity'}
                          </div>
                        </div>
                      )}
                      {(debtToEquity !== null && debtToEquity !== undefined) || esgScore ? (
                        <div className="space-y-2">
                          <div className="text-[8px] text-slate-600 font-bold uppercase tracking-wider">Risk / Quality</div>
                          {debtToEquity !== null && debtToEquity !== undefined && (
                            <div className="flex items-center justify-between text-[10px] font-mono">
                              <span className={debtTone}>{debtLabel}</span>
                              <span className="text-slate-500">D/E {debtToEquity.toFixed(2)}</span>
                            </div>
                          )}
                          {esgScore && (
                            <div className="flex items-center gap-2 text-[9px] font-mono text-slate-500">
                              <div className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              <span>ESG {esgScore}</span>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>

                    {msg.report && msg.report.summary && msg.report.summary.trim().length > 0 && (() => {
                      let summaryText = msg.report.summary;
                      
                      if (typeof summaryText === 'string') {
                        if (summaryText.trim().startsWith('{') || summaryText.trim().startsWith('"')) {
                          try {
                            const parsed = JSON.parse(summaryText);
                            if (parsed.summary) {
                              summaryText = parsed.summary;
                            } else if (typeof parsed === 'string') {
                              summaryText = parsed;
                            }
                          } catch (e) {
                            if (summaryText.includes('"summary":')) {
                              const match = summaryText.match(/"summary":\s*"([^"]*(?:\\.[^"]*)*)"/);
                              if (match && match[1]) {
                                summaryText = match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
                              }
                            }
                          }
                        }
                      }
                      
                      return (
                        <div className="px-5 py-4 border-b border-white/5 bg-[#121214]">
                          <div className="chat-markdown chat-markdown-assistant text-[11px] text-slate-400 leading-relaxed">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {summaryText}
                            </ReactMarkdown>
                          </div>
                        </div>
                      );
                    })()}
                    <div className="p-4 bg-[#18181b]">
                      <button onClick={onViewReport} className="w-full py-2.5 rounded bg-blue-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-blue-500 transition-all flex items-center justify-center gap-2 border border-blue-400/20 shadow-[0_0_15px_rgba(37,99,235,0.2)]">
                        Initialize Deep Dive Analysis <LayoutDashboard className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {msg.role === 'assistant' && !msg.type && (
                  <div className="mt-1 flex items-center gap-2 px-1">
                    <div className="h-1 w-1 rounded-full bg-emerald-500 animate-pulse" />
                  </div>
                )}
              </div>
            </div>
          );
          })}

          {showProgress && (
            <div className="relative ml-4 max-w-[85%]">
              <div className="bg-[#111114] border border-[#27272a] rounded-lg p-5 shadow-lg">
                <div className="flex items-center gap-3 mb-6">
                  <div className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                  <h3 className="text-sm font-semibold text-white">
                    Analyzing {initialQuery}
                  </h3>
                </div>

                <div className="space-y-4 mb-6">
                  {loadingSteps.map((step, idx) => {
                    const isCompleted = idx < loadingStep;
                    const isActive = idx === loadingStep;
                    const progress = isCompleted ? 100 : isActive ? stepProgress : 0;

                    return (
                      <div key={idx} className="space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className={`h-6 w-6 rounded-full flex items-center justify-center text-xs font-semibold ${
                              isCompleted 
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                                : isActive 
                                ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30 animate-pulse' 
                                : 'bg-slate-800 text-slate-600 border border-slate-700'
                            }`}>
                              {isCompleted ? '✓' : idx + 1}
                            </div>
                            <span className={`text-xs font-medium ${
                              isCompleted 
                                ? 'text-emerald-300' 
                                : isActive 
                                ? 'text-blue-300' 
                                : 'text-slate-500'
                            }`}>
                              {step.title}
                            </span>
                          </div>
                          {isActive && (
                            <span className="text-[10px] text-blue-400/60 animate-pulse">Processing...</span>
                          )}
                        </div>
                        <div className="ml-9">
                          <p className="text-[11px] text-slate-400 leading-relaxed mb-2">
                            {step.description}
                          </p>
                          {(isActive || isCompleted) && (
                            <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                              <div 
                                className="h-full bg-blue-500 transition-all duration-300 ease-out"
                                style={{ width: `${Math.min(progress, 100)}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-white/5">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Overall Progress</span>
                    <span className="font-mono">
                      {loadingSteps.length > 0 
                        ? `${Math.round(((loadingStep + stepProgress / 100) / loadingSteps.length) * 100)}%` 
                        : '0%'}
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-500 to-blue-400 transition-all duration-300 ease-out"
                      style={{ 
                        width: loadingSteps.length > 0 
                          ? `${((loadingStep + stepProgress / 100) / loadingSteps.length) * 100}%` 
                          : '0%' 
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {isTyping && currentAnalysis && (
            <div className="flex items-center gap-3 ml-4 py-4 animate-pulse">
              <div className="flex gap-1">
                <div className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-[bounce_1s_infinite_0ms]" />
                <div className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-[bounce_1s_infinite_200ms]" />
                <div className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-[bounce_1s_infinite_400ms]" />
              </div>
              <span className="text-xs font-mono text-slate-500 tracking-widest uppercase">Processing Query...</span>
            </div>
          )}
        </div>
      </div>

      <div className="p-4 border-t border-white/5 bg-[#0c0c0f]">
        <div className="max-w-2xl mx-auto space-y-2">
          {input.trim() === '' && currentAnalysis && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar px-1 pb-1">
              {[
                "Key metrics",
                "Price trend",
                "Analyst view",
                "Risk factors",
                "Industry comparison",
                "Revenue growth"
              ].map((suggestion, idx) => (
                <button
                  key={idx}
                  onClick={() => setInput(suggestion)}
                  className="px-2 py-1 text-[9px] font-mono bg-white/[0.02] hover:bg-white/[0.05] border border-white/5 hover:border-white/10 text-slate-500 hover:text-slate-300 rounded transition-all whitespace-nowrap flex-shrink-0"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-1 w-full max-w-[85%]">
            <div className="flex gap-3 p-1.5 rounded bg-[#0d0d11] border border-[#27272a] shadow-inner focus-within:border-blue-500/50 transition-colors">
              <input
                value={input}
                onChange={(e) => {
                  const value = e.target.value;
                  setInput(value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                maxLength={LIMITS.MAX_INPUT_LENGTH}
                placeholder="Query analyst / request technical indicators..."
                className="flex-1 bg-transparent px-4 py-3 text-sm text-white focus:outline-none placeholder:text-slate-800 font-mono"
              />
              <button onClick={handleSend} className="h-11 w-11 flex items-center justify-center rounded bg-blue-600 text-white hover:bg-blue-500 transition-all shadow-[0_0_15px_rgba(37,99,235,0.1)]">
                <ArrowUp className="h-5 w-5" />
              </button>
            </div>
            {input.length > 0 && (
              <div className="flex justify-end px-2">
                <span className={`text-[10px] font-mono ${input.length > LIMITS.MAX_INPUT_LENGTH * 0.9 ? 'text-amber-500' : 'text-slate-600'}`}>
                  {input.length}/{LIMITS.MAX_INPUT_LENGTH}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <SettingsModal
        config={config}
        onUpdateConfig={onUpdateConfig}
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
      />
    </div>
  );
};

export default ChatView;
