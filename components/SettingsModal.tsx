import React, { useState, useEffect } from 'react';
import { Settings, X, Globe, Cpu, Database, Key, ShieldAlert, Loader2, RefreshCcw } from 'lucide-react';
import { AppConfig, AIProvider } from '../types';
import { DEFAULT_INSTRUCTIONS } from '../services/systemMessages';
import logger from '../services/logger';

const getApiBaseUrl = () => {
  // @ts-ignore - Vite injects this at build time
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:4001';
};

interface SettingsModalProps {
  config: AppConfig;
  onUpdateConfig: (config: AppConfig) => void;
  isOpen: boolean;
  onClose: () => void;
}

const SettingsModal: React.FC<SettingsModalProps> = ({ config, onUpdateConfig, isOpen, onClose }) => {
  const [localConfig, setLocalConfig] = useState<AppConfig>(config);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);

  useEffect(() => {
    setLocalConfig(config);
  }, [config]);

  useEffect(() => {
    logger.info('Settings modal state', { isOpen, provider: localConfig.provider });
  }, [isOpen, localConfig.provider]);

  useEffect(() => {
    if (isOpen && localConfig.provider === 'ollama') {
      fetchOllamaModels();
    }
  }, [isOpen, localConfig.provider]);

  const fetchOllamaModels = async () => {
    setIsLoadingModels(true);
    try {
      const endpoint = `${getApiBaseUrl()}/api/ollama/models`;
      logger.info('Ollama models request', { endpoint });
      const res = await fetch(endpoint);
      if (res.ok) {
        const data = await res.json();
        const models = data.models.map((m: any) => m.name);
        setOllamaModels(models);
        logger.info('Ollama models response', { count: models.length });
        if (models.length > 0 && !models.includes(localConfig.model)) {
          setLocalConfig(prev => ({ ...prev, model: models[0] }));
        }
      } else {
        logger.warn('Ollama models response error', { status: res.status });
      }
    } catch (e) {
      logger.error('Ollama models fetch failed', e instanceof Error ? e : new Error(String(e)));
      // Silently handle - Ollama may not be running
    } finally {
      setIsLoadingModels(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/95 backdrop-blur-xl animate-fade-in">
      <div className="w-full max-w-xl bg-surface-card border border-white/10 rounded-3xl overflow-hidden shadow-2xl relative">
        <div className="p-8 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Settings className="h-6 w-6 text-primary-DEFAULT" />
            <h2 className="text-base font-black text-white uppercase tracking-widest">Global Preferences</h2>
          </div>
          <button onClick={onClose} className="h-10 w-10 flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/5 rounded-full transition-all">
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="p-10 space-y-8 overflow-y-auto max-h-[75vh] no-scrollbar">
          <div className="space-y-5">
            <label className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em]">AI Intelligence Engine</label>
            <div className="grid grid-cols-3 gap-3">
              {(['gemini', 'ollama', 'openrouter'] as AIProvider[]).map(p => (
                <button
                  key={p}
                  onClick={() => {
                    let defaultModel = '';
                    let defaultBaseUrl: string | undefined = undefined;

                    switch (p) {
                      case 'gemini':
                        defaultModel = 'gemini-2.0-flash';
                        break;
                      case 'ollama':
                        defaultModel = 'llama3';
                        defaultBaseUrl = 'http://localhost:11434';
                        break;
                      case 'openrouter':
                        defaultModel = 'google/gemini-2.0-flash-001';
                        defaultBaseUrl = 'https://openrouter.ai/api/v1';
                        break;
                    }

                    setLocalConfig({
                      ...localConfig,
                      provider: p,
                      model: defaultModel,
                      baseUrl: defaultBaseUrl
                    });
                  }}
                  className={`px-4 py-6 rounded-2xl border flex flex-col items-center gap-4 transition-all ${localConfig.provider === p ? 'bg-primary-DEFAULT/10 border-primary-DEFAULT text-primary-DEFAULT shadow-[0_0_30px_rgba(13,127,242,0.1)]' : 'bg-white/[0.02] border-white/5 text-slate-600 hover:border-white/20'}`}
                >
                  {p === 'gemini' && <Globe className="h-6 w-6" />}
                  {p === 'ollama' && <Cpu className="h-6 w-6" />}
                  {p === 'openrouter' && <Database className="h-6 w-6" />}
                  <span className="text-[10px] font-black uppercase tracking-widest">{p}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em]">Model Endpoint</label>
              {localConfig.provider === 'ollama' && (
                <button
                  onClick={fetchOllamaModels}
                  disabled={isLoadingModels}
                  className="text-[9px] font-black text-primary-DEFAULT uppercase tracking-widest flex items-center gap-2 hover:opacity-80 disabled:opacity-30"
                >
                  {isLoadingModels ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />}
                  Refresh List
                </button>
              )}
            </div>

            {localConfig.provider === 'ollama' ? (
              <select
                value={localConfig.model}
                onChange={(e) => setLocalConfig({ ...localConfig, model: e.target.value })}
                className="w-full bg-[#111116] border border-white/5 rounded-xl py-4 px-6 text-xs font-mono text-white focus:outline-none focus:border-primary-DEFAULT transition-all appearance-none cursor-pointer"
              >
                {ollamaModels.length > 0 ? (
                  ollamaModels.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))
                ) : (
                  <option disabled>No local models found</option>
                )}
              </select>
            ) : (
              <input
                type="text"
                value={localConfig.model}
                onChange={(e) => setLocalConfig({ ...localConfig, model: e.target.value })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-4 px-6 text-xs font-mono text-white focus:outline-none focus:border-primary-DEFAULT transition-all"
                placeholder="e.g. gemini-2.0-flash"
              />
            )}
          </div>

          {localConfig.provider !== 'gemini' && (
            <div className="space-y-4 animate-fade-in">
              <label className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em]">API Base URL</label>
              <input
                type="text"
                value={localConfig.baseUrl || ''}
                onChange={(e) => setLocalConfig({ ...localConfig, baseUrl: e.target.value })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-4 px-6 text-xs font-mono text-white focus:outline-none focus:border-primary-DEFAULT transition-all"
                placeholder="e.g. http://localhost:11434"
              />
            </div>
          )}



          <div className="space-y-6">
            <div>
              <label className="text-[10px] font-black text-slate-600 uppercase tracking-[0.3em] flex items-center gap-2 mb-4">
                <Key className="h-3 w-3" />
                AI System Instructions
              </label>
              <p className="text-[9px] text-slate-500 italic mb-4">
                Configure system messages for different AI contexts. Leave empty to use defaults.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Main Instruction (Fallback)</label>
              <textarea
                value={localConfig.systemInstruction || DEFAULT_INSTRUCTIONS.chat}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstruction: e.target.value 
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="Used as fallback if context-specific instructions are empty..."
                rows={3}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Analysis - Equity/Stocks</label>
              <textarea
                value={localConfig.systemInstructions?.analysis || DEFAULT_INSTRUCTIONS.analysis}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    analysis: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For equity/stock analysis reports..."
                rows={4}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Analysis - Cryptocurrency</label>
              <textarea
                value={localConfig.systemInstructions?.analysisCrypto || DEFAULT_INSTRUCTIONS.analysisCrypto}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    analysisCrypto: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For cryptocurrency analysis reports..."
                rows={4}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            {/* Analysis Instruction (Index) */}
            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Analysis - Index</label>
              <textarea
                value={localConfig.systemInstructions?.analysisIndex || DEFAULT_INSTRUCTIONS.analysisIndex}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    analysisIndex: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For index analysis reports..."
                rows={4}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Interactive Chat</label>
              <textarea
                value={localConfig.systemInstructions?.chat || DEFAULT_INSTRUCTIONS.chat}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    chat: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For interactive chat conversations..."
                rows={3}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Chat - Cryptocurrency</label>
              <textarea
                value={localConfig.systemInstructions?.chatCrypto || DEFAULT_INSTRUCTIONS.chatCrypto}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    chatCrypto: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For crypto chat responses..."
                rows={3}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Chat - Index</label>
              <textarea
                value={localConfig.systemInstructions?.chatIndex || DEFAULT_INSTRUCTIONS.chatIndex}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    chatIndex: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For index chat responses..."
                rows={3}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Standard API Calls</label>
              <textarea
                value={localConfig.systemInstructions?.standard || DEFAULT_INSTRUCTIONS.standard}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    standard: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For standard API calls (Ollama/OpenRouter)..."
                rows={2}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Standard - Cryptocurrency</label>
              <textarea
                value={localConfig.systemInstructions?.standardCrypto || DEFAULT_INSTRUCTIONS.standardCrypto}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    standardCrypto: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For crypto standard API calls..."
                rows={2}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Standard - Index</label>
              <textarea
                value={localConfig.systemInstructions?.standardIndex || DEFAULT_INSTRUCTIONS.standardIndex}
                onChange={(e) => setLocalConfig({ 
                  ...localConfig, 
                  systemInstructions: {
                    ...localConfig.systemInstructions,
                    standardIndex: e.target.value
                  }
                })}
                className="w-full bg-white/[0.03] border border-white/5 rounded-xl py-3 px-4 text-xs font-sans text-white focus:outline-none focus:border-primary-DEFAULT transition-all resize-none"
                placeholder="For index standard API calls..."
                rows={2}
              />
              <p className="text-[8px] text-slate-600 italic">
                Default shown above. Clear to reset to default.
              </p>
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-amber-500/5 border border-amber-500/10 flex gap-4">
            <ShieldAlert className="h-5 w-5 text-amber-500 shrink-0" />
            <p className="text-[10px] text-amber-500/80 leading-relaxed font-bold uppercase tracking-tight">
              Warning: Analysis parameters dictate the strategic boundaries of the terminal output. Use with professional discretion.
            </p>
          </div>
        </div>

        <div className="p-8 bg-white/[0.02] border-t border-white/5 flex gap-4">
          <button onClick={onClose} className="flex-1 px-6 py-4 rounded-xl border border-white/5 text-slate-500 font-black text-[10px] uppercase tracking-widest hover:text-white transition-all">Discard</button>
          <button onClick={() => { onUpdateConfig(localConfig); onClose(); }} className="flex-1 px-6 py-4 rounded-xl bg-white text-black font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 transition-all shadow-xl">Apply Changes</button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
