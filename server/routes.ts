import express, { type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import multer from 'multer';
import crypto from 'crypto';
import type {
  Demanda,
  EtapaDemanda,
  FormsMapping,
  HistoricoLog,
  ParecerSetorial,
  StatusParecer,
} from '../shared/types.ts';
import {
  addDaysIso,
  buildSiplanSummaryFields,
  calculateDeadlineStatus,
  detectScheduleConflicts,
  generateFormsChecklistMessage,
  generateProtocolNumber,
  isValidHttpUrl,
  isValidTimeRange,
  normalizeText,
} from './logic.ts';
import {
  applyMappingToRow,
  buildFormsTemplateWorkbook,
  normalizeDateValue,
  normalizeTimeValue,
  parseBooleanPortuguese,
  parsePositiveInt,
  parseSpreadsheetBuffer,
} from './formsParser.ts';
import { ensureSectorOpinionsForDemanda, getConfiguracoes } from './db.ts';

const VALID_ETAPAS: EtapaDemanda[] = [
  'recebimento_oficio',
  'analise_gerencia',
  'aguardando_formulario',
  'triagem_setorial',
  'definicao_retorno',
  'pronto_siplan',
  'indeferido',
];

const VALID_PARECER_STATUS: StatusParecer[] = [
  'pendente',
  'favoravel',
  'com_ressalvas',
  'inviavel',
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase().split('.').pop() || '';
    if (['xlsx', 'xls', 'csv'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Formato inválido. Envie uma planilha .xlsx, .xls ou .csv.'));
    }
  },
});

function resolveSpaceId(
  db: Database.Database,
  espacoId?: number | null,
  espacoNome?: string | null,
): { id: number | null; nome: string } {
  if (espacoId) {
    const row = db
      .prepare('SELECT id, nome FROM espacos WHERE id = ?')
      .get(espacoId) as { id: number; nome: string } | undefined;
    if (row) return row;
  }
  if (espacoNome && espacoNome.trim()) {
    const all = db.prepare('SELECT id, nome FROM espacos').all() as { id: number; nome: string }[];
    const target = normalizeText(espacoNome);
    const exact = all.find((e) => normalizeText(e.nome) === target);
    if (exact) return exact;
    const partial = all.find(
      (e) => normalizeText(e.nome).includes(target) || target.includes(normalizeText(e.nome)),
    );
    if (partial) return partial;
    return { id: null, nome: espacoNome.trim() };
  }
  return { id: null, nome: '' };
}

function getNextProtocol(db: Database.Database): string {
  const year = new Date().getFullYear();
  const prefix = `CES-${year}-`;
  const rows = db
    .prepare('SELECT protocolo FROM demandas WHERE protocolo LIKE ?')
    .all(`${prefix}%`) as { protocolo: string }[];
  let maxSeq = 0;
  for (const r of rows) {
    const seq = Number.parseInt(r.protocolo.replace(prefix, ''), 10);
    if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
  }
  return generateProtocolNumber(year, maxSeq + 1);
}

function logAction(
  db: Database.Database,
  demandaId: number,
  acao: string,
  detalhes: string,
  autor: string,
): void {
  db.prepare(
    'INSERT INTO historico_logs (demanda_id, acao, detalhes, autor) VALUES (?, ?, ?, ?)',
  ).run(demandaId, acao, detalhes, autor || 'Sistema');
}

function hydrateDemanda(db: Database.Database, row: Demanda): Demanda {
  const pareceres = db
    .prepare('SELECT * FROM pareceres_setoriais WHERE demanda_id = ? ORDER BY id ASC')
    .all(row.id) as ParecerSetorial[];
  const historico = db
    .prepare('SELECT * FROM historico_logs WHERE demanda_id = ? ORDER BY id DESC')
    .all(row.id) as HistoricoLog[];

  return {
    ...row,
    pareceres,
    historico,
  };
}

