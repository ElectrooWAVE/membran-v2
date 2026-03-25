import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BrainCircuit, Send, X, Loader2, Sparkles, Search, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface MemoryResult {
  id: string;
  content: string;
  type?: string;
  tags?: string[];
  created_at?: string;
}

const SUGGESTIONS = [
  'Why did I fail last week?',
  "What's my biggest distraction?",
  'When am I most productive?',
  'How does my sleep affect my goals?',
  'What should I fix first?',
];

const API_URL = import.meta.env.VITE_API_URL;

export default function ChatCoach() {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // ── MemBrain Search ─────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MemoryResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchEmpty, setSearchEmpty] = useState('');

  // Auto-scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Load history on first open
  useEffect(() => {
    if (!open || historyLoaded || !session?.access_token) return;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/chat/history`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const json = await res.json();
        if (json.data?.[0]?.messages) {
          setMessages(json.data[0].messages);
        }
      } catch { /* Silently fail */ }
      setHistoryLoaded(true);
    })();
  }, [open, historyLoaded, session?.access_token]);

  // ── MemBrain Search Handler ─────────────────────────────────────
  const runSearch = async () => {
    const q = searchQuery.trim();
    if (!q || searching || !session?.access_token) return;

    setSearching(true);
    setSearchResults([]);
    setSearchEmpty('');

    try {
      const res = await fetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ message: `search: ${q}`, history: [] }),
      });
      const json = await res.json();

      // Also query the server's MemBrain search if available
      // For now, parse the response for memory references
      if (json.data) {
        // Extract memory IDs from the response
        const memIds = json.data.match(/\[mem_[a-zA-Z0-9_]+\]/g) || [];
        const results: MemoryResult[] = memIds.map((id: string) => ({
          id: id.replace(/[\[\]]/g, ''),
          content: `Memory node referenced in search for "${q}"`,
          type: 'search-result',
        }));

        if (results.length > 0) {
          setSearchResults(results);
        } else {
          setSearchEmpty(q);
        }

        // Also add the AI response as a message
        setMessages(prev => [
          ...prev,
          { role: 'user', content: `🔍 ${q}` },
          { role: 'assistant', content: json.data },
        ]);
      } else {
        setSearchEmpty(q);
      }
    } catch {
      setSearchEmpty(q);
    } finally {
      setSearching(false);
      setSearchQuery('');
    }
  };

  const sendMessage = async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading || !session?.access_token) return;

    setInput('');
    setSearchResults([]);
    setSearchEmpty('');
    const newMessages: ChatMessage[] = [...messages, { role: 'user', content: msg }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          message: msg,
          history: newMessages.slice(-10),
        }),
      });
      const json = await res.json();

      if (json.data) {
        setMessages(prev => [...prev, { role: 'assistant', content: json.data }]);
      } else {
        setMessages(prev => [
          ...prev,
          { role: 'assistant', content: json.error ?? 'Coach is unavailable right now — try again' },
        ]);
      }
    } catch {
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: 'Coach is unavailable right now — try again' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const renderContent = (text: string) => {
    const parts = text.split(/(\[mem_[a-zA-Z0-9_]+\])/g);
    return parts.map((part, i) => {
      if (/^\[mem_[a-zA-Z0-9_]+\]$/.test(part)) {
        return (
          <span
            key={i}
            className="inline-block px-1.5 py-0.5 mx-0.5 bg-[#00f3ff]/15 text-[#00f3ff] text-[10px] font-mono rounded cursor-pointer hover:bg-[#00f3ff]/25 transition-colors border border-[#00f3ff]/30"
            title={`Memory: ${part}`}
          >
            {part}
          </span>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <>
      {/* ── Floating Button ── */}
      <motion.button
        onClick={() => setOpen(!open)}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        className={`fixed bottom-6 right-6 z-[100] w-14 h-14 flex items-center justify-center rounded-full shadow-[0_0_25px_rgba(0,243,255,0.4)] transition-all ${
          open
            ? 'bg-[#ff003c] border-[#ff003c] shadow-[0_0_25px_rgba(255,0,60,0.4)]'
            : 'bg-[#0a0a1a] border-2 border-[#00f3ff]'
        }`}
      >
        {open ? (
          <X className="w-6 h-6 text-white" />
        ) : (
          <BrainCircuit className="w-6 h-6 text-[#00f3ff]" />
        )}
      </motion.button>

      {/* ── Chat Drawer ── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 300 }}
            className="fixed bottom-24 right-6 z-[99] w-[min(400px,calc(100vw-48px))] h-[min(560px,75vh)] 
                       bg-[#050510]/95 backdrop-blur-2xl border border-[#00f3ff]/30 
                       rounded-2xl overflow-hidden flex flex-col
                       shadow-[0_0_40px_rgba(0,243,255,0.15),0_0_80px_rgba(0,0,0,0.6)]"
          >
            {/* Header */}
            <div className="flex-shrink-0 px-5 py-3 bg-[#0a0a1a] border-b border-[#00f3ff]/20 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[#00f3ff]/10 border border-[#00f3ff]/40 flex items-center justify-center">
                <BrainCircuit className="w-4 h-4 text-[#00f3ff]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white tracking-wider uppercase">Neural Coach</h3>
                <p className="text-[10px] text-[#00f3ff]/60 font-mono tracking-widest">BEHAVIORAL GRAPH AI</p>
              </div>
            </div>

            {/* ── Memory Search Bar ── */}
            <div className="flex-shrink-0 px-4 py-2 border-b border-[#00f3ff]/10 bg-[#0a0a1a]/50">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
                <input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && runSearch()}
                  placeholder="Search your memory..."
                  className="flex-1 bg-transparent text-[11px] font-mono text-white placeholder:text-zinc-600 outline-none"
                />
                {searching && <Loader2 className="w-3.5 h-3.5 text-[#00f3ff] animate-spin" />}
              </div>
            </div>

            {/* ── Search Results ── */}
            <AnimatePresence>
              {(searchResults.length > 0 || searchEmpty) && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="flex-shrink-0 border-b border-[#00f3ff]/10 overflow-hidden"
                >
                  {searchEmpty && (
                    <p className="text-[10px] font-mono text-zinc-500 px-4 py-2">
                      No memories found for &apos;{searchEmpty}&apos;
                    </p>
                  )}
                  {searchResults.map(mem => (
                    <div
                      key={mem.id}
                      className="px-4 py-2 border-b border-[#00f3ff]/5 last:border-b-0 hover:bg-[#00f3ff]/5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="text-[9px] font-mono px-1.5 py-0.5 bg-[#00f3ff]/10 text-[#00f3ff] rounded border border-[#00f3ff]/20">
                            {mem.type || 'memory'}
                          </span>
                          <p className="text-[10px] font-mono text-zinc-400 mt-1 truncate">
                            {mem.content}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            setInput(`Tell me about ${mem.id}`);
                            setSearchResults([]);
                            setSearchEmpty('');
                          }}
                          className="flex-shrink-0 text-[9px] font-mono text-[#00f3ff] flex items-center gap-0.5 hover:underline"
                        >
                          Ask <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              {messages.length === 0 && !loading && (
                <div className="flex flex-col items-center justify-center h-full gap-4 py-8">
                  <Sparkles className="w-8 h-8 text-[#00f3ff]/40" />
                  <p className="text-zinc-500 text-xs font-mono text-center leading-relaxed">
                    Ask me about your patterns,<br />productivity, or habits.
                  </p>
                </div>
              )}

              {messages.map((msg, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-4 py-3 text-[13px] leading-relaxed font-mono whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#1a1a3a] text-white rounded-2xl rounded-br-md border border-[#00f3ff]/20'
                        : 'bg-[#0f0f22] text-zinc-300 rounded-2xl rounded-bl-md border border-white/5'
                    }`}
                  >
                    {renderContent(msg.content)}
                  </div>
                </motion.div>
              ))}

              {loading && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex justify-start"
                >
                  <div className="bg-[#0f0f22] border border-white/5 rounded-2xl rounded-bl-md px-5 py-3 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#00f3ff] animate-pulse" />
                    <span className="w-2 h-2 rounded-full bg-[#00f3ff] animate-pulse [animation-delay:150ms]" />
                    <span className="w-2 h-2 rounded-full bg-[#00f3ff] animate-pulse [animation-delay:300ms]" />
                  </div>
                </motion.div>
              )}

              <div ref={bottomRef} />
            </div>

            {/* Suggested Questions */}
            {messages.length === 0 && !loading && (
              <div className="flex-shrink-0 px-4 pb-2 flex flex-wrap gap-1.5">
                {SUGGESTIONS.map(q => (
                  <button
                    key={q}
                    onClick={() => sendMessage(q)}
                    className="text-[10px] font-mono px-3 py-1.5 bg-[#00f3ff]/10 text-[#00f3ff] border border-[#00f3ff]/20 rounded-full hover:bg-[#00f3ff]/20 transition-colors whitespace-nowrap"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {/* Input Area */}
            <div className="flex-shrink-0 p-3 border-t border-[#00f3ff]/20 bg-[#0a0a1a]">
              <div className="flex items-end gap-2">
                <textarea
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about your patterns..."
                  rows={1}
                  className="flex-1 bg-[#050510] text-white text-[13px] font-mono px-4 py-3 rounded-xl border border-[#00f3ff]/20 focus:border-[#00f3ff]/60 outline-none resize-none placeholder:text-zinc-600 transition-colors"
                />
                <button
                  onClick={() => sendMessage()}
                  disabled={!input.trim() || loading}
                  className="w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-xl bg-[#00f3ff]/10 text-[#00f3ff] border border-[#00f3ff]/30 hover:bg-[#00f3ff]/20 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
