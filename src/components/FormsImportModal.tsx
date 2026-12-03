import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { Demanda, FormsMapping, ParsedFormsRow } from '../../shared/types';
import { api, type ParseFormsResponse } from '../api';
import { formatDateBr } from '../utils/formatters';

interface FormsImportModalProps {
  open: boolean;
  demandas: Demanda[];
  activeGestor: string;
  onClose: () => void;
  onImported: (count: number) => void;
}

const MAPPING_FIELDS: { key: keyof FormsMapping; label: string }[] = [
  { key: 'protocolo', label: 'Protocolo' },
  { key: 'numero_oficio', label: 'Número do Ofício' },
  { key: 'instituicao', label: 'Instituição' },
  { key: 'proponente_nome', label: 'Proponente' },
  { key: 'proponente_doc', label: 'CNPJ / CPF' },
  { key: 'titulo_evento', label: 'Título do Evento' },
  { key: 'espaco_solicitado', label: 'Espaço Solicitado' },
  { key: 'data_evento', label: 'Data do Evento' },
  { key: 'horario_inicio', label: 'Horário Início' },
  { key: 'horario_fim', label: 'Horário Fim' },
  { key: 'publico_estimado', label: 'Público Estimado' },
  { key: 'necessidades_ti_som', label: 'Necessidades TI/Som' },
  { key: 'interesse_alimentacao', label: 'Interesse Alimentação' },
  { key: 'interesse_credenciamento', label: 'Interesse Credenciamento' },
];

