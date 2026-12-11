import { useState } from 'react'
import { Bot, MessageSquare, Send, X, ShieldAlert } from 'lucide-react'
import { chatbotApi, extractErrorMessage } from '../services/api'

const QUICK_PROMPTS = [
  'Which verified hospitals are available?',
  'Find Cardiology doctors',
  'Show current reported bed availability',
  'How do I book an appointment?',
]

export default function ChatbotWidget() {
  const [open, setOpen] = useState(false)
  const [sessionId, setSessionId] = useState(null)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello! I am the Smart Healthcare Assistant. Ask me about verified hospitals, doctors, specializations, reported bed availability, or booking steps.',
      disclaimer:
        'Informational assistant grounded in verified database records only. Not for medical diagnosis or emergencies.',
      sources: [],
    },
  ])

  const send = async (textOverride) => {
    const query = (textOverride ?? input).trim()
    if (!query || loading) return
    setInput('')
    setMessages((prev) => [...prev, { role: 'user', text: query }])
    setLoading(true)
    try {
      const res = await chatbotApi.sendMessage(query, sessionId)
      setSessionId(res.data.session_id)
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.data.reply,
          disclaimer: res.data.disclaimer,
          sources: res.data.sources || [],
          aiMode: res.data.ai_mode,
        },
      ])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `Sorry, I could not reach the assistant right now (${extractErrorMessage(err)}).`,
          sources: [],
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full bg-gradient-to-r from-brand-600 to-teal-600 px-5 py-3.5 text-sm font-semibold text-white shadow-xl hover:shadow-2xl transition"
        >
          <MessageSquare className="h-5 w-5" />
          <span>Healthcare AI Assistant</span>
        </button>
      )}

      {open && (
        <div className="w-[360px] sm:w-[400px] h-[540px] max-h-[82vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between bg-gradient-to-r from-brand-700 to-teal-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <Bot className="h-5 w-5" />
              <div>
                <h3 className="text-sm font-semibold">Smart Healthcare Assistant</h3>
                <p className="text-[11px] text-teal-100">Database-grounded hospital & doctor guide</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-lg p-1 hover:bg-white/15">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="bg-amber-50 border-b border-amber-200 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-900">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>
              Provides platform, hospital & doctor info only. Does not diagnose or prescribe. Call emergency services for urgent care.
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-brand-600 text-white rounded-br-sm'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {m.text}
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1">
                      {m.sources.slice(0, 4).map((s, si) => (
                        <span
                          key={si}
                          className="inline-block rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-medium text-teal-800 border border-teal-200"
                        >
                          {s.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-white border border-slate-200 px-4 py-2.5 text-xs text-slate-500">
                  Searching verified records...
                </div>
              </div>
            )}
          </div>

          <div className="px-3 py-2 bg-white border-t border-slate-100 flex gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => send(q)}
                className="shrink-0 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-100"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about hospitals, doctors, beds..."
              className="input-field py-2"
            />
            <button type="submit" disabled={loading || !input.trim()} className="btn-teal px-3 py-2">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
