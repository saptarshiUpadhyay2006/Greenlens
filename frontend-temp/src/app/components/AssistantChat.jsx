'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { MessageCircle, Send, Sparkles, X, Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

const SUGGESTIONS = [
  'How does my latest bill compare with my usual?',
  'What is the quickest way to earn more tokens?',
  'What can I redeem right now?',
];
const MAX_CHARS = 1500; // matches the server limit

/**
 * Floating chat assistant. It only renders for signed-in users when the server says AI is configured.
 * The conversation lives in this component's state: the server keeps no chat history. Replies are shown as
 * plain text (never as HTML).
 */
export default function AssistantChat() {
  const { getToken, isSignedIn } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    if (!isSignedIn) { setEnabled(false); return; }
    let live = true;
    apiFetch(getToken, '/ai/status').then((s) => { if (live) setEnabled(Boolean(s?.assistant)); }).catch(() => { if (live) setEnabled(false); });
    return () => { live = false; };
  }, [isSignedIn, getToken]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy, open]);

  if (!isSignedIn || !enabled) return null;

  const send = async (text) => {
    const content = text.trim();
    if (!content || busy) return;
    const next = [...messages, { role: 'user', content }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const data = await apiFetch(getToken, '/ai/chat', { method: 'POST', json: { messages: next.slice(-12) } });
      setMessages([...next, { role: 'assistant', content: data.reply }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <div role="dialog" aria-label="GreenLens assistant" className="w-[min(92vw,380px)] h-[min(75vh,540px)] bg-white rounded-3xl shadow-2xl border border-emerald-200 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-emerald-600 to-teal-500 text-white">
            <div className="flex items-center gap-2 font-bold text-sm"><Sparkles className="w-4 h-4" /> GreenLens Assistant</div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" className="p-1 rounded-lg hover:bg-white/20"><X className="w-4 h-4" /></button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-sm bg-emerald-50/40">
            {messages.length === 0 && (
              <div className="space-y-2">
                <p className="text-emerald-900/80">Ask about your bills, trips, tokens or rewards. I can only read what you have logged in GreenLens.</p>
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} className="block w-full text-left px-3 py-2 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-900">{s}</button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div className={`max-w-[85%] px-3 py-2 rounded-2xl whitespace-pre-wrap break-words ${m.role === 'user' ? 'bg-emerald-600 text-white' : 'bg-white border border-emerald-100 text-emerald-950'}`}>{m.content}</div>
              </div>
            ))}
            {busy && <div className="flex items-center gap-2 text-emerald-800/70"><Loader2 className="w-4 h-4 animate-spin" /> Looking at your data…</div>}
            {error && <div role="alert" className="p-2 rounded-xl border border-red-300 bg-red-50 text-red-900">{error}</div>}
            <div ref={endRef} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="p-3 border-t border-emerald-100 bg-white">
            <div className="flex gap-2">
              <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={MAX_CHARS} placeholder="Ask a question…" aria-label="Your question"
                className="flex-1 px-3 py-2 rounded-xl border-2 border-emerald-200 focus:outline-none focus:border-emerald-600 text-sm text-emerald-950" />
              <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="px-3 rounded-xl bg-emerald-600 text-white disabled:opacity-50"><Send className="w-4 h-4" /></button>
            </div>
            <p className="mt-2 text-[11px] text-emerald-900/60">AI can make mistakes. Check important numbers against your bills.</p>
          </form>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close assistant' : 'Open assistant'}
        className="w-14 h-14 rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-xl flex items-center justify-center hover:scale-105 transition-transform">
        {open ? <X className="w-6 h-6" /> : <MessageCircle className="w-6 h-6" />}
      </button>
    </div>
  );
}
