
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { fetchFinancialData } from './financeService';
import logger from './logger';
import { fetchYahooSearch, formatYahooError } from './yahooSearch';
import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import 'dotenv/config';

const globalAny = globalThis as any;
if (!globalAny.__yfLogFilterInstalled) {
  const originalLog = console.log;
  console.log = (...args: any[]) => {
    if (typeof args[0] === 'string' && args[0].startsWith('Could not determine entry type:')) {
      return;
    }
    originalLog(...args);
  };
  globalAny.__yfLogFilterInstalled = true;
}

const app = express();
const PORT = process.env.PORT || 4001;
const FRONTEND_PORT = process.env.VITE_PORT || '4000';

app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || [`http://localhost:${FRONTEND_PORT}`],
  credentials: true
}));
app.use(express.json());

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // limit each IP to 10 AI requests per minute
  message: { error: 'AI request limit exceeded, please wait before trying again' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use(generalLimiter);

const cache = new Map<string, { data: any, timestamp: number }>();
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes - short enough for fresh data, long enough to prevent spam
const MAX_CACHE_SIZE = 100;

setInterval(() => {
  const now = Date.now();
  for (const [key, value] of cache.entries()) {
    if (now - value.timestamp > CACHE_DURATION) {
      cache.delete(key);
    }
  }
  if (cache.size > MAX_CACHE_SIZE) {
    const entries = Array.from(cache.entries()).sort((a, b) => a[1].timestamp - b[1].timestamp);
    const toDelete = entries.slice(0, cache.size - MAX_CACHE_SIZE);
    toDelete.forEach(([key]) => cache.delete(key));
  }
}, 5 * 60 * 1000);

app.get('/api/ollama/models', async (req, res) => {
    try {
        const response = await fetch('http://localhost:11434/api/tags');
        if (!response.ok) throw new Error('Ollama not reachable');
        const data = await response.json();
        res.json(data);
    } catch (error) {
        res.status(503).json({ error: 'Ollama service offline' });
    }
});

app.get('/api/autocomplete', async (req, res) => {
    const { q } = req.query;
    
    if (!q || typeof q !== 'string' || q.trim().length < 2) {
        return res.json({ quotes: [] });
    }
    
    try {
        const data = await fetchYahooSearch(q.trim(), { quotesCount: 8, newsCount: 0 });
        const quotes = (data.quotes || []).map((quote: any) => ({
            symbol: quote.symbol,
            shortname: quote.shortname || quote.longname || quote.symbol,
            exchange: quote.exchange || '',
            type: quote.quoteType || 'EQUITY'
        }));
        
        res.json({ quotes });
    } catch (error) {
        logger.warn('Autocomplete error', {
            query: q,
            error: formatYahooError(error)
        });
        res.json({ quotes: [] });
    }
});

app.get('/api/analyze/:ticker', async (req, res) => {
    const { ticker } = req.params;
    
    if (!ticker || typeof ticker !== 'string') {
        return res.status(400).json({ error: 'Invalid ticker parameter' });
    }
    
    // Ticker format validation (alphanumeric, dash, dot, caret, equals, max 15 chars)
    const TICKER_REGEX = /^[A-Z0-9\-\.^=]{1,15}$/i;
    if (!TICKER_REGEX.test(ticker)) {
        return res.status(400).json({ error: 'Invalid ticker format. Use alphanumeric characters, dash, dot, caret, or equals (max 15 chars)' });
    }
    
    const upperTicker = ticker.toUpperCase();

    try {
        if (cache.has(upperTicker)) {
            const { data, timestamp } = cache.get(upperTicker)!;
            if (Date.now() - timestamp < CACHE_DURATION) {
                logger.info('Cache hit', { ticker: upperTicker });
                res.json(data);
                return;
            }
        }

        logger.info('Fetching financial data', { ticker: upperTicker });
        const data = await fetchFinancialData(upperTicker);

        cache.set(upperTicker, { data, timestamp: Date.now() });

        res.json(data);
    } catch (error) {
        logger.error('Error fetching financial data', { 
            ticker: upperTicker, 
            error: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined
        });
        res.status(500).json({ error: 'Failed to fetch financial data' });
    }
});

app.post('/api/ai/gemini', aiLimiter, async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey.length === 0) {
        logger.error('GEMINI_API_KEY not configured on server');
        return res.status(500).json({ error: 'Gemini API key not configured on server. Set GEMINI_API_KEY in .env' });
    }

    try {
        const { model, prompt, systemInstruction, responseSchema } = req.body;

        if (!prompt) {
            return res.status(400).json({ error: 'Prompt is required' });
        }

        logger.info('Gemini proxy request', { model: model || 'gemini-2.0-flash' });

        const ai = new GoogleGenerativeAI(apiKey);
        const genModel = ai.getGenerativeModel({
            model: model || 'gemini-2.0-flash',
            systemInstruction: systemInstruction || undefined
        });

        const generationConfig: any = {};
        if (responseSchema) {
            generationConfig.responseMimeType = 'application/json';
            generationConfig.responseSchema = responseSchema;
        }

        const result = await genModel.generateContent({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: Object.keys(generationConfig).length > 0 ? generationConfig : undefined
        });

        const responseText = result.response.text() || '';
        logger.info('Gemini proxy response', { model: model || 'gemini-2.0-flash', length: responseText.length });

        res.json({ text: responseText });
    } catch (error) {
        logger.error('Gemini proxy error', error instanceof Error ? error : new Error(String(error)));
        res.status(500).json({ error: error instanceof Error ? error.message : 'Gemini API error' });
    }
});

