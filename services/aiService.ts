import { SchemaType as Type } from "@google/generative-ai";
import { AIReport, YFinanceData, AppConfig } from '../types';
import { getSystemInstruction } from './systemMessages';
import logger from './logger';

const getApiBaseUrl = () => {
  // @ts-ignore - Vite injects this at build time
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:4001';
};

const tryParseJson = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/**
 * Generates a historical price simulation for chart display
 * Extracts last 15 days of closing prices from historical data
 * @param history - Historical price data array
 * @returns Array of date-price pairs for sparkline visualization
 */
const generateHistoricalSim = (history: YFinanceData['history']): { date: string; price: number }[] => {
  if (!history || history.length === 0) return [];
  
  const last15Days = history.slice(-15);
  
  return last15Days.map(day => ({
    date: day.date,
    price: day.close
  }));
};

const parseXmlTags = (text: string): Record<string, string> | null => {
  if (!text || typeof text !== 'string') return null;
  
  const result: Record<string, string> = {};
  const tagNames = [
    'summary',
    'technicalAnalysis',
    'fundamentalAnalysis',
    'riskAssessment',
    'operationalRoadmap',
    'marketTrends',
    'verdict'
  ];
  
  for (const tagName of tagNames) {
    const regex = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`, 'i');
    const match = text.match(regex);
    if (match && match[1]) {
      result[tagName] = match[1].trim();
    }
  }
  
  if (Object.keys(result).length === 0) {
    const fallbackRegex = /<(\w+)>([\s\S]*?)<\/\1>/gi;
    let match;
    while ((match = fallbackRegex.exec(text)) !== null) {
      const tagName = match[1].toLowerCase();
      if (tagNames.includes(tagName)) {
        result[tagName] = match[2].trim();
      }
    }
  }
  
  return Object.keys(result).length > 0 ? result : null;
};

/**
 * Normalizes AI verdict to standard format (BULLISH, BEARISH, NEUTRAL)
 * Handles various AI output formats and synonyms
 * @param verdict - Raw verdict string from AI
 * @returns Normalized verdict string
 */
const normalizeVerdict = (verdict: string | undefined): string => {
  if (!verdict) return 'NEUTRAL';
  
  const upper = verdict.toUpperCase().trim();
  if (upper.includes('BULL') || upper.includes('BUY') || upper.includes('POSITIVE')) {
    return 'BULLISH';
  }
  if (upper.includes('BEAR') || upper.includes('SELL') || upper.includes('NEGATIVE')) {
    return 'BEARISH';
  }
  if (upper.includes('NEUTRAL') || upper.includes('HOLD') || upper.includes('STABLE')) {
    return 'NEUTRAL';
  }
  if (upper === 'BULLISH' || upper === 'BEARISH' || upper === 'NEUTRAL') {
    return upper;
  }
  return 'NEUTRAL';
};

const extractJsonBlock = (text: string) => {
  if (!text) return null;
  
  const start = text.indexOf('{');
  if (start === -1) return null;
  
  let braceCount = 0;
  let end = -1;
  
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') braceCount++;
    if (text[i] === '}') braceCount--;
    if (braceCount === 0) {
      end = i;
      break;
    }
  }
  
  if (end === -1) {
    end = text.lastIndexOf('}');
  }
  
  if (end === -1 || end <= start) return null;
  
  const extracted = text.slice(start, end + 1);
  
  if (extracted.trim().length < 10) return null;
  
  return extracted;
};

const stripCodeFences = (text: string) => {
  if (!text) return text;
  
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  
  if (text.includes('```')) {
    const lines = text.split('\n');
    let inCodeBlock = false;
    let codeLines: string[] = [];
    
    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        if (inCodeBlock) {
          break;
        }
        inCodeBlock = true;
        continue;
      }
      if (inCodeBlock) {
        codeLines.push(line);
      }
    }
    
    if (codeLines.length > 0) {
      return codeLines.join('\n').trim();
    }
  }
  
  return text;
};

const normalizeFieldNames = (obj: Record<string, any>): Record<string, any> => {
  const fieldMap: Record<string, string> = {
    'technical_analysis': 'technicalAnalysis',
    'fundamental_analysis': 'fundamentalAnalysis',
    'risk_assessment': 'riskAssessment',
    'operational_roadmap': 'operationalRoadmap',
    'market_trends': 'marketTrends',
    'technicalanalysis': 'technicalAnalysis',
    'fundamentalanalysis': 'fundamentalAnalysis',
    'riskassessment': 'riskAssessment',
    'operationalroadmap': 'operationalRoadmap',
    'markettrends': 'marketTrends',
    'technical': 'technicalAnalysis',
    'fundamental': 'fundamentalAnalysis',
    'risks': 'riskAssessment',
    'risk': 'riskAssessment',
    'operations': 'operationalRoadmap',
    'operational': 'operationalRoadmap',
    'roadmap': 'operationalRoadmap',
    'trends': 'marketTrends',
    'market': 'marketTrends',
    'overview': 'summary',
    'executive_summary': 'summary',
    'conclusion': 'verdict',
    'recommendation': 'verdict',
  };

  const normalized: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    const mappedKey = fieldMap[lowerKey] || key;
    if (!(mappedKey in normalized)) {
      normalized[mappedKey] = value;
    }
  }
  return normalized;
};

