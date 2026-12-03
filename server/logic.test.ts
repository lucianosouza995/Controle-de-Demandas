import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSiplanSummaryFields,
  calculateDeadlineStatus,
  detectScheduleConflicts,
  generateFormsChecklistMessage,
  isValidHttpUrl,
  isValidTimeRange,
} from './logic';
import {
  applyMappingToRow,
  buildFormsTemplateWorkbook,
  inferColumnMapping,
  normalizeDateValue,
  normalizeTimeValue,
  parseBooleanPortuguese,
  parseSpreadsheetBuffer,
} from './formsParser';
import { createDatabase, getConfiguracoes } from './db';
import type { Demanda } from '../shared/types';

test('detectScheduleConflicts flags overlapping slots in same space and date', () => {
  const existing = [
    {
      id: 1,
      protocolo: 'CES-2026-001',
      titulo_evento: 'Seminário A',
      instituicao: 'Inst A',
      etapa: 'triagem_setorial' as const,
      espaco_id: 1,
      espaco_solicitado: 'Auditório Principal',
      data_evento: '2026-12-20',
      horario_inicio: '09:00',
      horario_fim: '12:00',
      gestor_responsavel: 'Ana',
    },
    {
      id: 2,
      protocolo: 'CES-2026-002',
      titulo_evento: 'Evento Indeferido',
      instituicao: 'Inst B',
      etapa: 'indeferido' as const,
      espaco_id: 1,
      espaco_solicitado: 'Auditório Principal',
      data_evento: '2026-12-20',
      horario_inicio: '10:00',
      horario_fim: '14:00',
      gestor_responsavel: 'Ana',
    },
  ];

  // Partial overlap should conflict with #1, ignore #2 (indeferido)
  const overlaps = detectScheduleConflicts(
    {
      espaco_solicitado: 'Auditorio Principal', // accent-insensitive
      data_evento: '2026-12-20',
      horario_inicio: '11:00',
      horario_fim: '15:00',
    },
    existing,
  );
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].protocolo, 'CES-2026-001');

  // Touching boundary (12:00 - 15:00 after 09:00 - 12:00) must NOT conflict
  const touching = detectScheduleConflicts(
    {
      espaco_id: 1,
      data_evento: '2026-12-20',
      horario_inicio: '12:00',
      horario_fim: '15:00',
    },
    existing,
  );
  assert.equal(touching.length, 0);

  // Self exclusion must NOT conflict
  const selfExcluded = detectScheduleConflicts(
    {
      espaco_id: 1,
      data_evento: '2026-12-20',
      horario_inicio: '09:00',
      horario_fim: '12:00',
      exclude_demanda_id: 1,
    },
    existing,
  );
  assert.equal(selfExcluded.length, 0);
});

test('calculateDeadlineStatus classifies ok, warning, and overdue accurately', () => {
  const ref = new Date(2026, 11, 10); // Dec 10, 2026
  assert.equal(calculateDeadlineStatus('2026-12-15', ref).status, 'ok');
  assert.equal(calculateDeadlineStatus('2026-12-15', ref).daysRemaining, 5);

  assert.equal(calculateDeadlineStatus('2026-12-11', ref).status, 'warning');
  assert.equal(calculateDeadlineStatus('2026-12-10', ref).status, 'warning');

  const overdue = calculateDeadlineStatus('2026-12-08', ref);
  assert.equal(overdue.status, 'overdue');
  assert.equal(overdue.daysRemaining, -2);
  assert.match(overdue.label, /Vencido há 2 dias/);
});

test('generateFormsChecklistMessage substitutes placeholders properly', () => {
  const res = generateFormsChecklistMessage(
    {
      protocolo: 'CES-2026-010',
      numero_oficio: 'OF-999/2026',
      instituicao: 'Instituto Teste',
      proponente_nome: 'Maria Clara',
      titulo_evento: 'Feira do Livro',
      prazo_resposta_forms: '2026-12-20',
    },
    {
      unidade_nome: 'Unidade Centro',
      ms_forms_url: 'https://forms.office.com/r/abc',
      mensagem_template_forms: '',
    },
  );
  assert.match(res.mensagem, /Maria Clara/);
  assert.match(res.mensagem, /CES-2026-010/);
  assert.match(res.mensagem, /20\/12\/2026/);
  assert.match(res.mensagem, /https:\/\/forms\.office\.com\/r\/abc/);
  assert.equal(res.checklist.length, 4);
});

test('formsParser parses generated xlsx template and normalizes dates/times/booleans', () => {
  assert.equal(normalizeDateValue('18/12/2026'), '2026-12-18');
  assert.equal(normalizeTimeValue('9h30'), '09:30');
  assert.equal(normalizeTimeValue(0.5), '12:00');
  assert.equal(parseBooleanPortuguese('Sim - Coffee break'), true);
  assert.equal(parseBooleanPortuguese('Não'), false);
  assert.equal(isValidHttpUrl('https://forms.office.com/r/123'), true);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidTimeRange('09:00', '12:00'), true);
  assert.equal(isValidTimeRange('14:00', '12:00'), false);

  const buf = buildFormsTemplateWorkbook();
  const parsed = parseSpreadsheetBuffer(buf);
  assert.equal(parsed.rows.length, 1);
  const mapping = inferColumnMapping(parsed.headers);
  assert.equal(mapping.protocolo, 'Protocolo');
  assert.equal(mapping.espaco_solicitado, 'Espaço Solicitado');

  const mapped = applyMappingToRow(parsed.rows[0], mapping);
  assert.equal(mapped.protocolo, 'CES-2026-003');
  assert.equal(mapped.data_evento, '2026-12-18');
  assert.equal(mapped.horario_inicio, '08:30');
  assert.equal(mapped.publico_estimado, 180);
  assert.equal(mapped.interesse_alimentacao, true);
  assert.equal(mapped.interesse_credenciamento, true);
});

test('SQLite createDatabase initializes all 5 tables and seeds realistic data', () => {
  const db = createDatabase(':memory:');
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all() as { name: string }[];
  const names = new Set(tables.map((t) => t.name));

  assert.ok(names.has('espacos'));
  assert.ok(names.has('demandas'));
  assert.ok(names.has('pareceres_setoriais'));
  assert.ok(names.has('historico_logs'));
  assert.ok(names.has('configuracoes'));

  const cfg = getConfiguracoes(db);
  assert.ok(cfg.setores.includes('Infraestrutura/TI'));
  assert.ok(cfg.setores.includes('Alimentação'));

  const demanda = db.prepare('SELECT * FROM demandas WHERE protocolo = ?').get('CES-2026-008') as Demanda;
  assert.ok(demanda);
  const summary = buildSiplanSummaryFields(demanda, []);
  assert.ok(summary.fields.some((f) => f.key === 'espaco' && f.value === 'Sala Multiuso 01'));
  db.close();
});