export function FormsImportModal({
  open,
  demandas,
  activeGestor,
  onClose,
  onImported,
}: FormsImportModalProps) {
  const [parsed, setParsed] = useState<ParseFormsResponse | null>(null);
  const [mapping, setMapping] = useState<FormsMapping>({});
  const [selectedRows, setSelectedRows] = useState<Record<number, boolean>>({});
  const [linkedDemandaIds, setLinkedDemandaIds] = useState<Record<number, string>>({});
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');

  const linkableDemandas = useMemo(
    () => demandas.filter((d) => d.etapa !== 'indeferido'),
    [demandas],
  );

  if (!open) return null;

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError('');
    setUploading(true);
    setFileName(file.name);
    try {
      const res = await api.parseFormsSpreadsheet(file);
      setParsed(res);
      setMapping(res.suggestedMapping);
      const sel: Record<number, boolean> = {};
      const links: Record<number, string> = {};
      for (const row of res.rows) {
        sel[row.rowIndex] = true;
        links[row.rowIndex] = row.suggestedDemandaId ? String(row.suggestedDemandaId) : '';
      }
      setSelectedRows(sel);
      setLinkedDemandaIds(links);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler a planilha.');
      setParsed(null);
    } finally {
      setUploading(false);
    }
  };

  const computeRowWithCurrentMapping = (row: ParsedFormsRow): ParsedFormsRow['mapped'] => {
    const get = (field: keyof FormsMapping) => {
      const col = mapping[field];
      return col ? (row.raw[col] ?? '') : '';
    };
    const isYes = (v: string) => {
      const s = v.trim().toLowerCase();
      return s.startsWith('sim') || s === 's' || s === 'true' || s === '1' || s === 'yes';
    };
    const pubDigits = get('publico_estimado').replace(/[^\d]/g, '');

    return {
      ...row.mapped,
      protocolo: mapping.protocolo ? get('protocolo') : row.mapped.protocolo,
      numero_oficio: mapping.numero_oficio ? get('numero_oficio') : row.mapped.numero_oficio,
      instituicao: mapping.instituicao ? get('instituicao') : row.mapped.instituicao,
      proponente_nome: mapping.proponente_nome ? get('proponente_nome') : row.mapped.proponente_nome,
      proponente_doc: mapping.proponente_doc ? get('proponente_doc') : row.mapped.proponente_doc,
      titulo_evento: mapping.titulo_evento ? get('titulo_evento') : row.mapped.titulo_evento,
      espaco_solicitado: mapping.espaco_solicitado
        ? get('espaco_solicitado')
        : row.mapped.espaco_solicitado,
      data_evento: mapping.data_evento ? get('data_evento') || row.mapped.data_evento : row.mapped.data_evento,
      horario_inicio: mapping.horario_inicio
        ? get('horario_inicio') || row.mapped.horario_inicio
        : row.mapped.horario_inicio,
      horario_fim: mapping.horario_fim
        ? get('horario_fim') || row.mapped.horario_fim
        : row.mapped.horario_fim,
      publico_estimado: mapping.publico_estimado
        ? pubDigits
          ? Number.parseInt(pubDigits, 10)
          : null
        : row.mapped.publico_estimado,
      necessidades_ti_som: mapping.necessidades_ti_som
        ? get('necessidades_ti_som')
        : row.mapped.necessidades_ti_som,
      interesse_alimentacao: mapping.interesse_alimentacao
        ? isYes(get('interesse_alimentacao'))
        : row.mapped.interesse_alimentacao,
      interesse_credenciamento: mapping.interesse_credenciamento
        ? isYes(get('interesse_credenciamento'))
        : row.mapped.interesse_credenciamento,
    };
  };

  const handleCommit = async () => {
    if (!parsed) return;
    const chosen = parsed.rows.filter((r) => selectedRows[r.rowIndex]);
    if (chosen.length === 0) {
      setError('Selecione ao menos uma linha para importar.');
      return;
    }

    setCommitting(true);
    setError('');
    try {
      const items = chosen.map((r) => ({
        demandaId: linkedDemandaIds[r.rowIndex] ? Number(linkedDemandaIds[r.rowIndex]) : null,
        mapped: computeRowWithCurrentMapping(r),
      }));
      const res = await api.commitFormsImport({ items, autor: activeGestor });
      setParsed(null);
      setFileName('');
      onImported(res.imported);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar registros.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-forms-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[92vh] flex flex-col shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <h2 id="import-forms-title" className="text-lg font-semibold text-slate-900">
                Importador Inteligente do Microsoft Forms
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Importe a planilha .xlsx ou .csv exportada do Forms, revise o mapeamento de colunas
                e vincule ao protocolo do ofício correspondente.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar importador"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-md bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {/* Upload Zone + Template Download */}
          <div className="border border-dashed border-slate-300 rounded-lg p-6 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <p className="text-sm font-medium text-slate-900">
                {fileName ? `Arquivo carregado: ${fileName}` : 'Selecione a planilha exportada do MS Forms'}
              </p>
              <p className="text-xs text-slate-500">
                Formatos aceitos: .xlsx, .xls ou .csv (até 5 MB). Mapeamento automático em português.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href="/api/import/forms/template"
                download="modelo_respostas_ms_forms.xlsx"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar Planilha Modelo
              </a>

              <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Lendo planilha...' : 'Selecionar Planilha'}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="sr-only"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          {parsed && (
            <>
              {/* Column Mapping Section */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Conferência do Mapeamento de Colunas ({parsed.headers.length} colunas
                  detectadas)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {MAPPING_FIELDS.map((field) => (
                    <div key={field.key} className="flex flex-col gap-1">
                      <label
                        htmlFor={`map-${field.key}`}
                        className="text-[11px] font-medium text-slate-600"
                      >
                        {field.label}
                      </label>
                      <select
                        id={`map-${field.key}`}
                        value={mapping[field.key] || ''}
                        onChange={(e) =>
                          setMapping((prev) => ({
                            ...prev,
                            [field.key]: e.target.value || undefined,
                          }))
                        }
                        className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:border-blue-700"
                      >
                        <option value="">— Não mapear —</option>
                        {parsed.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Preview & Protocol Linking */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  2. Vinculação ao Protocolo do Ofício e Pré-visualização ({parsed.rows.length}{' '}
                  registro(s))
                </h3>
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                        <th className="py-2.5 px-3 w-10">Imp.</th>
                        <th className="py-2.5 px-3">Proponente / Evento</th>
                        <th className="py-2.5 px-3">Espaço e Agenda</th>
                        <th className="py-2.5 px-3">Oportunidades</th>
                        <th className="py-2.5 px-3">Vincular ao Ofício / Protocolo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsed.rows.map((row) => {
                        const m = computeRowWithCurrentMapping(row);
                        return (
                          <tr key={row.rowIndex} className="hover:bg-slate-50">
                            <td className="py-3 px-3 align-top">
                              <input
                                type="checkbox"
                                checked={!!selectedRows[row.rowIndex]}
                                onChange={(e) =>
                                  setSelectedRows((prev) => ({
                                    ...prev,
                                    [row.rowIndex]: e.target.checked,
                                  }))
                                }
                                aria-label={`Importar linha ${row.rowIndex + 1}`}
                                className="rounded border-slate-300 text-blue-700"
                              />
                            </td>
                            <td className="py-3 px-3 align-top">
                              <div className="font-medium text-slate-900">
                                {m.titulo_evento || m.instituicao || 'Sem título'}
                              </div>
                              <div className="text-slate-500 mt-0.5">
                                {m.instituicao} · {m.proponente_nome}
                                {m.proponente_doc ? ` (${m.proponente_doc})` : ''}
                              </div>
                              {m.protocolo && (
                                <div className="font-mono text-[11px] text-slate-600 mt-0.5">
                                  Informado no Forms: {m.protocolo}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              <div className="font-medium text-slate-800">
                                {m.espaco_solicitado || '—'}
                              </div>
                              <div className="font-mono tabular-nums text-slate-500">
                                {formatDateBr(m.data_evento)} · {m.horario_inicio}–{m.horario_fim}
                              </div>
                              {m.publico_estimado && (
                                <div className="text-slate-500">
                                  Público: {m.publico_estimado}
                                </div>
                              )}
                              {row.conflitos.length > 0 && (
                                <div className="inline-flex items-center gap-1 text-red-700 font-medium mt-1">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  Conflito com {row.conflitos[0].protocolo}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 align-top text-slate-600">
                              <div>
                                A&amp;B: {m.interesse_alimentacao ? 'Sim' : 'Não'} · Cred.:{' '}
                                {m.interesse_credenciamento ? 'Sim' : 'Não'}
                              </div>
                              {m.necessidades_ti_som && (
                                <div className="text-slate-500 truncate max-w-[200px] mt-0.5">
                                  TI/Som: {m.necessidades_ti_som}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 align-top min-w-[240px]">
                              <select
                                value={linkedDemandaIds[row.rowIndex] || ''}
                                onChange={(e) =>
                                  setLinkedDemandaIds((prev) => ({
                                    ...prev,
                                    [row.rowIndex]: e.target.value,
                                  }))
                                }
                                aria-label={`Vincular protocolo para linha ${row.rowIndex + 1}`}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-700"
                              >
                                <option value="">+ Criar nova demanda em Triagem Setorial</option>
                                {linkableDemandas.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    {d.protocolo} — {d.instituicao} ({d.numero_oficio})
                                  </option>
                                ))}
                              </select>
                              {linkedDemandaIds[row.rowIndex] && (
                                <div className="flex items-center gap-1 text-emerald-700 mt-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Avançará para Triagem Setorial
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!parsed || committing}
            onClick={handleCommit}
            className="px-5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
          >
            {committing ? 'Importando...' : 'Confirmar Importação'}
          </button>
        </div>
      </div>
    </div>
  );
}
