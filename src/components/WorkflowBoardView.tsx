import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Columns3,
  List,
  Search,
  UserCheck,
} from 'lucide-react';
import type { ConfiguracoesSistema, Demanda, Espaco } from '../../shared/types';
import { ETAPA_LABELS, ETAPAS_ORDEM } from '../../shared/types';
import { formatDateBr, getDeadlineInfo } from '../utils/formatters';

interface WorkflowBoardViewProps {
  demandas: Demanda[];
  espacos: Espaco[];
  config: ConfiguracoesSistema | null;
  activeGestor: string;
  initialEtapaFilter?: string;
  onSelectDemanda: (id: number) => void;
  onAssumirDemanda: (id: number) => Promise<void>;
  onOpenNewOficio: () => void;
}

export function WorkflowBoardView({
  demandas,
  espacos,
  config,
  activeGestor,
  initialEtapaFilter = 'todas',
  onSelectDemanda,
  onAssumirDemanda,
  onOpenNewOficio,
}: WorkflowBoardViewProps) {
  const [viewMode, setViewMode] = useState<'kanban' | 'lista'>('kanban');
  const [search, setSearch] = useState('');
  const [etapaFilter, setEtapaFilter] = useState<string>(initialEtapaFilter);
  const [gestorFilter, setGestorFilter] = useState<string>('todos');
  const [espacoFilter, setEspacoFilter] = useState<string>('todos');
  const [showIndeferidos, setShowIndeferidos] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return demandas.filter((d) => {
      if (!showIndeferidos && etapaFilter === 'todas' && d.etapa === 'indeferido') {
        return false;
      }
      if (etapaFilter !== 'todas' && d.etapa !== etapaFilter) return false;
      if (gestorFilter === '__sem_gestor__' && d.gestor_responsavel) return false;
      if (
        gestorFilter !== 'todos' &&
        gestorFilter !== '__sem_gestor__' &&
        d.gestor_responsavel !== gestorFilter
      ) {
        return false;
      }
      if (espacoFilter !== 'todos' && d.espaco_solicitado !== espacoFilter) return false;
      if (q) {
        const hay = [
          d.protocolo,
          d.numero_oficio,
          d.instituicao,
          d.proponente_nome,
          d.titulo_evento,
          d.espaco_solicitado,
          d.gestor_responsavel,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [demandas, search, etapaFilter, gestorFilter, espacoFilter, showIndeferidos]);

  const gestoresList = useMemo(() => {
    const set = new Set<string>(config?.gestores || []);
    for (const d of demandas) {
      if (d.gestor_responsavel) set.add(d.gestor_responsavel);
    }
    return Array.from(set);
  }, [config, demandas]);

  const espacosList = useMemo(() => {
    const set = new Set<string>(espacos.map((e) => e.nome));
    for (const d of demandas) {
      if (d.espaco_solicitado) set.add(d.espaco_solicitado);
    }
    return Array.from(set);
  }, [espacos, demandas]);

  const clearFilters = () => {
    setSearch('');
    setEtapaFilter('todas');
    setGestorFilter('todos');
    setEspacoFilter('todos');
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    etapaFilter !== 'todas' ||
    gestorFilter !== 'todos' ||
    espacoFilter !== 'todos';

  const columns = showIndeferidos
    ? [
        ...ETAPAS_ORDEM,
        {
          id: 'indeferido' as const,
          label: 'Indeferidos',
          shortLabel: 'Indeferidos',
          description: 'Solicitações indeferidas na análise gerencial',
        },
      ]
    : ETAPAS_ORDEM;

  return (
    <div className="space-y-5">
      {/* Filter & View Switch Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por protocolo, ofício, instituição ou evento..."
              aria-label="Buscar demandas"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          {/* Segmented View Switch */}
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showIndeferidos}
                onChange={(e) => setShowIndeferidos(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
              />
              Mostrar indeferidos
            </label>

            <div
              role="group"
              aria-label="Modo de visualização"
              className="inline-flex items-center p-1 bg-slate-100 rounded-md border border-slate-200"
            >
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  viewMode === 'kanban'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                Quadro Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode('lista')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  viewMode === 'lista'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Tabela
              </button>
            </div>
          </div>
        </div>

        {/* Filter Selects */}
        <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <label htmlFor="filter-etapa" className="text-xs font-medium text-slate-600">
              Etapa:
            </label>
            <select
              id="filter-etapa"
              value={etapaFilter}
              onChange={(e) => setEtapaFilter(e.target.value)}
              className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-blue-700"
            >
              <option value="todas">Todas as etapas</option>
              {ETAPAS_ORDEM.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
              <option value="indeferido">Indeferido</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-gestor" className="text-xs font-medium text-slate-600">
              Gestor:
            </label>
            <select
              id="filter-gestor"
              value={gestorFilter}
              onChange={(e) => setGestorFilter(e.target.value)}
              className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-blue-700"
            >
              <option value="todos">Todos os gestores</option>
              <option value="__sem_gestor__">Sem ponto focal</option>
              {gestoresList.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-espaco" className="text-xs font-medium text-slate-600">
              Espaço:
            </label>
            <select
              id="filter-espaco"
              value={espacoFilter}
              onChange={(e) => setEspacoFilter(e.target.value)}
              className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-blue-700"
            >
              <option value="todos">Todos os espaços</option>
              {espacosList.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-blue-700 hover:underline ml-auto"
            >
              Limpar filtros
            </button>
          )}

          <span className="text-xs font-mono tabular-nums text-slate-500 ml-auto">
            {filtered.length} demanda(s)
          </span>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            Nenhuma demanda corresponde aos filtros selecionados.
          </p>
          <div className="flex items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Limpar filtros
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewOficio}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Cadastrar Novo Ofício
            </button>
          </div>
        </div>
      ) : viewMode === 'kanban' ? (
        /* Kanban Columns */
        <div className="overflow-x-auto pb-4">
          <div className="grid grid-flow-col auto-cols-[268px] gap-3.5 items-start">
            {columns.map((col) => {
              const colItems = filtered.filter((d) => d.etapa === col.id);
              return (
                <section
                  key={col.id}
                  aria-label={col.label}
                  className="bg-slate-100/80 border border-slate-200 rounded-lg flex flex-col max-h-[calc(100vh-260px)]"
                >
                  <div className="px-3.5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-800 truncate">{col.label}</h3>
                    <span className="text-xs font-mono tabular-nums font-medium text-slate-600">
                      {colItems.length}
                    </span>
                  </div>

                  <div className="p-2.5 space-y-2.5 overflow-y-auto">
                    {colItems.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-6">
                        Sem demandas nesta etapa
                      </p>
                    ) : (
                      colItems.map((d) => {
                        const deadline =
                          d.etapa === 'aguardando_formulario'
                            ? getDeadlineInfo(d.prazo_resposta_forms)
                            : null;
                        const pareceresTotal = d.pareceres?.length || 0;
                        const pareceresConcluidos =
                          d.pareceres?.filter((p) => p.status !== 'pendente').length || 0;

                        return (
                          <article
                            key={d.id}
                            className="bg-white border border-slate-200 rounded-md p-3.5 hover:border-blue-400 transition-colors space-y-2.5"
                          >
                            {/* Quiet Kicker */}
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span className="font-mono font-medium text-slate-700">
                                {d.protocolo}
                              </span>
                              <span className="truncate">{d.numero_oficio}</span>
                            </div>

                            {/* Primary Title (Clickable Button) */}
                            <button
                              type="button"
                              onClick={() => onSelectDemanda(d.id)}
                              className="block text-left w-full group focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
                            >
                              <h4 className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 leading-snug">
                                {d.titulo_evento}
                              </h4>
                              <p className="text-xs text-slate-600 mt-0.5 truncate">
                                {d.instituicao}
                              </p>
                            </button>

                            {/* Space / Schedule Unboxed Metadata */}
                            {(d.espaco_solicitado || d.data_evento) && (
                              <div className="text-xs text-slate-600 pt-1.5 border-t border-slate-100 space-y-0.5">
                                <div className="font-medium text-slate-800 truncate">
                                  {d.espaco_solicitado || 'Espaço a definir'}
                                </div>
                                {d.data_evento && (
                                  <div className="font-mono tabular-nums text-[11px] text-slate-500">
                                    {formatDateBr(d.data_evento)}
                                    {d.horario_inicio
                                      ? ` · ${d.horario_inicio}–${d.horario_fim}`
                                      : ''}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Contextual Signals (Explicit Text + Icon, Zero Pills) */}
                            {(d.conflitos_count ?? 0) > 0 && (
                              <div className="flex items-center gap-1.5 text-xs font-medium text-red-700">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                <span>Conflito de agenda detectado</span>
                              </div>
                            )}

                            {deadline && deadline.status !== 'none' && (
                              <div
                                className={`text-xs font-medium ${
                                  deadline.status === 'overdue'
                                    ? 'text-red-700'
                                    : deadline.status === 'warning'
                                      ? 'text-amber-700'
                                      : 'text-slate-600'
                                }`}
                              >
                                Prazo Forms: {deadline.label}
                              </div>
                            )}

                            {d.etapa === 'triagem_setorial' && pareceresTotal > 0 && (
                              <div className="text-xs text-slate-600 font-mono tabular-nums">
                                Pareceres: {pareceresConcluidos}/{pareceresTotal} registrados
                              </div>
                            )}

                            {d.etapa === 'pronto_siplan' && (
                              <div
                                className={`flex items-center gap-1.5 text-xs font-medium ${
                                  d.lancado_siplan ? 'text-emerald-700' : 'text-blue-700'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {d.lancado_siplan
                                    ? `Lançado no Siplan (${formatDateBr(d.data_lancamento_siplan)})`
                                    : 'Aguardando lançamento no Siplan'}
                                </span>
                              </div>
                            )}

                            {/* Footer: Ponto Focal / Assumir */}
                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                              {d.gestor_responsavel ? (
                                <span
                                  className="text-slate-600 truncate"
                                  title={d.gestor_responsavel}
                                >
                                  {d.gestor_responsavel.split('(')[0].trim()}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onAssumirDemanda(d.id)}
                                  className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-800 font-medium whitespace-nowrap"
                                  title={`Assumir como ${activeGestor}`}
                                >
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Assumir Demanda
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => onSelectDemanda(d.id)}
                                className="text-slate-500 hover:text-slate-900 font-medium whitespace-nowrap shrink-0"
                              >
                                Abrir
                              </button>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        /* Dense Table View */
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Protocolo / Ofício</th>
                  <th className="py-3 px-4">Evento e Instituição</th>
                  <th className="py-3 px-4">Espaço / Agenda</th>
                  <th className="py-3 px-4 text-right">Público</th>
                  <th className="py-3 px-4">Etapa</th>
                  <th className="py-3 px-4">Ponto Focal</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs">
                      <div className="font-semibold text-slate-900">{d.protocolo}</div>
                      <div className="text-slate-500">{d.numero_oficio}</div>
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <div className="font-medium text-slate-900 truncate">{d.titulo_evento}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {d.instituicao} · {d.proponente_nome}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <div className="font-medium text-slate-800">
                        {d.espaco_solicitado || 'A definir'}
                      </div>
                      <div className="font-mono tabular-nums text-slate-500">
                        {formatDateBr(d.data_evento)}
                        {d.horario_inicio ? ` · ${d.horario_inicio}–${d.horario_fim}` : ''}
                      </div>
                      {(d.conflitos_count ?? 0) > 0 && (
                        <div className="text-red-700 font-medium mt-0.5">Conflito de agenda</div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right font-mono tabular-nums text-xs text-slate-700">
                      {d.publico_estimado ?? '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-medium text-slate-700">
                      {ETAPA_LABELS[d.etapa]}
                      {d.lancado_siplan === 1 && (
                        <div className="text-emerald-700">Lançado Siplan</div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                      {d.gestor_responsavel || (
                        <button
                          type="button"
                          onClick={() => onAssumirDemanda(d.id)}
                          className="text-blue-700 hover:underline font-medium"
                        >
                          Assumir Demanda
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => onSelectDemanda(d.id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                      >
                        Detalhar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
