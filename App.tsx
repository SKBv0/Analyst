
import React, { useState, useEffect, useCallback, useRef, Component, ErrorInfo, ReactNode } from 'react';
import { ViewState, ChatMessage, AIReport, YFinanceData, AppConfig, HistoryItem } from './types';
import LandingView from './components/LandingView';
import ChatView from './components/ChatView';
import ReportView from './components/ReportView';
import logger from './services/logger';
import { STORAGE_KEYS, LIMITS, MIGRATION_VERSION } from './constants';

/**
 * Error Boundary Component
 * Catches React render errors and displays fallback UI with recovery options
 * Prevents app crashes and provides user-friendly error messages
 */
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    logger.error('React Error Boundary caught error', {
      error: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack
    });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-surface-dark text-slate-200 flex items-center justify-center">
          <div className="max-w-md p-8 bg-[#121214] border border-red-500/30 rounded-lg text-center">
            <div className="text-red-400 text-xl font-semibold mb-4">Something went wrong</div>
            <div className="text-slate-400 text-sm mb-6">
              {this.state.error?.message || 'An unexpected error occurred'}
            </div>
            <div className="flex gap-4 justify-center">
              <button
                onClick={this.handleReset}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors"
              >
                Try Again
              </button>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-md transition-colors"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const DEFAULT_CONFIG: AppConfig = {
  provider: 'gemini',
  model: 'gemini-2.0-flash',
  systemInstruction: '',
  systemInstructions: {}
};

/**
 * Generates unique analysis ID
 * Format: TICKER_TIMESTAMP_RANDOM
 * @param ticker - Ticker symbol
 * @returns Unique analysis identifier
 */
const generateAnalysisId = (ticker: string): string => {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 9);
  return `${ticker}_${timestamp}_${random}`;
};

const getChatHistoryKey = (ticker: string, timestamp?: number) => {
  const base = `${STORAGE_KEYS.CHAT_HISTORY_PREFIX}${ticker.toUpperCase()}`;
  return timestamp ? `${base}_${timestamp}` : base;
};

const clearAllChatHistory = () => {
  try {
    const keys = Object.keys(localStorage);
    keys.forEach((key) => {
      if (key.startsWith(STORAGE_KEYS.CHAT_HISTORY_PREFIX)) {
        localStorage.removeItem(key);
      }
    });
  } catch (e) {
    logger.warn('Failed to clear chat history', { error: e instanceof Error ? e.message : String(e) });
  }
};

interface LegacyHistoryItem {
  ticker: string;
  name: string;
  timestamp: number;
  data: YFinanceData;
  report: AIReport;
}

/**
 * Migrates history data from old schema to new schema
 * Handles version transitions and data structure changes
 * Version 1.x: Single analysis per ticker
 * Version 2.x: Multiple analyses per ticker (snapshots)
 * 
 * @returns Migrated history items array
 */
const migrateHistory = (): HistoryItem[] => {
  try {
    const currentVersion = localStorage.getItem(STORAGE_KEYS.MIGRATION_VERSION);
    
    if (currentVersion === MIGRATION_VERSION) {
      const saved = localStorage.getItem(STORAGE_KEYS.HISTORY);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed as HistoryItem[];
    }

    logger.info('Migrating history data', { fromVersion: currentVersion || 'legacy', toVersion: MIGRATION_VERSION });
    
    const saved = localStorage.getItem(STORAGE_KEYS.HISTORY);
    if (!saved) {
      localStorage.setItem(STORAGE_KEYS.MIGRATION_VERSION, MIGRATION_VERSION);
      return [];
    }
    
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) {
      localStorage.setItem(STORAGE_KEYS.MIGRATION_VERSION, MIGRATION_VERSION);
      return [];
    }
    
    const migrated = parsed.map((item: LegacyHistoryItem | HistoryItem) => {
      if ('analyses' in item && Array.isArray(item.analyses)) {
        return item as HistoryItem;
      }
      
      const legacy = item as LegacyHistoryItem;
      if (legacy.data && legacy.report && legacy.timestamp) {
        return {
          ticker: legacy.ticker,
          name: legacy.name,
          analyses: [{
            id: `${legacy.ticker}_${legacy.timestamp}`,
            timestamp: legacy.timestamp,
            data: legacy.data,
            report: legacy.report
          }]
        } as HistoryItem;
      }
      
      return null;
    }).filter((item): item is HistoryItem => item !== null);
    
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(migrated));
    localStorage.setItem(STORAGE_KEYS.MIGRATION_VERSION, MIGRATION_VERSION);
    
    logger.info('History migration completed', { itemCount: migrated.length });
    return migrated;
  } catch (e) {
    logger.error('History migration failed', e instanceof Error ? e : new Error(String(e)));
    localStorage.removeItem(STORAGE_KEYS.HISTORY);
    localStorage.setItem(STORAGE_KEYS.MIGRATION_VERSION, MIGRATION_VERSION);
    return [];
  }
};