export function createApiRouter(db: Database.Database): express.Router {
  const router = express.Router();

  // ---- HEALTH ----
  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // ---- DASHBOARD SUMMARY ----
  router.get('/dashboard', (_req: Request, res: Response) => {
    const demandas = db
      .prepare('SELECT * FROM demandas ORDER BY updated_at DESC, id DESC')
      .all() as Demanda[];

    const kpis = {
      oficiosPendentes: demandas.filter(
        (d) => d.etapa === 'recebimento_oficio' || d.etapa === 'analise_gerencia',
      ).length,
      aguardandoForms: demandas.filter((d) => d.etapa === 'aguardando_formulario').length,
      emValidacaoSetorial: demandas.filter(
        (d) => d.etapa === 'triagem_setorial' || d.etapa === 'definicao_retorno',
      ).length,
      prontosParaSiplan: demandas.filter(
        (d) => d.etapa === 'pronto_siplan' && !d.lancado_siplan,
      ).length,
      lancadosSiplan: demandas.filter((d) => d.lancado_siplan === 1).length,
      totalAtivas: demandas.filter((d) => d.etapa !== 'indeferido').length,
    };

    const now = new Date();
    const alertasPrazos = demandas
      .filter((d) => d.etapa === 'aguardando_formulario' && d.prazo_resposta_forms)
      .map((d) => ({
        demanda_id: d.id,
        protocolo: d.protocolo,
        titulo_evento: d.titulo_evento,
        instituicao: d.instituicao,
        prazo_resposta_forms: d.prazo_resposta_forms,
        gestor_responsavel: d.gestor_responsavel,
        deadline: calculateDeadlineStatus(d.prazo_resposta_forms, now),
      }))
      .filter((item) => item.deadline.status === 'overdue' || item.deadline.status === 'warning')
      .sort((a, b) => a.deadline.daysRemaining - b.deadline.daysRemaining);

    // Detect pairwise conflicts across all active scheduled demands
    const conflitosDetectados: {
      demandaA: Pick<Demanda, 'id' | 'protocolo' | 'titulo_evento' | 'espaco_solicitado' | 'data_evento' | 'horario_inicio' | 'horario_fim'>;
      demandaB: Pick<Demanda, 'id' | 'protocolo' | 'titulo_evento' | 'espaco_solicitado' | 'data_evento' | 'horario_inicio' | 'horario_fim'>;
    }[] = [];
    const seenPairs = new Set<string>();

    for (const d of demandas) {
      if (d.etapa === 'indeferido' || !d.data_evento || !d.horario_inicio || !d.horario_fim) continue;
      const conflicts = detectScheduleConflicts(
        {
          espaco_id: d.espaco_id,
          espaco_solicitado: d.espaco_solicitado,
          data_evento: d.data_evento,
          horario_inicio: d.horario_inicio,
          horario_fim: d.horario_fim,
          exclude_demanda_id: d.id,
        },
        demandas,
      );
      for (const c of conflicts) {
        const pairKey = [Math.min(d.id, c.demanda_id), Math.max(d.id, c.demanda_id)].join(':');
        if (!seenPairs.has(pairKey)) {
          seenPairs.add(pairKey);
          conflitosDetectados.push({
            demandaA: {
              id: d.id,
              protocolo: d.protocolo,
              titulo_evento: d.titulo_evento,
              espaco_solicitado: d.espaco_solicitado,
              data_evento: d.data_evento,
              horario_inicio: d.horario_inicio,
              horario_fim: d.horario_fim,
            },
            demandaB: {
              id: c.demanda_id,
              protocolo: c.protocolo,
              titulo_evento: c.titulo_evento,
              espaco_solicitado: c.espaco_solicitado,
              data_evento: c.data_evento,
              horario_inicio: c.horario_inicio,
              horario_fim: c.horario_fim,
            },
          });
        }
      }
    }

    res.json({ kpis, alertasPrazos, conflitosDetectados });
  });

  // ---- DEMANDAS CRUD ----
  router.get('/demandas', (req: Request, res: Response) => {
    const { etapa, gestor, espaco, search } = req.query;
    const allDemandas = db
      .prepare('SELECT * FROM demandas ORDER BY id DESC')
      .all() as Demanda[];

    const pareceresAll = db
      .prepare('SELECT * FROM pareceres_setoriais ORDER BY id ASC')
      .all() as ParecerSetorial[];
    const pareceresByDemanda = new Map<number, ParecerSetorial[]>();
    for (const p of pareceresAll) {
      const arr = pareceresByDemanda.get(p.demanda_id) || [];
      arr.push(p);
      pareceresByDemanda.set(p.demanda_id, arr);
    }

    let filtered = allDemandas.map((d) => {
      const conflicts = detectScheduleConflicts(
        {
          espaco_id: d.espaco_id,
          espaco_solicitado: d.espaco_solicitado,
          data_evento: d.data_evento,
          horario_inicio: d.horario_inicio,
          horario_fim: d.horario_fim,
          exclude_demanda_id: d.id,
        },
        allDemandas,
      );
      return {
        ...d,
        pareceres: pareceresByDemanda.get(d.id) || [],
        conflitos_count: conflicts.length,
      };
    });

    if (typeof etapa === 'string' && etapa && etapa !== 'todas') {
      filtered = filtered.filter((d) => d.etapa === etapa);
    }
    if (typeof gestor === 'string' && gestor && gestor !== 'todos') {
      if (gestor === '__sem_gestor__') {
        filtered = filtered.filter((d) => !d.gestor_responsavel);
      } else {
        filtered = filtered.filter((d) => d.gestor_responsavel === gestor);
      }
    }
    if (typeof espaco === 'string' && espaco && espaco !== 'todos') {
      const norm = normalizeText(espaco);
      filtered = filtered.filter((d) => normalizeText(d.espaco_solicitado) === norm);
    }
    if (typeof search === 'string' && search.trim()) {
      const q = normalizeText(search);
      filtered = filtered.filter(
        (d) =>
          normalizeText(d.protocolo).includes(q) ||
          normalizeText(d.numero_oficio).includes(q) ||
          normalizeText(d.instituicao).includes(q) ||
          normalizeText(d.proponente_nome).includes(q) ||
          normalizeText(d.titulo_evento).includes(q) ||
          normalizeText(d.espaco_solicitado).includes(q),
      );
    }

    res.json(filtered);
  });

  router.get('/demandas/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID de demanda inválido.' });
      return;
    }
    const row = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as Demanda | undefined;
    if (!row) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }

    const allDemandas = db.prepare('SELECT * FROM demandas').all() as Demanda[];
    const conflitos = detectScheduleConflicts(
      {
        espaco_id: row.espaco_id,
        espaco_solicitado: row.espaco_solicitado,
        data_evento: row.data_evento,
        horario_inicio: row.horario_inicio,
        horario_fim: row.horario_fim,
        exclude_demanda_id: row.id,
      },
      allDemandas,
    );

    const hydrated = hydrateDemanda(db, row);
    const config = getConfiguracoes(db);
    const checklistForms = generateFormsChecklistMessage(hydrated, config);
    const siplanSummary = buildSiplanSummaryFields(hydrated, hydrated.pareceres);

    res.json({
      ...hydrated,
      conflitos_count: conflitos.length,
      conflitos,
      checklist_forms: checklistForms,
      siplan_summary: siplanSummary,
    });
  });

  router.post('/demandas', (req: Request, res: Response) => {
    const body = req.body || {};
    const numeroOficio = String(body.numero_oficio || '').trim();
    const instituicao = String(body.instituicao || '').trim();
    const proponenteNome = String(body.proponente_nome || '').trim();
    const tituloEvento = String(body.titulo_evento || '').trim();
    const resumoPedido = String(body.resumo_pedido || '').trim();
    const dataRecebimento =
      normalizeDateValue(body.data_recebimento) || addDaysIso(new Date(), 0);
    const anexoUrl = String(body.anexo_oficio_url || '').trim();

    if (!numeroOficio || !instituicao || !proponenteNome || !tituloEvento || !resumoPedido) {
      res.status(400).json({
        error:
          'Preencha os campos obrigatórios: Número do Ofício, Instituição, Proponente, Título do Evento e Resumo do Pedido.',
      });
      return;
    }

    if (!isValidHttpUrl(anexoUrl)) {
      res.status(400).json({
        error: 'O link do anexo do ofício deve começar com http:// ou https://.',
      });
      return;
    }

    const horarioInicio = normalizeTimeValue(body.horario_inicio);
    const horarioFim = normalizeTimeValue(body.horario_fim);
    if (horarioInicio && horarioFim && !isValidTimeRange(horarioInicio, horarioFim)) {
      res.status(400).json({
        error: 'O horário de término deve ser posterior ao horário de início.',
      });
      return;
    }

    const space = resolveSpaceId(
      db,
      body.espaco_id ? Number(body.espaco_id) : null,
      body.espaco_solicitado,
    );
    const protocolo = getNextProtocol(db);
    const etapa: EtapaDemanda = VALID_ETAPAS.includes(body.etapa)
      ? body.etapa
      : 'recebimento_oficio';
    const autor = String(body.autor || body.gestor_responsavel || 'Secretaria').trim();

    const result = db
      .prepare(
        `INSERT INTO demandas (
          protocolo, numero_oficio, instituicao, proponente_nome, proponente_doc,
          contato_email, contato_telefone, titulo_evento, resumo_pedido, data_recebimento,
          anexo_oficio_url, etapa, gestor_responsavel,
          espaco_id, espaco_solicitado, data_evento, horario_inicio, horario_fim, publico_estimado
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        protocolo,
        numeroOficio,
        instituicao,
        proponenteNome,
        String(body.proponente_doc || '').trim(),
        String(body.contato_email || '').trim(),
        String(body.contato_telefone || '').trim(),
        tituloEvento,
        resumoPedido,
        dataRecebimento,
        anexoUrl,
        etapa,
        String(body.gestor_responsavel || '').trim(),
        space.id,
        space.nome,
        normalizeDateValue(body.data_evento),
        horarioInicio,
        horarioFim,
        parsePositiveInt(body.publico_estimado),
      );

    const newId = Number(result.lastInsertRowid);
    ensureSectorOpinionsForDemanda(db, newId);
    logAction(
      db,
      newId,
      'Ofício cadastrado',
      `Protocolo ${protocolo} criado a partir do ofício ${numeroOficio} (${instituicao}).`,
      autor,
    );

    const created = db.prepare('SELECT * FROM demandas WHERE id = ?').get(newId) as Demanda;
    res.status(201).json(hydrateDemanda(db, created));
  });

  router.patch('/demandas/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as
      | Demanda
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }

    const body = req.body || {};
    if (body.anexo_oficio_url !== undefined && !isValidHttpUrl(body.anexo_oficio_url)) {
      res.status(400).json({ error: 'URL do anexo inválida. Utilize http:// ou https://.' });
      return;
    }

    const nextInicio =
      body.horario_inicio !== undefined
        ? normalizeTimeValue(body.horario_inicio)
        : existing.horario_inicio;
    const nextFim =
      body.horario_fim !== undefined ? normalizeTimeValue(body.horario_fim) : existing.horario_fim;
    if (nextInicio && nextFim && !isValidTimeRange(nextInicio, nextFim)) {
      res.status(400).json({ error: 'O horário de término deve ser posterior ao de início.' });
      return;
    }

    const nextEtapa: EtapaDemanda =
      body.etapa && VALID_ETAPAS.includes(body.etapa) ? body.etapa : existing.etapa;

    const space =
      body.espaco_id !== undefined || body.espaco_solicitado !== undefined
        ? resolveSpaceId(
            db,
            body.espaco_id ? Number(body.espaco_id) : null,
            body.espaco_solicitado ?? existing.espaco_solicitado,
          )
        : { id: existing.espaco_id, nome: existing.espaco_solicitado };

    const updated = {
      numero_oficio:
        body.numero_oficio !== undefined
          ? String(body.numero_oficio).trim()
          : existing.numero_oficio,
      instituicao:
        body.instituicao !== undefined ? String(body.instituicao).trim() : existing.instituicao,
      proponente_nome:
        body.proponente_nome !== undefined
          ? String(body.proponente_nome).trim()
          : existing.proponente_nome,
      proponente_doc:
        body.proponente_doc !== undefined
          ? String(body.proponente_doc).trim()
          : existing.proponente_doc,
      contato_email:
        body.contato_email !== undefined
          ? String(body.contato_email).trim()
          : existing.contato_email,
      contato_telefone:
        body.contato_telefone !== undefined
          ? String(body.contato_telefone).trim()
          : existing.contato_telefone,
      titulo_evento:
        body.titulo_evento !== undefined
          ? String(body.titulo_evento).trim()
          : existing.titulo_evento,
      resumo_pedido:
        body.resumo_pedido !== undefined
          ? String(body.resumo_pedido).trim()
          : existing.resumo_pedido,
      data_recebimento:
        body.data_recebimento !== undefined
          ? normalizeDateValue(body.data_recebimento)
          : existing.data_recebimento,
      anexo_oficio_url:
        body.anexo_oficio_url !== undefined
          ? String(body.anexo_oficio_url).trim()
          : existing.anexo_oficio_url,
      etapa: nextEtapa,
      gestor_responsavel:
        body.gestor_responsavel !== undefined
          ? String(body.gestor_responsavel).trim()
          : existing.gestor_responsavel,
      decisao_gerencia:
        body.decisao_gerencia !== undefined
          ? String(body.decisao_gerencia)
          : existing.decisao_gerencia,
      justificativa_gerencia:
        body.justificativa_gerencia !== undefined
          ? String(body.justificativa_gerencia).trim()
          : existing.justificativa_gerencia,
      data_envio_forms:
        body.data_envio_forms !== undefined
          ? normalizeDateValue(body.data_envio_forms)
          : existing.data_envio_forms,
      prazo_resposta_forms:
        body.prazo_resposta_forms !== undefined
          ? normalizeDateValue(body.prazo_resposta_forms)
          : existing.prazo_resposta_forms,
      forms_recebido:
        body.forms_recebido !== undefined ? (body.forms_recebido ? 1 : 0) : existing.forms_recebido,
      forms_origem:
        body.forms_origem !== undefined ? String(body.forms_origem) : existing.forms_origem,
      espaco_id: space.id,
      espaco_solicitado: space.nome,
      data_evento:
        body.data_evento !== undefined
          ? normalizeDateValue(body.data_evento)
          : existing.data_evento,
      horario_inicio: nextInicio,
      horario_fim: nextFim,
      publico_estimado:
        body.publico_estimado !== undefined
          ? parsePositiveInt(body.publico_estimado)
          : existing.publico_estimado,
      necessidades_ti_som:
        body.necessidades_ti_som !== undefined
          ? String(body.necessidades_ti_som).trim()
          : existing.necessidades_ti_som,
      interesse_alimentacao:
        body.interesse_alimentacao !== undefined
          ? body.interesse_alimentacao
            ? 1
            : 0
          : existing.interesse_alimentacao,
      detalhes_alimentacao:
        body.detalhes_alimentacao !== undefined
          ? String(body.detalhes_alimentacao).trim()
          : existing.detalhes_alimentacao,
      interesse_credenciamento:
        body.interesse_credenciamento !== undefined
          ? body.interesse_credenciamento
            ? 1
            : 0
          : existing.interesse_credenciamento,
      detalhes_credenciamento:
        body.detalhes_credenciamento !== undefined
          ? String(body.detalhes_credenciamento).trim()
          : existing.detalhes_credenciamento,
      observacoes_forms:
        body.observacoes_forms !== undefined
          ? String(body.observacoes_forms).trim()
          : existing.observacoes_forms,
      retorno_oficial:
        body.retorno_oficial !== undefined
          ? String(body.retorno_oficial).trim()
          : existing.retorno_oficial,
      data_retorno_proponente:
        body.data_retorno_proponente !== undefined
          ? normalizeDateValue(body.data_retorno_proponente)
          : existing.data_retorno_proponente,
      prazo_execucao:
        body.prazo_execucao !== undefined
          ? normalizeDateValue(body.prazo_execucao)
          : existing.prazo_execucao,
      responsaveis_finais:
        body.responsaveis_finais !== undefined
          ? String(body.responsaveis_finais).trim()
          : existing.responsaveis_finais,
      lancado_siplan:
        body.lancado_siplan !== undefined ? (body.lancado_siplan ? 1 : 0) : existing.lancado_siplan,
      data_lancamento_siplan:
        body.data_lancamento_siplan !== undefined
          ? normalizeDateValue(body.data_lancamento_siplan)
          : existing.data_lancamento_siplan,
      responsavel_siplan:
        body.responsavel_siplan !== undefined
          ? String(body.responsavel_siplan).trim()
          : existing.responsavel_siplan,
      codigo_siplan:
        body.codigo_siplan !== undefined
          ? String(body.codigo_siplan).trim()
          : existing.codigo_siplan,
    };

    db.prepare(
      `UPDATE demandas SET
        numero_oficio = @numero_oficio,
        instituicao = @instituicao,
        proponente_nome = @proponente_nome,
        proponente_doc = @proponente_doc,
        contato_email = @contato_email,
        contato_telefone = @contato_telefone,
        titulo_evento = @titulo_evento,
        resumo_pedido = @resumo_pedido,
        data_recebimento = @data_recebimento,
        anexo_oficio_url = @anexo_oficio_url,
        etapa = @etapa,
        gestor_responsavel = @gestor_responsavel,
        decisao_gerencia = @decisao_gerencia,
        justificativa_gerencia = @justificativa_gerencia,
        data_envio_forms = @data_envio_forms,
        prazo_resposta_forms = @prazo_resposta_forms,
        forms_recebido = @forms_recebido,
        forms_origem = @forms_origem,
        espaco_id = @espaco_id,
        espaco_solicitado = @espaco_solicitado,
        data_evento = @data_evento,
        horario_inicio = @horario_inicio,
        horario_fim = @horario_fim,
        publico_estimado = @publico_estimado,
        necessidades_ti_som = @necessidades_ti_som,
        interesse_alimentacao = @interesse_alimentacao,
        detalhes_alimentacao = @detalhes_alimentacao,
        interesse_credenciamento = @interesse_credenciamento,
        detalhes_credenciamento = @detalhes_credenciamento,
        observacoes_forms = @observacoes_forms,
        retorno_oficial = @retorno_oficial,
        data_retorno_proponente = @data_retorno_proponente,
        prazo_execucao = @prazo_execucao,
        responsaveis_finais = @responsaveis_finais,
        lancado_siplan = @lancado_siplan,
        data_lancamento_siplan = @data_lancamento_siplan,
        responsavel_siplan = @responsavel_siplan,
        codigo_siplan = @codigo_siplan,
        updated_at = datetime('now', 'localtime')
      WHERE id = @id`,
    ).run({ ...updated, id });

    const autor = String(body.autor || 'Usuário').trim();
    if (body.log_acao) {
      logAction(db, id, String(body.log_acao), String(body.log_detalhes || ''), autor);
    } else if (existing.etapa !== nextEtapa) {
      logAction(
        db,
        id,
        'Etapa atualizada',
        `Movido de "${existing.etapa}" para "${nextEtapa}".`,
        autor,
      );
    } else {
      logAction(db, id, 'Dados atualizados', 'Informações da demanda atualizadas.', autor);
    }

    const row = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as Demanda;
    res.json(hydrateDemanda(db, row));
  });

  // ---- ASSUMIR DEMANDA ----
  router.post('/demandas/:id/assumir', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const gestor = String(req.body?.gestor || '').trim();
    if (!Number.isInteger(id) || id <= 0 || !gestor) {
      res.status(400).json({ error: 'Informe um gestor válido para assumir a demanda.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as
      | Demanda
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }

    db.prepare(
      `UPDATE demandas SET gestor_responsavel = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`,
    ).run(gestor, id);
    logAction(
      db,
      id,
      'Demanda assumida',
      `${gestor} assumiu a demanda como ponto focal.`,
      gestor,
    );

    const row = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as Demanda;
    res.json(hydrateDemanda(db, row));
  });

  // ---- DECISÃO DA GERÊNCIA (APROVAR / INDEFERIR) ----
  router.post('/demandas/:id/decisao-gerencia', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const { decisao, justificativa, prazo_dias, autor } = req.body || {};
    if (!['aprovado', 'indeferido'].includes(decisao)) {
      res.status(400).json({ error: 'Decisão inválida. Escolha aprovado ou indeferido.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as
      | Demanda
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }

    const config = getConfiguracoes(db);
    const dias = Number(prazo_dias) > 0 ? Number(prazo_dias) : config.prazo_padrao_forms_dias;
    const prazoForms = decisao === 'aprovado' ? addDaysIso(new Date(), dias) : '';
    const nextEtapa: EtapaDemanda = decisao === 'indeferido' ? 'indeferido' : 'analise_gerencia';

    db.prepare(
      `UPDATE demandas
       SET decisao_gerencia = ?, justificativa_gerencia = ?, prazo_resposta_forms = ?,
           etapa = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
    ).run(decisao, String(justificativa || '').trim(), prazoForms, nextEtapa, id);

    logAction(
      db,
      id,
      decisao === 'aprovado' ? 'Aprovado pela Gerência' : 'Indeferido pela Gerência',
      justificativa
        ? String(justificativa).trim()
        : decisao === 'aprovado'
          ? `Checklist do Microsoft Forms gerado com prazo até ${prazoForms}.`
          : 'Solicitação indeferida na triagem inicial.',
      String(autor || 'Gerência'),
    );

    const row = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as Demanda;
    const hydrated = hydrateDemanda(db, row);
    res.json({
      ...hydrated,
      checklist_forms: generateFormsChecklistMessage(hydrated, config),
    });
  });

  // ---- MARCAR LINK DO FORMS ENVIADO ----
  router.post('/demandas/:id/marcar-forms-enviado', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const { prazo_resposta_forms, autor } = req.body || {};
    const existing = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as
      | Demanda
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }

    const config = getConfiguracoes(db);
    const hoje = addDaysIso(new Date(), 0);
    const prazo =
      normalizeDateValue(prazo_resposta_forms) ||
      existing.prazo_resposta_forms ||
      addDaysIso(new Date(), config.prazo_padrao_forms_dias);

    db.prepare(
      `UPDATE demandas
       SET etapa = 'aguardando_formulario', data_envio_forms = ?, prazo_resposta_forms = ?,
           decisao_gerencia = 'aprovado', updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
    ).run(hoje, prazo, id);

    logAction(
      db,
      id,
      'Link do MS Forms enviado',
      `Enviado ao proponente em ${hoje} com prazo de resposta até ${prazo}.`,
      String(autor || 'Secretaria'),
    );

    const row = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as Demanda;
    res.json(hydrateDemanda(db, row));
  });

  // ---- PARECERES SETORIAIS ----
  router.put('/demandas/:id/pareceres/:setor', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const setor = decodeURIComponent(String(req.params.setor || '')).trim();
    const { status, observacoes, necessidades_tecnicas, responsavel } = req.body || {};

    if (!Number.isInteger(id) || id <= 0 || !setor) {
      res.status(400).json({ error: 'Demanda ou setor inválido.' });
      return;
    }
    if (!VALID_PARECER_STATUS.includes(status)) {
      res.status(400).json({ error: 'Status do parecer inválido.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM demandas WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }

    db.prepare(
      `INSERT INTO pareceres_setoriais (demanda_id, setor, status, observacoes, necessidades_tecnicas, responsavel, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
       ON CONFLICT(demanda_id, setor) DO UPDATE SET
         status = excluded.status,
         observacoes = excluded.observacoes,
         necessidades_tecnicas = excluded.necessidades_tecnicas,
         responsavel = excluded.responsavel,
         updated_at = datetime('now', 'localtime')`,
    ).run(
      id,
      setor,
      status,
      String(observacoes || '').trim(),
      String(necessidades_tecnicas || '').trim(),
      String(responsavel || '').trim(),
    );

    db.prepare(`UPDATE demandas SET updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
      id,
    );

    logAction(
      db,
      id,
      `Parecer registrado — ${setor}`,
      `Status: ${status}${observacoes ? ` | Obs: ${String(observacoes).trim()}` : ''}`,
      String(responsavel || setor),
    );

    const updated = db
      .prepare('SELECT * FROM pareceres_setoriais WHERE demanda_id = ? ORDER BY id ASC')
      .all(id);
    res.json(updated);
  });

  // ---- CONFIRMAÇÃO SIPLAN ----
  router.post('/demandas/:id/siplan', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const { lancado_siplan, data_lancamento_siplan, responsavel_siplan, codigo_siplan } =
      req.body || {};
    const existing = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as
      | Demanda
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }

    const lancado = lancado_siplan ? 1 : 0;
    const dataLanc = lancado
      ? normalizeDateValue(data_lancamento_siplan) || addDaysIso(new Date(), 0)
      : '';
    const resp = lancado ? String(responsavel_siplan || '').trim() : '';
    const cod = lancado ? String(codigo_siplan || '').trim() : '';

    db.prepare(
      `UPDATE demandas
       SET lancado_siplan = ?, data_lancamento_siplan = ?, responsavel_siplan = ?, codigo_siplan = ?,
           etapa = 'pronto_siplan', updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
    ).run(lancado, dataLanc, resp, cod, id);

    logAction(
      db,
      id,
      lancado ? 'Lançamento no Siplan confirmado' : 'Confirmação do Siplan revertida',
      lancado
        ? `Lançado em ${dataLanc} por ${resp || 'Responsável não informado'}${cod ? ` (Código: ${cod})` : ''}.`
        : 'Status de lançamento no Siplan desmarcado.',
      resp || 'Gestor',
    );

    const row = db.prepare('SELECT * FROM demandas WHERE id = ?').get(id) as Demanda;
    res.json(hydrateDemanda(db, row));
  });

  // ---- DELETE DEMANDA ----
  router.delete('/demandas/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'ID inválido.' });
      return;
    }
    const result = db.prepare('DELETE FROM demandas WHERE id = ?').run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Demanda não encontrada.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---- AGENDA & CONFLITOS ----
  router.get('/agenda/conflitos', (req: Request, res: Response) => {
    const espacoId = req.query.espaco_id ? Number(req.query.espaco_id) : null;
    const espacoSolicitado = String(req.query.espaco_solicitado || '');
    const dataEvento = normalizeDateValue(req.query.data_evento);
    const horarioInicio = normalizeTimeValue(req.query.horario_inicio);
    const horarioFim = normalizeTimeValue(req.query.horario_fim);
    const excludeId = req.query.exclude_id ? Number(req.query.exclude_id) : null;

    if (horarioInicio && horarioFim && !isValidTimeRange(horarioInicio, horarioFim)) {
      res.status(400).json({ error: 'O horário de término deve ser maior que o de início.' });
      return;
    }

    const allDemandas = db.prepare('SELECT * FROM demandas').all() as Demanda[];
    const conflitos = detectScheduleConflicts(
      {
        espaco_id: espacoId,
        espaco_solicitado: espacoSolicitado,
        data_evento: dataEvento,
        horario_inicio: horarioInicio,
        horario_fim: horarioFim,
        exclude_demanda_id: excludeId,
      },
      allDemandas,
    );

    res.json({
      disponivel: conflitos.length === 0,
      conflitos,
    });
  });

  // ---- IMPORTADOR MICROSOFT FORMS (.xlsx / .csv) ----
  router.get('/import/forms/template', (_req: Request, res: Response) => {
    const buffer = buildFormsTemplateWorkbook();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="modelo_respostas_ms_forms.xlsx"',
    );
    res.send(buffer);
  });

  router.post(
    '/import/forms/parse',
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Erro ao processar arquivo.' });
          return;
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: 'Nenhum arquivo enviado.' });
        return;
      }

      try {
        const parsed = parseSpreadsheetBuffer(req.file.buffer);
        if (parsed.rows.length === 0) {
          res.status(400).json({ error: 'A planilha enviada não contém registros.' });
          return;
        }

        const existingDemandas = db.prepare('SELECT * FROM demandas').all() as Demanda[];

        const preview = parsed.rows.map((raw, idx) => {
          const mapped = applyMappingToRow(raw, parsed.suggestedMapping);

          // Try to match an existing demand by protocol, oficio number, or institution+proponent
          let suggested: Demanda | undefined;
          if (mapped.protocolo) {
            suggested = existingDemandas.find(
              (d) => normalizeText(d.protocolo) === normalizeText(mapped.protocolo),
            );
          }
          if (!suggested && mapped.numero_oficio) {
            suggested = existingDemandas.find(
              (d) => normalizeText(d.numero_oficio) === normalizeText(mapped.numero_oficio),
            );
          }
          if (!suggested && mapped.instituicao) {
            suggested = existingDemandas.find(
              (d) =>
                normalizeText(d.instituicao) === normalizeText(mapped.instituicao) &&
                d.etapa === 'aguardando_formulario',
            );
          }

          const conflitos = detectScheduleConflicts(
            {
              espaco_solicitado: mapped.espaco_solicitado,
              data_evento: mapped.data_evento,
              horario_inicio: mapped.horario_inicio,
              horario_fim: mapped.horario_fim,
              exclude_demanda_id: suggested?.id ?? null,
            },
            existingDemandas,
          );

          return {
            rowIndex: idx,
            raw,
            mapped,
            suggestedDemandaId: suggested?.id ?? null,
            conflitos,
          };
        });

        res.json({
          headers: parsed.headers,
          suggestedMapping: parsed.suggestedMapping,
          rows: preview,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha ao ler a planilha.';
        res.status(400).json({ error: msg });
      }
    },
  );

  router.post('/import/forms/commit', (req: Request, res: Response) => {
    const { items, autor } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Selecione ao menos um registro para importar.' });
      return;
    }

    const resultados: { protocolo: string; acao: 'vinculado' | 'criado'; id: number }[] = [];
    const quem = String(autor || 'Importação MS Forms').trim();

    const tx = db.transaction(() => {
      for (const item of items) {
        const data = item.mapped || item;
        const targetId = item.demandaId ? Number(item.demandaId) : null;
        const space = resolveSpaceId(db, null, data.espaco_solicitado);

        if (targetId) {
          const existing = db.prepare('SELECT * FROM demandas WHERE id = ?').get(targetId) as
            | Demanda
            | undefined;
          if (existing) {
            db.prepare(
              `UPDATE demandas SET
                proponente_doc = COALESCE(NULLIF(?, ''), proponente_doc),
                contato_email = COALESCE(NULLIF(?, ''), contato_email),
                contato_telefone = COALESCE(NULLIF(?, ''), contato_telefone),
                titulo_evento = COALESCE(NULLIF(?, ''), titulo_evento),
                espaco_id = COALESCE(?, espaco_id),
                espaco_solicitado = COALESCE(NULLIF(?, ''), espaco_solicitado),
                data_evento = COALESCE(NULLIF(?, ''), data_evento),
                horario_inicio = COALESCE(NULLIF(?, ''), horario_inicio),
                horario_fim = COALESCE(NULLIF(?, ''), horario_fim),
                publico_estimado = COALESCE(?, publico_estimado),
                necessidades_ti_som = COALESCE(NULLIF(?, ''), necessidades_ti_som),
                interesse_alimentacao = ?,
                detalhes_alimentacao = COALESCE(NULLIF(?, ''), detalhes_alimentacao),
                interesse_credenciamento = ?,
                detalhes_credenciamento = COALESCE(NULLIF(?, ''), detalhes_credenciamento),
                observacoes_forms = COALESCE(NULLIF(?, ''), observacoes_forms),
                forms_recebido = 1,
                forms_origem = 'excel',
                etapa = CASE
                  WHEN etapa IN ('recebimento_oficio', 'analise_gerencia', 'aguardando_formulario')
                  THEN 'triagem_setorial'
                  ELSE etapa
                END,
                updated_at = datetime('now', 'localtime')
              WHERE id = ?`,
            ).run(
              String(data.proponente_doc || ''),
              String(data.contato_email || ''),
              String(data.contato_telefone || ''),
              String(data.titulo_evento || ''),
              space.id,
              space.nome,
              normalizeDateValue(data.data_evento),
              normalizeTimeValue(data.horario_inicio),
              normalizeTimeValue(data.horario_fim),
              parsePositiveInt(data.publico_estimado),
              String(data.necessidades_ti_som || ''),
              data.interesse_alimentacao ? 1 : 0,
              String(data.detalhes_alimentacao || ''),
              data.interesse_credenciamento ? 1 : 0,
              String(data.detalhes_credenciamento || ''),
              String(data.observacoes_forms || ''),
              targetId,
            );

            ensureSectorOpinionsForDemanda(db, targetId);
            logAction(
              db,
              targetId,
              'Dados do MS Forms importados (.xlsx)',
              `Planilha vinculada ao protocolo ${existing.protocolo}. Demanda liberada para triagem setorial.`,
              quem,
            );
            resultados.push({ protocolo: existing.protocolo, acao: 'vinculado', id: targetId });
            continue;
          }
        }

        // Create new demand directly in triagem_setorial if not linked
        const protocolo = getNextProtocol(db);
        const resInsert = db
          .prepare(
            `INSERT INTO demandas (
              protocolo, numero_oficio, instituicao, proponente_nome, proponente_doc,
              contato_email, contato_telefone, titulo_evento, resumo_pedido, data_recebimento,
              etapa, decisao_gerencia, forms_recebido, forms_origem,
              espaco_id, espaco_solicitado, data_evento, horario_inicio, horario_fim,
              publico_estimado, necessidades_ti_som, interesse_alimentacao, detalhes_alimentacao,
              interesse_credenciamento, detalhes_credenciamento, observacoes_forms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'triagem_setorial', 'aprovado', 1, 'excel', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            protocolo,
            String(data.numero_oficio || 'VIA-FORMS').trim(),
            String(data.instituicao || 'Instituição via Forms').trim(),
            String(data.proponente_nome || 'Proponente via Forms').trim(),
            String(data.proponente_doc || '').trim(),
            String(data.contato_email || '').trim(),
            String(data.contato_telefone || '').trim(),
            String(data.titulo_evento || 'Solicitação via Microsoft Forms').trim(),
            String(data.observacoes_forms || 'Importado via planilha do Microsoft Forms.').trim(),
            addDaysIso(new Date(), 0),
            space.id,
            space.nome,
            normalizeDateValue(data.data_evento),
            normalizeTimeValue(data.horario_inicio),
            normalizeTimeValue(data.horario_fim),
            parsePositiveInt(data.publico_estimado),
            String(data.necessidades_ti_som || '').trim(),
            data.interesse_alimentacao ? 1 : 0,
            String(data.detalhes_alimentacao || '').trim(),
            data.interesse_credenciamento ? 1 : 0,
            String(data.detalhes_credenciamento || '').trim(),
            String(data.observacoes_forms || '').trim(),
          );

        const newId = Number(resInsert.lastInsertRowid);
        ensureSectorOpinionsForDemanda(db, newId);
        logAction(
          db,
          newId,
          'Demanda criada via planilha MS Forms',
          `Novo protocolo ${protocolo} criado a partir da importação do Forms.`,
          quem,
        );
        resultados.push({ protocolo, acao: 'criado', id: newId });
      }
    });

    tx();
    res.json({ imported: resultados.length, resultados });
  });

  // ---- WEBHOOK POWER AUTOMATE (POST /api/webhook/forms) ----
  router.post('/webhook/forms', (req: Request, res: Response) => {
    const expectedSecret = process.env.FORMS_WEBHOOK_SECRET;
    if (expectedSecret && expectedSecret.trim().length > 0) {
      const provided = String(req.headers['x-webhook-secret'] || '');
      const a = Buffer.from(provided);
      const b = Buffer.from(expectedSecret.trim());
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'Token de webhook inválido.' });
        return;
      }
    }

    const body = req.body || {};
    const protocoloInformado = String(body.protocolo || '').trim();
    const numeroOficio = String(body.numero_oficio || '').trim();
    const instituicao = String(body.instituicao || '').trim();
    const proponenteNome = String(body.proponente_nome || body.proponente || '').trim();

    if (!protocoloInformado && !instituicao && !proponenteNome) {
      res.status(400).json({
        error: 'Payload inválido. Informe ao menos protocolo, instituicao ou proponente_nome.',
      });
      return;
    }

    const space = resolveSpaceId(
      db,
      body.espaco_id ? Number(body.espaco_id) : null,
      String(body.espaco_solicitado || body.espaco || ''),
    );
    const dataEvento = normalizeDateValue(body.data_evento || body.data);
    const horarioInicio = normalizeTimeValue(body.horario_inicio);
    const horarioFim = normalizeTimeValue(body.horario_fim);
    const publico = parsePositiveInt(body.publico_estimado);
    const interAlim = parseBooleanPortuguese(body.interesse_alimentacao) ? 1 : 0;
    const interCred = parseBooleanPortuguese(body.interesse_credenciamento) ? 1 : 0;

    let target: Demanda | undefined;
    if (protocoloInformado) {
      target = db
        .prepare('SELECT * FROM demandas WHERE UPPER(protocolo) = UPPER(?)')
        .get(protocoloInformado) as Demanda | undefined;
    }
    if (!target && numeroOficio) {
      target = db
        .prepare('SELECT * FROM demandas WHERE UPPER(numero_oficio) = UPPER(?)')
        .get(numeroOficio) as Demanda | undefined;
    }

    let demandaId: number;
    let protocoloFinal: string;
    let actionType: 'vinculado' | 'criado';

    if (target) {
      demandaId = target.id;
      protocoloFinal = target.protocolo;
      actionType = 'vinculado';
      db.prepare(
        `UPDATE demandas SET
          proponente_doc = COALESCE(NULLIF(?, ''), proponente_doc),
          contato_email = COALESCE(NULLIF(?, ''), contato_email),
          contato_telefone = COALESCE(NULLIF(?, ''), contato_telefone),
          titulo_evento = COALESCE(NULLIF(?, ''), titulo_evento),
          espaco_id = COALESCE(?, espaco_id),
          espaco_solicitado = COALESCE(NULLIF(?, ''), espaco_solicitado),
          data_evento = COALESCE(NULLIF(?, ''), data_evento),
          horario_inicio = COALESCE(NULLIF(?, ''), horario_inicio),
          horario_fim = COALESCE(NULLIF(?, ''), horario_fim),
          publico_estimado = COALESCE(?, publico_estimado),
          necessidades_ti_som = COALESCE(NULLIF(?, ''), necessidades_ti_som),
          interesse_alimentacao = ?,
          detalhes_alimentacao = COALESCE(NULLIF(?, ''), detalhes_alimentacao),
          interesse_credenciamento = ?,
          detalhes_credenciamento = COALESCE(NULLIF(?, ''), detalhes_credenciamento),
          observacoes_forms = COALESCE(NULLIF(?, ''), observacoes_forms),
          forms_recebido = 1,
          forms_origem = 'webhook',
          etapa = CASE
            WHEN etapa IN ('recebimento_oficio', 'analise_gerencia', 'aguardando_formulario')
            THEN 'triagem_setorial'
            ELSE etapa
          END,
          updated_at = datetime('now', 'localtime')
        WHERE id = ?`,
      ).run(
        String(body.proponente_doc || ''),
        String(body.contato_email || ''),
        String(body.contato_telefone || ''),
        String(body.titulo_evento || ''),
        space.id,
        space.nome,
        dataEvento,
        horarioInicio,
        horarioFim,
        publico,
        String(body.necessidades_ti_som || ''),
        interAlim,
        String(body.detalhes_alimentacao || ''),
        interCred,
        String(body.detalhes_credenciamento || ''),
        String(body.observacoes_forms || body.observacoes || ''),
        demandaId,
      );
      ensureSectorOpinionsForDemanda(db, demandaId);
      logAction(
        db,
        demandaId,
        'Webhook Power Automate recebido',
        'Dados do Microsoft Forms integrados automaticamente via POST /api/webhook/forms.',
        'Power Automate',
      );
    } else {
      protocoloFinal = getNextProtocol(db);
      actionType = 'criado';
      const ins = db
        .prepare(
          `INSERT INTO demandas (
            protocolo, numero_oficio, instituicao, proponente_nome, proponente_doc,
            contato_email, contato_telefone, titulo_evento, resumo_pedido, data_recebimento,
            etapa, decisao_gerencia, forms_recebido, forms_origem,
            espaco_id, espaco_solicitado, data_evento, horario_inicio, horario_fim,
            publico_estimado, necessidades_ti_som, interesse_alimentacao, detalhes_alimentacao,
            interesse_credenciamento, detalhes_credenciamento, observacoes_forms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'triagem_setorial', 'aprovado', 1, 'webhook', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          protocoloFinal,
          numeroOficio || 'WEBHOOK-FORMS',
          instituicao || 'Instituição via Webhook',
          proponenteNome || 'Proponente via Webhook',
          String(body.proponente_doc || '').trim(),
          String(body.contato_email || '').trim(),
          String(body.contato_telefone || '').trim(),
          String(body.titulo_evento || 'Solicitação via Microsoft Forms').trim(),
          String(body.observacoes_forms || body.observacoes || 'Recebido via Power Automate.').trim(),
          addDaysIso(new Date(), 0),
          space.id,
          space.nome,
          dataEvento,
          horarioInicio,
          horarioFim,
          publico,
          String(body.necessidades_ti_som || '').trim(),
          interAlim,
          String(body.detalhes_alimentacao || '').trim(),
          interCred,
          String(body.detalhes_credenciamento || '').trim(),
          String(body.observacoes_forms || body.observacoes || '').trim(),
        );
      demandaId = Number(ins.lastInsertRowid);
      ensureSectorOpinionsForDemanda(db, demandaId);
      logAction(
        db,
        demandaId,
        'Demanda criada via Power Automate',
        `Novo protocolo ${protocoloFinal} recebido em POST /api/webhook/forms.`,
        'Power Automate',
      );
    }

    const allDemandas = db.prepare('SELECT * FROM demandas').all() as Demanda[];
    const conflitos = detectScheduleConflicts(
      {
        espaco_id: space.id,
        espaco_solicitado: space.nome,
        data_evento: dataEvento,
        horario_inicio: horarioInicio,
        horario_fim: horarioFim,
        exclude_demanda_id: demandaId,
      },
      allDemandas,
    );

    res.status(actionType === 'criado' ? 201 : 200).json({
      ok: true,
      acao: actionType,
      demanda_id: demandaId,
      protocolo: protocoloFinal,
      conflitos,
    });
  });

  // ---- ESPAÇOS FÍSICOS ----
  router.get('/espacos', (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM espacos ORDER BY ativo DESC, nome ASC').all();
    res.json(rows);
  });

  router.post('/espacos', (req: Request, res: Response) => {
    const { nome, capacidade, localizacao, recursos_padrao } = req.body || {};
    const cleanName = String(nome || '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Informe o nome do espaço físico.' });
      return;
    }
    try {
      const result = db
        .prepare(
          'INSERT INTO espacos (nome, capacidade, localizacao, recursos_padrao, ativo) VALUES (?, ?, ?, ?, 1)',
        )
        .run(
          cleanName,
          parsePositiveInt(capacidade) ?? 0,
          String(localizacao || '').trim(),
          String(recursos_padrao || '').trim(),
        );
      const created = db
        .prepare('SELECT * FROM espacos WHERE id = ?')
        .get(Number(result.lastInsertRowid));
      res.status(201).json(created);
    } catch {
      res.status(409).json({ error: 'Já existe um espaço cadastrado com este nome.' });
    }
  });

  router.patch('/espacos/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM espacos WHERE id = ?').get(id) as
      | { id: number; nome: string; capacidade: number; localizacao: string; recursos_padrao: string; ativo: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Espaço não encontrado.' });
      return;
    }
    const body = req.body || {};
    try {
      db.prepare(
        'UPDATE espacos SET nome = ?, capacidade = ?, localizacao = ?, recursos_padrao = ?, ativo = ? WHERE id = ?',
      ).run(
        body.nome !== undefined ? String(body.nome).trim() : existing.nome,
        body.capacidade !== undefined
          ? parsePositiveInt(body.capacidade) ?? 0
          : existing.capacidade,
        body.localizacao !== undefined ? String(body.localizacao).trim() : existing.localizacao,
        body.recursos_padrao !== undefined
          ? String(body.recursos_padrao).trim()
          : existing.recursos_padrao,
        body.ativo !== undefined ? (body.ativo ? 1 : 0) : existing.ativo,
        id,
      );
      const updated = db.prepare('SELECT * FROM espacos WHERE id = ?').get(id);
      res.json(updated);
    } catch {
      res.status(409).json({ error: 'Já existe um espaço cadastrado com este nome.' });
    }
  });

  router.delete('/espacos/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM espacos WHERE id = ?').run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Espaço não encontrado.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---- CONFIGURAÇÕES ----
  router.get('/configuracoes', (_req: Request, res: Response) => {
    res.json(getConfiguracoes(db));
  });

  router.put('/configuracoes', (req: Request, res: Response) => {
    const body = req.body || {};
    if (body.ms_forms_url !== undefined && !isValidHttpUrl(body.ms_forms_url)) {
      res.status(400).json({ error: 'A URL do Microsoft Forms deve iniciar com http:// ou https://.' });
      return;
    }

    const upsert = db.prepare(
      `INSERT INTO configuracoes (chave, valor, updated_at) VALUES (?, ?, datetime('now', 'localtime'))
       ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, updated_at = datetime('now', 'localtime')`,
    );

    const tx = db.transaction(() => {
      if (body.unidade_nome !== undefined) {
        upsert.run('unidade_nome', String(body.unidade_nome).trim());
      }
      if (body.ms_forms_url !== undefined) {
        upsert.run('ms_forms_url', String(body.ms_forms_url).trim());
      }
      if (body.prazo_padrao_forms_dias !== undefined) {
        const dias = Math.max(1, Math.min(60, Number(body.prazo_padrao_forms_dias) || 5));
        upsert.run('prazo_padrao_forms_dias', String(dias));
      }
      if (Array.isArray(body.setores)) {
        const cleanSetores = body.setores
          .map((s: unknown) => String(s).trim())
          .filter(Boolean);
        if (cleanSetores.length > 0) {
          upsert.run('setores_json', JSON.stringify(Array.from(new Set(cleanSetores))));
          // Ensure active demands get any newly added sectors
          const activeIds = db
            .prepare(`SELECT id FROM demandas WHERE etapa != 'indeferido'`)
            .all() as { id: number }[];
          for (const row of activeIds) {
            ensureSectorOpinionsForDemanda(db, row.id, cleanSetores);
          }
        }
      }
      if (Array.isArray(body.gestores)) {
        const cleanGestores = body.gestores
          .map((g: unknown) => String(g).trim())
          .filter(Boolean);
        if (cleanGestores.length > 0) {
          upsert.run('gestores_json', JSON.stringify(Array.from(new Set(cleanGestores))));
        }
      }
      if (body.mensagem_template_forms !== undefined) {
        upsert.run('mensagem_template_forms', String(body.mensagem_template_forms));
      }
    });

    tx();
    res.json(getConfiguracoes(db));
  });

  return router;
}