const parseJsonObject = (text: string): Record<string, any> | null => {
  if (!text || typeof text !== 'string') return null;

  let cleaned = stripCodeFences(text.trim());

  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  const prefixPatterns = [
    /^(?:here\s+is|here's)\s+(?:the\s+)?(?:json|response|analysis|report)[:.]?\s*/i,
    /^(?:json\s*[:.]?\s*)/i,
    /^(?:response\s*[:.]?\s*)/i,
    /^(?:output\s*[:.]?\s*)/i,
    /^(?:result\s*[:.]?\s*)/i,
  ];
  for (const pattern of prefixPatterns) {
    cleaned = cleaned.replace(pattern, '');
  }

  const braceEnd = cleaned.lastIndexOf('}');
  if (braceEnd !== -1) {
    const afterBrace = cleaned.slice(braceEnd + 1).trim();
    if (/^(?:Note:|Please note|I hope|Let me know|This analysis|Feel free)/i.test(afterBrace)) {
      cleaned = cleaned.slice(0, braceEnd + 1);
    }
  }

  let parsed = tryParseJson(cleaned);
  if (typeof parsed === 'string') {
    const reparsed = tryParseJson(parsed.trim());
    if (reparsed) parsed = reparsed;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const extracted = extractJsonBlock(cleaned);
    if (extracted) {
      parsed = tryParseJson(extracted);
    }
  }

  if (!parsed) {
    const extracted = extractJsonBlock(cleaned);
    if (extracted && !extracted.trim().endsWith('}')) {
      let incomplete = extracted.trim();
      let braceCount = 0;
      for (const char of incomplete) {
        if (char === '{') braceCount++;
        if (char === '}') braceCount--;
      }
      
      while (braceCount > 0) {
        incomplete += '\n}';
        braceCount--;
      }
      
      if (incomplete.trim().endsWith('}')) {
        parsed = tryParseJson(incomplete);
      }
    }
  }

  if (!parsed) {
    const extracted = extractJsonBlock(cleaned);
    if (extracted) {
      let fixed = extracted;
      fixed = fixed.replace(/,\s*([}\]])/g, '$1');
      fixed = fixed.replace(/([{,]\s*)(\w+)(\s*:)/g, '$1"$2"$3');
      fixed = fixed.replace(/:\s*"([^"]*)"\s*([,}])/g, (match, content, end) => {
        const escaped = content.replace(/"/g, '\\"');
        return `: "${escaped}"${end}`;
      });
      parsed = tryParseJson(fixed);
    }
  }

  if (!parsed) {
    const extracted = extractJsonBlock(cleaned);
    if (extracted) {
      const lines = extracted.split('\n');
      const partialJson: Record<string, any> = {};
      
      for (const line of lines) {
        const keyMatch = line.match(/"(\w+)":\s*"([^"]*)"/);
        if (keyMatch) {
          partialJson[keyMatch[1]] = keyMatch[2];
        } else {
          const keyMatch2 = line.match(/"(\w+)":\s*([^,}]+)/);
          if (keyMatch2) {
            const value = keyMatch2[2].trim().replace(/^["']|["']$/g, '');
            partialJson[keyMatch2[1]] = value;
          }
        }
      }
      
      if (Object.keys(partialJson).length > 0) {
        parsed = partialJson;
      }
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  return parsed as Record<string, any>;
};

/**
 * Generates AI response using Google Gemini API
 * @param prompt - User prompt or analysis request
 * @param config - Application configuration with model settings
 * @param options - Optional system instruction and response schema
 * @returns Generated text response from Gemini
 * @throws Error if API call fails or API key missing
 */
const generateWithGemini = async (
  prompt: string,
  config: AppConfig,
  options: { systemInstruction?: string; responseSchema?: any; signal?: AbortSignal } = {}
): Promise<string> => {
  const baseUrl = getApiBaseUrl();

  let model = config.model || 'gemini-2.0-flash';
  if (!model.startsWith('gemini') && !model.startsWith('learnlm')) {
    model = 'gemini-2.0-flash';
  }

  const response = await fetch(`${baseUrl}/api/ai/gemini`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      systemInstruction: options.systemInstruction,
      responseSchema: options.responseSchema
    }),
    signal: options.signal
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || `Gemini API error: ${response.status}`);
  }

  const data = await response.json();
  return data.text || '';
};

