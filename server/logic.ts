import type {
  ConfiguracoesSistema,
  ConflitoAgenda,
  Demanda,
  ParecerSetorial,
  SiplanField,
} from '../shared/types.ts';

export function normalizeText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function isValidHttpUrl(url: string | null | undefined): boolean {
  if (!url || !url.trim()) return true;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseTimeToMinutes(timeStr: string | null | undefined): number | null {
  if (!timeStr) return null;
  const cleaned = timeStr.trim().replace(/[hH]/g, ':');
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

export function isValidTimeRange(inicio: string, fim: string): boolean {
  const startMin = parseTimeToMinutes(inicio);
  const endMin = parseTimeToMinutes(fim);
  if (startMin === null || endMin === null) return false;
  return startMin < endMin;
}

export interface ScheduleCheckCandidate {
  espaco_id?: number | null;
  espaco_solicitado?: string | null;
  data_evento?: string | null;
  horario_inicio?: string | null;
  horario_fim?: string | null;
  exclude_demanda_id?: number | null;
}

/**
 * Detecta conflitos de agenda comparando local, data e sobreposição de intervalo [inicio, fim).
 * Intervalos apenas adjacentes (ex.: 08:00-12:00 e 12:00-16:00) NÃO configuram conflito.
 * Demandas com etapa 'indeferido' são ignoradas.
 */
export function detectScheduleConflicts(
  candidate: ScheduleCheckCandidate,
  existingDemandas: Pick<
    Demanda,
    | 'id'
    | 'protocolo'
    | 'titulo_evento'
    | 'instituicao'
    | 'etapa'
    | 'espaco_id'
    | 'espaco_solicitado'
    | 'data_evento'
    | 'horario_inicio'
    | 'horario_fim'
    | 'gestor_responsavel'
  >[],
): ConflitoAgenda[] {
  const targetDate = (candidate.data_evento || '').trim();
  const targetStart = parseTimeToMinutes(candidate.horario_inicio);
  const targetEnd = parseTimeToMinutes(candidate.horario_fim);
  const targetSpaceNorm = normalizeText(candidate.espaco_solicitado);
  const targetSpaceId = candidate.espaco_id ?? null;

  if (!targetDate || targetStart === null || targetEnd === null || targetStart >= targetEnd) {
    return [];
  }
  if (!targetSpaceNorm && targetSpaceId === null) {
    return [];
  }

  const conflicts: ConflitoAgenda[] = [];

  for (const d of existingDemandas) {
    if (candidate.exclude_demanda_id && d.id === candidate.exclude_demanda_id) continue;
    if (d.etapa === 'indeferido') continue;
    if ((d.data_evento || '').trim() !== targetDate) continue;

    const sameSpaceById =
      targetSpaceId !== null && d.espaco_id !== null && Number(targetSpaceId) === Number(d.espaco_id);
    const sameSpaceByName =
      targetSpaceNorm.length > 0 &&
      normalizeText(d.espaco_solicitado).length > 0 &&
      normalizeText(d.espaco_solicitado) === targetSpaceNorm;

    if (!sameSpaceById && !sameSpaceByName) continue;

    const existingStart = parseTimeToMinutes(d.horario_inicio);
    const existingEnd = parseTimeToMinutes(d.horario_fim);
    if (existingStart === null || existingEnd === null || existingStart >= existingEnd) continue;

    // Interval overlap: [startA, endA) intersects [startB, endB) iff startA < endB && startB < endA
    if (targetStart < existingEnd && existingStart < targetEnd) {
      conflicts.push({
        demanda_id: d.id,
        protocolo: d.protocolo,
        titulo_evento: d.titulo_evento,
        instituicao: d.instituicao,
        etapa: d.etapa,
        espaco_solicitado: d.espaco_solicitado,
        data_evento: d.data_evento,
        horario_inicio: d.horario_inicio,
        horario_fim: d.horario_fim,
        gestor_responsavel: d.gestor_responsavel,
      });
    }
  }

  return conflicts;
}

export interface DeadlineStatus {
  daysRemaining: number;
  status: 'ok' | 'warning' | 'overdue' | 'none';
  label: string;
}

export function calculateDeadlineStatus(
  deadlineIsoDate: string | null | undefined,
  referenceDate: Date = new Date(),
): DeadlineStatus {
  if (!deadlineIsoDate || !/^\d{4}-\d{2}-\d{2}/.test(deadlineIsoDate.trim())) {
    return { daysRemaining: 0, status: 'none', label: 'Sem prazo definido' };
  }
  const [y, m, d] = deadlineIsoDate.trim().slice(0, 10).split('-').map(Number);
  const deadlineUtc = Date.UTC(y, m - 1, d);
  const refUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const diffDays = Math.round((deadlineUtc - refUtc) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return {
      daysRemaining: diffDays,
      status: 'overdue',
      label: abs === 1 ? 'Vencido há 1 dia' : `Vencido há ${abs} dias`,
    };
  }
  if (diffDays === 0) {
    return { daysRemaining: 0, status: 'warning', label: 'Vence hoje' };
  }
  if (diffDays <= 2) {
    return {
      daysRemaining: diffDays,
      status: 'warning',
      label: diffDays === 1 ? 'Vence amanhã (1 dia)' : `Restam ${diffDays} dias`,
    };
  }
  return {
    daysRemaining: diffDays,
    status: 'ok',
    label: `Restam ${diffDays} dias`,
  };
}

export function addDaysIso(baseDate: Date, days: number): string {
  const copy = new Date(baseDate.getTime());
  copy.setDate(copy.getDate() + days);
  const y = copy.getFullYear();
  const m = String(copy.getMonth() + 1).padStart(2, '0');
  const d = String(copy.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoDateBr(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso.trim())) return 'Não informado';
  const [y, m, d] = iso.trim().slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function generateFormsChecklistMessage(
  demanda: Pick<
    Demanda,
    'protocolo' | 'numero_oficio' | 'instituicao' | 'proponente_nome' | 'titulo_evento' | 'prazo_resposta_forms'
  >,
  config: Pick<ConfiguracoesSistema, 'unidade_nome' | 'ms_forms_url' | 'mensagem_template_forms'>,
): {
  mensagem: string;
  checklist: string[];
} {
  const prazoBr = formatIsoDateBr(demanda.prazo_resposta_forms);
  const template =
    config.mensagem_template_forms ||
    `Prezado(a) {{proponente}},\n\nInformamos que o Ofício nº {{numero_oficio}} referente à solicitação "{{titulo_evento}}" ({{instituicao}}) recebeu aprovação inicial da Gerência da {{unidade}}.\n\nPara prosseguirmos com a análise técnica setorial e verificação definitiva de disponibilidade de agenda, solicitamos o preenchimento do Formulário de Cessão de Espaço até o dia {{prazo}}:\n\nLink do Formulário: {{forms_url}}\nProtocolo interno (informe no formulário): {{protocolo}}\n\nAtenciosamente,\nSecretaria — {{unidade}}`;

  const mensagem = template
    .replace(/\{\{proponente\}\}/g, demanda.proponente_nome || 'Proponente')
    .replace(/\{\{numero_oficio\}\}/g, demanda.numero_oficio || '-')
    .replace(/\{\{titulo_evento\}\}/g, demanda.titulo_evento || 'Solicitação de Cessão')
    .replace(/\{\{instituicao\}\}/g, demanda.instituicao || '-')
    .replace(/\{\{unidade\}\}/g, config.unidade_nome || 'Unidade')
    .replace(/\{\{prazo\}\}/g, prazoBr)
    .replace(/\{\{forms_url\}\}/g, config.ms_forms_url || 'https://forms.office.com/')
    .replace(/\{\{protocolo\}\}/g, demanda.protocolo || '-');

  const checklist = [
    `Confirmar e-mail/telefone do proponente (${demanda.proponente_nome})`,
    `Enviar o link oficial do Microsoft Forms informando o protocolo ${demanda.protocolo}`,
    `Reforçar o prazo limite de preenchimento: ${prazoBr}`,
    'Registrar o envio clicando em "Marcar Link Enviado" para iniciar a contagem regressiva',
  ];

  return { mensagem, checklist };
}

export function buildSiplanSummaryFields(
  demanda: Demanda,
  pareceres: ParecerSetorial[] = demanda.pareceres || [],
): {
  fields: SiplanField[];
  fullText: string;
} {
  const horario =
    demanda.horario_inicio && demanda.horario_fim
      ? `${demanda.horario_inicio} às ${demanda.horario_fim}`
      : demanda.horario_inicio || 'Não informado';

  const setoresEnvolvidos = pareceres
    .filter((p) => p.status !== 'pendente')
    .map((p) => {
      const st =
        p.status === 'favoravel'
          ? 'Favorável'
          : p.status === 'com_ressalvas'
            ? 'Com Ressalvas'
            : 'Inviável';
      const resp = p.responsavel ? ` (${p.responsavel})` : '';
      return `${p.setor}: ${st}${resp}`;
    });

  const recursosPartes: string[] = [];
  if (demanda.necessidades_ti_som) recursosPartes.push(`TI/Som: ${demanda.necessidades_ti_som}`);
  if (demanda.interesse_alimentacao) {
    recursosPartes.push(
      `Alimentação (A&B): ${demanda.detalhes_alimentacao || 'Sim — interesse sinalizado'}`,
    );
  }
  if (demanda.interesse_credenciamento) {
    recursosPartes.push(
      `Credenciamento: ${demanda.detalhes_credenciamento || 'Sim — interesse sinalizado'}`,
    );
  }
  for (const p of pareceres) {
    if (p.necessidades_tecnicas?.trim()) {
      recursosPartes.push(`${p.setor}: ${p.necessidades_tecnicas.trim()}`);
    }
  }

  const fields: SiplanField[] = [
    { key: 'protocolo_oficio', label: 'Protocolo / Ofício', value: `${demanda.protocolo} | Ofício ${demanda.numero_oficio}` },
    { key: 'titulo_evento', label: 'Título / Ação', value: demanda.titulo_evento },
    {
      key: 'instituicao',
      label: 'Instituição / Proponente',
      value: `${demanda.instituicao} — ${demanda.proponente_nome}${demanda.proponente_doc ? ` (${demanda.proponente_doc})` : ''}`,
    },
    { key: 'espaco', label: 'Espaço Físico', value: demanda.espaco_solicitado || 'A definir' },
    { key: 'data', label: 'Data do Evento', value: formatIsoDateBr(demanda.data_evento) },
    { key: 'horario', label: 'Horário', value: horario },
    {
      key: 'publico',
      label: 'Público Estimado',
      value: demanda.publico_estimado ? `${demanda.publico_estimado} pessoas` : 'Não informado',
    },
    {
      key: 'recursos',
      label: 'Recursos, TI/Som e Oportunidades',
      value: recursosPartes.length > 0 ? recursosPartes.join(' | ') : 'Sem demandas adicionais registradas',
    },
    {
      key: 'setores',
      label: 'Setores Envolvidos e Pareceres',
      value: setoresEnvolvidos.length > 0 ? setoresEnvolvidos.join('; ') : 'Nenhum parecer registrado',
    },
    {
      key: 'responsaveis',
      label: 'Ponto Focal / Responsáveis Finais',
      value: demanda.responsaveis_finais || demanda.gestor_responsavel || 'Não definido',
    },
  ];

  const fullText = [
    '=== RESUMO CONSOLIDADO PARA LANÇAMENTO NO SIPLAN ===',
    ...fields.map((f) => `${f.label}: ${f.value}`),
    demanda.retorno_oficial ? `Retorno ao Proponente: ${demanda.retorno_oficial}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { fields, fullText };
}

export function generateProtocolNumber(year: number, nextSeq: number): string {
  return `CES-${year}-${String(nextSeq).padStart(3, '0')}`;
}
