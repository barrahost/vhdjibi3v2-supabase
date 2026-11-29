import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Lightbulb, RefreshCw } from 'lucide-react';
import { AmosAvatar } from '../assistant/AmosAvatar';
import { useAuth } from '../../contexts/AuthContext';
import { ASSISTANT_NAME } from '../../lib/assistant';
import { WeeklySummaryService, WEEKLY_SUMMARY_MAX_AGE_DAYS, type WeeklySummary } from '../../services/weeklySummary.service';

const dayMonth = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

/**
 * « Résumé de la semaine » des pasteurs : les chiffres de la semaine mis en mots par l'assistant IA.
 * Le résumé est partagé par tous les pasteurs ; il se prépare tout seul s'il date de plus d'une semaine.
 */
export function WeeklySummaryCard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<WeeklySummary | null>(null);
  const [state, setState] = useState<'loading' | 'generating' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const autoTried = useRef(false);

  const actor = { id: ((user as any)?.id as string) ?? null, name: ((user as any)?.fullName as string) || 'Pasteur' };

  const generate = useCallback(async () => {
    setState('generating');
    setError(null);
    try {
      setSummary(await WeeklySummaryService.generate(actor));
      setState('ready');
    } catch (e: any) {
      setError(e?.message || "Le résumé n'a pas pu être préparé.");
      setState('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor.id]);

  useEffect(() => {
    let cancelled = false;
    WeeklySummaryService.latest()
      .then((latest) => {
        if (cancelled) return;
        setSummary(latest);
        const ageDays = latest ? (Date.now() - new Date(latest.createdAt).getTime()) / 86_400_000 : Infinity;
        if (ageDays >= WEEKLY_SUMMARY_MAX_AGE_DAYS && !autoTried.current) {
          autoTried.current = true;
          void generate();
        } else {
          setState('ready');
        }
      })
      .catch((e) => {
        console.error('Résumé de la semaine :', e);
        if (!cancelled) {
          setError('Le résumé de la semaine n’est pas encore activé (script SQL à exécuter).');
          setState('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [generate]);

  const content = summary?.content;

  return (
    <section className="bg-white rounded-[20px] border border-[#E7E1D6] p-[18px] space-y-3" data-testid="weekly-summary" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold text-[#1C2321] flex items-center gap-2">
            <AmosAvatar size={22} /> Résumé de la semaine
          </h2>
          {summary && (
            <p className="text-xs text-[#5B6461] mt-0.5">
              Du {dayMonth(summary.periodStart)} au {dayMonth(summary.periodEnd)}
            </p>
          )}
        </div>
        {summary && state !== 'generating' && (
          <button
            type="button"
            onClick={() => void generate()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-sm font-semibold text-[#0E4D3F] hover:bg-[#E3EEE9] flex-shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Actualiser
          </button>
        )}
      </div>

      {state === 'loading' && <p className="text-sm text-[#5B6461]">Chargement…</p>}

      {state === 'generating' && (
        <p className="text-sm text-[#5B6461]">
          {ASSISTANT_NAME} rassemble les chiffres de la semaine et prépare le résumé<span className="animate-pulse">…</span>
        </p>
      )}

      {state === 'error' && (
        <div className="rounded-xl border border-[#F4C7C3] bg-[#FDE8E6] p-3 text-sm text-[#B42318] space-y-2" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => void generate()} className="font-semibold underline">Réessayer</button>
        </div>
      )}

      {state !== 'generating' && content && (
        <div className="space-y-3">
          {content.headline && <p className="font-display text-lg leading-snug text-[#1C2321]">{content.headline}</p>}

          {content.highlights.length > 0 && (
            <ul className="space-y-1.5">
              {content.highlights.map((h, i) => (
                <li key={i} className="flex gap-2 text-sm text-[#1C2321]">
                  <CheckCircle2 className="w-4 h-4 text-[#1E6B3F] flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          )}

          {content.attention.length > 0 && (
            <div className="rounded-xl bg-[#FBF1DC] p-3 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#8A5A0B]">À regarder</p>
              <ul className="space-y-1.5">
                {content.attention.map((a, i) => (
                  <li key={i} className="flex gap-2 text-sm text-[#1C2321]">
                    <AlertCircle className="w-4 h-4 text-[#8A5A0B] flex-shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {content.suggestion && (
            <p className="flex gap-2 text-sm text-[#1C2321]">
              <Lightbulb className="w-4 h-4 text-[#C8922A] flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span><strong>Pour la semaine qui vient :</strong> {content.suggestion}</span>
            </p>
          )}

          <p className="text-xs text-[#5B6461] border-t border-[#EFEAE0] pt-2">
            Rédigé par {ASSISTANT_NAME} (IA) à partir des chiffres de l’appli, le{' '}
            {summary ? new Date(summary.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : ''}. Vérifiez un chiffre avant de le citer.
          </p>
        </div>
      )}
    </section>
  );
}
