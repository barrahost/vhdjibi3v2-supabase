import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock } from 'lucide-react';
import { CulteReportTodoService, type EventReportStatus } from '../../services/culteReportTodo.service';
import { CULTE_REPORT_TYPE_LABELS } from '../../types/culteReport.types';

/** Direction du culte : les rapports des départements attendus pour ce culte, reçus ou en attente. */
export default function ReportsReceivedCard({ eventId }: { eventId: string }) {
  const [list, setList] = useState<EventReportStatus[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setList(null);
    CulteReportTodoService.eventStatus(eventId)
      .then((l) => !cancelled && setList(l))
      .catch((error) => console.error('Rapports reçus :', error));
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (!list || list.length === 0) return null;
  const received = list.filter((r) => r.received).length;
  const waiting = list.filter((r) => !r.received);

  return (
    <div className="rounded-2xl border border-[#E7E1D6] bg-white p-4 space-y-3" data-testid="reports-received">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="font-semibold text-sm text-[#1C2321]">
          Rapports des départements : {received} / {list.length} reçu{received > 1 ? 's' : ''}
        </p>
        {waiting.length > 0 && (
          <p className="text-xs text-[#8A5A0B]">En attente : {waiting.map((r) => CULTE_REPORT_TYPE_LABELS[r.reportType]).join(', ')}</p>
        )}
      </div>
      {waiting.length > 0 && (
        <p className="text-xs text-[#5B6461]">Clôturer le débrief ferme ce culte : les rapports en attente ne pourront plus y être rattachés.</p>
      )}
      <ul className="flex flex-wrap gap-2">
        {list.map((r) => (
          <li key={r.reportType}>
            <Link
              to={`/rapports/${r.reportType}`}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                r.received ? 'bg-[#E3F3E9] text-[#1E6B3F]' : 'bg-[#FBF1DC] text-[#8A5A0B]'
              }`}
            >
              {r.received ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
              {CULTE_REPORT_TYPE_LABELS[r.reportType]}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
