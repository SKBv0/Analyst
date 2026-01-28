const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

type YahooSearchResult = {
  quotes?: any[];
  news?: any[];
};

const buildSearchUrl = (host: string, query: string, quotesCount: number, newsCount: number) => {
  const encodedQuery = encodeURIComponent(query);
  return `https://${host}/v1/finance/search?q=${encodedQuery}&quotesCount=${quotesCount}&newsCount=${newsCount}&lang=en-US&region=US`;
};

const fetchFromHost = async (host: string, query: string, quotesCount: number, newsCount: number) => {
  const url = buildSearchUrl(host, query, quotesCount, newsCount);
  const response = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept': 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://finance.yahoo.com/'
    }
  });

  if (!response.ok) {
    throw new Error(`Yahoo Finance API error: ${response.status} (${host})`);
  }

  return response.json() as Promise<YahooSearchResult>;
};

export const fetchYahooSearch = async (
  query: string,
  options: { quotesCount?: number; newsCount?: number } = {}
): Promise<YahooSearchResult> => {
  const { quotesCount = 8, newsCount = 0 } = options;
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
  let lastError: Error | null = null;

  for (const host of hosts) {
    try {
      return await fetchFromHost(host, query, quotesCount, newsCount);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError || new Error('Yahoo Finance API error');
};

export const formatYahooError = (error: unknown) => {
  if (error instanceof Error) return error.message;
  return String(error);
};
