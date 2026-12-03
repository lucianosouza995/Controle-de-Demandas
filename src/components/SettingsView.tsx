import { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  ClipboardCopy,
  Plus,
  Save,
  Trash2,
  Webhook,
} from 'lucide-react';
import type { ConfiguracoesSistema, Espaco } from '../../shared/types';
import { api } from '../api';
import { copyTextToClipboard, todayIso } from '../utils/formatters';

interface SettingsViewProps {
  espacos: Espaco[];
  config: ConfiguracoesSistema | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function SettingsView({
  espacos,
  config,
  onRefresh,
  onToast,
}: SettingsViewProps) {
  // General config form
  const [unidadeNome, setUnidadeNome] = useState('');
  const [msFormsUrl, setMsFormsUrl] = useState('');
  const [prazoPadrao, setPrazoPadrao] = useState(5);
  const [setoresText, setSetoresText] = useState('');
  const [gestoresText, setGestoresText] = useState('');
  const [templateMsg, setTemplateMsg] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // New Space form
  const [novoNome, setNovoNome] = useState('');
  const [novaCapacidade, setNovaCapacidade] = useState('');
  const [novaLocalizacao, setNovaLocalizacao] = useState('');
  const [novosRecursos, setNovosRecursos] = useState('');
  const [addingSpace, setAddingSpace] = useState(false);

  // Webhook tester
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!config) return;
    setUnidadeNome(config.unidade_nome);
    setMsFormsUrl(config.ms_forms_url);
    setPrazoPadrao(config.prazo_padrao_forms_dias);
    setSetoresText(config.setores.join('\n'));
    setGestoresText(config.gestores.join('\n'));
    setTemplateMsg(config.mensagem_template_forms);
  }, [config]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavingConfig(true);
    try {
      const setores = setoresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const gestores = gestoresText
        .split('\n')
        .map((g) => g.trim())
        .filter(Boolean);

      await api.updateConfiguracoes({
        unidade_nome: unidadeNome.trim(),
        ms_forms_url: msFormsUrl.trim(),
        prazo_padrao_forms_dias: Number(prazoPadrao) || 5,
        setores,
        gestores,
        mensagem_template_forms: templateMsg,
      });
      await onRefresh();
      onToast('Configurações do sistema salvas.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!novoNome.trim()) {
      setError('Informe o nome do espaço físico.');
      return;
    }
    setAddingSpace(true);
    try {
      await api.createEspaco({
        nome: novoNome.trim(),
        capacidade: Number(novaCapacidade) || 0,
        localizacao: novaLocalizacao.trim(),
        recursos_padrao: novosRecursos.trim(),
      });
      setNovoNome('');
      setNovaCapacidade('');
      setNovaLocalizacao('');
      setNovosRecursos('');
      await onRefresh();
      onToast('Espaço físico adicionado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao adicionar espaço.');
    } finally {
      setAddingSpace(false);
    }
  };

  const handleToggleSpace = async (sp: Espaco) => {
    try {
      await api.updateEspaco(sp.id, { ativo: sp.ativo ? 0 : 1 });
      await onRefresh();
      onToast(`Espaço "${sp.nome}" ${sp.ativo ? 'desativado' : 'ativado'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar espaço.');
    }
  };

  const handleDeleteSpace = async (sp: Espaco) => {
    try {
      await api.deleteEspaco(sp.id);
      await onRefresh();
      onToast(`Espaço "${sp.nome}" removido.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover espaço.');
    }
  };

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhook/forms`
      : 'http://localhost:3000/api/webhook/forms';

  const sampleWebhookPayload = JSON.stringify(
    {
      protocolo: '',
      numero_oficio: 'OF-POWER-2026',
      instituicao: 'Instituto Parceiro (Teste Webhook)',
      proponente_nome: 'Lucas Pereira',
      proponente_doc: '11.222.333/0001-81',
      contato_email: 'lucas@parceiro.org.br',
      titulo_evento: 'Oficina Aberta via Power Automate',
      espaco_solicitado: espacos[0]?.nome || 'Auditório Principal',
      data_evento: todayIso(),
      horario_inicio: '15:00',
      horario_fim: '17:00',
      publico_estimado: 80,
      necessidades_ti_som: 'Projetor e 1 microfone',
      interesse_alimentacao: true,
      interesse_credenciamento: true,
    },
    null,
    2,
  );

  const handleTestWebhook = async () => {
    setTestingWebhook(true);
    setWebhookStatus('');
    setError('');
    try {
      const res = await api.testWebhook(JSON.parse(sampleWebhookPayload));
      await onRefresh();
      setWebhookStatus(
        `Webhook processado com sucesso: protocolo ${res.protocolo} (${res.acao}) aberto em Triagem Setorial.`,
      );
      onToast(`Teste do webhook concluído (${res.protocolo}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao testar webhook.');
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <div className="space-y-8">
      {error && (
        <div role="alert" className="p-3.5 rounded-md bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* 1. Physical Spaces Management */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <Building2 className="w-4 h-4 text-blue-700" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Espaços Físicos da Unidade
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cadastre os ambientes disponíveis para cessão, capacidade máxima e recursos padrão.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <form
            onSubmit={handleAddSpace}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end pb-5 border-b border-slate-200"
          >
            <div>
              <label htmlFor="sp-nome" className="block text-xs font-medium text-slate-700 mb-1">
                Nome do Espaço *
              </label>
              <input
                id="sp-nome"
                type="text"
                required
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                placeholder="Ex.: Sala de Reuniões 02"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="sp-cap" className="block text-xs font-medium text-slate-700 mb-1">
                Capacidade
              </label>
              <input
                id="sp-cap"
                type="number"
                min={0}
                value={novaCapacidade}
                onChange={(e) => setNovaCapacidade(e.target.value)}
                placeholder="Ex.: 80"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="sp-loc" className="block text-xs font-medium text-slate-700 mb-1">
                Localização
              </label>
              <input
                id="sp-loc"
                type="text"
                value={novaLocalizacao}
                onChange={(e) => setNovaLocalizacao(e.target.value)}
                placeholder="Ex.: Bloco B — 2º Andar"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="sp-rec" className="block text-xs font-medium text-slate-700 mb-1">
                Recursos Padrão
              </label>
              <input
                id="sp-rec"
                type="text"
                value={novosRecursos}
                onChange={(e) => setNovosRecursos(e.target.value)}
                placeholder="Ex.: TV 65, projetor, Wi-Fi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
              />
            </div>
            <button
              type="submit"
              disabled={addingSpace}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Adicionar Espaço
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pr-4">Espaço</th>
                  <th className="py-2.5 px-4 text-right">Capacidade</th>
                  <th className="py-2.5 px-4">Localização</th>
                  <th className="py-2.5 px-4">Recursos Padrão</th>
                  <th className="py-2.5 px-4">Situação</th>
                  <th className="py-2.5 pl-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {espacos.map((sp) => (
                  <tr key={sp.id}>
                    <td className="py-3 pr-4 font-semibold text-slate-900 whitespace-nowrap">
                      {sp.nome}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sp.capacidade}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {sp.localizacao || '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                      {sp.recursos_padrao || '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          sp.ativo ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {sp.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="py-3 pl-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => handleToggleSpace(sp)}
                        className="text-blue-700 hover:underline font-medium"
                      >
                        {sp.ativo ? 'Desativar' : 'Ativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSpace(sp)}
                        aria-label={`Remover espaço ${sp.nome}`}
                        className="text-red-700 hover:text-red-800 inline-flex items-center align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 2. Microsoft Forms URL, Sectors & Managers */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-5"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Parâmetros do Fluxo, Setores e Microsoft Forms
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Personalize a URL oficial do Forms, lista de setores avaliadores, gestores e modelo de
            mensagem da Secretaria.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cfg-unidade" className="block text-xs font-medium text-slate-700 mb-1">
              Nome da Unidade
            </label>
            <input
              id="cfg-unidade"
              type="text"
              value={unidadeNome}
              onChange={(e) => setUnidadeNome(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label htmlFor="cfg-forms-url" className="block text-xs font-medium text-slate-700 mb-1">
              URL Oficial do Microsoft Forms
            </label>
            <input
              id="cfg-forms-url"
              type="url"
              value={msFormsUrl}
              onChange={(e) => setMsFormsUrl(e.target.value)}
              placeholder="https://forms.office.com/r/..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label htmlFor="cfg-prazo" className="block text-xs font-medium text-slate-700 mb-1">
              Prazo Padrão de Resposta (dias)
            </label>
            <input
              id="cfg-prazo"
              type="number"
              min={1}
              max={60}
              value={prazoPadrao}
              onChange={(e) => setPrazoPadrao(Number(e.target.value) || 5)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cfg-setores" className="block text-xs font-medium text-slate-700 mb-1">
              Setores Participantes da Triagem (um por linha)
            </label>
            <textarea
              id="cfg-setores"
              rows={6}
              value={setoresText}
              onChange={(e) => setSetoresText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>
          <div>
            <label htmlFor="cfg-gestores" className="block text-xs font-medium text-slate-700 mb-1">
              Lista de Gestores / Operadores (um por linha)
            </label>
            <textarea
              id="cfg-gestores"
              rows={6}
              value={gestoresText}
              onChange={(e) => setGestoresText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div>
          <label htmlFor="cfg-template" className="block text-xs font-medium text-slate-700 mb-1">
            Modelo de Mensagem para Envio do Forms (placeholders:{' '}
            <code className="font-mono text-[11px]">
              {'{{proponente}} {{numero_oficio}} {{titulo_evento}} {{instituicao}} {{unidade}} {{prazo}} {{forms_url}} {{protocolo}}'}
            </code>
            )
          </label>
          <textarea
            id="cfg-template"
            rows={5}
            value={templateMsg}
            onChange={(e) => setTemplateMsg(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {savingConfig ? 'Salvando...' : 'Salvar Configurações'}
          </button>
        </div>
      </form>

      {/* 3. Power Automate Webhook Integration */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Webhook className="w-5 h-5 text-blue-700 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Integração via Webhook (Power Automate / MS Forms)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure um fluxo no Power Automate com ação HTTP POST apontando para o endpoint
                abaixo para receber respostas do Microsoft Forms em tempo real.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={testingWebhook}
            onClick={handleTestWebhook}
            className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-blue-300 rounded-md hover:bg-blue-50 whitespace-nowrap"
          >
            {testingWebhook ? 'Enviando...' : 'Enviar Teste de Webhook'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono">
          <span className="truncate text-slate-800">POST {webhookUrl}</span>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyTextToClipboard(webhookUrl);
              if (ok) {
                setCopiedWebhook(true);
                onToast('URL do webhook copiada.');
                setTimeout(() => setCopiedWebhook(false), 2000);
              }
            }}
            className="inline-flex items-center gap-1 text-slate-700 hover:text-blue-700 shrink-0"
          >
            {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
            {copiedWebhook ? 'Copiado' : 'Copiar URL'}
          </button>
        </div>

        {webhookStatus && (
          <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {webhookStatus}
          </div>
        )}

        <div>
          <span className="block text-xs font-medium text-slate-600 mb-1.5">
            Exemplo de Payload JSON aceito:
          </span>
          <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-md text-xs font-mono overflow-x-auto">
            {sampleWebhookPayload}
          </pre>
        </div>
      </section>
    </div>
  );
}
