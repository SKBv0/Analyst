
export enum ViewState {
  LANDING = 'LANDING',
  CHAT = 'CHAT',
  REPORT = 'REPORT'
}

export type AIProvider = 'gemini' | 'ollama' | 'openrouter';

export interface AppConfig {
  provider: AIProvider;
  model: string;
  systemInstruction: string;
  systemInstructions?: {
    analysis?: string;
    analysisCrypto?: string;
    analysisIndex?: string;
    chat?: string;
    chatCrypto?: string;
    chatIndex?: string;
    standard?: string;
    standardCrypto?: string;
    standardIndex?: string;
  };
  apiKey?: string;
  baseUrl?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface AnalysisSnapshot {
  id: string;
  timestamp: number;
  data: YFinanceData;
  report: AIReport;
}

export interface HistoryItem {
  ticker: string;
  name: string;
  analyses: AnalysisSnapshot[];
}

export interface AIReport {
  summary: string;
  technicalAnalysis: string;
  fundamentalAnalysis: string;
  riskAssessment: string;
  operationalRoadmap: string;
  marketTrends: string;
  verdict: string;
  generatedAt: number;
  sources?: GroundingSource[];
  historicalSim?: { date: string; price: number }[];
}

export interface YFinanceData {
  assetType?: 'EQUITY' | 'CRYPTOCURRENCY' | 'ETF' | 'MUTUALFUND' | 'INDEX' | string;
  profile: {
    name: string;
    sector: string;
    industry: string;
    summary: string;
    employees: string;
    website: string;
  };
  price: {
    current: number;
    change: number;
    changePercent: number;
    high52: number;
    low52: number;
    volume: string;
    avgVolume: string;
    marketCap: string;
  };
  financials: {
    revenue: string;
    grossMargin: string;
    ebitda: string;
    netIncome: string;
    eps: string;
    peRatio: string;
    pegRatio: string;
    dividendYield: string;
    debtToEquity: string;
    freeCashFlow: string;
    beta: string;
  };
  holders: {
    institutional: { name: string; share: string; change: string }[];
    topHoldings?: { name: string; symbol: string; holdingPercent: number; holdingValue: number }[];
  };
  analysts: {
    consensus: string;
    targetHigh: number;
    targetLow: number;
    targetMean: number;
  };
  history: {
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }[];
  news: {
    title: string;
    link: string;
    publisher: string;
    providerPublishTime: number;
  }[];
  recommendationTrend: {
    period: string;
    strongBuy: number;
    buy: number;
    hold: number;
    sell: number;
    strongSell: number;
  }[];
  financialHistory: {
    year: string;
    revenue: number;
    earnings: number;
  }[];
  insiderTransactions: {
    name: string;
    relation: string;
    transaction: string;
    shares: number;
    value: number;
    date: string;
  }[];
  majorHolders: {
    insidersPercent: number;
    institutionsPercent: number;
  };
  esg?: {
    totalScore: number;
    environmentScore: number;
    socialScore: number;
    governanceScore: number;
    riskLevel: string;
  } | null;
  earningsHistory: {
    date: string;
    estimate: number;
    actual: number;
    surprise: number;
  }[];
  calendarEvents: {
    earningsDate: string;
    exDividendDate: string;
    dividend: number;
  };
  upgradeDowngradeHistory: {
    firm: string;
    toGrade: string;
    fromGrade: string;
    action: string;
    date: string;
  }[];
  balanceSheet: {
    year: string;
    cash: number;
    debt: number;
    assets: number;
    liabilities: number;
  }[];
  cashflow: {
    year: string;
    operating: number;
    free: number;
  }[];
  secFilings?: {
    date: string;
    type: string;
    title: string;
    url: string;
  }[];
  financialHistoryQuarterly?: {
    quarter: string;
    revenue: number;
    earnings: number;
  }[];
  balanceSheetQuarterly?: {
    quarter: string;
    cash: number;
    debt: number;
    assets: number;
    liabilities: number;
  }[];
  cashflowQuarterly?: {
    quarter: string;
    operating: number;
    free: number;
  }[];
  earningsTrend?: {
    period: string;
    estimate: number;
    trend: 'up' | 'down' | 'stable';
    consensus: number;
  }[];
  earnings?: {
    earningsDate: string;
    earningsCallDate: string;
    earningsAverage: number;
    earningsLow: number;
    earningsHigh: number;
    revenueAverage: number;
    revenueLow: number;
    revenueHigh: number;
  };
  netSharePurchaseActivity?: {
    period: string;
    netPercentInsiderShares: number;
    netPercentInstitutionalShares: number;
    netInfoCount: number;
    totalInsiderShares: number;
    totalInstitutionalShares: number;
  };
  sectorTrend?: {
    period: string;
    maxAge: number;
    symbol: string;
    peRatio: number;
    pegRatio: number;
    estimates: Array<{
      period: string;
      growth: number;
    }>;
  };
  industryTrend?: {
    period: string;
    maxAge: number;
    symbol: string;
    peRatio: number;
    pegRatio: number;
    estimates: Array<{
      period: string;
      growth: number;
    }>;
  };
  insiderHolders?: {
    name: string;
    relation: string;
    transactionDescription: string;
    position: number;
    positionDirect: number;
    positionDirectDate: number;
    positionIndirect: number;
    positionIndirectDate: number;
  }[];
  majorDirectHolders?: {
    name: string;
    position: number;
    value: number;
    shares: number;
  }[];
  indexTrend?: {
    period: string;
    symbol: string;
    peRatio: number;
    pegRatio: number;
  };
  options?: {
    expirationDates: string[];
    strikes: number[];
    underlyingPrice: number;
    options: Array<{
      expirationDate: string;
      calls: Array<{
        contractSymbol: string;
        strike: number;
        lastPrice: number;
        bid: number;
        ask: number;
        volume: number;
        openInterest: number;
        impliedVolatility: number;
        inTheMoney: boolean;
      }>;
      puts: Array<{
        contractSymbol: string;
        strike: number;
        lastPrice: number;
        bid: number;
        ask: number;
        volume: number;
        openInterest: number;
        impliedVolatility: number;
        inTheMoney: boolean;
      }>;
    }>;
  };
  insights?: {
    recommendation?: {
      rating: string;
      targetPrice?: number;
      provider: string;
    };
    reports?: Array<{
      reportTitle: string;
      provider: string;
      reportDate: string;
      investmentRating?: string;
      targetPrice?: number;
    }>;
    sigDevs?: Array<{
      date: string;
      headline: string;
      source: string;
    }>;
    companySnapshot?: {
      company: {
        innovativeness?: number;
        hiring?: number;
        sustainability?: number;
        [key: string]: any;
      };
      sector: {
        innovativeness?: number;
        hiring?: number;
        sustainability?: number;
        [key: string]: any;
      };
    };
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  type?: 'text' | 'report-preview' | 'error';
  timestamp: number;
  data?: YFinanceData;
  report?: AIReport;
}
