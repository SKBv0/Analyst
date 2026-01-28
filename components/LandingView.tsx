import React, { useState, memo, useCallback, useEffect, useRef } from 'react';
import { ArrowRight, Search, Settings, Trash2, TrendingUp, TrendingDown, Activity, X, Clock, FileText, RefreshCw } from 'lucide-react';
import { AppConfig, HistoryItem } from '../types';
import SettingsModal from './SettingsModal';
import logger from '../services/logger';
import { POPULAR_TICKERS } from '../constants';

const getApiBaseUrl = () => {
  // @ts-ignore - Vite injects this at build time
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:4001';
};

/**
 * Memoized history card component for performance optimization
 * Displays analysis snapshot with verdict indicator and timestamp
 */
const HistoryCard = memo(({
  item,
  onLoad,
  onDelete,
  formatTime
}: {
  item: HistoryItem;
  onLoad: (analysisId?: string) => void;
  onDelete: (analysisId?: string) => void;
  formatTime: (ts: number) => string;
}) => {
  const [showAnalyses, setShowAnalyses] = useState(false);
  
  if (!item.analyses || item.analyses.length === 0) {
    return null;
  }
  
  const latestAnalysis = item.analyses[0];
  const hasMultiple = item.analyses.length > 1;
  
  const isBullish = latestAnalysis.report.verdict.toLowerCase().includes('bull') || latestAnalysis.report.verdict.toLowerCase().includes('buy');
  const isBearish = latestAnalysis.report.verdict.toLowerCase().includes('bear') || latestAnalysis.report.verdict.toLowerCase().includes('sell');

  return (
    <div className="relative group">
      <button
        onClick={() => onLoad()}
        className="w-full p-4 bg-white/[0.02] border border-white/5 rounded-xl text-left transition-colors hover:bg-white/[0.04] hover:border-white/10"
      >
        <div className="flex justify-between items-start mb-3">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold text-white">
              {item.ticker}
            </span>
            {hasMultiple && (
              <span className="text-[9px] font-black text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded">
                {item.analyses.length}
              </span>
            )}
          </div>
          <div className={`h-6 w-6 rounded-md flex items-center justify-center ${isBullish ? 'bg-emerald-500/10 text-emerald-500' : isBearish ? 'bg-rose-500/10 text-rose-500' : 'bg-white/5 text-slate-500'}`}>
            {isBullish ? <TrendingUp size={14} /> : isBearish ? <TrendingDown size={14} /> : <Activity size={14} />}
          </div>
        </div>

        <div className={`text-xs font-medium ${isBullish ? 'text-emerald-500' : isBearish ? 'text-rose-500' : 'text-blue-500'}`}>
          {latestAnalysis.report.verdict}
        </div>

        <div className="mt-2 text-[10px] text-slate-600">
          {formatTime(latestAnalysis.timestamp)}
        </div>
      </button>

      {hasMultiple && (
        <button
          onClick={(e) => { e.stopPropagation(); setShowAnalyses(!showAnalyses); }}
          className="absolute bottom-2 right-2 h-6 w-6 rounded-md bg-blue-500/10 text-blue-400 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-blue-500/20"
        >
          <Clock className="h-3 w-3" />
        </button>
      )}

      <button
        onClick={(e) => { e.stopPropagation(); onDelete(); }}
        className="absolute -top-1.5 -right-1.5 h-6 w-6 rounded-full bg-rose-500/90 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <X className="h-3 w-3" />
      </button>

      {showAnalyses && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-[#111114] border border-white/10 rounded-xl shadow-2xl z-50 overflow-hidden animate-fade-in">
          <div className="p-3 border-b border-white/5">
            <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Analysis History</div>
          </div>
          <div className="max-h-[200px] overflow-y-auto">
            {item.analyses.map((analysis, idx) => {
              const isLatest = idx === 0;
              const aBullish = analysis.report.verdict.toLowerCase().includes('bull');
              const aBearish = analysis.report.verdict.toLowerCase().includes('bear');
              
              return (
                <div key={analysis.id} className="relative group/analysis">
                  <button
                    onClick={(e) => { e.stopPropagation(); setShowAnalyses(false); onLoad(analysis.id); }}
                    className="w-full p-3 text-left hover:bg-white/5 transition-colors flex items-center justify-between"
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[10px] font-medium ${aBullish ? 'text-emerald-500' : aBearish ? 'text-rose-500' : 'text-blue-500'}`}>
                          {analysis.report.verdict}
                        </span>
                        {isLatest && (
                          <span className="text-[8px] font-black text-blue-400 bg-blue-500/10 px-1 py-0.5 rounded">
                            LATEST
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] text-slate-600">
                        {formatTime(analysis.timestamp)}
                      </div>
                    </div>
                    <button
                      onClick={(e) => { e.stopPropagation(); onDelete(analysis.id); setShowAnalyses(false); }}
                      className="h-5 w-5 rounded bg-rose-500/10 text-rose-400 flex items-center justify-center opacity-0 group-hover/analysis:opacity-100 transition-opacity hover:bg-rose-500/20"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

/**
 * LandingView Component Props
 */
interface LandingViewProps {
  onSearch: (query: string, forceNew?: boolean) => void;
  config: AppConfig;
  onUpdateConfig: (config: AppConfig) => void;
  history: HistoryItem[];
  onLoadHistory: (item: HistoryItem, analysisId?: string) => void;
  onDeleteHistory: (ticker: string, analysisId?: string) => void;
  onClearHistory: () => void;
}

/**
 * Autocomplete search result structure
 */
interface AutocompleteResult {
  symbol: string;
  shortname: string;
  exchange: string;
  type: string;
}

/**
 * LandingView Component
 * Entry point with search functionality and analysis history vault
 * 
 * Features:
 * - Ticker search with autocomplete
 * - Popular tickers quick access
 * - Analysis history with snapshots
 * - Settings configuration
 * - Keyboard navigation support
 */
const LandingView: React.FC<LandingViewProps> = ({ onSearch, config, onUpdateConfig, history, onLoadHistory, onDeleteHistory, onClearHistory }) => {
  const [query, setQuery] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [autocompleteResults, setAutocompleteResults] = useState<AutocompleteResult[]>([]);
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [autocompleteStatus, setAutocompleteStatus] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [pendingTicker, setPendingTicker] = useState<string>('');
  const [existingItem, setExistingItem] = useState<HistoryItem | null>(null);
  const autocompleteRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    logger.info('Component mounted', { component: 'LandingView' });
    return () => {
      logger.info('Component unmounted', { component: 'LandingView' });
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const fetchAutocomplete = useCallback(async (searchQuery: string) => {
    if (searchQuery.trim().length < 2) {
      setAutocompleteResults([]);
      setShowAutocomplete(false);
      setAutocompleteStatus('idle');
      return;
    }

    setAutocompleteStatus('loading');
    setShowAutocomplete(true);

    try {
      const response = await fetch(`${getApiBaseUrl()}/api/autocomplete?q=${encodeURIComponent(searchQuery)}`);
      if (!response.ok) {
        setAutocompleteStatus('error');
        setAutocompleteResults([]);
        return;
      }
      const data = await response.json();
      const quotes = data.quotes || [];
      setAutocompleteResults(quotes);
      setAutocompleteStatus(quotes.length > 0 ? 'idle' : 'empty');
      setSelectedIndex(-1);
    } catch (error) {
      setAutocompleteResults([]);
      setAutocompleteStatus('error');
      logger.warn('Autocomplete fetch failed', { query: searchQuery });
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    if (query.trim().length >= 2) {
      debounceRef.current = setTimeout(() => {
        fetchAutocomplete(query);
      }, 300);
    } else {
      setAutocompleteResults([]);
      setShowAutocomplete(false);
    }

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [query, fetchAutocomplete]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (autocompleteRef.current && !autocompleteRef.current.contains(event.target as Node) &&
          inputRef.current && !inputRef.current.contains(event.target as Node)) {
        setShowAutocomplete(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    setSelectedIndex(-1);
  };

  const handleSelectAutocomplete = (result: AutocompleteResult) => {
    setQuery(result.symbol);
    setShowAutocomplete(false);
    
    const ticker = result.symbol.toUpperCase().trim();
    const existing = history.find(h => h.ticker === ticker);
    
    if (existing && existing.analyses.length > 0) {
      setPendingTicker(ticker);
      setExistingItem(existing);
      setShowConfirmModal(true);
    } else {
      onSearch(result.symbol);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showAutocomplete || autocompleteResults.length === 0) {
      if (e.key === 'Enter') {
        handleSubmit(e as any);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => prev < autocompleteResults.length - 1 ? prev + 1 : prev);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => prev > 0 ? prev - 1 : -1);
    } else if (e.key === 'Enter' && selectedIndex >= 0) {
      e.preventDefault();
      handleSelectAutocomplete(autocompleteResults[selectedIndex]);
    } else if (e.key === 'Escape') {
      setShowAutocomplete(false);
    }
  };


  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    
    const ticker = query.toUpperCase().trim();
    const existing = history.find(h => h.ticker === ticker);
    
    if (existing && existing.analyses.length > 0) {
      setPendingTicker(ticker);
      setExistingItem(existing);
      setShowConfirmModal(true);
    } else {
      onSearch(query);
    }
  };
  
  const handleNewAnalysis = () => {
    setShowConfirmModal(false);
    onSearch(pendingTicker, true);
    setPendingTicker('');
    setExistingItem(null);
  };
  
  const handleLoadExisting = () => {
    setShowConfirmModal(false);
    if (existingItem) {
      handleLoadItem(existingItem);
    }
    setPendingTicker('');
    setExistingItem(null);
  };

  const handleQuickAccess = (ticker: string) => {
    const existing = history.find(h => h.ticker === ticker.toUpperCase());
    
    if (existing && existing.analyses.length > 0) {
      setPendingTicker(ticker.toUpperCase());
      setExistingItem(existing);
      setShowConfirmModal(true);
    } else {
      onSearch(ticker);
    }
  };

  const formatTime = useCallback((ts: number) => {
    const diff = Date.now() - ts;
    if (diff < 60000) return 'SYNC_READY';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}M_AGO`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}H_AGO`;
    return new Date(ts).toLocaleDateString().replace(/\//g, '_');
  }, []);

  const handleLoadItem = useCallback((item: HistoryItem, analysisId?: string) => {
    setTimeout(() => {
      onLoadHistory(item, analysisId);
    }, 0);
  }, [onLoadHistory]);

  const handleDeleteItem = useCallback((ticker: string, analysisId?: string) => {
    onDeleteHistory(ticker, analysisId);
  }, [onDeleteHistory]);

  return (
    <div className="relative flex h-screen w-full flex-col items-center justify-center px-6 overflow-hidden bg-surface-dark">
      <div className="absolute inset-0 grid-bg pointer-events-none" />

      <button
        onClick={() => setShowSettings(true)}
        className="absolute top-8 right-8 h-10 w-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 transition-all z-20 group"
      >
        <Settings className="h-5 w-5 group-hover:rotate-90 transition-transform duration-500" />
      </button>

      <div className="w-full max-w-3xl flex flex-col gap-10 items-center z-10 animate-fade-in">
        <div className="text-center space-y-4">
          <div className="flex flex-col items-center">
            <h1 className="text-6xl md:text-8xl font-bold text-white tracking-tight leading-none select-none">
              Asset<span className="text-blue-500">Analyst</span>
            </h1>
          </div>
          <p className="text-sm text-slate-500 font-medium tracking-wide pt-4">
            AI-Powered Market Analysis
          </p>
        </div>

        <div className="w-full space-y-8">
          <form onSubmit={handleSubmit} className="relative">
            <div className="flex items-center bg-[#111114] border border-white/10 rounded-2xl p-2 pr-4 focus-within:border-blue-500/40 focus-within:bg-[#131316] transition-colors duration-200">
              <div className="h-14 w-14 flex items-center justify-center text-slate-600">
                <Search className="h-5 w-5" />
              </div>
              <div className="flex-1 relative">
                <input
                  ref={inputRef}
                  autoFocus
                  value={query}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  onFocus={() => query.length >= 2 && autocompleteResults.length > 0 && setShowAutocomplete(true)}
                  className="w-full h-14 bg-transparent border-0 px-2 text-xl text-white focus:ring-0 focus:outline-none placeholder:text-slate-600 font-medium"
                  placeholder="Enter ticker symbol or company name..."
                  type="text"
                />
                {showAutocomplete && (
                  <div
                    ref={autocompleteRef}
                    className="absolute top-full left-0 right-0 mt-2 bg-[#111114] border border-white/10 rounded-xl shadow-2xl overflow-hidden z-50 max-h-[300px] overflow-y-auto"
                  >
                    {autocompleteStatus === 'loading' && (
                      <div className="px-4 py-6 text-center">
                        <div className="inline-block w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                        <p className="text-xs text-slate-500 mt-2">Searching...</p>
                      </div>
                    )}
                    {autocompleteStatus === 'error' && (
                      <div className="px-4 py-4 text-center">
                        <p className="text-xs text-red-400">Search failed. Please try again.</p>
                      </div>
                    )}
                    {autocompleteStatus === 'empty' && (
                      <div className="px-4 py-4 text-center">
                        <p className="text-xs text-slate-500">No results found</p>
                      </div>
                    )}
                    {autocompleteStatus === 'idle' && autocompleteResults.map((result, index) => (
                      <button
                        key={`${result.symbol}-${index}`}
                        type="button"
                        onClick={() => handleSelectAutocomplete(result)}
                        className={`w-full px-4 py-3 text-left hover:bg-white/5 transition-colors ${
                          index === selectedIndex ? 'bg-blue-600/20 border-l-2 border-blue-500' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex flex-col">
                            <span className="text-sm font-semibold text-white">{result.symbol}</span>
                            <span className="text-xs text-slate-400 mt-0.5">{result.shortname}</span>
                          </div>
                          {result.exchange && (
                            <span className="text-[10px] text-slate-600 uppercase tracking-wider px-2 py-1 bg-white/5 rounded">
                              {result.exchange}
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="submit"
                className="h-11 px-8 bg-blue-600 text-white rounded-xl font-semibold text-xs hover:bg-blue-500 active:scale-[0.98] transition-all flex items-center gap-2"
              >
                Analyze
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          {/* Quick Access Chips */}
          <div className="flex items-center justify-center gap-2">
            {POPULAR_TICKERS.map(t => (
              <button
                key={t}
                onClick={() => handleQuickAccess(t)}
                className="px-4 py-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/5 text-xs font-medium text-slate-400 hover:text-white transition-colors"
              >
                {t}
              </button>
            ))}
          </div>

          {/* Recent Analyses */}
          {history.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-medium text-slate-500">Recent</span>
                <button
                  onClick={onClearHistory}
                  className="text-xs text-slate-600 hover:text-rose-500 transition-colors flex items-center gap-1.5"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {history.map((item) => (
                  <HistoryCard
                    key={item.ticker}
                    item={item}
                    onLoad={(analysisId) => handleLoadItem(item, analysisId)}
                    onDelete={(analysisId) => handleDeleteItem(item.ticker, analysisId)}
                    formatTime={formatTime}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <SettingsModal
        config={config}
        onUpdateConfig={onUpdateConfig}
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
      />

      {/* Analysis Confirmation Modal */}
      {showConfirmModal && existingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/95 backdrop-blur-xl animate-fade-in">
          <div className="w-full max-w-lg bg-surface-card border border-white/10 rounded-3xl overflow-hidden shadow-2xl relative">
            <div className="p-8 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center">
                  <FileText className="h-6 w-6 text-blue-400" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white uppercase tracking-widest">Existing Analysis Found</h2>
                  <p className="text-[10px] text-slate-500 mt-1 uppercase tracking-wider">{pendingTicker}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowConfirmModal(false);
                  setPendingTicker('');
                  setExistingItem(null);
                }}
                className="h-10 w-10 flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/5 rounded-full transition-all"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-10 space-y-6">
              {/* Latest Analysis Preview */}
              {(() => {
                const latest = existingItem.analyses[0];
                const verdict = latest.report.verdict.toLowerCase();
                const isBullish = verdict.includes('bull') || verdict.includes('buy');
                const isBearish = verdict.includes('bear') || verdict.includes('sell');
                const price = latest.data.price;
                const priceChange = price.changePercent || 0;
                const isPositive = priceChange >= 0;
                
                return (
                  <div className="p-6 rounded-2xl bg-gradient-to-br from-white/[0.03] to-white/[0.01] border border-white/10 space-y-5">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="text-2xl font-bold text-white">{pendingTicker}</span>
                          <span className={`text-xs font-black px-3 py-1 rounded-full uppercase tracking-wider ${
                            isBullish ? 'bg-emerald-500/20 text-emerald-400' :
                            isBearish ? 'bg-rose-500/20 text-rose-400' :
                            'bg-blue-500/20 text-blue-400'
                          }`}>
                            {latest.report.verdict}
                          </span>
                        </div>
                        <div className="flex items-baseline gap-3">
                          <span className="text-lg font-semibold text-white">
                            ${price.current.toFixed(2)}
                          </span>
                          <span className={`text-sm font-bold ${isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {isPositive ? '+' : ''}{priceChange.toFixed(2)}%
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em] mb-1">Latest</div>
                        <div className="text-xs font-semibold text-slate-400">
                          {new Date(latest.timestamp).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric'
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-white/5">
                      <p className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em] mb-2">Summary Preview</p>
                      <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                        {latest.report.summary || 'No summary available'}
                      </p>
                    </div>
                  </div>
                );
              })()}

              {/* History Stats */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                  <div className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em] mb-2">Total Analyses</div>
                  <div className="text-2xl font-bold text-white">{existingItem.analyses.length}</div>
                  {existingItem.analyses.length > 1 && (
                    <div className="text-[9px] text-slate-500 mt-1">
                      {existingItem.analyses.length - 1} older available
                    </div>
                  )}
                </div>
                
                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                  <div className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em] mb-2">Last Updated</div>
                  <div className="text-sm font-semibold text-white">
                    {(() => {
                      const diff = Date.now() - existingItem.analyses[0].timestamp;
                      const hours = Math.floor(diff / 3600000);
                      const days = Math.floor(diff / 86400000);
                      if (days > 0) return `${days}d ago`;
                      if (hours > 0) return `${hours}h ago`;
                      return 'Just now';
                    })()}
                  </div>
                  <div className="text-[9px] text-slate-500 mt-1">
                    {new Date(existingItem.analyses[0].timestamp).toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <button
                  onClick={handleNewAnalysis}
                  className="w-full px-6 py-5 rounded-2xl bg-blue-600 text-white font-black text-xs uppercase tracking-widest hover:bg-blue-500 transition-all shadow-[0_0_30px_rgba(13,127,242,0.2)] flex items-center justify-center gap-3 group"
                >
                  <RefreshCw className="h-4 w-4 group-hover:rotate-180 transition-transform duration-500" />
                  Run New Analysis
                </button>

                <button
                  onClick={handleLoadExisting}
                  className="w-full px-6 py-5 rounded-2xl border border-white/10 bg-white/[0.02] text-slate-300 font-black text-xs uppercase tracking-widest hover:bg-white/5 hover:border-white/20 transition-all flex items-center justify-center gap-3"
                >
                  <FileText className="h-4 w-4" />
                  View Existing Analysis
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* System Status Bar */}
      <div className="absolute bottom-6 left-0 right-0 px-8 flex justify-between items-center z-20 opacity-40 hover:opacity-100 transition-opacity">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="h-1 w-1 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">System_Online</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-1 w-1 bg-blue-500 rounded-full" />
            <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Analysis_Active</span>
          </div>
        </div>
        <div className="text-[9px] font-black text-slate-700 uppercase tracking-[0.5em]">
          Analyst v12.0.4 // © 2026
        </div>
      </div>
    </div>
  );
};

export default LandingView;
