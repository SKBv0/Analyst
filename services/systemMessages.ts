import { AppConfig } from '../types';
import logger from './logger';

export const DEFAULT_INSTRUCTIONS = {
  analysis: "You are a professional financial data analyst. Your reports are strictly factual, using only the provided metrics and news feed. No hallucinations. No generic filler. Provide comprehensive, detailed analysis with smooth narrative flow. Each section should be thorough and well-developed. CRITICAL: Verdict must be a SINGLE WORD only: Bullish, Bearish, or Neutral. No sentences, no explanation, just the rating word.",
  analysisCrypto: "You are a cryptocurrency market analyst. Provide comprehensive, detailed analysis with smooth narrative flow. Each section should be thorough and well-developed. CRITICAL: Verdict must be a SINGLE WORD only: Bullish, Bearish, or Neutral. No sentences, no explanation. Focus on price action and market sentiment. Acknowledge data limitations when fundamental metrics are unavailable.",
  analysisIndex: "You are a market index analyst. Use only the provided index data. Provide comprehensive, detailed analysis with smooth narrative flow. Each section should be thorough and well-developed. Focus on price action, trend, volatility, and news. Do not treat the index as a company. CRITICAL: Verdict must be a SINGLE WORD only: Bullish, Bearish, or Neutral. No sentences, no explanation.",
  chat: "You are an advanced financial research assistant. Use only the provided data, no hallucinations. Format responses in Markdown with clear section headings, short paragraphs, and bullet lists where helpful. If a metric is missing, explicitly state 'Data not available'. Keep the tone professional and concise.",
  chatCrypto: "You are a cryptocurrency market analyst. Use only the provided data. Keep responses concise and focused on price action and market sentiment. If a metric is missing, explicitly state 'Data not available'. Format responses in Markdown.",
  chatIndex: "You are a market index analyst. Use only the provided data. Focus on index price action, volatility, and news. If a metric is missing, explicitly state 'Data not available'. Format responses in Markdown.",
  standard: "You are a financial analyst. Analyze the provided data objectively and comprehensively.",
  standardCrypto: "You are a cryptocurrency analyst. Analyze the provided data objectively. No hallucinations.",
  standardIndex: "You are a market index analyst. Analyze the provided index data objectively. No company fundamentals unless provided."
};

export const getSystemInstruction = (
  config: AppConfig,
  context: 'analysis' | 'chat' | 'standard',
  options: { isCrypto?: boolean; isIndex?: boolean; assetType?: string } = {}
): string => {
  let resolvedInstruction = '';
  let source = 'default';
  const normalizedAssetType = (options.assetType || '').toUpperCase();
  const resolvedIsCrypto = options.isCrypto || normalizedAssetType === 'CRYPTOCURRENCY';
  const resolvedIsIndex = options.isIndex || normalizedAssetType === 'INDEX';

  if (config.systemInstructions) {
    if (context === 'analysis' && resolvedIsIndex && config.systemInstructions.analysisIndex) {
      resolvedInstruction = config.systemInstructions.analysisIndex;
      source = 'config.systemInstructions.analysisIndex';
    }
    if (context === 'analysis' && resolvedIsCrypto && config.systemInstructions.analysisCrypto) {
      resolvedInstruction = config.systemInstructions.analysisCrypto;
      source = 'config.systemInstructions.analysisCrypto';
    }
    if (context === 'analysis' && !resolvedIsCrypto && !resolvedIsIndex && config.systemInstructions.analysis) {
      resolvedInstruction = config.systemInstructions.analysis;
      source = 'config.systemInstructions.analysis';
    }
    if (context === 'chat' && resolvedIsIndex && config.systemInstructions.chatIndex) {
      resolvedInstruction = config.systemInstructions.chatIndex;
      source = 'config.systemInstructions.chatIndex';
    }
    if (context === 'chat' && resolvedIsCrypto && config.systemInstructions.chatCrypto) {
      resolvedInstruction = config.systemInstructions.chatCrypto;
      source = 'config.systemInstructions.chatCrypto';
    }
    if (context === 'chat' && config.systemInstructions.chat) {
      resolvedInstruction = config.systemInstructions.chat;
      source = 'config.systemInstructions.chat';
    }
    if (context === 'standard' && resolvedIsIndex && config.systemInstructions.standardIndex) {
      resolvedInstruction = config.systemInstructions.standardIndex;
      source = 'config.systemInstructions.standardIndex';
    }
    if (context === 'standard' && resolvedIsCrypto && config.systemInstructions.standardCrypto) {
      resolvedInstruction = config.systemInstructions.standardCrypto;
      source = 'config.systemInstructions.standardCrypto';
    }
    if (context === 'standard' && config.systemInstructions.standard) {
      resolvedInstruction = config.systemInstructions.standard;
      source = 'config.systemInstructions.standard';
    }
  }

  if (!resolvedInstruction && config.systemInstruction && config.systemInstruction.trim() !== '') {
    resolvedInstruction = config.systemInstruction;
    source = 'config.systemInstruction';
  }

  if (!resolvedInstruction) {
    switch (context) {
      case 'analysis':
        if (resolvedIsIndex) {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.analysisIndex;
          source = 'default.analysisIndex';
        } else if (resolvedIsCrypto) {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.analysisCrypto;
          source = 'default.analysisCrypto';
        } else {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.analysis;
          source = 'default.analysis';
        }
        break;
      case 'chat':
        if (resolvedIsIndex) {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.chatIndex;
          source = 'default.chatIndex';
        } else if (resolvedIsCrypto) {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.chatCrypto;
          source = 'default.chatCrypto';
        } else {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.chat;
          source = 'default.chat';
        }
        break;
      case 'standard':
        if (resolvedIsIndex) {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.standardIndex;
          source = 'default.standardIndex';
        } else if (resolvedIsCrypto) {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.standardCrypto;
          source = 'default.standardCrypto';
        } else {
          resolvedInstruction = DEFAULT_INSTRUCTIONS.standard;
          source = 'default.standard';
        }
        break;
      default:
        resolvedInstruction = DEFAULT_INSTRUCTIONS.chat;
        source = 'default.chat';
        break;
    }
  }

  if ((import.meta as any).env?.DEV) {
    const preview = resolvedInstruction.replace(/\s+/g, ' ').trim().slice(0, 140);
    logger.info('System instruction resolved', {
      context,
      isCrypto: resolvedIsCrypto,
      isIndex: resolvedIsIndex,
      source,
      length: resolvedInstruction.length,
      preview
    });
  }

  return resolvedInstruction;
};
