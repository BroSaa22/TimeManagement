import { useState } from 'react';
import { isAxiosError } from 'axios';
import api from '../../lib/api';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  sources?: { url: string; title: string }[];
}

export default function ChatAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [webSearch, setWebSearch] = useState(false);

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: text }]);
    setLoading(true);
    try {
      const { data } = await api.post<{ response: string; sources?: Message['sources'] }>(
        '/llm/chat',
        { message: text, web_search: webSearch },
      );
      setMessages((prev) => [...prev, { role: 'assistant', content: data.response, sources: data.sources }]);
    } catch (error) {
      const detail = isAxiosError(error) ? error.response?.data?.detail : undefined;
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: typeof detail === 'string' ? detail : 'Не удалось получить ответ AI-ассистента. Попробуйте ещё раз.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(true)}
        className={`fixed bottom-4 right-4 lg:bottom-6 lg:right-6 w-14 h-14 rounded-full bg-accent hover:bg-accent-hover text-accent-text text-2xl shadow-lg z-40 ${
          open ? 'hidden' : ''
        }`}
        title="AI Assistant"
      >
        💬
      </button>

      {/* Modal */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
          <div className="w-full lg:w-auto lg:max-w-lg max-h-[90vh] lg:max-h-[85vh] rounded-t-2xl lg:rounded-2xl border-t lg:border shadow-2xl flex flex-col overflow-hidden" style={{ backgroundColor: 'var(--surface)' }}>
            {/* Header */}
            <div className="border-b border-border px-5 py-4 flex items-center justify-between" style={{ backgroundColor: 'var(--surface)' }}>
              <h3 className="text-lg font-semibold text-text-primary">AI Assistant</h3>
              <button
                onClick={() => setOpen(false)}
                className="text-text-muted hover:text-text-primary text-2xl leading-none w-8 h-8 flex items-center justify-center rounded-lg hover:bg-surface-hover"
              >
                ×
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-bg">
              {messages.length === 0 && (
                <p className="text-text-muted text-center py-8 text-sm">Ask about your tasks and goals</p>
              )}
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] break-words rounded-2xl px-4 py-2 text-sm ${
                      m.role === 'user'
                        ? 'bg-accent text-accent-text'
                        : 'bg-surface border border-border text-text-primary'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.content}</p>
                    {!!m.sources?.length && (
                      <ul aria-label="Источники" className="mt-2 space-y-1">
                        {m.sources.map(({ url, title }) => (
                          <li key={url}>
                            <a className="underline" href={url} target="_blank" rel="noopener noreferrer">{title}</a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex justify-start">
                  <div className="bg-surface border border-border text-text-muted italic rounded-2xl px-4 py-2 text-sm">
                    Thinking…
                  </div>
                </div>
              )}
            </div>

            {/* Input */}
            <label className="flex items-center gap-2 border-t border-border bg-surface px-5 pt-3 text-sm text-text-primary">
              <input name="chat-web-search" type="checkbox" checked={webSearch} disabled={loading} onChange={(e) => setWebSearch(e.target.checked)} />
              Поиск в интернете
            </label>
            <div className="px-5 py-3 flex gap-2 bg-surface">
              <input
                name="chat-message"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                placeholder="Type a message…"
                maxLength={4000}
                disabled={loading}
                className="flex-1 bg-bg border border-border rounded-lg px-3 py-2 text-white caret-white placeholder:text-text-muted text-sm focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent min-h-[44px]"
              />
              <button
                onClick={send}
                disabled={loading || !input.trim()}
                className="bg-accent hover:bg-accent-hover text-accent-text rounded-lg px-4 py-2 font-medium disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px]"
              >
                →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
