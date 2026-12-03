# SGC Espaços — Sistema de Gestão de Cessão de Espaços e Parcerias

Sistema web corporativo desenvolvido para rodar em ambiente local (`localhost` ou rede interna), centralizando solicitações de cessão de espaços físicos e parcerias recebidas via ofício, integrando a validação paralela entre múltiplos setores, prevenindo conflitos de agenda e preparando a consolidação final para lançamento no **Siplan**.

---

## Arquitetura e Estrutura do Projeto

```text
├── server.ts                   # Entrada principal Express + Vite (porta 3000)
├── server/
│   ├── db.ts                   # Conexão SQLite (better-sqlite3), schema das 5 tabelas e seeds iniciais
│   ├── logic.ts                # Detector de conflitos de agenda, prazos, checklist Forms e resumo Siplan
│   ├── formsParser.ts          # Parser inteligente de planilhas .xlsx/.csv do Microsoft Forms
│   ├── routes.ts               # Rotas REST (/api/demandas, /api/agenda, /api/import, /api/webhook/forms)
│   └── logic.test.ts           # Testes unitários automatizados (node:test)
├── shared/
│   └── types.ts                # Tipos TypeScript e constantes da máquina de estados
├── src/
│   ├── App.tsx                 # Layout principal (Sidebar, Breadcrumb e Modais)
│   ├── api.ts                  # Cliente HTTP tipado para a API local
│   ├── utils/formatters.ts     # Formatação de datas PT-BR, contagem regressiva e área de transferência
│   └── components/
│       ├── DashboardView.tsx       # KPIs, alertas de prazos vencendo e conflitos detectados
│       ├── WorkflowBoardView.tsx   # Quadro Kanban (6 etapas) + Tabela filtrável
│       ├── DemandaDetailModal.tsx  # Detalhamento completo, Gerência, Pareceres Setoriais e Resumo Siplan
│       ├── NewOficioModal.tsx      # Cadastro inicial de Ofício (Secretaria)
│       ├── FormsImportModal.tsx    # Importador inteligente de planilhas .xlsx/.csv do MS Forms
│       ├── AgendaView.tsx          # Verificador instantâneo de conflito e agenda consolidada
│       └── SettingsView.tsx        # Gestão de espaços físicos, setores, gestores, URL Forms e Webhook
└── data/
    └── cessao_espacos.db       # Banco SQLite criado automaticamente na primeira execução
```

---

## Pré-requisitos

- **Node.js 20+** (recomendado Node 22 LTS)
- **npm** (incluso no Node.js)

---

## Como Instalar e Rodar em Localhost

1. **Instale as dependências:**
   ```bash
   npm install
   ```

2. **(Opcional) Configure variáveis de ambiente:**
   Copie `.env.example` para `.env` caso queira alterar a porta, o caminho do arquivo SQLite ou definir um token secreto para o webhook do Power Automate (`FORMS_WEBHOOK_SECRET`).

3. **Execute o sistema em modo de desenvolvimento:**
   ```bash
   npm run dev
   ```
   O servidor subirá em `http://localhost:3000` (acessível também via IP da máquina na rede interna).
   Na primeira execução, o banco SQLite `data/cessao_espacos.db` é criado automaticamente com espaços físicos, setores padrão e 8 demandas de exemplo distribuídas por todas as etapas do fluxo.

4. **Para rodar testes unitários das regras de negócio:**
   ```bash
   npx tsx --test server/logic.test.ts
   ```

5. **Build de produção (rede interna):**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

---

## Banco de Dados SQLite

O banco local armazena todas as informações em arquivo único (`data/cessao_espacos.db`) com as 5 tabelas principais:

- `espacos`: Cadastro de ambientes físicos, capacidade, localização e recursos padrão.
- `demandas`: Registro completo do ofício, decisões da gerência, prazos do Forms, agenda, retorno ao proponente e status de lançamento no Siplan.
- `pareceres_setoriais`: Avaliações paralelas por setor (`Gerência`, `Programação`, `Alimentação`, `Credenciamento`, `Infraestrutura/TI`, `Manutenção`).
- `historico_logs`: Trilha cronológica de auditoria de todas as ações realizadas.
- `configuracoes`: URL oficial do Microsoft Forms, prazo padrão, lista de setores/gestores e modelo de mensagem da Secretaria.

---

## Integração com Microsoft Forms e Power Automate

### Opção 1 — Importação de Planilha (.xlsx / .csv)
1. Exporte as respostas do Microsoft Forms em formato Excel (`.xlsx`).
2. Clique em **Importar Forms** no topo do sistema (você também pode baixar a **Planilha Modelo** dentro do modal para testes).
3. O sistema mapeia automaticamente as colunas em português, alerta conflitos de agenda e permite vincular cada resposta ao protocolo do ofício correspondente, movendo a demanda automaticamente para **Triagem Setorial**.

### Opção 2 — Webhook em Tempo Real (`POST /api/webhook/forms`)
No **Power Automate**, crie um fluxo acionado por *"Quando uma nova resposta é enviada"* no Microsoft Forms e adicione uma ação **HTTP (POST)** para:

- **URL:** `http://<IP-DO-SERVIDOR>:3000/api/webhook/forms`
- **Header opcional (se `FORMS_WEBHOOK_SECRET` estiver definido no `.env`):** `x-webhook-secret: <seu-segredo>`
- **Body (JSON):**
  ```json
  {
    "protocolo": "CES-2026-003",
    "numero_oficio": "OF-089/2026-SEDUC",
    "instituicao": "Secretaria Municipal de Educação",
    "proponente_nome": "Carla Mendes",
    "proponente_doc": "45.123.890/0001-12",
    "contato_email": "carla.mendes@educacao.gov.br",
    "titulo_evento": "Seminário Municipal de Leitura",
    "espaco_solicitado": "Auditório Principal",
    "data_evento": "2026-12-18",
    "horario_inicio": "08:30",
    "horario_fim": "17:00",
    "publico_estimado": 180,
    "necessidades_ti_som": "2 microfones sem fio e projetor HDMI",
    "interesse_alimentacao": true,
    "interesse_credenciamento": true
  }
  ```
