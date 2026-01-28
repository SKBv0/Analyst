# Analyst
<img width="50%" height="50%" alt="image" src="https://github.com/user-attachments/assets/0ef54ead-1a04-4efa-9435-873e9c370f70" />

Financial analysis tool that combines market data with AI-generated insights.

## What It Does

Analyst fetches market data from Yahoo Finance and generates analysis reports using AI models. You can query stocks, ETFs, crypto assets, or market indices, then review technical and fundamental analysis in a clean interface.


https://github.com/user-attachments/assets/680efd05-d696-43b4-819d-d63501ce41fb


## Key Features

- **Market Data:** Current prices, historical charts, and financial metrics from Yahoo Finance.
- **AI Analysis**: Automated reports covering technical trends, fundamentals, and risk factors
- **Interactive Chat**: Ask follow-up questions about the data
- **PDF Export**: Download complete analysis reports
- **History Tracking**: Automatically saves your recent analyses locally
- **Multiple AI Providers**: Works with Google Gemini, Ollama (local), or OpenRouter

## Getting Started

### Prerequisites

- Node.js v18 or higher
- npm

### Installation

1. Clone the repository and install dependencies:
```bash
npm install
```

2. Set up environment variables:
```bash
cp .env.example .env
```

Edit `.env` and add your API keys if using Gemini or OpenRouter (Ollama doesn't require an API key):
```env
GEMINI_API_KEY=your_key_here
OPENROUTER_API_KEY=your_key_here
```

3. Start the application:
```bash
npm run dev:all
```

This starts both frontend (port 4000) and backend (port 4001).

### Available Commands

| Command | Description |
|---------|-------------|
| `npm run dev:all` | Start frontend and backend together |
| `npm run dev` | Start frontend only |
| `npm run server` | Start backend only |
| `npm run build` | Build for production |
| `npm run typecheck` | Run TypeScript checks |

## How It Works

1. Enter a ticker symbol (e.g., AAPL, BTC-USD, etc...)
2. Backend fetches financial data from Yahoo Finance
3. AI analyzes the data and generates a structured report
4. View the report, ask questions, or export to PDF

### Data Sources

Financial data comes from Yahoo Finance via the `yahoo-finance2` package. This includes:
- Price history and charts
- Financial statements (income, balance sheet, cash flow)
- Analyst ratings and price targets
- News articles
- ESG scores

### AI Analysis

Choose your preferred AI provider in settings:

- **Google Gemini**: Fast, cloud-based, requires API key
- **Ollama**: Local models, no API key needed, requires local installation
- **OpenRouter**: Access to various models, requires API key

The AI processes your data and generates:
- Executive summary
- Technical analysis
- Fundamental analysis
- Risk assessment
- Market trends
- Investment verdict (Bullish/Bearish/Neutral)

**Frontend**: React with Vite, TypeScript, Tailwind CSS, Recharts for visualization

**Backend**: Express server that handles data fetching, caching, and API proxying

**Storage**: LocalStorage for user preferences and analysis history (no database required)

## Configuration

### Environment Variables

Backend `.env`:
```env
PORT=4001                    # Backend server port
GEMINI_API_KEY=              # Optional: For Google Gemini
OPENROUTER_API_KEY=          # Optional: For OpenRouter
```

Frontend `.env`:
```env
VITE_PORT=4000              # Frontend dev server port
VITE_API_BASE_URL=          # Optional: Override backend URL
```

### AI Settings

Configure AI preferences through the settings modal:
- Choose provider (Gemini/Ollama/OpenRouter)
- Select model
- Set custom base URLs (for Ollama or OpenRouter)
- Customize system instructions


## License

MIT
