export const STORAGE_KEYS = {
  CHAT_HISTORY_PREFIX: 'analyst_chat_',
  HISTORY: 'analyst_history',
  CONFIG: 'analyst_config',
  MIGRATION_VERSION: 'analyst_migration_version'
} as const;

export const LIMITS = {
  MAX_INPUT_LENGTH: 1000,
  MAX_HISTORY_ITEMS: 12
} as const;

export const MIGRATION_VERSION = '2.0.0';

export const LOADING_STEPS = {
  getSteps: (ticker: string) => [
    {
      title: 'Connecting to Market Data',
      description: `Establishing connection to Yahoo Finance API and fetching real-time market data for ${ticker}`
    },
    {
      title: 'Retrieving Financial Data',
      description: `Gathering historical data, financial statements, analyst ratings, and market indicators for ${ticker}`
    },
    {
      title: 'AI Analysis in Progress',
      description: `Analyzing market trends, technical indicators, and fundamentals using advanced AI models`
    },
    {
      title: 'Generating Report',
      description: `Compiling comprehensive analysis report with insights, recommendations, and risk assessment for ${ticker}`
    }
  ]
} as const;

export const POPULAR_TICKERS = ['NVDA', 'AAPL', 'BTC-USD', 'TSLA'] as const;

export const CHART_COLORS = {
  BAR_PRIMARY: '#3b82f6',
  BAR_SECONDARY: '#8b5cf6',
  UP_TREND: '#10b981',
  DOWN_TREND: '#f43f5e',
  CHART_HEIGHT: 280,
  GRID_COLOR: 'rgba(255,255,255,0.05)'
} as const;
