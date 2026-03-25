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

      if (json.data) {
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
            className="mem-badge"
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
        className="fixed bottom-6 right-6 z-[100] w-14 h-14 flex items-center justify-center rounded-full transition-all"
        style={{
          background: open ? 'var(--rc-neon-red)' : 'var(--rc-bg-deep)',
          border: open ? '2px solid var(--rc-neon-red)' : '2px solid var(--rc-neon-cyan)',
          boxShadow: open ? 'var(--rc-glow-red)' : 'var(--rc-glow-cyan)',
        }}
      >
        {open ? (
          <X className="w-6 h-6" style={{ color: '#fff' }} />
        ) : (
          <BrainCircuit className="w-6 h-6" style={{ color: 'var(--rc-neon-cyan)', animation: 'pulse 2s ease-in-out infinite' }} />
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
            className="fixed bottom-24 right-6 z-[99] w-[min(400px,calc(100vw-48px))] h-[min(560px,75vh)] overflow-hidden flex flex-col"
            style={{
              background: 'var(--rc-bg-deep)',
              border: '1px solid var(--rc-border-mid)',
              borderRadius: '12px 12px 0 0',
              boxShadow: '0 -4px 24px rgba(0,0,0,0.5), 0 0 0 1px var(--rc-border-subtle)',
            }}
          >
            {/* Header */}
            <div className="flex-shrink-0 px-5 py-3 flex items-center gap-3" style={{
              background: 'var(--rc-bg-surface)',
              borderBottom: '1px solid var(--rc-border-subtle)',
            }}>
              <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{
                background: 'rgba(0, 245, 228, 0.1)',
                border: '1px solid rgba(0, 245, 228, 0.3)',
              }}>
                <BrainCircuit className="w-4 h-4" style={{ color: 'var(--rc-neon-cyan)', animation: 'pulse 2s ease-in-out infinite' }} />
              </div>
              <div>
                <h3 style={{
                  fontFamily: 'var(--rc-font-display)',
                  fontSize: '13px',
                  fontWeight: 700,
                  color: 'var(--rc-neon-cyan)',
                  letterSpacing: '0.05em',
                  margin: 0,
                }}>NEURAL COACH</h3>
                <p style={{
                  fontFamily: 'var(--rc-font-display)',
                  fontSize: '9px',
                  letterSpacing: '0.15em',
                  color: 'var(--rc-text-tertiary)',
                  margin: 0,
                }}>BEHAVIORAL GRAPH AI</p>
              </div>
            </div>

            {/* ── Memory Search Bar ── */}
            <div className="flex-shrink-0 px-4 py-2" style={{
              borderBottom: '1px solid var(--rc-border-subtle)',
              background: 'rgba(15,17,32,0.5)',
            }}>
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--rc-text-tertiary)' }} />
                <input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && runSearch()}
                  placeholder="Search your memory..."
                  style={{
                    flex: 1,
                    background: 'transparent',
                    fontSize: '11px',
                    fontFamily: 'var(--rc-font-display)',
                    color: 'var(--rc-text-primary)',
                    outline: 'none',
                    border: 'none',
                  }}
                />
                {searching && <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--rc-neon-cyan)' }} />}
              </div>
            </div>

            {/* ── Search Results ── */}
            <AnimatePresence>
              {(searchResults.length > 0 || searchEmpty) && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="flex-shrink-0 overflow-hidden"
                  style={{ borderBottom: '1px solid var(--rc-border-subtle)' }}
                >
                  {searchEmpty && (
                    <p style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', padding: '8px 16px' }}>
                      No memories found for &apos;{searchEmpty}&apos;
                    </p>
                  )}
                  {searchResults.map(mem => (
                    <div
                      key={mem.id}
                      className="px-4 py-2 last:border-b-0 transition-colors"
                      style={{ borderBottom: '1px solid var(--rc-border-subtle)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="mem-badge">
                            {mem.type || 'memory'}
                          </span>
                          <p style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-secondary)', marginTop: '4px' }} className="truncate">
                            {mem.content}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            setInput(`Tell me about ${mem.id}`);
                            setSearchResults([]);
                            setSearchEmpty('');
                          }}
                          style={{ fontSize: '9px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-neon-cyan)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px' }}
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
                  <Sparkles className="w-8 h-8" style={{ color: 'rgba(0,245,228,0.3)' }} />
                  <p style={{ color: 'var(--rc-text-tertiary)', fontSize: '12px', fontFamily: 'var(--rc-font-display)', textAlign: 'center', lineHeight: 1.6 }}>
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
                    style={{
                      maxWidth: '85%',
                      padding: '10px 14px',
                      fontSize: '13px',
                      lineHeight: 1.6,
                      whiteSpace: 'pre-wrap',
                      ...(msg.role === 'user'
                        ? { background: 'var(--rc-bg-raised)', color: 'var(--rc-text-primary)', borderRadius: '8px 8px 2px 8px', border: '1px solid var(--rc-border-subtle)' }
                        : { background: 'var(--rc-bg-surface)', color: 'var(--rc-text-secondary)', borderRadius: '0 8px 8px 8px', border: '1px solid var(--rc-border-subtle)' }
                      ),
                    }}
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
                  <div style={{ background: 'var(--rc-bg-surface)', border: '1px solid var(--rc-border-subtle)', borderRadius: '0 8px 8px 8px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--rc-neon-cyan)', animation: 'pulse 1.5s infinite' }} />
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--rc-neon-cyan)', animation: 'pulse 1.5s infinite', animationDelay: '150ms' }} />
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--rc-neon-cyan)', animation: 'pulse 1.5s infinite', animationDelay: '300ms' }} />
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
                    style={{
                      fontSize: '10px',
                      fontFamily: 'var(--rc-font-display)',
                      padding: '5px 10px',
                      background: 'rgba(0,245,228,0.08)',
                      color: 'var(--rc-neon-cyan)',
                      border: '1px solid rgba(0,245,228,0.2)',
                      borderRadius: '20px',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'background 0.2s',
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {/* Input Area */}
            <div className="flex-shrink-0 p-3" style={{ borderTop: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-surface)' }}>
              <div className="flex items-end gap-2">
                <textarea
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about your patterns..."
                  rows={1}
                  style={{
                    flex: 1,
                    background: 'var(--rc-bg-deep)',
                    color: 'var(--rc-text-primary)',
                    fontSize: '12px',
                    fontFamily: 'var(--rc-font-body)',
                    padding: '10px 14px',
                    borderRadius: '6px',
                    border: '1px solid var(--rc-border-subtle)',
                    outline: 'none',
                    resize: 'none',
                    transition: 'border-color 0.2s',
                  }}
                />
                <button
                  onClick={() => sendMessage()}
                  disabled={!input.trim() || loading}
                  style={{
                    width: '40px',
                    height: '40px',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '6px',
                    background: 'rgba(0,245,228,0.15)',
                    color: 'var(--rc-neon-cyan)',
                    border: '1px solid var(--rc-neon-cyan)',
                    cursor: 'pointer',
                    transition: 'box-shadow 0.2s',
                    opacity: (!input.trim() || loading) ? 0.3 : 1,
                  }}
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
