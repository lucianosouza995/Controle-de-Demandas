import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarSearch, CheckCircle2 } from 'lucide-react';
import type { ConflitoAgenda, Demanda, Espaco } from '../../shared/types';
import { ETAPA_LABELS } from '../../shared/types';
import { api } from '../api';
import { formatDateBr, todayIso } from '../utils/formatters';

interface AgendaViewProps {
  demandas: Demanda[];
  espacos: Espaco[];
  onSelectDemanda: (id: number) => void;
}

export function AgendaView({ demandas, espacos, onSelectDemanda }: AgendaViewProps) {
  const [checkEspacoId, setCheckEspacoId] = useState(espacos[0] ? String(espacos[0].id) : '');
  const [checkData, setCheckData] = useState(todayIso());
  const [checkInicio, setCheckInicio] = useState('09:00');
  const [checkFim, setCheckFim] = useState('12:00');
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [checkResult, setCheckResult] = useState<{
    disponivel: boolean;
    conflitos: ConflitoAgenda[];
    queriedLabel: string;
  } | null>(null);

  const [filterEspaco, setFilterEspaco] = useState('todos');

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckError('');
    if (!checkEspacoId || !checkData || !checkInicio || !checkFim) {
      setCheckError('Selecione o espaço, a data e os horários de início e término.');
      return;
    }
    if (checkInicio >= checkFim) {
      setCheckError('O horário de término deve ser posterior ao horário de início.');
      return;
    }
    setChecking(true);
    try {
      const sp = espacos.find((x) => String(x.id) === checkEspacoId);
      const res = await api.checkConflicts({
        espaco_id: Number(checkEspacoId),
        espaco_solicitado: sp?.nome,
        data_evento: checkData,
        horario_inicio: checkInicio,
        horario_fim: checkFim,
      });
      setCheckResult({
        ...res,
        queriedLabel: `${sp?.nome || 'Espaço'} em ${formatDateBr(checkData)} (${checkInicio} às ${checkFim})`,
      });
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Erro ao consultar disponibilidade.');
    } finally {
      setChecking(false);
    }
  };

  // Group active scheduled demands chronologically by date
  const groupedSchedule = useMemo(() => {
    const active = demandas.filter((d) => {
      if (d.etapa === 'indeferido') return false;
      if (!d.data_evento) return false;
      if (filterEspaco !== 'todos' && d.espaco_solicitado !== filterEspaco) return false;
      return true;
    });
    active.sort((a, b) => {
      const dateCmp = a.data_evento.localeCompare(b.data_evento);
      if (dateCmp !== 0) return dateCmp;
      return (a.horario_inicio || '').localeCompare(b.horario_inicio || '');
    });

    const groups = new Map<string, Demanda[]>();
    for (const d of active) {
      const list = groups.get(d.data_evento) || [];
      list.push(d);
      groups.set(d.data_evento, list);
    }
    return Array.from(groups.entries());
  }, [demandas, filterEspaco]);

  return (
    <div className="space-y-8">
      {/* Live Conflict Checker Panel */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-start gap-3">
          <CalendarSearch className="w-5 h-5 text-blue-700 mt-0.5 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Verificador Instantâneo de Conflito de Agenda
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Consulte se já existe outra solicitação aprovada ou em análise para o mesmo espaço,
              data e faixa horária.
            </p>
          </div>
        </div>

        <form onSubmit={handleCheck} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="chk-espaco" className="block text-xs font-medium text-slate-700 mb-1">
              Espaço Físico
            </label>
            <select
              id="chk-espaco"
              value={checkEspacoId}
              onChange={(e) => setCheckEspacoId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-700"
            >
              {espacos
                .filter((e) => e.ativo === 1)
                .map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.nome} (cap. {sp.capacidade})
                  </option>
                ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="chk-data" className="block text-xs font-medium text-slate-700 mb-1">
              Data
            </label>
            <input
              id="chk-data"
              type="date"
              value={checkData}
              onChange={(e) => setCheckData(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="chk-ini" className="block text-xs font-medium text-slate-700 mb-1">
              Horário Início
            </label>
            <input
              id="chk-ini"
              type="time"
              value={checkInicio}
              onChange={(e) => setCheckInicio(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="chk-fim" className="block text-xs font-medium text-slate-700 mb-1">
              Horário Término
            </label>
            <input
              id="chk-fim"
              type="time"
              value={checkFim}
              onChange={(e) => setCheckFim(e.target.value)}
              className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
            <button
              type="submit"
              disabled={checking}
              className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
            >
              {checking ? 'Verificando...' : 'Verificar'}
            </button>
          </div>
        </form>

        {checkError && (
          <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
            {checkError}
          </div>
        )}

        {checkResult && (
          <div
            role="status"
            className={`p-4 rounded-md border text-sm ${
              checkResult.disponivel
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-red-50 border-red-200 text-red-950'
            }`}
          >
            {checkResult.disponivel ? (
              <div className="flex items-center gap-2 font-medium text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Horário disponível — {checkResult.queriedLabel}</span>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-semibold text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Conflito encontrado ({checkResult.conflitos.length}) — {checkResult.queriedLabel}
                  </span>
                </div>
                <div className="space-y-1.5 text-xs">
                  {checkResult.conflitos.map((c) => (
                    <div
                      key={c.demanda_id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white/80 px-3 py-2 rounded border border-red-200"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900">
                          {c.protocolo}
                        </span>{' '}
                        · {c.titulo_evento} ({c.instituicao}) ·{' '}
                        <span className="font-mono tabular-nums">
                          {c.horario_inicio}–{c.horario_fim}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectDemanda(c.demanda_id)}
                        className="text-blue-700 font-medium hover:underline"
                      >
                        Abrir demanda
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Chronological Space Schedule */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Agenda Consolidada de Cessões (Aprovadas e Em Análise)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Visão cronológica por data para prevenção de sobreposições antes do Siplan
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="agenda-filter-espaco" className="text-xs font-medium text-slate-600">
              Filtrar por espaço:
            </label>
            <select
              id="agenda-filter-espaco"
              value={filterEspaco}
              onChange={(e) => setFilterEspaco(e.target.value)}
              className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-blue-700"
            >
              <option value="todos">Todos os espaços</option>
              {espacos.map((sp) => (
                <option key={sp.id} value={sp.nome}>
                  {sp.nome}
                </option>
              ))}
            </select>
          </div>
        </div>

        {groupedSchedule.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Nenhum evento agendado para o filtro selecionado.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {groupedSchedule.map(([dateIso, items]) => (
              <div key={dateIso} className="p-5 space-y-3">
                <h3 className="text-xs font-semibold font-mono text-slate-700">
                  {formatDateBr(dateIso)} · {items.length} agendamento(s)
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                  {items.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onSelectDemanda(d.id)}
                      className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-800 w-24 shrink-0">
                          {d.horario_inicio || '--:--'}–{d.horario_fim || '--:--'}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {d.titulo_evento}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            <span className="font-mono text-slate-700">{d.protocolo}</span> ·{' '}
                            {d.espaco_solicitado} · {d.instituicao}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 text-xs shrink-0">
                        {(d.conflitos_count ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Conflito
                          </span>
                        )}
                        <span className="font-medium text-slate-600">
                          {ETAPA_LABELS[d.etapa]}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
