import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Users,
} from 'lucide-react';
import type { Demanda } from '../../shared/types';
import { ETAPA_LABELS } from '../../shared/types';
import type { DashboardResponse } from '../api';
import { formatDateBr } from '../utils/formatters';

interface DashboardViewProps {
  dashboard: DashboardResponse | null;
  demandas: Demanda[];
  loading: boolean;
  onSelectDemanda: (id: number) => void;
  onNavigateFluxo: (etapaFilter?: string) => void;
  onOpenNewOficio: () => void;
}

export function DashboardView({
  dashboard,
  demandas,
  loading,
  onSelectDemanda,
  onNavigateFluxo,
  onOpenNewOficio,
}: DashboardViewProps) {
  if (loading && !dashboard) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const kpis = dashboard?.kpis ?? {
    oficiosPendentes: 0,
    aguardandoForms: 0,
    emValidacaoSetorial: 0,
    prontosParaSiplan: 0,
    lancadosSiplan: 0,
    totalAtivas: 0,
  };

  const alertasPrazos = dashboard?.alertasPrazos ?? [];
  const conflitos = dashboard?.conflitosDetectados ?? [];
  const recentDemandas = demandas.slice(0, 8);

  const kpiCards = [
    {
      label: 'Ofícios Pendentes',
      sublabel: 'Recebimento e Análise da Gerência',
      value: kpis.oficiosPendentes,
      icon: FileText,
      accent: 'text-slate-900',
      filter: 'recebimento_oficio',
    },
    {
      label: 'Aguardando Forms',
      sublabel: 'Link enviado ao proponente',
      value: kpis.aguardandoForms,
      icon: Clock,
      accent: 'text-amber-700',
      filter: 'aguardando_formulario',
    },
    {
      label: 'Em Validação Setorial',
      sublabel: 'Triagem técnica e definição',
      value: kpis.emValidacaoSetorial,
      icon: Users,
      accent: 'text-blue-700',
      filter: 'triagem_setorial',
    },
    {
      label: 'Prontos para Siplan',
      sublabel: `${kpis.lancadosSiplan} já lançado(s) no Siplan`,
      value: kpis.prontosParaSiplan,
      icon: CheckCircle2,
      accent: 'text-emerald-700',
      filter: 'pronto_siplan',
    },
  ];

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <section aria-label="Indicadores principais">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => onNavigateFluxo(card.filter)}
                className="group text-left bg-white border border-slate-200 rounded-lg p-5 hover:border-slate-300 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-600">{card.label}</span>
                  <Icon className="w-4 h-4 text-slate-400 group-hover:text-blue-700 transition-colors shrink-0" />
                </div>
                <p
                  className={`mt-3 text-3xl font-semibold font-mono tabular-nums tracking-tight ${card.accent}`}
                >
                  {card.value}
                </p>
                <p className="mt-1.5 text-xs text-slate-500">{card.sublabel}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Alerts Grid: Deadlines + Agenda Conflicts */}
      <section
        aria-label="Alertas de prazo e conflitos de agenda"
        className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch"
      >
        {/* Deadlines Panel */}
        <div className="bg-white border border-slate-200 rounded-lg flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CalendarClock className="w-4 h-4 text-amber-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                Prazos de Formulário Vencendo
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {alertasPrazos.length} alerta(s)
            </span>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {alertasPrazos.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                Nenhum formulário com prazo vencido ou próximo do vencimento.
              </div>
            ) : (
              alertasPrazos.map((item) => {
                const isOverdue = item.deadline.status === 'overdue';
                return (
                  <button
                    key={item.demanda_id}
                    type="button"
                    onClick={() => onSelectDemanda(item.demanda_id)}
                    className="w-full text-left px-5 py-3.5 hover:bg-slate-50 transition-colors flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-medium text-slate-700">
                          {item.protocolo}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{item.instituicao}</span>
                      </div>
                      <p className="mt-0.5 text-sm font-medium text-slate-900 truncate">
                        {item.titulo_evento}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Prazo: {formatDateBr(item.prazo_resposta_forms)}
                        {item.gestor_responsavel ? ` · ${item.gestor_responsavel}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap shrink-0 mt-0.5 ${
                        isOverdue ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {item.deadline.label}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Agenda Conflicts Panel */}
        <div className="bg-white border border-slate-200 rounded-lg flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                Conflitos de Agenda Detectados
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {conflitos.length} sobreposição(ões)
            </span>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {conflitos.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                Nenhuma sobreposição de local, data e horário encontrada nas demandas ativas.
              </div>
            ) : (
              conflitos.map((pair, idx) => (
                <div key={idx} className="px-5 py-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-red-700">
                      Conflito em {pair.demandaA.espaco_solicitado}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {formatDateBr(pair.demandaA.data_evento)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectDemanda(pair.demandaA.id)}
                      className="text-left p-2.5 rounded border border-slate-200 hover:border-blue-400 transition-colors"
                    >
                      <span className="font-mono font-medium text-slate-700">
                        {pair.demandaA.protocolo}
                      </span>{' '}
                      <span className="font-mono tabular-nums text-slate-500">
                        ({pair.demandaA.horario_inicio}–{pair.demandaA.horario_fim})
                      </span>
                      <p className="mt-0.5 text-slate-900 font-medium truncate">
                        {pair.demandaA.titulo_evento}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectDemanda(pair.demandaB.id)}
                      className="text-left p-2.5 rounded border border-slate-200 hover:border-blue-400 transition-colors"
                    >
                      <span className="font-mono font-medium text-slate-700">
                        {pair.demandaB.protocolo}
                      </span>{' '}
                      <span className="font-mono tabular-nums text-slate-500">
                        ({pair.demandaB.horario_inicio}–{pair.demandaB.horario_fim})
                      </span>
                      <p className="mt-0.5 text-slate-900 font-medium truncate">
                        {pair.demandaB.titulo_evento}
                      </p>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Recent Demands Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Demandas Recentes</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhamento consolidado antes do lançamento definitivo no Siplan
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateFluxo()}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            Ver quadro completo
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {recentDemandas.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-600">
              Nenhuma solicitação de cessão de espaço cadastrada até o momento.
            </p>
            <button
              type="button"
              onClick={onOpenNewOficio}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
            >
              Cadastrar Primeiro Ofício
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Protocolo</th>
                  <th className="py-2.5 px-4">Evento / Instituição</th>
                  <th className="py-2.5 px-4">Espaço e Data</th>
                  <th className="py-2.5 px-4">Etapa Atual</th>
                  <th className="py-2.5 px-4">Ponto Focal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentDemandas.map((d) => (
                  <tr
                    key={d.id}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectDemanda(d.id)}
                        className="text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-700"
                      >
                        {d.protocolo}
                      </button>
                      <div className="text-slate-400 font-normal mt-0.5">{d.numero_oficio}</div>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <button
                        type="button"
                        onClick={() => onSelectDemanda(d.id)}
                        className="text-left font-medium text-slate-900 hover:text-blue-700 truncate block w-full"
                      >
                        {d.titulo_evento}
                      </button>
                      <div className="text-xs text-slate-500 truncate">{d.instituicao}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700">
                      <div className="font-medium">{d.espaco_solicitado || 'A definir'}</div>
                      <div className="font-mono tabular-nums text-slate-500 mt-0.5">
                        {formatDateBr(d.data_evento)}
                        {d.horario_inicio ? ` · ${d.horario_inicio}–${d.horario_fim}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <span
                        className={`font-medium ${
                          d.etapa === 'pronto_siplan'
                            ? 'text-emerald-700'
                            : d.etapa === 'indeferido'
                              ? 'text-red-700'
                              : d.etapa === 'aguardando_formulario'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                        }`}
                      >
                        {ETAPA_LABELS[d.etapa]}
                      </span>
                      {d.lancado_siplan === 1 && (
                        <div className="text-emerald-700 font-medium mt-0.5">Lançado no Siplan</div>
                      )}
                      {(d.conflitos_count ?? 0) > 0 && (
                        <div className="text-red-700 font-medium mt-0.5">
                          Conflito de agenda
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                      {d.gestor_responsavel || (
                        <span className="text-slate-400 italic">Sem ponto focal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