/**
 * Main Application Component
 * Orchestrates view transitions, state management, and data persistence
 * 
 * Responsibilities:
 * - View state management (LANDING → CHAT → REPORT)
 * - Analysis history persistence with LocalStorage
 * - Data and report caching
 * - Configuration management
 * - Chat history per analysis
 * - Error boundary wrapping
 */
const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewState>(ViewState.LANDING);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentAnalysisId, setCurrentAnalysisId] = useState<string>('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [reportCache, setReportCache] = useState<Record<string, AIReport>>({});
  const [dataCache, setDataCache] = useState<Record<string, YFinanceData>>({});
  
  const loadChatHistory = useCallback((ticker: string, timestamp?: number): ChatMessage[] => {
    try {
      const key = getChatHistoryKey(ticker, timestamp);
      const saved = localStorage.getItem(key);
      logger.debug('Loading chat history', { 
        ticker,
        timestamp,
        key,
        found: !!saved,
        dataLength: saved?.length || 0
      });
      if (!saved) {
        logger.debug('No chat history found for ticker', { ticker, timestamp });
        return [];
      }
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) {
        logger.warn('Invalid chat history format', { ticker, type: typeof parsed });
        return [];
      }
      logger.info('Chat history loaded successfully', { 
        ticker,
        timestamp,
        messageCount: parsed.length,
        messages: parsed.map(m => ({ id: m.id, role: m.role, type: m.type }))
      });
      return parsed;
    } catch (e) {
      logger.error('Failed to load chat history', e instanceof Error ? e : new Error(String(e)), { ticker, timestamp });
      localStorage.removeItem(getChatHistoryKey(ticker, timestamp));
      return [];
    }
  }, []);
  
  const saveChatHistory = useCallback((ticker: string, timestamp: number, messages: ChatMessage[]) => {
    try {
      const key = getChatHistoryKey(ticker, timestamp);
      const data = JSON.stringify(messages);
      localStorage.setItem(key, data);
      logger.debug('Chat history saved', { 
        ticker,
        timestamp,
        key,
        messageCount: messages.length,
        storageSize: data.length 
      });
    } catch (e) {
      logger.error('Failed to save chat history', e instanceof Error ? e : new Error(String(e)), {
        ticker,
        timestamp,
        messageCount: messages.length
      });
      if (messages.length > 0) {
        const reduced = messages.slice(0, Math.floor(messages.length / 2));
        try {
          localStorage.setItem(getChatHistoryKey(ticker, timestamp), JSON.stringify(reduced));
          logger.warn('Chat history saved with reduced size', {
            ticker,
            timestamp,
            originalCount: messages.length,
            reducedCount: reduced.length
          });
        } catch (e2) {
          logger.error('Failed to save reduced chat history', e2 instanceof Error ? e2 : new Error(String(e2)));
        }
      }
    }
  }, []);

  const [history, setHistory] = useState<HistoryItem[]>(migrateHistory);

  const [config, setConfig] = useState<AppConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.CONFIG);
      if (!saved) return DEFAULT_CONFIG;
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object') return DEFAULT_CONFIG;
      return { ...DEFAULT_CONFIG, ...parsed };
    } catch (e) {
      logger.error('Corrupt localStorage config data, using defaults', e instanceof Error ? e : new Error(String(e)));
      localStorage.removeItem(STORAGE_KEYS.CONFIG);
      return DEFAULT_CONFIG;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
    } catch (e) {
      // Silently handle quota exceeded - logger not available at this point
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history));
    } catch (e) {
      logger.warn('Storage quota exceeded for history', { historyLength: history.length });
      if (history.length > 0) {
        const reduced = history.slice(0, Math.floor(history.length / 2));
        try {
          localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(reduced));
          setHistory(reduced);
          logger.info('History reduced due to quota', { 
            originalCount: history.length, 
            reducedCount: reduced.length 
          });
        } catch (e2) {
          logger.error('Failed to save reduced history', e2 instanceof Error ? e2 : new Error(String(e2)));
        }
      }
    }
  }, [history]);

  useEffect(() => {
    logger.info('App mounted', { view: currentView });
  }, []);

  useEffect(() => {
    const components = currentView === ViewState.LANDING
      ? ['LandingView', 'SettingsModal']
      : currentView === ViewState.CHAT
        ? ['ChatView', 'SettingsModal']
        : ['ReportView', 'SettingsModal'];
    logger.info('View changed', { view: currentView, components });
  }, [currentView]);

  const handleLoadHistory = useCallback((item: HistoryItem, analysisId?: string) => {
    const ticker = item.ticker.toUpperCase();
    const latestAnalysis = analysisId 
      ? item.analyses.find(a => a.id === analysisId) 
      : item.analyses[0];
    
    if (!latestAnalysis) {
      logger.error('No analysis found', { ticker, analysisId });
      return;
    }

    setSearchQuery(ticker);
    setCurrentAnalysisId(latestAnalysis.id);
    setDataCache(prev => ({ ...prev, [ticker]: latestAnalysis.data }));
    setReportCache(prev => ({ ...prev, [ticker]: latestAnalysis.report }));

    const savedMessages = loadChatHistory(ticker, latestAnalysis.timestamp);
    logger.info('Chat history loaded', { ticker, analysisId: latestAnalysis.id, messageCount: savedMessages.length });
    
    const messagesToLoad = savedMessages.length > 0 
      ? savedMessages 
      : [{
          id: 'history-' + Date.now(),
          role: 'assistant' as const,
          content: `[LOGS] Snapshot for ${ticker} retrieved from terminal vault. Generated: ${new Date(latestAnalysis.timestamp).toLocaleString()}`,
          type: 'report-preview' as const,
          timestamp: latestAnalysis.timestamp,
          data: latestAnalysis.data,
          report: latestAnalysis.report
        }];

    const loadHistory = () => {
      setChatHistory(messagesToLoad);
      setCurrentView(ViewState.CHAT);
    };

    if ('requestIdleCallback' in window) {
      requestIdleCallback(loadHistory, { timeout: 100 });
    } else {
      setTimeout(loadHistory, 0);
    }
  }, [loadChatHistory]);

  const handleSearch = useCallback((query: string, forceNew: boolean = false) => {
    const ticker = query.toUpperCase().trim();
    if (!ticker) return;

    setSearchQuery(ticker);
    
    if (forceNew) {
      setCurrentAnalysisId('');
      setChatHistory([]);
      setCurrentView(ViewState.CHAT);
      return;
    }

    const existing = history.find(h => h.ticker === ticker);

    if (existing && existing.analyses.length > 0) {
      handleLoadHistory(existing);
    } else {
      setCurrentAnalysisId('');
      setChatHistory([]);
      setCurrentView(ViewState.CHAT);
    }
  }, [history, handleLoadHistory]);

  const handleDeleteHistory = (ticker: string, analysisId?: string) => {
    const normalizedTicker = ticker.toUpperCase();
    
    if (analysisId) {
      setHistory(prev => prev.map(h => {
        if (h.ticker !== normalizedTicker) return h;
        const updatedAnalyses = h.analyses.filter(a => a.id !== analysisId);
        if (updatedAnalyses.length === 0) return null;
        return { ...h, analyses: updatedAnalyses };
      }).filter(Boolean) as HistoryItem[]);
      
      const item = history.find(h => h.ticker === normalizedTicker);
      const analysis = item?.analyses.find(a => a.id === analysisId);
      if (analysis) {
        try {
          localStorage.removeItem(getChatHistoryKey(normalizedTicker, analysis.timestamp));
        } catch (e) {
          logger.warn('Failed to remove analysis chat history', { 
            ticker: normalizedTicker, 
            analysisId,
            error: e instanceof Error ? e.message : String(e)
          });
        }
      }
    } else {
      setHistory(prev => prev.filter(h => h.ticker !== normalizedTicker));
      const item = history.find(h => h.ticker === normalizedTicker);
      if (item) {
        item.analyses.forEach(a => {
          try {
            localStorage.removeItem(getChatHistoryKey(normalizedTicker, a.timestamp));
          } catch (e) {
            logger.warn('Failed to remove ticker chat history', { 
              ticker: normalizedTicker, 
              analysisId: a.id,
              error: e instanceof Error ? e.message : String(e)
            });
          }
        });
      }
    }
    
    setDataCache(prev => {
      const next = { ...prev };
      delete next[normalizedTicker];
      return next;
    });
    setReportCache(prev => {
      const next = { ...prev };
      delete next[normalizedTicker];
      return next;
    });
  };

  const handleClearHistory = () => {
    if (window.confirm("All terminal logs will be permanently deleted. Do you confirm?")) {
      setHistory([]);
      setChatHistory([]);
      setSearchQuery('');
      setDataCache({});
      setReportCache({});
      try {
        localStorage.removeItem(STORAGE_KEYS.HISTORY);
      } catch (e) {
        logger.warn('Failed to remove history from storage', { 
          error: e instanceof Error ? e.message : String(e) 
        });
      }
      clearAllChatHistory();
    }
  };

  const searchQueryRef = useRef(searchQuery);
  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  const handleDataLoaded = useCallback((data: YFinanceData, report: AIReport) => {
    const ticker = searchQueryRef.current.toUpperCase();
    const timestamp = Date.now();
    const analysisId = generateAnalysisId(ticker);
    
    setCurrentAnalysisId(analysisId);
    setDataCache(prev => ({ ...prev, [ticker]: data }));
    setReportCache(prev => ({ ...prev, [ticker]: report }));

    setChatHistory(prevChatHistory => {
        if (prevChatHistory.length > 0) {
            saveChatHistory(ticker, timestamp, prevChatHistory);
        }
        return prevChatHistory;
    });

    setHistory(prev => {
      const existing = prev.find(h => h.ticker === ticker);
      
      if (existing) {
        const updatedAnalyses = [
          { id: analysisId, timestamp, data, report },
          ...existing.analyses
        ].slice(0, 5);
        
        return [
          { ...existing, analyses: updatedAnalyses },
          ...prev.filter(h => h.ticker !== ticker)
        ].slice(0, 12);
      } else {
        return [{
          ticker,
          name: data.profile.name,
          analyses: [{ id: analysisId, timestamp, data, report }]
        }, ...prev].slice(0, 12);
      }
    });
  }, [saveChatHistory]);

  const navigateHome = useCallback(() => {
    const ticker = searchQuery.toUpperCase();
    if (ticker && chatHistory.length > 0 && currentAnalysisId) {
      const item = history.find(h => h.ticker === ticker);
      const analysis = item?.analyses.find(a => a.id === currentAnalysisId);
      if (analysis) {
        saveChatHistory(ticker, analysis.timestamp, chatHistory);
      }
    }
    setTimeout(() => {
      setCurrentView(ViewState.LANDING);
      setSearchQuery('');
      setCurrentAnalysisId('');
      setChatHistory([]);
    }, 0);
  }, [searchQuery, chatHistory, currentAnalysisId, history, saveChatHistory]);

  const handleViewReport = useCallback(() => {
    setTimeout(() => {
      setCurrentView(ViewState.REPORT);
    }, 0);
  }, []);

  const handleBackToChat = useCallback(() => {
    const ticker = searchQuery.toUpperCase();
    if (ticker && chatHistory.length > 0 && currentAnalysisId) {
      const item = history.find(h => h.ticker === ticker);
      const analysis = item?.analyses.find(a => a.id === currentAnalysisId);
      if (analysis) {
        saveChatHistory(ticker, analysis.timestamp, chatHistory);
      }
    }
    setTimeout(() => {
      setCurrentView(ViewState.CHAT);
    }, 0);
  }, [searchQuery, chatHistory, currentAnalysisId, history, saveChatHistory]);

  return (
    <ErrorBoundary onReset={navigateHome}>
      <div className="min-h-screen w-full bg-surface-dark text-slate-200 overflow-hidden relative">
        <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-600/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-emerald-600/5 rounded-full blur-[120px] pointer-events-none" />

        {currentView === ViewState.LANDING && (
          <LandingView
            onSearch={handleSearch}
            config={config}
            onUpdateConfig={setConfig}
            history={history}
            onLoadHistory={handleLoadHistory}
            onDeleteHistory={handleDeleteHistory}
            onClearHistory={handleClearHistory}
          />
        )}

        {currentView === ViewState.CHAT && (
          <ChatView
            initialQuery={searchQuery}
            messages={chatHistory}
            setMessages={(messagesOrUpdater) => {
              setChatHistory((prev) => {
                const newMessages = typeof messagesOrUpdater === 'function'
                  ? messagesOrUpdater(prev)
                  : messagesOrUpdater;
                if (searchQuery && currentAnalysisId) {
                  const ticker = searchQuery.toUpperCase();
                  const item = history.find(h => h.ticker === ticker);
                  const analysis = item?.analyses.find(a => a.id === currentAnalysisId);
                  if (analysis) {
                    saveChatHistory(ticker, analysis.timestamp, newMessages);
                  }
                }
                return newMessages;
              });
            }}
            onViewReport={() => {
              if (searchQuery && currentAnalysisId) {
                const ticker = searchQuery.toUpperCase();
                const item = history.find(h => h.ticker === ticker);
                const analysis = item?.analyses.find(a => a.id === currentAnalysisId);
                if (analysis) {
                  saveChatHistory(ticker, analysis.timestamp, chatHistory);
                }
              }
              handleViewReport();
            }}
            onBack={navigateHome}
            onDataLoaded={handleDataLoaded}
            config={config}
            onUpdateConfig={setConfig}
            existingData={dataCache[searchQuery.toUpperCase()]}
            existingReport={reportCache[searchQuery.toUpperCase()]}
          />
        )}

        {currentView === ViewState.REPORT && (
          <ReportView
            ticker={searchQuery}
            cachedReport={reportCache[searchQuery.toUpperCase()] || null}
            cachedData={dataCache[searchQuery.toUpperCase()] || null}
            onBack={handleBackToChat}
            config={config}
            onUpdateConfig={setConfig}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};

export default App;
