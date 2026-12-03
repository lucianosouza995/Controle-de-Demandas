import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  History,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ConfiguracoesSistema,
  ConflitoAgenda,
  Espaco,
  EtapaDemanda,
  ParecerSetorial,
  StatusParecer,
} from '../../shared/types';
import { ETAPA_LABELS, ETAPAS_ORDEM, PARECER_LABELS } from '../../shared/types';
import { api, type DemandaDetailResponse } from '../api';
import {
  copyTextToClipboard,
  formatDateBr,
  formatDateTimeBr,
  getDeadlineInfo,
  todayIso,
} from '../utils/formatters';

interface DemandaDetailModalProps {
  demandaId: number | null;
  espacos: Espaco[];
  config: ConfiguracoesSistema | null;
  activeGestor: string;
  onClose: () => void;
  onUpdated: () => void;
  onOpenImporter: () => void;
  onToast: (message: string) => void;
}

type DetailTab = 'oficio' | 'forms' | 'pareceres' | 'retorno' | 'siplan' | 'historico';

export function DemandaDetailModal({
  demandaId,
  espacos,
  config,
  activeGestor,
  onClose,
  onUpdated,
  onOpenImporter,
  onToast,
}: DemandaDetailModalProps) {
  const [data, setData] = useState<DemandaDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<DetailTab>('oficio');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Gerência decision form
  const [justificativa, setJustificativa] = useState('');
  const [prazoDias, setPrazoDias] = useState(5);

  // Forms / Agenda fields
  const [espacoId, setEspacoId] = useState('');
  const [espacoManual, setEspacoManual] = useState('');
  const [dataEvento, setDataEvento] = useState('');
  const [horarioInicio, setHorarioInicio] = useState('');
  const [horarioFim, setHorarioFim] = useState('');
  const [publicoEstimado, setPublicoEstimado] = useState('');
  const [necessidadesTi, setNecessidadesTi] = useState('');
  const [interesseAlim, setInteresseAlim] = useState(false);
  const [detalhesAlim, setDetalhesAlim] = useState('');
  const [interesseCred, setInteresseCred] = useState(false);
  const [detalhesCred, setDetalhesCred] = useState('');
  const [obsForms, setObsForms] = useState('');
  const [liveConflicts, setLiveConflicts] = useState<ConflitoAgenda[]>([]);

  // Retorno & Definição fields
  const [retornoOficial, setRetornoOficial] = useState('');
  const [dataRetorno, setDataRetorno] = useState('');
  const [prazoExecucao, setPrazoExecucao] = useState('');
  const [responsaveisFinais, setResponsaveisFinais] = useState('');

  // Siplan confirmation fields
  const [lancadoSiplan, setLancadoSiplan] = useState(false);
  const [dataLancSiplan, setDataLancSiplan] = useState('');
  const [respSiplan, setRespSiplan] = useState('');
  const [codSiplan, setCodSiplan] = useState('');

  // Sector opinion editing drafts
  const [sectorDrafts, setSectorDrafts] = useState<
    Record<
      string,
      {
        status: StatusParecer;
        observacoes: string;
        necessidades_tecnicas: string;
        responsavel: string;
      }
    >
  >({});

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const loadDetail = async (id: number, autoSelectTab = false) => {
    setLoading(true);
    setError('');
    try {
      const detail = await api.getDemanda(id);
      setData(detail);
      setJustificativa(detail.justificativa_gerencia || '');
      setPrazoDias(config?.prazo_padrao_forms_dias || 5);

      setEspacoId(detail.espaco_id ? String(detail.espaco_id) : '');
      setEspacoManual(detail.espaco_solicitado || '');
      setDataEvento(detail.data_evento || '');
      setHorarioInicio(detail.horario_inicio || '');
      setHorarioFim(detail.horario_fim || '');
      setPublicoEstimado(detail.publico_estimado !== null ? String(detail.publico_estimado) : '');
      setNecessidadesTi(detail.necessidades_ti_som || '');
      setInteresseAlim(detail.interesse_alimentacao === 1);
      setDetalhesAlim(detail.detalhes_alimentacao || '');
      setInteresseCred(detail.interesse_credenciamento === 1);
      setDetalhesCred(detail.detalhes_credenciamento || '');
      setObsForms(detail.observacoes_forms || '');
      setLiveConflicts(detail.conflitos || []);

      setRetornoOficial(detail.retorno_oficial || '');
      setDataRetorno(detail.data_retorno_proponente || '');
      setPrazoExecucao(detail.prazo_execucao || '');
      setResponsaveisFinais(detail.responsaveis_finais || detail.gestor_responsavel || '');

      setLancadoSiplan(detail.lancado_siplan === 1);
      setDataLancSiplan(detail.data_lancamento_siplan || todayIso());
      setRespSiplan(detail.responsavel_siplan || activeGestor);
      setCodSiplan(detail.codigo_siplan || '');

      const drafts: typeof sectorDrafts = {};
      for (const p of detail.pareceres || []) {
        drafts[p.setor] = {
          status: p.status,
          observacoes: p.observacoes || '',
          necessidades_tecnicas: p.necessidades_tecnicas || '',
          responsavel: p.responsavel || activeGestor,
        };
      }
      setSectorDrafts(drafts);

      if (autoSelectTab) {
        if (detail.etapa === 'triagem_setorial') setActiveTab('pareceres');
        else if (detail.etapa === 'definicao_retorno') setActiveTab('retorno');
        else if (detail.etapa === 'pronto_siplan') setActiveTab('siplan');
        else setActiveTab('oficio');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar demanda.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setConfirmDelete(false);
    if (demandaId) {
      loadDetail(demandaId, true);
    } else {
      setData(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demandaId]);

  // Live conflict check when editing Forms/Agenda fields
  useEffect(() => {
    if (!demandaId || !dataEvento || !horarioInicio || !horarioFim) return;
    if (horarioInicio >= horarioFim) return;
    const selectedSpace = espacos.find((sp) => String(sp.id) === espacoId);
    const spaceName = selectedSpace?.nome || espacoManual;
    if (!spaceName && !espacoId) return;

    let cancelled = false;
    api
      .checkConflicts({
        espaco_id: espacoId ? Number(espacoId) : null,
        espaco_solicitado: spaceName,
        data_evento: dataEvento,
        horario_inicio: horarioInicio,
        horario_fim: horarioFim,
        exclude_id: demandaId,
      })
      .then((res) => {
        if (!cancelled) setLiveConflicts(res.conflitos);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [demandaId, espacoId, espacoManual, dataEvento, horarioInicio, horarioFim, espacos]);

  if (!demandaId) return null;

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      onToast('Copiado para a área de transferência.');
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleAssumir = async () => {
    if (!data) return;
    setSaving(true);
    try {
      await api.assumirDemanda(data.id, activeGestor);
      await loadDetail(data.id);
      onUpdated();
      onToast(`Demanda assumida por ${activeGestor}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao assumir demanda.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeEtapa = async (novaEtapa: EtapaDemanda) => {
    if (!data) return;
    setSaving(true);
    try {
      await api.updateDemanda(data.id, {
        etapa: novaEtapa,
        autor: activeGestor,
      });
      await loadDetail(data.id);
      onUpdated();
      onToast(`Etapa alterada para "${ETAPA_LABELS[novaEtapa]}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar etapa.');
    } finally {
      setSaving(false);
    }
  };

  const handleDecisaoGerencia = async (decisao: 'aprovado' | 'indeferido') => {
    if (!data) return;
    setSaving(true);
    setError('');
    try {
      await api.decisaoGerencia(data.id, {
        decisao,
        justificativa,
        prazo_dias: prazoDias,
        autor: activeGestor,
      });
      await loadDetail(data.id);
      onUpdated();
      onToast(
        decisao === 'aprovado'
          ? 'Aprovado pela Gerência! Checklist do MS Forms gerado.'
          : 'Demanda marcada como Indeferida.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar decisão.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarcarFormsEnviado = async () => {
    if (!data) return;
    setSaving(true);
    try {
      await api.marcarFormsEnviado(data.id, {
        prazo_resposta_forms: data.prazo_resposta_forms,
        autor: activeGestor,
      });
      await loadDetail(data.id);
      onUpdated();
      onToast('Link marcado como enviado. Contagem regressiva iniciada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar envio.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFormsData = async (advanceToTriagem: boolean) => {
    if (!data) return;
    if (horarioInicio && horarioFim && horarioInicio >= horarioFim) {
      setError('O horário de término deve ser posterior ao de início.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const selectedSpace = espacos.find((sp) => String(sp.id) === espacoId);
      await api.updateDemanda(data.id, {
        espaco_id: espacoId ? Number(espacoId) : null,
        espaco_solicitado: selectedSpace?.nome || espacoManual,
        data_evento: dataEvento,
        horario_inicio: horarioInicio,
        horario_fim: horarioFim,
        publico_estimado: publicoEstimado ? Number(publicoEstimado) : null,
        necessidades_ti_som: necessidadesTi,
        interesse_alimentacao: interesseAlim,
        detalhes_alimentacao: detalhesAlim,
        interesse_credenciamento: interesseCred,
        detalhes_credenciamento: detalhesCred,
        observacoes_forms: obsForms,
        forms_recebido: true,
        forms_origem: data.forms_origem || 'manual',
        etapa: advanceToTriagem ? 'triagem_setorial' : data.etapa,
        autor: activeGestor,
        log_acao: advanceToTriagem
          ? 'Dados do Forms registrados e Triagem Setorial aberta'
          : 'Dados técnicos e agenda atualizados',
      });
      await loadDetail(data.id);
      onUpdated();
      if (advanceToTriagem) setActiveTab('pareceres');
      onToast('Dados técnicos e agenda salvos.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar dados.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveParecer = async (setor: string) => {
    if (!data) return;
    const draft = sectorDrafts[setor];
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      await api.saveParecer(data.id, setor, draft);
      await loadDetail(data.id);
      onUpdated();
      onToast(`Parecer do setor "${setor}" salvo.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar parecer.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRetorno = async (advanceToSiplan: boolean) => {
    if (!data) return;
    setSaving(true);
    setError('');
    try {
      await api.updateDemanda(data.id, {
        retorno_oficial: retornoOficial,
        data_retorno_proponente: dataRetorno || todayIso(),
        prazo_execucao: prazoExecucao,
        responsaveis_finais: responsaveisFinais,
        etapa: advanceToSiplan ? 'pronto_siplan' : 'definicao_retorno',
        autor: activeGestor,
        log_acao: advanceToSiplan
          ? 'Retorno consolidado — Pronto para Siplan'
          : 'Definição e retorno ao proponente atualizados',
      });
      await loadDetail(data.id);
      onUpdated();
      if (advanceToSiplan) setActiveTab('siplan');
      onToast(
        advanceToSiplan
          ? 'Demanda avançada para Pronto para Siplan.'
          : 'Retorno ao proponente salvo.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar retorno.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmSiplan = async () => {
    if (!data) return;
    setSaving(true);
    setError('');
    try {
      await api.confirmarSiplan(data.id, {
        lancado_siplan: lancadoSiplan,
        data_lancamento_siplan: dataLancSiplan || todayIso(),
        responsavel_siplan: respSiplan || activeGestor,
        codigo_siplan: codSiplan,
      });
      await loadDetail(data.id);
      onUpdated();
      onToast(
        lancadoSiplan
          ? 'Lançamento no Siplan confirmado com sucesso.'
          : 'Status de lançamento atualizado.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar confirmação Siplan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!data) return;
    setSaving(true);
    try {
      await api.deleteDemanda(data.id);
      onUpdated();
      onToast(`Protocolo ${data.protocolo} excluído.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir demanda.');
      setSaving(false);
    }
  };

  const deadline = data ? getDeadlineInfo(data.prazo_resposta_forms) : null;

  const tabs: { id: DetailTab; label: string }[] = [
    { id: 'oficio', label: 'Ofício e Gerência' },
    { id: 'forms', label: 'Dados Forms e Agenda' },
    { id: 'pareceres', label: 'Pareceres Setoriais' },
    { id: 'retorno', label: 'Definição e Retorno' },
    { id: 'siplan', label: 'Resumo Siplan' },
    { id: 'historico', label: 'Histórico' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="demanda-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-5"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[92vh] flex flex-col shadow-xl">
        {/* Top Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            {data ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-800">{data.protocolo}</span>
                  <span aria-hidden="true">·</span>
                  <span>Ofício {data.numero_oficio}</span>
                  <span aria-hidden="true">·</span>
                  <span>Recebido em {formatDateBr(data.data_recebimento)}</span>
                </div>
                <h2
                  id="demanda-modal-title"
                  className="text-lg font-semibold text-slate-900 mt-1 truncate"
                >
                  {data.titulo_evento}
                </h2>
                <p className="text-sm text-slate-600 truncate">
                  {data.instituicao} — {data.proponente_nome}
                  {data.contato_email ? ` (${data.contato_email})` : ''}
                </p>
              </>
            ) : (
              <h2 id="demanda-modal-title" className="text-lg font-semibold text-slate-900">
                Carregando demanda...
              </h2>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes da demanda"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-md shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Control Strip: Stage Selector + Claim Demand */}
        {data && (
          <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="detail-etapa-select" className="text-xs font-medium text-slate-600">
                Etapa do Fluxo:
              </label>
              <select
                id="detail-etapa-select"
                value={data.etapa}
                disabled={saving}
                onChange={(e) => handleChangeEtapa(e.target.value as EtapaDemanda)}
                className="text-xs font-medium border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-900 focus:outline-none focus:border-blue-700"
              >
                {ETAPAS_ORDEM.map((et) => (
                  <option key={et.id} value={et.id}>
                    {et.label}
                  </option>
                ))}
                <option value="indeferido">Indeferido</option>
              </select>

              <span className="text-xs text-slate-500">
                Ponto focal:{' '}
                <strong className="text-slate-800 font-medium">
                  {data.gestor_responsavel || 'Não atribuído'}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleAssumir}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-300 rounded-md hover:bg-blue-50 whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Assumir Demanda
              </button>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Seções da demanda"
          className="px-6 border-b border-slate-200 flex items-center gap-1 overflow-x-auto"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {loading || !data ? (
            <div className="py-12 text-center text-sm text-slate-500">Carregando dados...</div>
          ) : (
            <>
              {/* TAB 1: OFÍCIO E GERÊNCIA */}
              {activeTab === 'oficio' && (
                <div className="space-y-6">
                  {/* Summary info */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900">Resumo do Ofício</h3>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                        {data.resumo_pedido}
                      </p>
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs pt-2 border-t border-slate-100">
                        <div>
                          <dt className="text-slate-500">CNPJ / CPF</dt>
                          <dd className="font-mono text-slate-800 mt-0.5">
                            {data.proponente_doc || 'Não informado'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Telefone</dt>
                          <dd className="font-mono text-slate-800 mt-0.5">
                            {data.contato_telefone || 'Não informado'}
                          </dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-slate-500">Anexo / Link do Ofício</dt>
                          <dd className="mt-0.5">
                            {data.anexo_oficio_url ? (
                              <a
                                href={data.anexo_oficio_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 hover:underline break-all"
                              >
                                {data.anexo_oficio_url}
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-slate-400">Sem anexo informado</span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Etapa 2: Análise da Gerência */}
                    <div className="space-y-4 border border-slate-200 rounded-lg p-4 bg-slate-50/50">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Etapa 2 — Análise da Gerência
                        </h3>
                        <span
                          className={`text-xs font-semibold ${
                            data.decisao_gerencia === 'aprovado'
                              ? 'text-emerald-700'
                              : data.decisao_gerencia === 'indeferido'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {data.decisao_gerencia === 'aprovado'
                            ? 'Aprovado'
                            : data.decisao_gerencia === 'indeferido'
                              ? 'Indeferido'
                              : 'Aguardando decisão'}
                        </span>
                      </div>

                      <div>
                        <label
                          htmlFor="gerencia-justificativa"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Parecer / Justificativa da Gerência
                        </label>
                        <textarea
                          id="gerencia-justificativa"
                          rows={3}
                          value={justificativa}
                          onChange={(e) => setJustificativa(e.target.value)}
                          placeholder="Registre observações da Gerência para aprovação ou indeferimento..."
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </div>

                      <div className="flex items-center gap-3">
                        <label
                          htmlFor="gerencia-prazo"
                          className="text-xs font-medium text-slate-700 whitespace-nowrap"
                        >
                          Prazo para resposta do Forms (dias):
                        </label>
                        <input
                          id="gerencia-prazo"
                          type="number"
                          min={1}
                          max={60}
                          value={prazoDias}
                          onChange={(e) => setPrazoDias(Number(e.target.value) || 5)}
                          className="w-20 px-2.5 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleDecisaoGerencia('aprovado')}
                          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          Aprovar e Gerar Checklist Forms
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleDecisaoGerencia('indeferido')}
                          className="px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 rounded-md hover:bg-red-50 disabled:opacity-60 whitespace-nowrap"
                        >
                          Indeferir Pedido
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Checklist & Copy Message (when approved) */}
                  {data.decisao_gerencia === 'aprovado' && (
                    <div className="border border-slate-200 rounded-lg p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            Checklist de Envio do Microsoft Forms (Secretaria)
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Prazo estipulado: {formatDateBr(data.prazo_resposta_forms)}
                            {deadline && deadline.status !== 'none' ? ` · ${deadline.label}` : ''}
                          </p>
                        </div>

                        {data.etapa === 'aguardando_formulario' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                            <Clock className="w-4 h-4" />
                            Link enviado em {formatDateBr(data.data_envio_forms)} ·{' '}
                            {deadline?.label}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={handleMarcarFormsEnviado}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Marcar Link Enviado ao Proponente
                          </button>
                        )}
                      </div>

                      <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-5">
                        {data.checklist_forms.checklist.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-700">
                            Modelo de Mensagem Pronto para Envio
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy('checklist-msg', data.checklist_forms.mensagem)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                          >
                            {copiedKey === 'checklist-msg' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <ClipboardCopy className="w-3.5 h-3.5" />
                                Copiar Mensagem
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                          {data.checklist_forms.mensagem}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: DADOS FORMS & AGENDA */}
              {activeTab === 'forms' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Dados Técnicos (Microsoft Forms) e Verificação de Agenda
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {data.forms_recebido
                          ? `Formulário recebido (${data.forms_origem || 'manual'})`
                          : 'Preencha manualmente ou importe a planilha exportada do Microsoft Forms'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenImporter();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Importar Planilha .xlsx
                    </button>
                  </div>

                  {/* Live Conflict Alert */}
                  {liveConflicts.length > 0 ? (
                    <div
                      role="alert"
                      className="p-4 rounded-md bg-red-50 border border-red-200 text-xs text-red-900 space-y-1.5"
                    >
                      <div className="flex items-center gap-2 font-semibold text-red-800">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Conflito de Agenda Detectado ({liveConflicts.length} sobreposição)
                      </div>
                      {liveConflicts.map((c) => (
                        <p key={c.demanda_id}>
                          <span className="font-mono font-semibold">{c.protocolo}</span> —{' '}
                          {c.titulo_evento} ({c.instituicao}) ·{' '}
                          <span className="font-mono">
                            {formatDateBr(c.data_evento)} {c.horario_inicio}–{c.horario_fim}
                          </span>{' '}
                          [{ETAPA_LABELS[c.etapa]}]
                        </p>
                      ))}
                    </div>
                  ) : dataEvento && horarioInicio && horarioFim && (espacoId || espacoManual) ? (
                    <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      Nenhum conflito encontrado para este espaço, data e horário.
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="sm:col-span-2">
                      <label htmlFor="f-espaco" className="block text-xs font-medium text-slate-700 mb-1">
                        Espaço Físico Solicitado
                      </label>
                      <select
                        id="f-espaco"
                        value={espacoId}
                        onChange={(e) => {
                          setEspacoId(e.target.value);
                          const sp = espacos.find((x) => String(x.id) === e.target.value);
                          if (sp) setEspacoManual(sp.nome);
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-700"
                      >
                        <option value="">Selecione um espaço...</option>
                        {espacos.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.nome} (cap. {sp.capacidade})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="f-data" className="block text-xs font-medium text-slate-700 mb-1">
                        Data do Evento
                      </label>
                      <input
                        id="f-data"
                        type="date"
                        value={dataEvento}
                        onChange={(e) => setDataEvento(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label htmlFor="f-publico" className="block text-xs font-medium text-slate-700 mb-1">
                        Público Estimado
                      </label>
                      <input
                        id="f-publico"
                        type="number"
                        min={0}
                        value={publicoEstimado}
                        onChange={(e) => setPublicoEstimado(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label htmlFor="f-ini" className="block text-xs font-medium text-slate-700 mb-1">
                        Horário Início
                      </label>
                      <input
                        id="f-ini"
                        type="time"
                        value={horarioInicio}
                        onChange={(e) => setHorarioInicio(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label htmlFor="f-fim" className="block text-xs font-medium text-slate-700 mb-1">
                        Horário Término
                      </label>
                      <input
                        id="f-fim"
                        type="time"
                        value={horarioFim}
                        onChange={(e) => setHorarioFim(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="f-ti" className="block text-xs font-medium text-slate-700 mb-1">
                        Necessidades de TI / Som / Audiovisual
                      </label>
                      <input
                        id="f-ti"
                        type="text"
                        value={necessidadesTi}
                        onChange={(e) => setNecessidadesTi(e.target.value)}
                        placeholder="Ex.: Microfones sem fio, projetor HDMI, link dedicado..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                  </div>

                  {/* Opportunities: Alimentação & Credenciamento */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div className="space-y-2">
                      <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={interesseAlim}
                          onChange={(e) => setInteresseAlim(e.target.checked)}
                          className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                        />
                        Interesse em Alimentação (Oportunidade de A&amp;B)
                      </label>
                      <input
                        type="text"
                        value={detalhesAlim}
                        onChange={(e) => setDetalhesAlim(e.target.value)}
                        placeholder="Detalhes (coffee break, lanchonete, kits lanche...)"
                        aria-label="Detalhes de alimentação"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={interesseCred}
                          onChange={(e) => setInteresseCred(e.target.checked)}
                          className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                        />
                        Interesse em Credenciamento
                      </label>
                      <input
                        type="text"
                        value={detalhesCred}
                        onChange={(e) => setDetalhesCred(e.target.value)}
                        placeholder="Detalhes (posto itinerante, divulgação para participantes...)"
                        aria-label="Detalhes de credenciamento"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="f-obs" className="block text-xs font-medium text-slate-700 mb-1">
                      Observações Gerais do Formulário
                    </label>
                    <textarea
                      id="f-obs"
                      rows={2}
                      value={obsForms}
                      onChange={(e) => setObsForms(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveFormsData(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      Salvar Alterações
                    </button>
                    {['recebimento_oficio', 'analise_gerencia', 'aguardando_formulario'].includes(
                      data.etapa,
                    ) && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveFormsData(true)}
                        className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                      >
                        Salvar e Abrir Triagem Setorial
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: PARECERES SETORIAIS */}
              {activeTab === 'pareceres' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Etapa 4 — Validação Paralela Multi-Setor
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Cada setor registra sua viabilidade técnica, oportunidades e necessidades
                        operacionais de forma independente.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        handleChangeEtapa('definicao_retorno');
                        setActiveTab('retorno');
                      }}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
                    >
                      Avançar para Definição e Retorno
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(data.pareceres || []).map((p: ParecerSetorial) => {
                      const draft = sectorDrafts[p.setor] || {
                        status: p.status,
                        observacoes: p.observacoes,
                        necessidades_tecnicas: p.necessidades_tecnicas,
                        responsavel: p.responsavel || activeGestor,
                      };
                      const statusColor =
                        draft.status === 'favoravel'
                          ? 'text-emerald-700'
                          : draft.status === 'com_ressalvas'
                            ? 'text-amber-700'
                            : draft.status === 'inviavel'
                              ? 'text-red-700'
                              : 'text-slate-500';

                      return (
                        <div
                          key={p.setor}
                          className="border border-slate-200 rounded-lg p-4 space-y-3 bg-white"
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <h4 className="text-sm font-semibold text-slate-900">{p.setor}</h4>
                            <span className={`text-xs font-semibold ${statusColor}`}>
                              {PARECER_LABELS[p.status]}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label
                                htmlFor={`status-${p.setor}`}
                                className="block text-[11px] font-medium text-slate-600 mb-1"
                              >
                                Parecer
                              </label>
                              <select
                                id={`status-${p.setor}`}
                                value={draft.status}
                                onChange={(e) =>
                                  setSectorDrafts((prev) => ({
                                    ...prev,
                                    [p.setor]: {
                                      ...draft,
                                      status: e.target.value as StatusParecer,
                                    },
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-700"
                              >
                                <option value="pendente">Pendente</option>
                                <option value="favoravel">Favorável</option>
                                <option value="com_ressalvas">Com Ressalvas</option>
                                <option value="inviavel">Inviável</option>
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor={`resp-${p.setor}`}
                                className="block text-[11px] font-medium text-slate-600 mb-1"
                              >
                                Responsável
                              </label>
                              <input
                                id={`resp-${p.setor}`}
                                type="text"
                                value={draft.responsavel}
                                onChange={(e) =>
                                  setSectorDrafts((prev) => ({
                                    ...prev,
                                    [p.setor]: { ...draft, responsavel: e.target.value },
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor={`obs-${p.setor}`}
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Observações / Oportunidades
                            </label>
                            <textarea
                              id={`obs-${p.setor}`}
                              rows={2}
                              value={draft.observacoes}
                              onChange={(e) =>
                                setSectorDrafts((prev) => ({
                                  ...prev,
                                  [p.setor]: { ...draft, observacoes: e.target.value },
                                }))
                              }
                              placeholder="Registre análise, contrapartidas ou ressalvas do setor..."
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`nec-${p.setor}`}
                              className="block text-[11px] font-medium text-slate-600 mb-1"
                            >
                              Necessidades Técnicas / Operacionais
                            </label>
                            <input
                              id={`nec-${p.setor}`}
                              type="text"
                              value={draft.necessidades_tecnicas}
                              onChange={(e) =>
                                setSectorDrafts((prev) => ({
                                  ...prev,
                                  [p.setor]: {
                                    ...draft,
                                    necessidades_tecnicas: e.target.value,
                                  },
                                }))
                              }
                              placeholder="Ex.: Equipe extra, cabeamento, limpeza prévia..."
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                            />
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[11px] font-mono text-slate-400">
                              {p.updated_at ? `Atualizado ${formatDateTimeBr(p.updated_at)}` : ''}
                            </span>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleSaveParecer(p.setor)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
                            >
                              Salvar {p.setor}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 4: DEFINIÇÃO E RETORNO */}
              {activeTab === 'retorno' && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Etapa 5 — Consolidação dos Pareceres e Retorno ao Proponente
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Revise a posição consolidada dos setores, defina os responsáveis finais e
                      registre o retorno oficial encaminhado à instituição.
                    </p>
                  </div>

                  {/* Compact Sector Opinions Overview */}
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {(data.pareceres || []).map((p) => (
                      <div
                        key={p.setor}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="font-medium text-slate-900 min-w-[140px]">{p.setor}</div>
                        <div className="flex-1 text-slate-600 truncate">
                          {p.observacoes || 'Sem observações registradas'}
                        </div>
                        <div
                          className={`font-semibold whitespace-nowrap ${
                            p.status === 'favoravel'
                              ? 'text-emerald-700'
                              : p.status === 'com_ressalvas'
                                ? 'text-amber-700'
                                : p.status === 'inviavel'
                                  ? 'text-red-700'
                                  : 'text-slate-400'
                          }`}
                        >
                          {PARECER_LABELS[p.status]}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="ret-resp" className="block text-xs font-medium text-slate-700 mb-1">
                        Responsáveis Finais pela Execução
                      </label>
                      <input
                        id="ret-resp"
                        type="text"
                        value={responsaveisFinais}
                        onChange={(e) => setResponsaveisFinais(e.target.value)}
                        placeholder="Ex.: Coordenação de Programação + TI + Alimentação"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="ret-prazo" className="block text-xs font-medium text-slate-700 mb-1">
                          Prazo de Execução
                        </label>
                        <input
                          id="ret-prazo"
                          type="date"
                          value={prazoExecucao}
                          onChange={(e) => setPrazoExecucao(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </div>
                      <div>
                        <label htmlFor="ret-data" className="block text-xs font-medium text-slate-700 mb-1">
                          Data do Retorno
                        </label>
                        <input
                          id="ret-data"
                          type="date"
                          value={dataRetorno}
                          onChange={(e) => setDataRetorno(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ret-texto" className="block text-xs font-medium text-slate-700 mb-1">
                      Registro do Retorno Oficial ao Proponente
                    </label>
                    <textarea
                      id="ret-texto"
                      rows={4}
                      value={retornoOficial}
                      onChange={(e) => setRetornoOficial(e.target.value)}
                      placeholder="Registre o teor do ofício-resposta ou e-mail oficial enviado ao proponente (condições, contrapartidas, horário de montagem)..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveRetorno(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      Salvar Retorno
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveRetorno(true)}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                    >
                      Concluir e Preparar para Siplan
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 5: RESUMO SIPLAN */}
              {activeTab === 'siplan' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Etapa 6 — Resumo Consolidado para Lançamento no Siplan
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Copie campo a campo para agilizar o cadastro oficial no Siplan e confirme o
                        lançamento abaixo.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy('siplan-all', data.siplan_summary.fullText)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
                    >
                      {copiedKey === 'siplan-all' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Resumo Copiado
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="w-3.5 h-3.5" />
                          Copiar Resumo Completo
                        </>
                      )}
                    </button>
                  </div>

                  {/* Field-by-field copy grid */}
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {data.siplan_summary.fields.map((field) => (
                      <div
                        key={field.key}
                        className="px-4 py-3 flex items-start justify-between gap-4 hover:bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-500">{field.label}</div>
                          <div className="text-sm text-slate-900 mt-0.5 break-words">
                            {field.value}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(`siplan-${field.key}`, field.value)}
                          aria-label={`Copiar ${field.label}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                        >
                          {copiedKey === `siplan-${field.key}` ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="w-3.5 h-3.5" />
                              Copiar
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Confirmation Box */}
                  <div className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-4">
                    <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lancadoSiplan}
                        onChange={(e) => setLancadoSiplan(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                      />
                      Lançado no Siplan (Confirmar registro oficial)
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="sip-data" className="block text-xs font-medium text-slate-700 mb-1">
                          Data do Lançamento
                        </label>
                        <input
                          id="sip-data"
                          type="date"
                          value={dataLancSiplan}
                          onChange={(e) => setDataLancSiplan(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </div>
                      <div>
                        <label htmlFor="sip-resp" className="block text-xs font-medium text-slate-700 mb-1">
                          Responsável pelo Lançamento
                        </label>
                        <input
                          id="sip-resp"
                          type="text"
                          value={respSiplan}
                          onChange={(e) => setRespSiplan(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </div>
                      <div>
                        <label htmlFor="sip-cod" className="block text-xs font-medium text-slate-700 mb-1">
                          Código / ID Siplan (opcional)
                        </label>
                        <input
                          id="sip-cod"
                          type="text"
                          value={codSiplan}
                          onChange={(e) => setCodSiplan(e.target.value)}
                          placeholder="Ex.: SIPLAN-2026-4812"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmSiplan}
                        className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:opacity-60"
                      >
                        Salvar Confirmação Siplan
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 6: HISTÓRICO */}
              {activeTab === 'historico' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-slate-500" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Histórico de Movimentações e Auditoria
                    </h3>
                  </div>

                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {(data.historico || []).length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">Sem registros de histórico.</p>
                    ) : (
                      (data.historico || []).map((h) => (
                        <div
                          key={h.id}
                          className="px-4 py-3 flex flex-wrap items-start justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{h.acao}</div>
                            {h.detalhes && (
                              <div className="text-slate-600 mt-0.5">{h.detalhes}</div>
                            )}
                          </div>
                          <div className="text-right text-slate-500 shrink-0">
                            <div>{h.autor}</div>
                            <div className="font-mono tabular-nums text-[11px] text-slate-400">
                              {formatDateTimeBr(h.created_at)}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        {data && (
          <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-red-800">
                  Confirmar exclusão permanente?
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="px-3 py-1 text-xs font-medium text-white bg-red-700 rounded hover:bg-red-800"
                >
                  Sim, excluir
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded hover:bg-slate-100"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-800"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir Demanda
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
            >
              Fechar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
