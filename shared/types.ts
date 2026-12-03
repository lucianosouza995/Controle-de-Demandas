export type EtapaDemanda =
  | 'recebimento_oficio'
  | 'analise_gerencia'
  | 'aguardando_formulario'
  | 'triagem_setorial'
  | 'definicao_retorno'
  | 'pronto_siplan'
  | 'indeferido';

export type DecisaoGerencia = 'pendente' | 'aprovado' | 'indeferido';

export type StatusParecer = 'pendente' | 'favoravel' | 'com_ressalvas' | 'inviavel';

export type OrigemForms = 'manual' | 'excel' | 'webhook';

export interface Espaco {
  id: number;
  nome: string;
  capacidade: number;
  localizacao: string;
  recursos_padrao: string;
  ativo: number;
  created_at: string;
}

export interface ParecerSetorial {
  id: number;
  demanda_id: number;
  setor: string;
  status: StatusParecer;
  observacoes: string;
  necessidades_tecnicas: string;
  responsavel: string;
  updated_at: string;
}

export interface HistoricoLog {
  id: number;
  demanda_id: number;
  acao: string;
  detalhes: string;
  autor: string;
  created_at: string;
}

export interface Demanda {
  id: number;
  protocolo: string;
  numero_oficio: string;
  instituicao: string;
  proponente_nome: string;
  proponente_doc: string;
  contato_email: string;
  contato_telefone: string;
  titulo_evento: string;
  resumo_pedido: string;
  data_recebimento: string;
  anexo_oficio_url: string;
  etapa: EtapaDemanda;
  gestor_responsavel: string;
  decisao_gerencia: DecisaoGerencia;
  justificativa_gerencia: string;
  data_envio_forms: string;
  prazo_resposta_forms: string;
  forms_recebido: number;
  forms_origem: OrigemForms | '';
  espaco_id: number | null;
  espaco_solicitado: string;
  data_evento: string;
  horario_inicio: string;
  horario_fim: string;
  publico_estimado: number | null;
  necessidades_ti_som: string;
  interesse_alimentacao: number;
  detalhes_alimentacao: string;
  interesse_credenciamento: number;
  detalhes_credenciamento: string;
  observacoes_forms: string;
  retorno_oficial: string;
  data_retorno_proponente: string;
  prazo_execucao: string;
  responsaveis_finais: string;
  lancado_siplan: number;
  data_lancamento_siplan: string;
  responsavel_siplan: string;
  codigo_siplan: string;
  created_at: string;
  updated_at: string;
  pareceres?: ParecerSetorial[];
  historico?: HistoricoLog[];
  conflitos_count?: number;
}

export interface ConflitoAgenda {
  demanda_id: number;
  protocolo: string;
  titulo_evento: string;
  instituicao: string;
  etapa: EtapaDemanda;
  espaco_solicitado: string;
  data_evento: string;
  horario_inicio: string;
  horario_fim: string;
  gestor_responsavel: string;
}

export interface ConfiguracoesSistema {
  unidade_nome: string;
  ms_forms_url: string;
  prazo_padrao_forms_dias: number;
  setores: string[];
  gestores: string[];
  mensagem_template_forms: string;
}

export interface FormsMapping {
  protocolo?: string;
  numero_oficio?: string;
  instituicao?: string;
  proponente_nome?: string;
  proponente_doc?: string;
  contato_email?: string;
  contato_telefone?: string;
  titulo_evento?: string;
  espaco_solicitado?: string;
  data_evento?: string;
  horario_inicio?: string;
  horario_fim?: string;
  publico_estimado?: string;
  necessidades_ti_som?: string;
  interesse_alimentacao?: string;
  detalhes_alimentacao?: string;
  interesse_credenciamento?: string;
  detalhes_credenciamento?: string;
  observacoes_forms?: string;
}

export interface ParsedFormsRow {
  rowIndex: number;
  raw: Record<string, string>;
  mapped: {
    protocolo: string;
    numero_oficio: string;
    instituicao: string;
    proponente_nome: string;
    proponente_doc: string;
    contato_email: string;
    contato_telefone: string;
    titulo_evento: string;
    espaco_solicitado: string;
    data_evento: string;
    horario_inicio: string;
    horario_fim: string;
    publico_estimado: number | null;
    necessidades_ti_som: string;
    interesse_alimentacao: boolean;
    detalhes_alimentacao: string;
    interesse_credenciamento: boolean;
    detalhes_credenciamento: string;
    observacoes_forms: string;
  };
  suggestedDemandaId: number | null;
  conflitos: ConflitoAgenda[];
}

export interface SiplanField {
  key: string;
  label: string;
  value: string;
}

export const ETAPAS_ORDEM: {
  id: EtapaDemanda;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'recebimento_oficio',
    label: '1. Recebimento de Ofício',
    shortLabel: 'Recebimento',
    description: 'Cadastro inicial pela Secretaria com dados do ofício',
  },
  {
    id: 'analise_gerencia',
    label: '2. Análise da Gerência',
    shortLabel: 'Análise Gerência',
    description: 'Aprovação inicial e geração do checklist de envio do Forms',
  },
  {
    id: 'aguardando_formulario',
    label: '3. Aguardando Formulário',
    shortLabel: 'Aguardando Forms',
    description: 'Link enviado ao proponente com contagem de prazo',
  },
  {
    id: 'triagem_setorial',
    label: '4. Triagem Setorial',
    shortLabel: 'Triagem Setorial',
    description: 'Validação paralela multi-setor e checagem de agenda',
  },
  {
    id: 'definicao_retorno',
    label: '5. Definição e Retorno',
    shortLabel: 'Definição/Retorno',
    description: 'Consolidação dos pareceres e retorno oficial ao proponente',
  },
  {
    id: 'pronto_siplan',
    label: '6. Pronto para Siplan',
    shortLabel: 'Pronto Siplan',
    description: 'Resumo consolidado e confirmação de lançamento no Siplan',
  },
];

export const ETAPA_LABELS: Record<EtapaDemanda, string> = {
  recebimento_oficio: 'Recebimento de Ofício',
  analise_gerencia: 'Análise da Gerência',
  aguardando_formulario: 'Aguardando Formulário',
  triagem_setorial: 'Triagem Setorial',
  definicao_retorno: 'Definição e Retorno',
  pronto_siplan: 'Pronto para Siplan',
  indeferido: 'Indeferido',
};

export const PARECER_LABELS: Record<StatusParecer, string> = {
  pendente: 'Pendente',
  favoravel: 'Favorável',
  com_ressalvas: 'Com Ressalvas',
  inviavel: 'Inviável',
};