const generateWithOpenRouter = async (
  prompt: string,
  config: AppConfig,
  options: { systemInstruction?: string; forceJson?: boolean; forceXmlTags?: boolean; signal?: AbortSignal } = {}
): Promise<string> => {
  const baseUrl = getApiBaseUrl();
  const { systemInstruction, forceJson = true, forceXmlTags = false } = options;

  const jsonGuardrails = forceJson && !forceXmlTags
    ? "\n\nReturn only a valid JSON object. No markdown, no code fences, no commentary. Output must start with '{' and end with '}'."
    : '';

  const xmlGuardrails = forceXmlTags
    ? "\n\nOutput ONLY these tagged blocks in this exact order. No markdown, no code fences, no extra text."
    : '';

  const messages = [
    { role: 'system', content: (systemInstruction || '') + jsonGuardrails + xmlGuardrails },
    { role: 'user', content: prompt }
  ];

  const response = await fetch(`${baseUrl}/api/ai/openrouter`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      messages,
      baseUrl: config.baseUrl
    }),
    signal: options.signal
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || `OpenRouter API error: ${response.status}`);
  }

  const data = await response.json();
  return data.text || '';
};

const generateWithOllama = async (
  prompt: string,
  config: AppConfig,
  options: { systemInstruction?: string; forceJson?: boolean; forceXmlTags?: boolean; signal?: AbortSignal } = {}
): Promise<string> => {
  const baseUrl = getApiBaseUrl();
  const { systemInstruction, forceJson = true, forceXmlTags = false } = options;

  const jsonGuardrails = forceJson && !forceXmlTags
    ? "\n\nReturn only a valid JSON object. No markdown, no code fences, no commentary. Output must start with '{' and end with '}'."
    : '';

  const xmlGuardrails = forceXmlTags
    ? "\n\nOutput ONLY these tagged blocks in this exact order. No markdown, no code fences, no extra text."
    : '';

  const messages = [{ role: 'user', content: prompt }];

  const requestStartTime = Date.now();
  logger.info('Ollama API request starting', {
    model: config.model,
    promptLength: prompt.length,
    systemInstructionLength: (systemInstruction || '').length,
    forceJson,
    forceXmlTags,
    baseUrl: config.baseUrl
  });

  try {
    const response = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        messages,
        systemInstruction: (systemInstruction || '') + jsonGuardrails + xmlGuardrails,
        baseUrl: config.baseUrl,
        format: (forceJson && !forceXmlTags) ? 'json' : undefined
      }),
      signal: options.signal
    });

    const requestDuration = Date.now() - requestStartTime;
    logger.info('Ollama API response received', {
      status: response.status,
      statusText: response.statusText,
      durationMs: requestDuration
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unknown error' }));
      logger.error('Ollama API error', new Error(error.error || `Ollama API error: ${response.status}`), {
        status: response.status,
        error
      });
      throw new Error(error.error || `Ollama API error: ${response.status}`);
    }

    const parseStartTime = Date.now();
    const data = await response.json();
    const parseDuration = Date.now() - parseStartTime;
    
    const responseText = data.text || '';
    logger.info('Ollama API response parsed', {
      responseLength: responseText.length,
      parseDurationMs: parseDuration,
      totalDurationMs: Date.now() - requestStartTime,
      preview: responseText.substring(0, 200)
    });

    return responseText;
  } catch (error) {
    const totalDuration = Date.now() - requestStartTime;
    logger.error('Ollama API request failed', error instanceof Error ? error : new Error(String(error)), {
      durationMs: totalDuration,
      model: config.model
    });
    throw error;
  }
};

const generateContent = async (
  prompt: string,
  config: AppConfig,
  options: {
    forceJson?: boolean;
    forceXmlTags?: boolean;
    context?: 'standard' | 'chat' | 'analysis';
    isCrypto?: boolean;
    isIndex?: boolean;
    assetType?: string;
    systemInstruction?: string;
    responseSchema?: any;
    signal?: AbortSignal;
  } = {}
): Promise<string> => {
  const {
    forceJson = true,
    forceXmlTags = false,
    context = 'standard',
    isCrypto = false,
    isIndex = false,
    assetType,
    systemInstruction: customSystemInstruction,
    responseSchema,
    signal
  } = options;

  let systemInstruction = customSystemInstruction !== undefined && customSystemInstruction !== ''
    ? customSystemInstruction
    : getSystemInstruction(config, context === 'analysis' ? 'analysis' : context === 'chat' ? 'chat' : 'standard', { isCrypto, isIndex, assetType });

  if (forceXmlTags) {
    systemInstruction += "\n\nOutput ONLY these tagged blocks in this exact order. No markdown, no code fences, no extra text. Use the provided DATA (including price history) for analysis. Do not invent numbers not present in DATA. Verdict must be exactly one of: Bullish, Bearish, Neutral.";
  }

  const generationStartTime = Date.now();
  logger.info('AI generation request', {
    provider: config.provider,
    model: config.model,
    context,
    forceJson,
    forceXmlTags,
    promptLength: prompt.length
  });

  try {
    let result: string;
    switch (config.provider) {
      case 'gemini':
        logger.info('Routing to Gemini');
        result = await generateWithGemini(prompt, config, { systemInstruction, responseSchema, signal });
        break;
      case 'openrouter':
        logger.info('Routing to OpenRouter');
        result = await generateWithOpenRouter(prompt, config, { systemInstruction, forceJson, forceXmlTags, signal });
        break;
      case 'ollama':
      default:
        logger.info('Routing to Ollama');
        result = await generateWithOllama(prompt, config, { systemInstruction, forceJson, forceXmlTags, signal });
        break;
    }
    
    const generationDuration = Date.now() - generationStartTime;
    logger.info('AI generation completed', {
      provider: config.provider,
      durationMs: generationDuration,
      responseLength: result.length
    });
    
    return result;
  } catch (error) {
    const generationDuration = Date.now() - generationStartTime;
    logger.error('AI generation error', error instanceof Error ? error : new Error(String(error)), {
      provider: config.provider,
      durationMs: generationDuration
    });
    if (context === 'chat') {
      return "Error connecting to AI provider. Please check your settings and try again.";
    }
    throw error;
  }
};