app.post('/api/ai/openrouter', aiLimiter, async (req, res) => {
    const { model, messages, baseUrl } = req.body;

    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
        logger.error('OPENROUTER_API_KEY not configured on server');
        return res.status(500).json({ error: 'OpenRouter API key not configured on server. Set OPENROUTER_API_KEY in .env' });
    }

    try {
        const url = baseUrl ? `${baseUrl.replace(/\/$/, '')}/chat/completions` : 'https://openrouter.ai/api/v1/chat/completions';

        logger.info('OpenRouter proxy request', { model, url });

        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
                'HTTP-Referer': process.env.SITE_URL || `http://localhost:${FRONTEND_PORT}`,
                'X-Title': 'Asset Analyst'
            },
            body: JSON.stringify({
                model,
                messages,
                stream: false
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            logger.error('OpenRouter API error', { status: response.status, error: errorText });
            return res.status(response.status).json({ error: errorText });
        }

        const data = await response.json();
        const content = data.choices?.[0]?.message?.content || '';

        logger.info('OpenRouter proxy response', { model, length: content.length });
        res.json({ text: content });
    } catch (error) {
        logger.error('OpenRouter proxy error', error instanceof Error ? error : new Error(String(error)));
        res.status(500).json({ error: error instanceof Error ? error.message : 'OpenRouter API error' });
    }
});

app.post('/api/ai/chat', aiLimiter, async (req, res) => {
    const { model, messages, systemInstruction, baseUrl, format } = req.body;

    const url = baseUrl
        ? `${baseUrl.replace(/\/$/, '')}/api/chat`
        : 'http://localhost:11434/api/chat';

    try {
        logger.info('Chat proxy request', { model, url });

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model,
                messages: systemInstruction
                    ? [{ role: 'system', content: systemInstruction }, ...messages]
                    : messages,
                format: format || undefined,
                stream: false
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            logger.error('Chat API error', { status: response.status, error: errorText });
            return res.status(response.status).json({ error: errorText });
        }

        const data = await response.json();
        const content = data.message?.content || data.response || '';

        logger.info('Chat proxy response', { model, length: content.length });
        res.json({ text: content });
    } catch (error) {
        logger.error('Chat proxy error', error instanceof Error ? error : new Error(String(error)));
        res.status(500).json({ error: error instanceof Error ? error.message : 'Chat API error' });
    }
});

app.listen(PORT, () => {
    logger.info(`Backend server started`, { port: PORT, url: `http://localhost:${PORT}` });
});
