import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, FileText } from 'lucide-react';
import { useCulteModule } from '../../hooks/useCulteModule';
import { CulteReportTodoService, type ReportTodo } from '../../services/culteReportTodo.service';
import { CULTE_REPORT_TYPE_LABELS } from '../../types/culteReport.types';

/** « Rapports à faire » : les cultes terminés (avec brief) dont le rapport du département n'est pas encore envoyé. */
export default function ReportTodoCard({ departmentIds, onLoaded }: { departmentIds: string[]; onLoaded?: (todos: ReportTodo[]) => void }) {
  const navigate = useNavigate();
  const { enabled } = useCulteModule();
  const [todos, setTodos] = useState<ReportTodo[]>([]);
  const key = departmentIds.join(',');

  useEffect(() => {
    if (!enabled || departmentIds.length === 0) return;
    let cancelled = false;
    CulteReportTodoService.list(departmentIds)
      .then((list) => {
        if (cancelled) return;
        setTodos(list);
        onLoaded?.(list);
      })
      .catch((error) => console.error('Rapports à faire :', error));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);

  if (todos.length === 0) return null;
  return (
    <div className="rounded-[20px] border border-[#E9D3A6] bg-[#FBF1DC] p-4 space-y-2" data-testid="report-todo">
      <p className="font-semibold text-sm text-[#8A5A0B]">Rapport{todos.length > 1 ? 's' : ''} à faire</p>
      <ul className="space-y-2">
        {todos.map((t) => (
          <li key={`${t.eventId}-${t.reportType}`}>
            <button
              type="button"
              onClick={() => navigate(`/rapports/${t.reportType}?nouveau=1&culte=${t.eventId}`)}
              className="w-full flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-left hover:bg-[#F7F5F0]"
            >
              <FileText className="h-5 w-5 text-[#0E4D3F] flex-shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-[#1C2321]">{CULTE_REPORT_TYPE_LABELS[t.reportType]}</span>
                <span className="block text-xs text-[#5B6461]">{t.label}</span>
              </span>
              <ChevronRight className="h-5 w-5 text-[#0E4D3F] flex-shrink-0" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
