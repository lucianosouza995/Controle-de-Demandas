import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type { ConfiguracoesSistema } from '../shared/types.ts';
import { addDaysIso } from './logic.ts';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'cessao_espacos.db');

export const DEFAULT_SETORES = [
  'Gerência',
  'Programação',
  'Alimentação',
  'Credenciamento',
  'Infraestrutura/TI',
  'Manutenção',
];

export const DEFAULT_GESTORES = [
  'Ana Paula Ribeiro (Gerência)',
  'Carlos Eduardo Lima (Programação)',
  'Fernanda Costa (Secretaria)',
  'Marcos Vinícius Rocha (Infraestrutura/TI)',
  'Juliana Martins (Alimentação)',
  'Roberto Alves (Credenciamento)',
];

export const DEFAULT_TEMPLATE_MENSAGEM = `Prezado(a) {{proponente}},

Informamos que o Ofício nº {{numero_oficio}} referente à solicitação "{{titulo_evento}}" ({{instituicao}}) recebeu aprovação inicial da Gerência da {{unidade}}.

Para prosseguirmos com a análise técnica setorial e confirmação de agenda, solicitamos o preenchimento do Formulário de Cessão de Espaço até o dia {{prazo}}:

Link oficial do Formulário: {{forms_url}}
Protocolo interno (informe no campo Protocolo): {{protocolo}}

Qualquer dúvida, nossa Secretaria permanece à disposição.

Atenciosamente,
Secretaria — {{unidade}}`;

