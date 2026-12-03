import type {
  ConfiguracoesSistema,
  ConflitoAgenda,
  Demanda,
  Espaco,
  FormsMapping,
  ParecerSetorial,
  ParsedFormsRow,
  SiplanField,
  StatusParecer,
} from '../shared/types';

export interface DashboardResponse {
  kpis: {
    oficiosPendentes: number;
    aguardandoForms: number;
    emValidacaoSetorial: number;
    prontosParaSiplan: number;
    lancadosSiplan: number;
    totalAtivas: number;
  };
  alertasPrazos: {
    demanda_id: number;
    protocolo: string;
    titulo_evento: string;
    instituicao: string;
    prazo_resposta_forms: string;
    gestor_responsavel: string;
    deadline: {
      daysRemaining: number;
      status: 'ok' | 'warning' | 'overdue' | 'none';
      label: string;
    };
  }[];
  conflitosDetectados: {
    demandaA: Pick<
      Demanda,
      | 'id'
      | 'protocolo'
      | 'titulo_evento'
      | 'espaco_solicitado'
      | 'data_evento'
      | 'horario_inicio'
      | 'horario_fim'
    >;
    demandaB: Pick<
      Demanda,
      | 'id'
      | 'protocolo'
      | 'titulo_evento'
      | 'espaco_solicitado'
      | 'data_evento'
      | 'horario_inicio'
      | 'horario_fim'
    >;
  }[];
}

export interface DemandaDetailResponse extends Demanda {
  conflitos: ConflitoAgenda[];
  checklist_forms: {
    mensagem: string;
    checklist: string[];
  };
  siplan_summary: {
    fields: SiplanField[];
    fullText: string;
  };
}

export interface ParseFormsResponse {
  headers: string[];
  suggestedMapping: FormsMapping;
  rows: ParsedFormsRow[];
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro na requisição (${res.status})`);
  }
  return data as T;
}

export const api = {
  getDashboard: () => request<DashboardResponse>('/api/dashboard'),

  getDemandas: (params?: {
    etapa?: string;
    gestor?: string;
    espaco?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.etapa) qs.set('etapa', params.etapa);
    if (params?.gestor) qs.set('gestor', params.gestor);
    if (params?.espaco) qs.set('espaco', params.espaco);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<Demanda[]>(`/api/demandas${suffix}`);
  },

  getDemanda: (id: number) => request<DemandaDetailResponse>(`/api/demandas/${id}`),

  createDemanda: (payload: Record<string, unknown>) =>
    request<Demanda>('/api/demandas', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateDemanda: (id: number, payload: Record<string, unknown>) =>
    request<Demanda>(`/api/demandas/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteDemanda: (id: number) =>
    request<{ ok: boolean }>(`/api/demandas/${id}`, { method: 'DELETE' }),

  assumirDemanda: (id: number, gestor: string) =>
    request<Demanda>(`/api/demandas/${id}/assumir`, {
      method: 'POST',
      body: JSON.stringify({ gestor }),
    }),

  decisaoGerencia: (
    id: number,
    payload: {
      decisao: 'aprovado' | 'indeferido';
      justificativa: string;
      prazo_dias?: number;
      autor: string;
    },
  ) =>
    request<DemandaDetailResponse>(`/api/demandas/${id}/decisao-gerencia`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  marcarFormsEnviado: (
    id: number,
    payload: { prazo_resposta_forms?: string; autor: string },
  ) =>
    request<Demanda>(`/api/demandas/${id}/marcar-forms-enviado`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveParecer: (
    demandaId: number,
    setor: string,
    payload: {
      status: StatusParecer;
      observacoes: string;
      necessidades_tecnicas: string;
      responsavel: string;
    },
  ) =>
    request<ParecerSetorial[]>(
      `/api/demandas/${demandaId}/pareceres/${encodeURIComponent(setor)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),

  confirmarSiplan: (
    id: number,
    payload: {
      lancado_siplan: boolean;
      data_lancamento_siplan?: string;
      responsavel_siplan?: string;
      codigo_siplan?: string;
    },
  ) =>
    request<Demanda>(`/api/demandas/${id}/siplan`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkConflicts: (params: {
    espaco_id?: number | null;
    espaco_solicitado?: string;
    data_evento: string;
    horario_inicio: string;
    horario_fim: string;
    exclude_id?: number | null;
  }) => {
    const qs = new URLSearchParams();
    if (params.espaco_id) qs.set('espaco_id', String(params.espaco_id));
    if (params.espaco_solicitado) qs.set('espaco_solicitado', params.espaco_solicitado);
    qs.set('data_evento', params.data_evento);
    qs.set('horario_inicio', params.horario_inicio);
    qs.set('horario_fim', params.horario_fim);
    if (params.exclude_id) qs.set('exclude_id', String(params.exclude_id));
    return request<{ disponivel: boolean; conflitos: ConflitoAgenda[] }>(
      `/api/agenda/conflitos?${qs.toString()}`,
    );
  },

  parseFormsSpreadsheet: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<ParseFormsResponse>('/api/import/forms/parse', {
      method: 'POST',
      body: fd,
    });
  },

  commitFormsImport: (payload: {
    items: { demandaId: number | null; mapped: ParsedFormsRow['mapped'] }[];
    autor: string;
  }) =>
    request<{
      imported: number;
      resultados: { protocolo: string; acao: 'vinculado' | 'criado'; id: number }[];
    }>('/api/import/forms/commit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testWebhook: (payload: Record<string, unknown>) =>
    request<{
      ok: boolean;
      acao: 'vinculado' | 'criado';
      demanda_id: number;
      protocolo: string;
      conflitos: ConflitoAgenda[];
    }>('/api/webhook/forms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEspacos: () => request<Espaco[]>('/api/espacos'),

  createEspaco: (payload: {
    nome: string;
    capacidade: number;
    localizacao: string;
    recursos_padrao: string;
  }) =>
    request<Espaco>('/api/espacos', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateEspaco: (id: number, payload: Partial<Espaco>) =>
    request<Espaco>(`/api/espacos/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteEspaco: (id: number) =>
    request<{ ok: boolean }>(`/api/espacos/${id}`, { method: 'DELETE' }),

  getConfiguracoes: () => request<ConfiguracoesSistema>('/api/configuracoes'),

  updateConfiguracoes: (payload: Partial<ConfiguracoesSistema>) =>
    request<ConfiguracoesSistema>('/api/configuracoes', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
