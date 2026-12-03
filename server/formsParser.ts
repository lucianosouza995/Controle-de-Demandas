import * as XLSX from 'xlsx';
import type { FormsMapping } from '../shared/types.ts';
import { normalizeText } from './logic.ts';

export interface RawSpreadsheetData {
  headers: string[];
  rows: Record<string, string>[];
  suggestedMapping: FormsMapping;
}

const COLUMN_SYNONYMS: Record<keyof FormsMapping, string[]> = {
  protocolo: ['protocolo', 'codigo protocolo', 'numero protocolo', 'cod protocolo'],
  numero_oficio: ['oficio', 'numero do oficio', 'n oficio', 'no oficio', 'num oficio'],
  instituicao: ['instituicao', 'organizacao', 'entidade', 'empresa', 'orgao', 'razao social', 'nome da instituicao'],
  proponente_nome: ['proponente', 'responsavel', 'solicitante', 'nome completo', 'contato', 'nome do proponente'],
  proponente_doc: ['cnpj', 'cpf', 'cnpj/cpf', 'cpf/cnpj', 'documento', 'doc'],
  contato_email: ['email', 'e-mail', 'correio eletronico'],
  contato_telefone: ['telefone', 'celular', 'whatsapp', 'fone'],
  titulo_evento: ['evento', 'titulo', 'nome do evento', 'acao', 'atividade', 'objetivo', 'finalidade'],
  espaco_solicitado: ['espaco', 'local', 'ambiente', 'espaco desejado', 'espaco solicitado', 'sala'],
  data_evento: ['data do evento', 'data pretendida', 'data solicitada', 'data', 'dia do evento'],
  horario_inicio: ['horario inicio', 'hora inicio', 'inicio', 'horario de inicio', 'hora de inicio'],
  horario_fim: ['horario fim', 'hora fim', 'termino', 'fim', 'horario de termino', 'hora termino', 'horario final'],
  publico_estimado: ['publico', 'publico estimado', 'participantes', 'quantidade de pessoas', 'lotacao', 'qtd pessoas'],
  necessidades_ti_som: ['ti', 'som', 'audiovisual', 'equipamentos', 'infraestrutura', 'necessidades de ti', 'recursos tecnicos', 'projetor'],
  interesse_alimentacao: ['alimentacao', 'a&b', 'coffee', 'lanchonete', 'restaurante', 'interesse em alimentacao', 'refeicao'],
  detalhes_alimentacao: ['detalhes alimentacao', 'observacoes alimentacao', 'tipo de alimentacao', 'cardapio'],
  interesse_credenciamento: ['credenciamento', 'carteirinha', 'interesse em credenciamento', 'cadastro sesc', 'associacao'],
  detalhes_credenciamento: ['detalhes credenciamento', 'observacoes credenciamento'],
  observacoes_forms: ['observacoes', 'comentarios', 'informacoes adicionais', 'notas', 'descricao'],
};

export function inferColumnMapping(headers: string[]): FormsMapping {
  const mapping: FormsMapping = {};
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeText(h) }));
  const usedHeaders = new Set<string>();

  for (const field of Object.keys(COLUMN_SYNONYMS) as (keyof FormsMapping)[]) {
    const synonyms = COLUMN_SYNONYMS[field];

    // 1. Exact match first
    const exact = normalizedHeaders.find(
      (h) => !usedHeaders.has(h.raw) && synonyms.includes(h.norm),
    );
    if (exact) {
      mapping[field] = exact.raw;
      usedHeaders.add(exact.raw);
      continue;
    }

    // 2. Partial contains match
    const partial = normalizedHeaders.find(
      (h) =>
        !usedHeaders.has(h.raw) &&
        synonyms.some((syn) => h.norm.includes(syn) || (h.norm.length >= 4 && syn.includes(h.norm))),
    );
    if (partial) {
      mapping[field] = partial.raw;
      usedHeaders.add(partial.raw);
    }
  }

  return mapping;
}

export function normalizeDateValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';

  if (typeof value === 'number' && value > 20000 && value < 80000) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  const str = String(value).trim();
  if (!str) return '';

  // Already ISO YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // Brazilian DD/MM/YYYY or DD-MM-YYYY
  const brMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (brMatch) {
    const day = brMatch[1].padStart(2, '0');
    const month = brMatch[2].padStart(2, '0');
    const year = brMatch[3].length === 2 ? `20${brMatch[3]}` : brMatch[3];
    return `${year}-${month}-${day}`;
  }

  return str;
}

export function normalizeTimeValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';

  if (typeof value === 'number' && value >= 0 && value < 1) {
    const totalMinutes = Math.round(value * 24 * 60);
    const h = Math.floor(totalMinutes / 60) % 24;
    const m = totalMinutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  const str = String(value).trim().replace(/[hH]/g, ':');
  const match = str.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    return `${match[1].padStart(2, '0')}:${match[2]}`;
  }

  // Single hour like "14" or "9h"
  const singleHour = str.match(/^(\d{1,2}):?$/);
  if (singleHour) {
    const h = Number(singleHour[1]);
    if (h >= 0 && h <= 23) return `${String(h).padStart(2, '0')}:00`;
  }

  return str;
}

