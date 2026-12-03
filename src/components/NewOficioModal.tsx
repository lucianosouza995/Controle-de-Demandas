import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { ConflitoAgenda, Espaco } from '../../shared/types';
import { api } from '../api';
import { formatDateBr, todayIso } from '../utils/formatters';

interface NewOficioModalProps {
  open: boolean;
  espacos: Espaco[];
  activeGestor: string;
  onClose: () => void;
  onCreated: (newId: number) => void;
}

export function NewOficioModal({
  open,
  espacos,
  activeGestor,
  onClose,
  onCreated,
}: NewOficioModalProps) {
  const [numeroOficio, setNumeroOficio] = useState('');
  const [instituicao, setInstituicao] = useState('');
  const [proponenteNome, setProponenteNome] = useState('');
  const [proponenteDoc, setProponenteDoc] = useState('');
  const [contatoEmail, setContatoEmail] = useState('');
  const [contatoTelefone, setContatoTelefone] = useState('');
  const [tituloEvento, setTituloEvento] = useState('');
  const [resumoPedido, setResumoPedido] = useState('');
  const [dataRecebimento, setDataRecebimento] = useState(todayIso());
  const [anexoUrl, setAnexoUrl] = useState('');
  const [espacoId, setEspacoId] = useState('');
  const [dataEvento, setDataEvento] = useState('');
  const [horarioInicio, setHorarioInicio] = useState('');
  const [horarioFim, setHorarioFim] = useState('');
  const [publicoEstimado, setPublicoEstimado] = useState('');

  const [conflitos, setConflitos] = useState<ConflitoAgenda[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
  }, [open]);

  useEffect(() => {
    if (!open || !espacoId || !dataEvento || !horarioInicio || !horarioFim) {
      setConflitos([]);
      return;
    }
    if (horarioInicio >= horarioFim) {
      setConflitos([]);
      return;
    }
    let cancelled = false;
    api
      .checkConflicts({
        espaco_id: Number(espacoId),
        data_evento: dataEvento,
        horario_inicio: horarioInicio,
        horario_fim: horarioFim,
      })
      .then((res) => {
        if (!cancelled) setConflitos(res.conflitos);
      })
      .catch(() => {
        if (!cancelled) setConflitos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, espacoId, dataEvento, horarioInicio, horarioFim]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (
      !numeroOficio.trim() ||
      !instituicao.trim() ||
      !proponenteNome.trim() ||
      !tituloEvento.trim() ||
      !resumoPedido.trim()
    ) {
      setError(
        'Preencha todos os campos obrigatórios marcados com asterisco (*).',
      );
      return;
    }
    if (horarioInicio && horarioFim && horarioInicio >= horarioFim) {
      setError('O horário de término deve ser posterior ao horário de início.');
      return;
    }

    setSubmitting(true);
    try {
      const selectedSpace = espacos.find((sp) => String(sp.id) === espacoId);
      const created = await api.createDemanda({
        numero_oficio: numeroOficio.trim(),
        instituicao: instituicao.trim(),
        proponente_nome: proponenteNome.trim(),
        proponente_doc: proponenteDoc.trim(),
        contato_email: contatoEmail.trim(),
        contato_telefone: contatoTelefone.trim(),
        titulo_evento: tituloEvento.trim(),
        resumo_pedido: resumoPedido.trim(),
        data_recebimento: dataRecebimento,
        anexo_oficio_url: anexoUrl.trim(),
        espaco_id: espacoId ? Number(espacoId) : null,
        espaco_solicitado: selectedSpace?.nome || '',
        data_evento: dataEvento,
        horario_inicio: horarioInicio,
        horario_fim: horarioFim,
        publico_estimado: publicoEstimado ? Number(publicoEstimado) : null,
        autor: activeGestor,
      });
      // Reset fields
      setNumeroOficio('');
      setInstituicao('');
      setProponenteNome('');
      setProponenteDoc('');
      setContatoEmail('');
      setContatoTelefone('');
      setTituloEvento('');
      setResumoPedido('');
      setAnexoUrl('');
      setEspacoId('');
      setDataEvento('');
      setHorarioInicio('');
      setHorarioFim('');
      setPublicoEstimado('');
      onCreated(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível cadastrar o ofício.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="novo-oficio-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="novo-oficio-title" className="text-lg font-semibold text-slate-900">
              Recebimento de Novo Ofício
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Etapa 1 — Cadastro inicial pela Secretaria antes da triagem da Gerência
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="oficio-num" className="block text-xs font-medium text-slate-700 mb-1">
                Número do Ofício *
              </label>
              <input
                id="oficio-num"
                type="text"
                required
                value={numeroOficio}
                onChange={(e) => setNumeroOficio(e.target.value)}
                placeholder="Ex.: OF-245/2026-SEC"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="oficio-data" className="block text-xs font-medium text-slate-700 mb-1">
                Data de Recebimento *
              </label>
              <input
                id="oficio-data"
                type="date"
                required
                value={dataRecebimento}
                onChange={(e) => setDataRecebimento(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="oficio-inst" className="block text-xs font-medium text-slate-700 mb-1">
                Instituição / Entidade *
              </label>
              <input
                id="oficio-inst"
                type="text"
                required
                value={instituicao}
                onChange={(e) => setInstituicao(e.target.value)}
                placeholder="Ex.: Associação Cultural do Centro"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="oficio-prop" className="block text-xs font-medium text-slate-700 mb-1">
                Nome do Proponente / Contato *
              </label>
              <input
                id="oficio-prop"
                type="text"
                required
                value={proponenteNome}
                onChange={(e) => setProponenteNome(e.target.value)}
                placeholder="Ex.: Mariana Lopes"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="oficio-doc" className="block text-xs font-medium text-slate-700 mb-1">
                CNPJ / CPF
              </label>
              <input
                id="oficio-doc"
                type="text"
                value={proponenteDoc}
                onChange={(e) => setProponenteDoc(e.target.value)}
                placeholder="00.000.000/0001-00"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="oficio-email" className="block text-xs font-medium text-slate-700 mb-1">
                E-mail de Contato
              </label>
              <input
                id="oficio-email"
                type="email"
                value={contatoEmail}
                onChange={(e) => setContatoEmail(e.target.value)}
                placeholder="contato@instituicao.org.br"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="oficio-tel" className="block text-xs font-medium text-slate-700 mb-1">
                Telefone / WhatsApp
              </label>
              <input
                id="oficio-tel"
                type="text"
                value={contatoTelefone}
                onChange={(e) => setContatoTelefone(e.target.value)}
                placeholder="(11) 99999-0000"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div>
            <label htmlFor="oficio-titulo" className="block text-xs font-medium text-slate-700 mb-1">
              Título do Evento / Ação *
            </label>
            <input
              id="oficio-titulo"
              type="text"
              required
              value={tituloEvento}
              onChange={(e) => setTituloEvento(e.target.value)}
              placeholder="Ex.: Conferência Regional de Economia Criativa"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label htmlFor="oficio-resumo" className="block text-xs font-medium text-slate-700 mb-1">
              Resumo do Pedido *
            </label>
            <textarea
              id="oficio-resumo"
              required
              rows={3}
              value={resumoPedido}
              onChange={(e) => setResumoPedido(e.target.value)}
              placeholder="Descreva brevemente o objetivo da cessão, contrapartidas ou parceria proposta no ofício..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          <div>
            <label htmlFor="oficio-url" className="block text-xs font-medium text-slate-700 mb-1">
              Link do Anexo / Ofício Digitalizado (Intranet / SharePoint)
            </label>
            <input
              id="oficio-url"
              type="url"
              value={anexoUrl}
              onChange={(e) => setAnexoUrl(e.target.value)}
              placeholder="https://intranet.local/oficios/OF-245-2026.pdf"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>

          {/* Preliminary Space / Schedule (Optional in Step 1) */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <h3 className="text-xs font-semibold text-slate-700">
              Prévia de Espaço e Agenda (opcional — se já informado no ofício)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="oficio-espaco" className="block text-xs font-medium text-slate-700 mb-1">
                  Espaço Pretendido
                </label>
                <select
                  id="oficio-espaco"
                  value={espacoId}
                  onChange={(e) => setEspacoId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-700"
                >
                  <option value="">A definir via MS Forms</option>
                  {espacos
                    .filter((sp) => sp.ativo === 1)
                    .map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.nome} (cap. {sp.capacidade})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label htmlFor="oficio-publico" className="block text-xs font-medium text-slate-700 mb-1">
                  Público Estimado
                </label>
                <input
                  id="oficio-publico"
                  type="number"
                  min={0}
                  value={publicoEstimado}
                  onChange={(e) => setPublicoEstimado(e.target.value)}
                  placeholder="Ex.: 120"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="oficio-data-ev" className="block text-xs font-medium text-slate-700 mb-1">
                  Data Pretendida
                </label>
                <input
                  id="oficio-data-ev"
                  type="date"
                  value={dataEvento}
                  onChange={(e) => setDataEvento(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label htmlFor="oficio-h-ini" className="block text-xs font-medium text-slate-700 mb-1">
                  Horário Início
                </label>
                <input
                  id="oficio-h-ini"
                  type="time"
                  value={horarioInicio}
                  onChange={(e) => setHorarioInicio(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label htmlFor="oficio-h-fim" className="block text-xs font-medium text-slate-700 mb-1">
                  Horário Término
                </label>
                <input
                  id="oficio-h-fim"
                  type="time"
                  value={horarioFim}
                  onChange={(e) => setHorarioFim(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            {conflitos.length > 0 && (
              <div
                role="alert"
                className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-900 space-y-1"
              >
                <div className="flex items-center gap-2 font-semibold text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Atenção: Conflito de agenda detectado para este local e horário
                </div>
                {conflitos.map((c) => (
                  <p key={c.demanda_id}>
                    <span className="font-mono font-medium">{c.protocolo}</span> — {c.titulo_evento}{' '}
                    ({formatDateBr(c.data_evento)}, {c.horario_inicio}–{c.horario_fim})
                  </p>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? 'Salvando...' : 'Registrar Ofício'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