export function createDatabase(dbPath?: string): Database.Database {
  const resolvedPath = dbPath || process.env.SQLITE_DB_PATH || DEFAULT_DB_PATH;
  if (resolvedPath !== ':memory:') {
    const dir = path.dirname(resolvedPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(resolvedPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);
  seedDatabaseIfEmpty(db);

  return db;
}

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS espacos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      capacidade INTEGER NOT NULL DEFAULT 0,
      localizacao TEXT NOT NULL DEFAULT '',
      recursos_padrao TEXT NOT NULL DEFAULT '',
      ativo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS demandas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      protocolo TEXT NOT NULL UNIQUE,
      numero_oficio TEXT NOT NULL,
      instituicao TEXT NOT NULL,
      proponente_nome TEXT NOT NULL,
      proponente_doc TEXT NOT NULL DEFAULT '',
      contato_email TEXT NOT NULL DEFAULT '',
      contato_telefone TEXT NOT NULL DEFAULT '',
      titulo_evento TEXT NOT NULL,
      resumo_pedido TEXT NOT NULL,
      data_recebimento TEXT NOT NULL,
      anexo_oficio_url TEXT NOT NULL DEFAULT '',
      etapa TEXT NOT NULL DEFAULT 'recebimento_oficio',
      gestor_responsavel TEXT NOT NULL DEFAULT '',
      decisao_gerencia TEXT NOT NULL DEFAULT 'pendente',
      justificativa_gerencia TEXT NOT NULL DEFAULT '',
      data_envio_forms TEXT NOT NULL DEFAULT '',
      prazo_resposta_forms TEXT NOT NULL DEFAULT '',
      forms_recebido INTEGER NOT NULL DEFAULT 0,
      forms_origem TEXT NOT NULL DEFAULT '',
      espaco_id INTEGER REFERENCES espacos(id) ON DELETE SET NULL,
      espaco_solicitado TEXT NOT NULL DEFAULT '',
      data_evento TEXT NOT NULL DEFAULT '',
      horario_inicio TEXT NOT NULL DEFAULT '',
      horario_fim TEXT NOT NULL DEFAULT '',
      publico_estimado INTEGER,
      necessidades_ti_som TEXT NOT NULL DEFAULT '',
      interesse_alimentacao INTEGER NOT NULL DEFAULT 0,
      detalhes_alimentacao TEXT NOT NULL DEFAULT '',
      interesse_credenciamento INTEGER NOT NULL DEFAULT 0,
      detalhes_credenciamento TEXT NOT NULL DEFAULT '',
      observacoes_forms TEXT NOT NULL DEFAULT '',
      retorno_oficial TEXT NOT NULL DEFAULT '',
      data_retorno_proponente TEXT NOT NULL DEFAULT '',
      prazo_execucao TEXT NOT NULL DEFAULT '',
      responsaveis_finais TEXT NOT NULL DEFAULT '',
      lancado_siplan INTEGER NOT NULL DEFAULT 0,
      data_lancamento_siplan TEXT NOT NULL DEFAULT '',
      responsavel_siplan TEXT NOT NULL DEFAULT '',
      codigo_siplan TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS pareceres_setoriais (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      demanda_id INTEGER NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
      setor TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pendente',
      observacoes TEXT NOT NULL DEFAULT '',
      necessidades_tecnicas TEXT NOT NULL DEFAULT '',
      responsavel TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      UNIQUE(demanda_id, setor)
    );

    CREATE TABLE IF NOT EXISTS historico_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      demanda_id INTEGER NOT NULL REFERENCES demandas(id) ON DELETE CASCADE,
      acao TEXT NOT NULL,
      detalhes TEXT NOT NULL DEFAULT '',
      autor TEXT NOT NULL DEFAULT 'Sistema',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS configuracoes (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_demandas_etapa ON demandas(etapa);
    CREATE INDEX IF NOT EXISTS idx_demandas_agenda ON demandas(data_evento, espaco_id);
    CREATE INDEX IF NOT EXISTS idx_pareceres_demanda ON pareceres_setoriais(demanda_id);
    CREATE INDEX IF NOT EXISTS idx_historico_demanda ON historico_logs(demanda_id);
  `);
}

export function getConfiguracoes(db: Database.Database): ConfiguracoesSistema {
  const rows = db.prepare('SELECT chave, valor FROM configuracoes').all() as {
    chave: string;
    valor: string;
  }[];
  const map = new Map(rows.map((r) => [r.chave, r.valor]));

  let setores = DEFAULT_SETORES;
  try {
    if (map.has('setores_json')) {
      const parsed = JSON.parse(map.get('setores_json')!);
      if (Array.isArray(parsed) && parsed.length > 0) setores = parsed;
    }
  } catch {
    setores = DEFAULT_SETORES;
  }

  let gestores = DEFAULT_GESTORES;
  try {
    if (map.has('gestores_json')) {
      const parsed = JSON.parse(map.get('gestores_json')!);
      if (Array.isArray(parsed) && parsed.length > 0) gestores = parsed;
    }
  } catch {
    gestores = DEFAULT_GESTORES;
  }

  return {
    unidade_nome: map.get('unidade_nome') || 'Unidade Centro — Operações & Parcerias',
    ms_forms_url:
      map.get('ms_forms_url') ||
      'https://forms.office.com/r/cessao-espacos-parcerias-oficial',
    prazo_padrao_forms_dias: Number(map.get('prazo_padrao_forms_dias') || 5),
    setores,
    gestores,
    mensagem_template_forms:
      map.get('mensagem_template_forms') || DEFAULT_TEMPLATE_MENSAGEM,
  };
}

export function ensureSectorOpinionsForDemanda(
  db: Database.Database,
  demandaId: number,
  setores?: string[],
): void {
  const list = setores || getConfiguracoes(db).setores;
  const insert = db.prepare(
    `INSERT OR IGNORE INTO pareceres_setoriais (demanda_id, setor, status) VALUES (?, ?, 'pendente')`,
  );
  for (const setor of list) {
    insert.run(demandaId, setor);
  }
}

function seedDatabaseIfEmpty(db: Database.Database): void {
  const configCount = (
    db.prepare('SELECT COUNT(*) as total FROM configuracoes').get() as { total: number }
  ).total;

  if (configCount === 0) {
    const upsertConfig = db.prepare(
      'INSERT OR REPLACE INTO configuracoes (chave, valor) VALUES (?, ?)',
    );
    upsertConfig.run('unidade_nome', 'Unidade Centro — Operações & Parcerias');
    upsertConfig.run(
      'ms_forms_url',
      'https://forms.office.com/r/cessao-espacos-parcerias-oficial',
    );
    upsertConfig.run('prazo_padrao_forms_dias', '5');
    upsertConfig.run('setores_json', JSON.stringify(DEFAULT_SETORES));
    upsertConfig.run('gestores_json', JSON.stringify(DEFAULT_GESTORES));
    upsertConfig.run('mensagem_template_forms', DEFAULT_TEMPLATE_MENSAGEM);
  }

  const espacosCount = (
    db.prepare('SELECT COUNT(*) as total FROM espacos').get() as { total: number }
  ).total;

  if (espacosCount === 0) {
    const insertEspaco = db.prepare(
      'INSERT INTO espacos (nome, capacidade, localizacao, recursos_padrao, ativo) VALUES (?, ?, ?, ?, 1)',
    );
    insertEspaco.run(
      'Auditório Principal',
      240,
      'Bloco A — Térreo',
      'Palco, 4 microfones sem fio, projetor 4K, mesa de som 16 canais, cabine de tradução',
    );
    insertEspaco.run(
      'Ginásio Poliesportivo',
      650,
      'Bloco C — Anexo Esportivo',
      'Quadra oficial, placar eletrônico, som ambiente, vestiários e arquibancada retrátil',
    );
    insertEspaco.run(
      'Sala Multiuso 01',
      60,
      'Bloco B — 1º Andar',
      'Mesas modulares, TV 75", lousa interativa, Wi-Fi corporativo dedicado',
    );
    insertEspaco.run(
      'Área de Convivência',
      300,
      'Praça Central Coberta',
      'Pontos de energia 220V, acesso à comedoria/lanchonete, iluminação cênica',
    );
    insertEspaco.run(
      'Teatro de Bolso',
      110,
      'Bloco A — 2º Andar',
      'Iluminação teatral, camarins duplos, sistema de áudio PA, ar-condicionado central',
    );
  }

  const demandasCount = (
    db.prepare('SELECT COUNT(*) as total FROM demandas').get() as { total: number }
  ).total;

  if (demandasCount > 0) return;

  const espacos = db.prepare('SELECT id, nome FROM espacos').all() as { id: number; nome: string }[];
  const espacoMap = new Map(espacos.map((e) => [e.nome, e.id]));

  const today = new Date();
  const dMinus4 = addDaysIso(today, -4);
  const dMinus2 = addDaysIso(today, -2);
  const dMinus1 = addDaysIso(today, -1);
  const dToday = addDaysIso(today, 0);
  const dPlus1 = addDaysIso(today, 1);
  const dPlus3 = addDaysIso(today, 3);
  const dPlus12 = addDaysIso(today, 12);
  const dPlus15 = addDaysIso(today, 15);
  const dPlus22 = addDaysIso(today, 22);
  const dPlus28 = addDaysIso(today, 28);

  const insertDemanda = db.prepare(`
    INSERT INTO demandas (
      protocolo, numero_oficio, instituicao, proponente_nome, proponente_doc,
      contato_email, contato_telefone, titulo_evento, resumo_pedido, data_recebimento,
      anexo_oficio_url, etapa, gestor_responsavel, decisao_gerencia, justificativa_gerencia,
      data_envio_forms, prazo_resposta_forms, forms_recebido, forms_origem,
      espaco_id, espaco_solicitado, data_evento, horario_inicio, horario_fim,
      publico_estimado, necessidades_ti_som, interesse_alimentacao, detalhes_alimentacao,
      interesse_credenciamento, detalhes_credenciamento, observacoes_forms,
      retorno_oficial, data_retorno_proponente, prazo_execucao, responsaveis_finais,
      lancado_siplan, data_lancamento_siplan, responsavel_siplan, codigo_siplan
    ) VALUES (
      @protocolo, @numero_oficio, @instituicao, @proponente_nome, @proponente_doc,
      @contato_email, @contato_telefone, @titulo_evento, @resumo_pedido, @data_recebimento,
      @anexo_oficio_url, @etapa, @gestor_responsavel, @decisao_gerencia, @justificativa_gerencia,
      @data_envio_forms, @prazo_resposta_forms, @forms_recebido, @forms_origem,
      @espaco_id, @espaco_solicitado, @data_evento, @horario_inicio, @horario_fim,
      @publico_estimado, @necessidades_ti_som, @interesse_alimentacao, @detalhes_alimentacao,
      @interesse_credenciamento, @detalhes_credenciamento, @observacoes_forms,
      @retorno_oficial, @data_retorno_proponente, @prazo_execucao, @responsaveis_finais,
      @lancado_siplan, @data_lancamento_siplan, @responsavel_siplan, @codigo_siplan
    )
  `);

  const insertLog = db.prepare(
    'INSERT INTO historico_logs (demanda_id, acao, detalhes, autor) VALUES (?, ?, ?, ?)',
  );
  const updateParecer = db.prepare(`
    UPDATE pareceres_setoriais
    SET status = ?, observacoes = ?, necessidades_tecnicas = ?, responsavel = ?, updated_at = datetime('now', 'localtime')
    WHERE demanda_id = ? AND setor = ?
  `);

  const seedItems = [
    {
      protocolo: 'CES-2026-001',
      numero_oficio: 'OF-042/2026-ACIC',
      instituicao: 'Associação Comercial e Industrial',
      proponente_nome: 'Helena Vasconcelos',
      proponente_doc: '12.345.678/0001-90',
      contato_email: 'helena@acic.org.br',
      contato_telefone: '(11) 99412-8801',
      titulo_evento: 'Fórum Regional de Comércio e Inovação',
      resumo_pedido:
        'Solicitação de cessão do Auditório Principal para painel com lideranças locais do varejo e apresentação de indicadores econômicos.',
      data_recebimento: dToday,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-042-2026-ACIC.pdf',
      etapa: 'recebimento_oficio',
      gestor_responsavel: '',
      decisao_gerencia: 'pendente',
      justificativa_gerencia: '',
      data_envio_forms: '',
      prazo_resposta_forms: '',
      forms_recebido: 0,
      forms_origem: '',
      espaco_id: espacoMap.get('Auditório Principal') ?? null,
      espaco_solicitado: 'Auditório Principal',
      data_evento: dPlus28,
      horario_inicio: '09:00',
      horario_fim: '13:00',
      publico_estimado: 190,
      necessidades_ti_som: '',
      interesse_alimentacao: 0,
      detalhes_alimentacao: '',
      interesse_credenciamento: 0,
      detalhes_credenciamento: '',
      observacoes_forms: '',
      retorno_oficial: '',
      data_retorno_proponente: '',
      prazo_execucao: '',
      responsaveis_finais: '',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
    {
      protocolo: 'CES-2026-002',
      numero_oficio: 'OF-118/2026-SINDCOM',
      instituicao: 'Sindicato dos Comerciários',
      proponente_nome: 'Ricardo Nogueira',
      proponente_doc: '23.890.111/0001-44',
      contato_email: 'ricardo.nogueira@sindcom.org.br',
      contato_telefone: '(11) 98123-7745',
      titulo_evento: 'Encontro de Saúde e Qualidade de Vida no Trabalho',
      resumo_pedido:
        'Parceria institucional para palestras sobre ergonomia e saúde mental voltadas a trabalhadores do comércio.',
      data_recebimento: dMinus2,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-118-2026-SINDCOM.pdf',
      etapa: 'analise_gerencia',
      gestor_responsavel: 'Ana Paula Ribeiro (Gerência)',
      decisao_gerencia: 'pendente',
      justificativa_gerencia: '',
      data_envio_forms: '',
      prazo_resposta_forms: '',
      forms_recebido: 0,
      forms_origem: '',
      espaco_id: espacoMap.get('Sala Multiuso 01') ?? null,
      espaco_solicitado: 'Sala Multiuso 01',
      data_evento: dPlus22,
      horario_inicio: '14:00',
      horario_fim: '18:00',
      publico_estimado: 55,
      necessidades_ti_som: '',
      interesse_alimentacao: 0,
      detalhes_alimentacao: '',
      interesse_credenciamento: 0,
      detalhes_credenciamento: '',
      observacoes_forms: '',
      retorno_oficial: '',
      data_retorno_proponente: '',
      prazo_execucao: '',
      responsaveis_finais: '',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
    {
      protocolo: 'CES-2026-003',
      numero_oficio: 'OF-089/2026-SEDUC',
      instituicao: 'Secretaria Municipal de Educação',
      proponente_nome: 'Carla Mendes',
      proponente_doc: '45.123.890/0001-12',
      contato_email: 'carla.mendes@educacao.gov.br',
      contato_telefone: '(11) 98765-4321',
      titulo_evento: 'Seminário Municipal de Leitura e Mediação',
      resumo_pedido:
        'Solicitação de auditório para formação continuada de professores da rede pública com mesa-redonda e oficinas.',
      data_recebimento: dMinus4,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-089-2026-SEDUC.pdf',
      etapa: 'aguardando_formulario',
      gestor_responsavel: 'Fernanda Costa (Secretaria)',
      decisao_gerencia: 'aprovado',
      justificativa_gerencia: 'Alinhado às diretrizes culturais e educacionais da unidade.',
      data_envio_forms: dMinus2,
      prazo_resposta_forms: dPlus1,
      forms_recebido: 0,
      forms_origem: '',
      espaco_id: espacoMap.get('Auditório Principal') ?? null,
      espaco_solicitado: 'Auditório Principal',
      data_evento: dPlus15,
      horario_inicio: '08:30',
      horario_fim: '17:00',
      publico_estimado: 180,
      necessidades_ti_som: '',
      interesse_alimentacao: 0,
      detalhes_alimentacao: '',
      interesse_credenciamento: 0,
      detalhes_credenciamento: '',
      observacoes_forms: '',
      retorno_oficial: '',
      data_retorno_proponente: '',
      prazo_execucao: '',
      responsaveis_finais: '',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
    {
      protocolo: 'CES-2026-004',
      numero_oficio: 'OF-201/2026-COOP',
      instituicao: 'Cooperativa Cultural Paulista',
      proponente_nome: 'Diego Ferreira',
      proponente_doc: '34.567.890/0001-55',
      contato_email: 'diego@coopcultural.org',
      contato_telefone: '(11) 97721-3344',
      titulo_evento: 'Mostra de Cinema Independente e Debate',
      resumo_pedido:
        'Exibição de 3 curtas-metragens seguida de roda de conversa aberta ao público com entrada gratuita.',
      data_recebimento: dMinus4,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-201-2026-COOP.pdf',
      etapa: 'aguardando_formulario',
      gestor_responsavel: 'Carlos Eduardo Lima (Programação)',
      decisao_gerencia: 'aprovado',
      justificativa_gerencia: 'Parceria cultural gratuita; aguarda detalhamento técnico via Forms.',
      data_envio_forms: dMinus4,
      prazo_resposta_forms: dMinus1, // Vencido! Gera alerta real no Dashboard
      forms_recebido: 0,
      forms_origem: '',
      espaco_id: espacoMap.get('Teatro de Bolso') ?? null,
      espaco_solicitado: 'Teatro de Bolso',
      data_evento: dPlus22,
      horario_inicio: '18:30',
      horario_fim: '21:30',
      publico_estimado: 100,
      necessidades_ti_som: '',
      interesse_alimentacao: 0,
      detalhes_alimentacao: '',
      interesse_credenciamento: 0,
      detalhes_credenciamento: '',
      observacoes_forms: '',
      retorno_oficial: '',
      data_retorno_proponente: '',
      prazo_execucao: '',
      responsaveis_finais: '',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
    {
      protocolo: 'CES-2026-005',
      numero_oficio: 'OF-156/2026-FESP',
      instituicao: 'Federação Estadual de Esportes Adaptados',
      proponente_nome: 'Patrícia Alencar',
      proponente_doc: '56.789.012/0001-33',
      contato_email: 'patricia@fesp.org.br',
      contato_telefone: '(11) 99543-1209',
      titulo_evento: 'Festival Regional de Basquete em Cadeira de Rodas',
      resumo_pedido:
        'Uso do Ginásio Poliesportivo para etapa classificatória regional com participação de 6 equipes e público familiar.',
      data_recebimento: dMinus4,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-156-2026-FESP.pdf',
      etapa: 'triagem_setorial',
      gestor_responsavel: 'Carlos Eduardo Lima (Programação)',
      decisao_gerencia: 'aprovado',
      justificativa_gerencia: 'Alta aderência ao programa de esportes inclusivos.',
      data_envio_forms: dMinus4,
      prazo_resposta_forms: dToday,
      forms_recebido: 1,
      forms_origem: 'excel',
      espaco_id: espacoMap.get('Ginásio Poliesportivo') ?? null,
      espaco_solicitado: 'Ginásio Poliesportivo',
      data_evento: dPlus12,
      horario_inicio: '08:00',
      horario_fim: '17:00',
      publico_estimado: 420,
      necessidades_ti_som: 'Placar eletrônico, 2 microfones com pedestal, ponto de rede para súmula digital',
      interesse_alimentacao: 1,
      detalhes_alimentacao: 'Operação de lanchonete aberta ao público e kits lanche para 70 atletas (orçamento)',
      interesse_credenciamento: 1,
      detalhes_credenciamento: 'Posto itinerante de credenciamento para familiares na entrada do ginásio',
      observacoes_forms: 'Necessário acesso de ambulância pelo portão lateral às 07h30.',
      retorno_oficial: '',
      data_retorno_proponente: '',
      prazo_execucao: '',
      responsaveis_finais: '',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
    {
      protocolo: 'CES-2026-006',
      numero_oficio: 'OF-162/2026-UNIV',
      instituicao: 'Universidade Estadual — Depto. de Tecnologia',
      proponente_nome: 'Prof. Gustavo Henrique',
      proponente_doc: '67.890.123/0001-77',
      contato_email: 'gustavo.h@univ.edu.br',
      contato_telefone: '(11) 99110-5588',
      titulo_evento: 'Simpósio de Robótica Educacional e IA',
      resumo_pedido:
        'Palestras técnicas no Auditório Principal e exposição de protótipos com escolas parceiras.',
      data_recebimento: dMinus4,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-162-2026-UNIV.pdf',
      etapa: 'triagem_setorial',
      gestor_responsavel: '',
      decisao_gerencia: 'aprovado',
      justificativa_gerencia: 'Evento gratuito aberto à comunidade; avaliar carga elétrica com manutenção.',
      data_envio_forms: dMinus4,
      prazo_resposta_forms: dToday,
      forms_recebido: 1,
      forms_origem: 'webhook',
      espaco_id: espacoMap.get('Auditório Principal') ?? null,
      espaco_solicitado: 'Auditório Principal',
      data_evento: dPlus15, // Conflito intencional com CES-2026-003 (Auditório Principal, dPlus15, 08:30-17:00 vs 13:00-18:00)!
      horario_inicio: '13:00',
      horario_fim: '18:00',
      publico_estimado: 210,
      necessidades_ti_som: 'Link dedicado 500Mbps, 3 notebooks de apoio, projeção dupla HDMI',
      interesse_alimentacao: 1,
      detalhes_alimentacao: 'Coffee break às 15h30 na saída do auditório',
      interesse_credenciamento: 0,
      detalhes_credenciamento: '',
      observacoes_forms: 'Recebido automaticamente via Power Automate.',
      retorno_oficial: '',
      data_retorno_proponente: '',
      prazo_execucao: '',
      responsaveis_finais: '',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
    {
      protocolo: 'CES-2026-007',
      numero_oficio: 'OF-104/2026-CRAS',
      instituicao: 'Conselho Regional de Assistência Social',
      proponente_nome: 'Sônia Maria Duarte',
      proponente_doc: '78.901.234/0001-22',
      contato_email: 'sonia.duarte@cras.org.br',
      contato_telefone: '(11) 98332-9900',
      titulo_evento: 'Encontro Intersetorial de Redes de Proteção',
      resumo_pedido:
        'Reunião ampliada de técnicos sociais e gestores municipais para alinhamento do calendário anual.',
      data_recebimento: dMinus4,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-104-2026-CRAS.pdf',
      etapa: 'definicao_retorno',
      gestor_responsavel: 'Ana Paula Ribeiro (Gerência)',
      decisao_gerencia: 'aprovado',
      justificativa_gerencia: 'Parceria consolidada de interesse público.',
      data_envio_forms: dMinus4,
      prazo_resposta_forms: dMinus2,
      forms_recebido: 1,
      forms_origem: 'excel',
      espaco_id: espacoMap.get('Área de Convivência') ?? null,
      espaco_solicitado: 'Área de Convivência',
      data_evento: dPlus12,
      horario_inicio: '14:00',
      horario_fim: '17:30',
      publico_estimado: 150,
      necessidades_ti_som: 'Caixa de som ativa com 2 microfones sem fio e telão móvel',
      interesse_alimentacao: 1,
      detalhes_alimentacao: 'Serviço de café e água mineral pela comedoria interna',
      interesse_credenciamento: 1,
      detalhes_credenciamento: 'Divulgação de credenciamento pleno aos participantes',
      observacoes_forms: 'Acessibilidade total confirmada no térreo.',
      retorno_oficial: 'Aprovado com adequação de montagem a partir das 13h00. Aguardando confirmação final do termo de cessão.',
      data_retorno_proponente: dToday,
      prazo_execucao: dPlus3,
      responsaveis_finais: 'Ana Paula Ribeiro (Coordenação) e Marcos Vinícius Rocha (TI/Som)',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
    {
      protocolo: 'CES-2026-008',
      numero_oficio: 'OF-077/2026-SEBRAE',
      instituicao: 'Sebrae Regional — Escritório Centro',
      proponente_nome: 'Eduardo Santoro',
      proponente_doc: '00.330.845/0001-45',
      contato_email: 'eduardo.santoro@sebrae.com.br',
      contato_telefone: '(11) 99600-4411',
      titulo_evento: 'Oficina Prática de Gestão Financeira para MEIs',
      resumo_pedido:
        'Capacitação gratuita para microempreendedores individuais da região central em parceria com a unidade.',
      data_recebimento: dMinus4,
      anexo_oficio_url: 'https://intranet.local/oficios/OF-077-2026-SEBRAE.pdf',
      etapa: 'pronto_siplan',
      gestor_responsavel: 'Carlos Eduardo Lima (Programação)',
      decisao_gerencia: 'aprovado',
      justificativa_gerencia: 'Parceria estratégica com contrapartida de divulgação e credenciamento.',
      data_envio_forms: dMinus4,
      prazo_resposta_forms: dMinus2,
      forms_recebido: 1,
      forms_origem: 'excel',
      espaco_id: espacoMap.get('Sala Multiuso 01') ?? null,
      espaco_solicitado: 'Sala Multiuso 01',
      data_evento: dPlus15,
      horario_inicio: '09:00',
      horario_fim: '12:30',
      publico_estimado: 50,
      necessidades_ti_som: 'TV 75" HDMI, flipchart, acesso Wi-Fi visitantes',
      interesse_alimentacao: 1,
      detalhes_alimentacao: 'Café de boas-vindas às 08h45 contratado via lanchonete',
      interesse_credenciamento: 1,
      detalhes_credenciamento: 'Atendimento de credenciamento empresarial no intervalo',
      observacoes_forms: 'Termo de parceria assinado por ambas as partes.',
      retorno_oficial: 'Cessão confirmada oficialmente via ofício-resposta nº 019/2026.',
      data_retorno_proponente: dMinus1,
      prazo_execucao: dPlus3,
      responsaveis_finais: 'Carlos Eduardo Lima (Programação), Juliana Martins (A&B), Roberto Alves (Credenciamento)',
      lancado_siplan: 0,
      data_lancamento_siplan: '',
      responsavel_siplan: '',
      codigo_siplan: '',
    },
  ];

  const tx = db.transaction(() => {
    for (const item of seedItems) {
      const result = insertDemanda.run(item);
      const demandaId = Number(result.lastInsertRowid);
      ensureSectorOpinionsForDemanda(db, demandaId, DEFAULT_SETORES);

      insertLog.run(
        demandaId,
        'Ofício cadastrado',
        `Recebido ofício ${item.numero_oficio} da instituição ${item.instituicao}.`,
        'Fernanda Costa (Secretaria)',
      );

      if (item.protocolo === 'CES-2026-005') {
        updateParecer.run(
          'favoravel',
          'Evento alinhado ao calendário esportivo inclusivo.',
          'Reservar vestiários acessíveis 1 e 2.',
          'Carlos Eduardo Lima (Programação)',
          demandaId,
          'Programação',
        );
        updateParecer.run(
          'favoravel',
          'Grande potencial de venda na lanchonete e fornecimento de kits.',
          'Reforçar estoque de água e sanduíches naturais.',
          'Juliana Martins (Alimentação)',
          demandaId,
          'Alimentação',
        );
        updateParecer.run(
          'com_ressalvas',
          'Ponto de rede cabeado exige passagem de cabo pela cabine técnica.',
          'Instalar switch provisório na mesa de arbitragem às 07h00.',
          'Marcos Vinícius Rocha (Infraestrutura/TI)',
          demandaId,
          'Infraestrutura/TI',
        );
        insertLog.run(
          demandaId,
          'Forms importado via Excel',
          'Dados detalhados do Microsoft Forms vinculados e triagem setorial aberta.',
          'Fernanda Costa (Secretaria)',
        );
      }

      if (item.protocolo === 'CES-2026-006') {
        updateParecer.run(
          'com_ressalvas',
          'Atenção: há sobreposição de horário com o protocolo CES-2026-003 no Auditório Principal.',
          'Sugerir remanejamento de data ou mudança para o Teatro de Bolso.',
          'Ana Paula Ribeiro (Gerência)',
          demandaId,
          'Gerência',
        );
        insertLog.run(
          demandaId,
          'Webhook Power Automate',
          'Resposta recebida automaticamente via POST /api/webhook/forms.',
          'Integração MS Forms',
        );
      }

      if (item.protocolo === 'CES-2026-007' || item.protocolo === 'CES-2026-008') {
        for (const setor of DEFAULT_SETORES) {
          updateParecer.run(
            'favoravel',
            'Validado dentro da capacidade operacional do setor.',
            setor === 'Infraestrutura/TI' ? 'Checklist de áudio/vídeo agendado 1h antes.' : '',
            DEFAULT_GESTORES[0],
            demandaId,
            setor,
          );
        }
        insertLog.run(
          demandaId,
          'Validação setorial concluída',
          'Todos os setores registraram parecer favorável.',
          'Ana Paula Ribeiro (Gerência)',
        );
      }
    }
  });

  tx();
}