export function parseBooleanPortuguese(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  const norm = normalizeText(String(value ?? ''));
  if (!norm) return false;
  if (['nao', 'no', 'false', '0', 'nenhum', 'nenhuma', 'n/a', '-'].includes(norm)) {
    return false;
  }
  return ['sim', 'yes', 'true', '1', 's', 'x'].includes(norm) || norm.startsWith('sim');
}

export function parsePositiveInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const digits = String(value).replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number.parseInt(digits, 10);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function parseSpreadsheetBuffer(buffer: Buffer): RawSpreadsheetData {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { headers: [], rows: [], suggestedMapping: {} };
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
  });

  if (rawObjects.length === 0) {
    return { headers: [], rows: [], suggestedMapping: {} };
  }

  const headerSet = new Set<string>();
  for (const row of rawObjects) {
    for (const key of Object.keys(row)) {
      if (key && !key.startsWith('__EMPTY')) {
        headerSet.add(key);
      }
    }
  }
  const headers = Array.from(headerSet);

  const rows = rawObjects.map((row) => {
    const formatted: Record<string, string> = {};
    for (const h of headers) {
      const val = row[h];
      if (val === null || val === undefined) {
        formatted[h] = '';
      } else {
        formatted[h] = String(val).trim();
      }
    }
    return formatted;
  });

  return {
    headers,
    rows,
    suggestedMapping: inferColumnMapping(headers),
  };
}

export function applyMappingToRow(rawRow: Record<string, unknown>, mapping: FormsMapping) {
  const get = (field: keyof FormsMapping) => {
    const col = mapping[field];
    return col ? rawRow[col] : '';
  };

  const alimRaw = get('interesse_alimentacao');
  const alimDetalhes = String(get('detalhes_alimentacao') || '').trim();
  const alimBool = parseBooleanPortuguese(alimRaw);
  const alimExtra =
    alimDetalhes ||
    (alimBool && !['sim', 's', 'true', '1', 'yes'].includes(normalizeText(String(alimRaw)))
      ? String(alimRaw).trim()
      : '');

  const credRaw = get('interesse_credenciamento');
  const credDetalhes = String(get('detalhes_credenciamento') || '').trim();
  const credBool = parseBooleanPortuguese(credRaw);
  const credExtra =
    credDetalhes ||
    (credBool && !['sim', 's', 'true', '1', 'yes'].includes(normalizeText(String(credRaw)))
      ? String(credRaw).trim()
      : '');

  return {
    protocolo: String(get('protocolo') || '').trim(),
    numero_oficio: String(get('numero_oficio') || '').trim(),
    instituicao: String(get('instituicao') || '').trim(),
    proponente_nome: String(get('proponente_nome') || '').trim(),
    proponente_doc: String(get('proponente_doc') || '').trim(),
    contato_email: String(get('contato_email') || '').trim(),
    contato_telefone: String(get('contato_telefone') || '').trim(),
    titulo_evento: String(get('titulo_evento') || '').trim(),
    espaco_solicitado: String(get('espaco_solicitado') || '').trim(),
    data_evento: normalizeDateValue(get('data_evento')),
    horario_inicio: normalizeTimeValue(get('horario_inicio')),
    horario_fim: normalizeTimeValue(get('horario_fim')),
    publico_estimado: parsePositiveInt(get('publico_estimado')),
    necessidades_ti_som: String(get('necessidades_ti_som') || '').trim(),
    interesse_alimentacao: alimBool,
    detalhes_alimentacao: alimExtra,
    interesse_credenciamento: credBool,
    detalhes_credenciamento: credExtra,
    observacoes_forms: String(get('observacoes_forms') || '').trim(),
  };
}

export function buildFormsTemplateWorkbook(): Buffer {
  const sampleRows = [
    {
      'Protocolo': 'CES-2026-003',
      'Número do Ofício': 'OF-089/2026-SEDUC',
      'Instituição / Entidade': 'Secretaria Municipal de Educação',
      'Nome do Proponente': 'Carla Mendes',
      'CNPJ/CPF': '45.123.890/0001-12',
      'E-mail': 'carla.mendes@educacao.gov.br',
      'Telefone': '(11) 98765-4321',
      'Título do Evento': 'Seminário Municipal de Leitura e Mediação',
      'Espaço Solicitado': 'Auditório Principal',
      'Data do Evento': '18/12/2026',
      'Horário Início': '08:30',
      'Horário Fim': '17:00',
      'Público Estimado': 180,
      'Necessidades de TI/Som': '2 microfones sem fio, projetor HDMI, transmissão ao vivo',
      'Interesse em Alimentação': 'Sim - Coffee break para 180 pessoas',
      'Interesse em Credenciamento': 'Sim - Estande de credenciamento na recepção',
      'Observações': 'Montagem desejada a partir das 07h30.',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Respostas MS Forms');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