/**
 * Main analysis generation function
 * Fetches financial data from backend and generates comprehensive AI analysis report
 * 
 * Process:
 * 1. Fetch market data from Yahoo Finance via backend API
 * 2. Detect asset type (equity, crypto, ETF, index)
 * 3. Build context-aware prompt based on asset type
 * 4. Generate AI analysis using configured provider
 * 5. Parse and validate response
 * 6. Return structured data and report
 * 
 * @param ticker - Stock/crypto ticker symbol (e.g., "AAPL", "BTC-USD")
 * @param config - AI provider configuration
 * @param signal - Optional AbortSignal for cancellation
 * @returns Object containing financial data and generated analysis report
 * @throws Error if backend unavailable, ticker invalid, or AI generation fails
 */
export const getFinancialDataAndAnalysis = async (ticker: string, config: AppConfig, signal?: AbortSignal): Promise<{ data: YFinanceData, report: AIReport }> => {
  const baseUrl = getApiBaseUrl();

  let financialData: YFinanceData;
  try {
    const endpoint = `${baseUrl}/api/analyze/${ticker}`;
    logger.info('Backend data request', { ticker, endpoint });
    const res = await fetch(endpoint, { signal });

    logger.info('Backend data response', { ticker, status: res.status });
    if (!res.ok) throw new Error('Backend fetch failed');
    financialData = await res.json();
    logger.info('Backend data parsed', {
      ticker,
      assetType: financialData.assetType,
      historyCount: financialData.history?.length || 0,
      newsCount: financialData.news?.length || 0,
      financialHistoryCount: financialData.financialHistory?.length || 0
    });
    
    logger.debug('Backend financial data check', {
      ticker,
      marketCap: financialData.price?.marketCap,
      peRatio: financialData.financials?.peRatio,
      targetMean: financialData.analysts?.targetMean,
      consensus: financialData.analysts?.consensus,
      debtToEquity: financialData.financials?.debtToEquity,
      volume: financialData.price?.volume,
      avgVolume: financialData.price?.avgVolume,
      esgScore: financialData.esg?.totalScore
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw e;
    }
    logger.error("Backend unavailable", e instanceof Error ? e : new Error(String(e)), { ticker });
    throw new Error(`Could not fetch data for ${ticker}. Ensure backend is running.`);
  }

  const historicalSim = generateHistoricalSim(financialData.history);
  
  const isCrypto = financialData.assetType === 'CRYPTOCURRENCY';
  const isIndex = financialData.assetType === 'INDEX';

  const dataInventory = {
    historyCount: financialData.history?.length || 0,
    financialHistoryCount: financialData.financialHistory?.length || 0,
    balanceSheetCount: financialData.balanceSheet?.length || 0,
    cashflowCount: financialData.cashflow?.length || 0,
    earningsHistoryCount: financialData.earningsHistory?.length || 0,
    newsCount: financialData.news?.length || 0,
    insiderTransactionsCount: financialData.insiderTransactions?.length || 0,
    recommendationTrendCount: financialData.recommendationTrend?.length || 0,
    secFilingsCount: financialData.secFilings?.length || 0,
    quarterlyIncomeCount: financialData.financialHistoryQuarterly?.length || 0,
    quarterlyBalanceCount: financialData.balanceSheetQuarterly?.length || 0,
    quarterlyCashflowCount: financialData.cashflowQuarterly?.length || 0,
    earningsTrendCount: financialData.earningsTrend?.length || 0,
    insiderHoldersCount: financialData.insiderHolders?.length || 0,
    majorDirectHoldersCount: financialData.majorDirectHolders?.length || 0
  };

  const historySample = financialData.history?.slice(-60) || [];
  const historySummary = historySample.length > 1 ? (() => {
    const startClose = historySample[0].close;
    const endClose = historySample[historySample.length - 1].close;
    const closes = historySample.map(p => p.close);
    const high = Math.max(...closes);
    const low = Math.min(...closes);
    const pctChange = startClose ? ((endClose - startClose) / startClose) * 100 : 0;
    return {
      points: historySample.length,
      startClose,
      endClose,
      pctChange: Number(pctChange.toFixed(2)),
      high,
      low
    };
  })() : null;

  const dataSnapshot = {
    assetType: financialData.assetType,
    profile: financialData.profile,
    price: financialData.price,
    financials: financialData.financials,
    analysts: financialData.analysts,
    history: historySample,
    historySummary,
    financialHistory: financialData.financialHistory || [],
    balanceSheet: financialData.balanceSheet || [],
    cashflow: financialData.cashflow || [],
    earningsHistory: financialData.earningsHistory || [],
    recommendationTrend: financialData.recommendationTrend || [],
    insiderTransactions: financialData.insiderTransactions || [],
    news: financialData.news?.slice(0, 5) || [],
    secFilings: financialData.secFilings?.slice(0, 3) || [],
    financialHistoryQuarterly: financialData.financialHistoryQuarterly || [],
    balanceSheetQuarterly: financialData.balanceSheetQuarterly || [],
    cashflowQuarterly: financialData.cashflowQuarterly || [],
    earningsTrend: financialData.earningsTrend || []
  };

  const promptPayload = config.provider === 'gemini' ? financialData : dataSnapshot;

  const financialSummary = financialData.financialHistory && financialData.financialHistory.length > 0
    ? `FINANCIAL HISTORY:\n${financialData.financialHistory.map(f => `  - ${f.year}: Revenue=$${(f.revenue/1e9).toFixed(2)}B, Net Income=$${(f.earnings/1e9).toFixed(2)}B`).join('\n')}`
    : 'FINANCIAL HISTORY: No data available';
  
  const cashflowSummary = financialData.cashflow && financialData.cashflow.length > 0
    ? `CASH FLOW:\n${financialData.cashflow.map(c => `  - ${c.year}: Operating=$${(c.operating/1e9).toFixed(2)}B, Free=$${(c.free/1e9).toFixed(2)}B`).join('\n')}`
    : 'CASH FLOW: No data available';

  const prompt = isCrypto ? `
DATA:
- ticker: ${ticker}
- assetType: CRYPTOCURRENCY
- current price: $${financialData.price?.current}
- 24h change: ${financialData.price?.changePercent}%
- market cap: ${financialData.price?.marketCap}
- volume: ${financialData.price?.volume}

PRICE HISTORY (last ${historySample.length} days):
${historySample.slice(-10).map(h => `  - ${h.date}: $${h.close.toFixed(2)}`).join('\n')}

LATEST NEWS:
${financialData.news?.slice(0, 3).map(n => `  - ${n.title}`).join('\n') || 'No news available'}

CRYPTO ANALYSIS PROTOCOL:
1. EXCLUSIVITY: Use only provided price history, news, and market data. No fundamental financial metrics exist for crypto.
2. DEPTH: Provide comprehensive, detailed analysis. Each section should be thorough and well-developed.
3. NEWS INTEGRATION: Factor the 'news' array into summary and marketTrends.
4. ACCURACY: If a metric is 'N/A' or missing, acknowledge the limitation. Do not invent values.
5. STRUCTURE: Focus on price action, volatility, and market sentiment. Skip fundamental analysis if no data exists.
6. COHESION: Ensure smooth transitions between ideas. Maintain narrative flow within each section.

Return ONLY these XML tags with your analysis inside:

<summary>Write comprehensive summary of price action and market sentiment (3-5 sentences). Provide context and implications.</summary>
<technicalAnalysis>Write detailed technical analysis using price history. Include support/resistance levels, momentum, and patterns. Explain the technical narrative thoroughly.</technicalAnalysis>
<fundamentalAnalysis>Write detailed note on crypto data limitations and market structure. Discuss what metrics are available and their significance.</fundamentalAnalysis>
<riskAssessment>Write comprehensive risk analysis: volatility, market sentiment, regulatory, and technical risks. Provide detailed assessment with context.</riskAssessment>
<operationalRoadmap>Write detailed note on crypto ecosystem, network activity, or protocol developments if relevant</operationalRoadmap>
<marketTrends>Write comprehensive analysis of recent news and market catalysts. Discuss trends and factors driving price movement in detail.</marketTrends>
<verdict>Bullish, Bearish, or Neutral</verdict>
  ` : isIndex ? `
DATA:
- ticker: ${ticker}
- assetType: INDEX
- current price: $${financialData.price?.current}
- change: ${financialData.price?.changePercent}%
- 52w high: $${financialData.price?.high52}
- 52w low: $${financialData.price?.low52}

PRICE HISTORY (last ${historySample.length} days):
${historySample.slice(-10).map(h => `  - ${h.date}: $${h.close.toFixed(2)}`).join('\n')}

LATEST NEWS:
${financialData.news?.slice(0, 3).map(n => `  - ${n.title}`).join('\n') || 'No news available'}

INDEX ANALYSIS PROTOCOL:
1. EXCLUSIVITY: Use only provided price history, index metadata, and news. Do not treat the index as a company.
2. DEPTH: Provide comprehensive, detailed analysis. Each section should be thorough and well-developed.
3. NEWS INTEGRATION: Factor the 'news' array into summary and marketTrends.
4. ACCURACY: If a metric is 'N/A' or missing, acknowledge the limitation. Do not invent values.
5. STRUCTURE: Focus on price action, volatility, and index sentiment. If fundamental data is not provided, explicitly say 'Data not available'.
6. COHESION: Ensure smooth transitions between ideas. Maintain narrative flow within each section.

Return ONLY these XML tags with your analysis inside:

<summary>Write comprehensive summary of index price action and market tone (3-5 sentences). Provide context and implications.</summary>
<technicalAnalysis>Write detailed technical analysis using price history. Include support/resistance levels, momentum, and patterns. Explain the technical narrative thoroughly.</technicalAnalysis>
<fundamentalAnalysis>Write comprehensive note on index composition, methodology, or data limitations. Discuss what metrics are available and their significance.</fundamentalAnalysis>
<riskAssessment>Write comprehensive risk analysis: volatility, macro sensitivity, news, and market risks. Provide detailed assessment with context.</riskAssessment>
<operationalRoadmap>Write detailed note on index methodology, composition changes, or relevant market structure</operationalRoadmap>
<marketTrends>Write comprehensive analysis of recent news and market catalysts. Discuss trends and factors driving index movement in detail.</marketTrends>
<verdict>Bullish, Bearish, or Neutral</verdict>
  ` : `
DATA:
- ticker: ${ticker}
- company: ${financialData.profile?.name}
- sector: ${financialData.profile?.sector}
- industry: ${financialData.profile?.industry}
- employees: ${financialData.profile?.employees || 'N/A'}

CURRENT METRICS:
- price: $${financialData.price?.current}
- change: ${financialData.price?.changePercent}%
- market cap: ${financialData.price?.marketCap}
- P/E ratio: ${financialData.financials?.peRatio || 'N/A'}
- EPS: ${financialData.financials?.eps || 'N/A'}
- debt/equity: ${financialData.financials?.debtToEquity || 'N/A'}

${financialSummary}

${cashflowSummary}

ANALYST TARGETS:
- consensus: ${financialData.analysts?.consensus || 'N/A'}
- target high: $${financialData.analysts?.targetHigh || 'N/A'}
- target mean: $${financialData.analysts?.targetMean || 'N/A'}
- target low: $${financialData.analysts?.targetLow || 'N/A'}

PRICE HISTORY (last ${historySample.length} days):
${historySample.slice(-10).map(h => `  - ${h.date}: $${h.close.toFixed(2)}`).join('\n')}

LATEST NEWS:
${financialData.news?.slice(0, 3).map(n => `  - ${n.title}`).join('\n') || 'No news available'}

ANALYSIS PROTOCOL:
1. EXCLUSIVITY: Use only the provided numbers, news, and profiles above. No external or general knowledge.
2. NEWS INTEGRATION: Factor the 'news' array into your summary and marketTrends.
3. ACCURACY: If a metric is 'N/A', acknowledge it. Do NOT invent values.
4. STRUCTURE: Use professional, data-driven financial language. No generic advice.
5. DEPTH: Provide comprehensive, detailed analysis. Each section should be thorough and well-developed with multiple paragraphs where appropriate.
6. COHESION: Ensure smooth transitions between ideas. Maintain narrative flow within each section. Avoid abrupt topic changes.
7. VERDICT: Must be exactly one word: Bullish, Bearish, or Neutral.

Return ONLY these XML tags with your analysis inside:

<summary>Write a comprehensive executive summary (3-5 sentences) incorporating news, fiscal health, and key metrics. Provide context and implications.</summary>
<technicalAnalysis>Write detailed trend analysis using price history and analyst targets. Include support/resistance levels, momentum indicators, and price patterns. Explain the technical narrative.</technicalAnalysis>
<fundamentalAnalysis>Write comprehensive analysis using Revenue, Net Income, Cash Flow data above. Discuss trends, margins, profitability, and financial health. Provide detailed insights.</fundamentalAnalysis>
<riskAssessment>Write detailed risk analysis from Debt-to-Equity, P/E, News, and market conditions. Identify specific risks with context and potential impact. Be thorough.</riskAssessment>
<operationalRoadmap>Write comprehensive operational context using employees, industry data, and business model. Discuss strategy, competitive position, and operational efficiency. Provide detailed assessment.</operationalRoadmap>
<marketTrends>Write detailed catalyst analysis using Analyst Consensus, News, and market dynamics. Discuss upcoming events, trends, and factors that could drive price movement. Be comprehensive.</marketTrends>
<verdict>Bullish, Bearish, or Neutral</verdict>
  `;

  logger.debug('AI prompt payload', {
    ticker,
    assetType: financialData.assetType,
    price: financialData.price?.current,
    historyCount: financialData.history?.length || 0,
    newsCount: financialData.news?.length || 0,
    financialHistoryCount: financialData.financialHistory?.length || 0
  });

  logger.info('Starting AI analysis generation', {
    ticker,
    promptLength: prompt.length,
    provider: config.provider,
    model: config.model
  });
  
  const analysisStartTime = Date.now();
  let responseText: string;
  try {
    responseText = await generateContent(prompt, config, {
      forceXmlTags: true,
      forceJson: false,
      context: 'analysis',
      isCrypto,
      isIndex,
      assetType: financialData.assetType,
      signal
    });
  } catch (error) {
    logger.error('AI analysis generation failed', error instanceof Error ? error : new Error(String(error)), {
      ticker,
      durationMs: Date.now() - analysisStartTime
    });
    throw error;
  }

  const analysisDuration = Date.now() - analysisStartTime;
  logger.info('AI analysis generation completed', {
    ticker,
    durationMs: analysisDuration,
    responseLength: responseText.length,
    responsePreview: responseText.substring(0, 300)
  });

  try {
    if (!responseText) {
      logger.warn('Empty response from analysis engine, retrying', {
        ticker,
        provider: config.provider,
        model: config.model
      });

      const retryPrompt = `Analyze ${ticker}. Price: $${financialData.price?.current}, Change: ${financialData.price?.changePercent}%

Write your analysis inside these XML tags (fill each tag with real analysis, not instructions):

<summary>Write 2-3 sentence overview</summary>
<technicalAnalysis>Write price trend analysis</technicalAnalysis>
<fundamentalAnalysis>Write financial metrics analysis</fundamentalAnalysis>
<riskAssessment>Write key risks</riskAssessment>
<operationalRoadmap>Write operations outlook</operationalRoadmap>
<marketTrends>Write market catalysts</marketTrends>
<verdict>Bullish, Bearish, or Neutral</verdict>`;

      responseText = await generateContent(retryPrompt, config, {
        forceXmlTags: true,
        forceJson: false,
        context: 'analysis',
        isCrypto,
        isIndex,
        assetType: financialData.assetType,
        signal
      });
    }

    if (!responseText) {
      logger.error('Empty response from analysis engine', {
        ticker,
        provider: config.provider,
        model: config.model
      });
      throw new Error('AI returned empty response. Please check AI service configuration or try again.');
    }

    const requiredFields = ['summary', 'technicalAnalysis', 'fundamentalAnalysis', 'riskAssessment', 'operationalRoadmap', 'marketTrends', 'verdict'];
    const getMissingFields = (candidate: Record<string, any> | null) => {
      if (!candidate) return [...requiredFields];
      return requiredFields.filter((field) => {
        const value = candidate[field];
        return typeof value !== 'string' || value.trim().length === 0;
      });
    };

    logger.info('Starting XML tag parsing', {
      ticker,
      responseLength: responseText.length
    });
    
    const parseStartTime = Date.now();
    let parsed = parseXmlTags(responseText);
    const parseDuration = Date.now() - parseStartTime;
    
    logger.info('XML tag parsing completed', {
      ticker,
      parseDurationMs: parseDuration,
      parsedFields: parsed ? Object.keys(parsed) : [],
      parsedFieldCount: parsed ? Object.keys(parsed).length : 0
    });
    
    let missingFields = getMissingFields(parsed);
    let retried = false;

    if (!parsed || missingFields.length > 0) {
      retried = true;

      logger.debug('XML parse failed - raw response analysis', {
        provider: config.provider,
        model: config.model,
        responseLength: responseText.length,
        firstChars: responseText.slice(0, 100),
        lastChars: responseText.slice(-100)
      });

      logger.info('Retrying with simplified prompt', {
        provider: config.provider,
        model: config.model,
        missingFields,
        previousResponseLength: responseText.length
      });

      const strictPrompt = `Analyze ${ticker}. Current price: $${financialData.price?.current}

Write your analysis inside these XML tags (fill with real analysis, not instructions):

<summary>Write 2-3 sentence overview</summary>
<technicalAnalysis>Write price trend analysis</technicalAnalysis>
<fundamentalAnalysis>Write financial metrics analysis</fundamentalAnalysis>
<riskAssessment>Write key risks</riskAssessment>
<operationalRoadmap>Write operations outlook</operationalRoadmap>
<marketTrends>Write market catalysts</marketTrends>
<verdict>Bullish, Bearish, or Neutral</verdict>`;

      responseText = await generateContent(strictPrompt, config, {
        forceXmlTags: true,
        forceJson: false,
        context: 'analysis',
        isCrypto,
        isIndex,
        assetType: financialData.assetType,
        signal
      });

      logger.info('Retry response received, parsing', {
        ticker,
        retryResponseLength: responseText.length
      });
      
      const retryParseStartTime = Date.now();
      parsed = parseXmlTags(responseText);
      const retryParseDuration = Date.now() - retryParseStartTime;
      
      logger.info('Retry parse completed', {
        ticker,
        parseDurationMs: retryParseDuration,
        parsedFields: parsed ? Object.keys(parsed) : [],
        parsedFieldCount: parsed ? Object.keys(parsed).length : 0
      });
      
      missingFields = getMissingFields(parsed);

      logger.debug('Retry result', {
        parsed: !!parsed,
        missingFieldsAfterRetry: missingFields,
        responsePreview: responseText.slice(0, 300)
      });
    }

    if (!parsed) {
      logger.warn('AI response not in XML tag format, using fallback', { ticker, provider: config.provider, model: config.model });
      parsed = {};
    }
    const reportPart: Record<string, any> = { ...(parsed as Record<string, any>) };

    const templatePhrases = [
      'Trend analysis based on provided',
      'Analysis based on Revenue',
      'Risks identified from',
      'Operational context based on',
      'Catalyst analysis merging',
      'Write trend analysis',
      'Write analysis using',
      'Write risks from',
      'Write operational context',
      'Write catalyst analysis',
      'Write exactly one word'
    ];
    
    const isTemplateResponse = (text: string, fieldName: string): boolean => {
      if (!text) return true;
      
      if (fieldName === 'verdict') {
        const trimmed = text.trim();
        logger.debug('Verdict validation', {
          ticker,
          rawVerdict: text,
          trimmedLength: trimmed.length,
          containsTemplatePhrase: templatePhrases.some(phrase => trimmed.includes(phrase))
        });
        if (templatePhrases.some(phrase => trimmed.includes(phrase))) {
          return true;
        }
        return false;
      }
      
      if (text.length < 20) return true;
      return templatePhrases.some(phrase => text.includes(phrase));
    };

    missingFields = [];
    requiredFields.forEach((field) => {
      const value = reportPart[field];
      if (typeof value === 'string' && value.trim().length > 0 && !isTemplateResponse(value, field)) {
        reportPart[field] = value.trim();
      } else {
        reportPart[field] = undefined;
        missingFields.push(field);
      }
    });
    
    if (missingFields.length > 0) {
      logger.warn('Missing AI response fields or template responses detected', { 
        missingFields, 
        ticker, 
        provider: config.provider, 
        model: config.model, 
        retried 
      });
    }

    reportPart.verdict = normalizeVerdict(reportPart.verdict);

    const totalDuration = Date.now() - analysisStartTime;
    logger.info('Analysis completed', {
      ticker,
      price: financialData.price?.current,
      changePercent: financialData.price?.changePercent,
      totalDurationMs: totalDuration,
      verdict: reportPart.verdict,
      hasHistoricalSim: historicalSim.length > 0
    });

    return {
      data: financialData,
      report: {
        ...reportPart,
        historicalSim, // Backend-generated historicalSim
        generatedAt: Date.now(),
        sources: [{ title: "Yahoo Finance (Real-time)", uri: "https://finance.yahoo.com" }]
      } as AIReport
    };
  } catch (e) {
    logger.error("Critical AI Error", e instanceof Error ? e : new Error(String(e)), { ticker });
    throw e;
  }
};

/**
 * Interactive chat function for follow-up questions
 * Generates contextual responses based on previous analysis
 * 
 * @param query - User's question or prompt
 * @param data - Financial data from previous analysis
 * @param report - AI report from previous analysis
 * @param config - AI provider configuration
 * @returns Generated response text
 */
export const chatWithAnalysis = async (
  query: string,
  data: YFinanceData,
  report: AIReport,
  config: AppConfig
): Promise<string> => {
  const assetType = data.assetType || 'EQUITY';
  const isCrypto = assetType === 'CRYPTOCURRENCY';
  const isIndex = assetType === 'INDEX';
  const supportsFundamentals = !(isCrypto || isIndex);
  const systemMsg = getSystemInstruction(config, 'chat', { isCrypto, isIndex, assetType });
  const financialsBlock = supportsFundamentals ? JSON.stringify(data.financials) : 'Data not available for this asset type.';
  const analystsBlock = supportsFundamentals ? JSON.stringify(data.analysts) : 'Data not available for this asset type.';
  const contextPrompt = `${systemMsg}

  Current Context: Financial Market Analyst Terminal - OPERATIONAL

  DATA FOR ${data.profile.name}:
  --------------------------------------------------
  ASSET TYPE: ${assetType}
  PRICE DATA: ${JSON.stringify(data.price)}
  FINANCIALS: ${financialsBlock}
  ANALYSTS: ${analystsBlock}
  LATEST NEWS: ${JSON.stringify(data.news?.slice(0, 3))}
  SUMMARY: ${report.summary}
  TECHNICALS: ${report.technicalAnalysis}
  VERDICT: ${report.verdict}
  --------------------------------------------------

  USER QUERY: "${query}"

  Respond using the data above. If asked in Turkish, respond in Turkish.`;

  return await generateContent(contextPrompt, config, {
    forceJson: false,
    context: 'chat',
    isCrypto,
    isIndex,
    assetType,
    systemInstruction: systemMsg
  });
};
