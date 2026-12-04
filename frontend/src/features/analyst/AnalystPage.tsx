import { useState, type FormEvent } from 'react';
import {
  Bot,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  MapPin,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import { PageTransition } from '@/components/animations';
import { ErrorBanner, LoadingSkeleton } from '@/components/common/Feedback';
import { StatusPill } from '@/components/common/StatusBadge';
import { useAppContext } from '@/hooks/useAppContext';
import type { AssistantChatEntry } from '@/types/environment';
import { formatLocationLabel, formatTimestamp } from '@/utils/formatters';

const SUGGESTED_QUESTIONS = [
  'What is the weather right now?',
  'Will it rain this evening?',
  'Is the air quality good today?',
  'What does AQI mean?',
  'Is there traffic near my selected location?',
  'What building did I click?',
  'Compare Bengaluru and Mumbai.',
  'What should I do before going outside?',
];

export function AnalystPage() {
  const {
    selectedLocation,
    activePoint,
    health,
    assistantMessages,
    assistantLoading,
    assistantError,
    sendAssistantMessage,
    clearAssistantConversation,
    notify,
  } = useAppContext();

  const [question, setQuestion] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedEvidenceIds, setExpandedEvidenceIds] = useState<Record<string, boolean>>({});

  const askQuestion = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || assistantLoading) return;
    setQuestion('');
    await sendAssistantMessage(trimmed);
  };

  const handleCopy = async (entry: AssistantChatEntry) => {
    const r = entry.response;
    const content = r
      ? [
          r.answer,
          r.why_it_matters ? `\nWhy this matters: ${r.why_it_matters}` : '',
          r.recommended_actions.length
            ? `\nActions:\n${r.recommended_actions.map((a) => `- ${a}`).join('\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : entry.content;

    try {
      await navigator.clipboard?.writeText(content);
      setCopiedId(entry.id);
      notify({ type: 'success', title: 'Copied CityShield response' });
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      notify({ type: 'warning', title: 'Clipboard write blocked by browser' });
    }
  };

  const toggleEvidence = (id: string) => {
    setExpandedEvidenceIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askQuestion(question);
  };

  return (
    <PageTransition className="grid gap-6 lg:grid-cols-12">
      {/* Left Sidebar: Active Location / Map Spot Context + Everyday Starters */}
      <aside className="space-y-5 lg:col-span-4">
        <div className="rounded-2xl border border-[#2D5A4E] bg-[#183A34] p-5 text-[#FAF9F5]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#FFFFFF]">
              CityShield Assistant
            </h2>
            <StatusPill tone={health?.ai.configured ? 'citron' : 'mineral'}>
              {health?.ai.configured ? 'OpenAI Responses API' : 'Direct Tool Mode'}
            </StatusPill>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-[#DFE8DF]">
            Ask everyday questions about weather, evening rain, air quality, traffic, city comparisons, or places you clicked on the 3D map.
          </p>

          <div className="mt-4 space-y-2 border-t border-[#2D5A4E] pt-3 text-xs">
            <div className="flex items-center gap-2 text-[#FAF9F5]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#C9EA58]" />
              <span>
                Active city: <strong>{formatLocationLabel(selectedLocation)}</strong>
              </span>
            </div>

            {activePoint ? (
              <div className="rounded-xl border border-[#346558] bg-[#21463D] p-2.5 text-[11px] text-[#DFE8DF]">
                <p className="flex items-center gap-1.5 font-semibold text-[#C9EA58]">
                  <Building2 className="h-3.5 w-3.5" />
                  Selected map spot: {activePoint.label}
                </p>
                <p className="mt-0.5 text-[10.5px]">
                  {activePoint.featureMeta.featureKind} •{' '}
                  {activePoint.latitude.toFixed(4)}°, {activePoint.longitude.toFixed(4)}°
                  {activePoint.featureMeta.buildingHeightM !== null
                    ? ` • ~${activePoint.featureMeta.buildingHeightM} m`
                    : ''}
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-[#8FA299]">
                No building/road clicked yet — click any feature on Your City Home to inspect it here.
              </p>
            )}
          </div>

          {!health?.ai.configured && (
            <p className="mt-3 rounded-xl border border-[#346558] bg-[#21463D] px-3 py-2 text-[11px] text-[#DFE8DF]">
              Server <code className="font-mono text-[#C9EA58]">OPENAI_API_KEY</code> is not set, so replies use live CityShield backend tools directly without faking LLM prose.
            </p>
          )}

          {assistantMessages.length > 0 && (
            <button
              type="button"
              onClick={clearAssistantConversation}
              className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#C9EA58] hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              Start new conversation
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#52645D]">
            Everyday Questions You Can Ask
          </h3>
          <div className="mt-3 space-y-2">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void askQuestion(q)}
                disabled={assistantLoading}
                className="w-full rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-3.5 py-2.5 text-left text-xs text-[#263531] transition hover:border-[#16806A] hover:bg-[#EAEFE9] disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Conversational Thread */}
      <section className="flex min-h-[620px] flex-col justify-between rounded-2xl border border-[#DFE8DF] bg-[#FFFFFF] p-5 lg:col-span-8">
        <div className="space-y-5 overflow-y-auto pb-4">
          {assistantMessages.length === 0 && (
            <div className="cs-surface-sage flex flex-col items-center justify-center px-6 py-12 text-center">
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#183A34] text-[#C9EA58]">
                <Bot className="h-5 w-5" />
              </span>
              <h2 className="font-display text-base font-bold text-[#183A34]">
                Ask CityShield Anything in Plain Language
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#52645D]">
                Ask about current weather, rain this evening, whether you need an umbrella, air quality in {selectedLocation.name}, traffic near a selected road, comparisons with another city, or what AQI and PM2.5 mean.
              </p>
            </div>
          )}

          {assistantMessages.map((entry, idx) => {
            const reply = entry.response;
            const isLatestAssistant =
              entry.role === 'assistant' && idx === assistantMessages.length - 1;
            const evidenceOpen = Boolean(expandedEvidenceIds[entry.id]);

            return (
              <div
                key={entry.id}
                className={`flex gap-3 ${
                  entry.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {entry.role === 'assistant' && (
                  <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#183A34] text-[#C9EA58]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                )}

                <div
                  className={
                    entry.role === 'user'
                      ? 'max-w-lg rounded-2xl rounded-tr-sm border border-[#2D5A4E] bg-[#183A34] px-4 py-3 text-sm text-[#FAF9F5]'
                      : 'w-full space-y-3 rounded-2xl border border-[#DFE8DF] bg-[#FAF9F5] p-4'
                  }
                >
                  {entry.role === 'user' ? (
                    <p>{entry.content}</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {reply && (
                            <StatusPill tone="mineral">
                              {reply.resolved_location}
                            </StatusPill>
                          )}
                          {reply && (
                            <StatusPill tone={reply.ai_configured ? 'jade' : 'coral'}>
                              {reply.ai_mode === 'openai_responses'
                                ? `OpenAI (${reply.ai_model ?? 'Responses API'})`
                                : 'Tool-Grounded Answer'}
                            </StatusPill>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopy(entry)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DFE8DF] bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#52645D] hover:border-[#16806A] hover:text-[#183A34]"
                        >
                          {copiedId === entry.id ? (
                            <>
                              <Check className="h-3 w-3 text-[#16806A]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy response
                            </>
                          )}
                        </button>
                      </div>

                      {/* Direct Citizen Answer */}
                      <p className="text-sm font-medium leading-relaxed text-[#183A34]">
                        {reply?.answer ?? entry.content}
                      </p>

                      {reply?.why_it_matters && (
                        <div className="rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] px-3.5 py-2.5 text-xs leading-relaxed text-[#263531]">
                          <span className="font-semibold text-[#16806A]">
                            What this means:{' '}
                          </span>
                          {reply.why_it_matters}
                        </div>
                      )}

                      {reply && reply.recommended_actions.length > 0 && (
                        <div className="rounded-xl border border-[#2D5A4E]/20 bg-[#EAEFE9]/65 px-3.5 py-2.5 text-xs">
                          <p className="font-semibold text-[#183A34]">
                            What you can do:
                          </p>
                          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#263531]">
                            {reply.recommended_actions.map((act) => (
                              <li key={act}>{act}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {reply?.limitations_notice && (
                        <p className="text-[11px] leading-relaxed text-[#52645D]">
                          {reply.limitations_notice}
                        </p>
                      )}

                      {reply && (reply.evidence.length > 0 || reply.tools_used.length > 0) && (
                        <div className="border-t border-[#DFE8DF] pt-2">
                          <button
                            type="button"
                            onClick={() => toggleEvidence(entry.id)}
                            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#16806A] hover:underline"
                          >
                            <Database className="h-3 w-3" />
                            <span>Where did this information come from?</span>
                            {evidenceOpen ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>

                          {evidenceOpen && (
                            <div className="mt-2.5 space-y-2 rounded-xl border border-[#DFE8DF] bg-[#FFFFFF] p-3 text-[11px]">
                              {reply.evidence.map((item) => (
                                <div key={`${item.label}-${item.value}`} className="border-b border-[#DFE8DF]/70 pb-1.5 last:border-b-0 last:pb-0">
                                  <p className="font-semibold text-[#183A34]">
                                    {item.label}: <span className="font-normal text-[#263531]">{item.value}</span>
                                  </p>
                                  <p className="text-[10px] text-[#52645D]">
                                    Source: {item.source} ({item.data_type})
                                    {item.timestamp ? ` • ${formatTimestamp(item.timestamp)}` : ''}
                                  </p>
                                </div>
                              ))}
                              {reply.tools_used.length > 0 && (
                                <p className="pt-1 text-[10px] text-[#52645D]">
                                  Checks run:{' '}
                                  {reply.tools_used.map((t) => t.tool_name).join(', ')}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {isLatestAssistant && reply && reply.follow_up_suggestions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {reply.follow_up_suggestions.map((follow) => (
                            <button
                              key={follow}
                              type="button"
                              disabled={assistantLoading}
                              onClick={() => void askQuestion(follow)}
                              className="rounded-full border border-[#DFE8DF] bg-[#FFFFFF] px-3 py-1 text-[11px] font-medium text-[#183A34] transition hover:border-[#16806A] hover:bg-[#EAEFE9] disabled:opacity-50"
                            >
                              {follow}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {entry.role === 'user' && (
                  <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#DFE8DF] bg-[#FAF9F5] text-[#183A34]">
                    <User className="h-4 w-4" />
                  </span>
                )}
              </div>
            );
          })}

          {assistantLoading && (
            <div className="rounded-xl border border-[#DEE5DE] bg-[#FCFCF9] p-4">
              <p className="mb-2 text-xs font-medium text-[#167D65]">
                Checking live weather, air quality, and selected location details...
              </p>
              <LoadingSkeleton rows={3} />
            </div>
          )}

          {assistantError && (
            <ErrorBanner title="Assistant request failed" message={assistantError} />
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-4 flex items-center gap-2 border-t border-[#DEE5DE] pt-4"
        >
          <textarea
            rows={1}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void askQuestion(question);
              }
            }}
            placeholder="Ask a question (e.g. 'Will it rain this evening?' or 'What about Mumbai?')"
            aria-label="Ask CityShield Assistant"
            className="cs-input flex-1 resize-none px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={assistantLoading || !question.trim()}
            className="cs-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </section>
    </PageTransition>
  );
}
