'use strict';

export const flowData = {
  statuses: {
    project: { active: 'Em andamento', planned: 'Planejamento', done: 'Concluído' },
    task: { pending: 'A fazer', active: 'Em andamento', done: 'Concluída' },
  },
  priorities: { high: 'Alta', medium: 'Média', low: 'Baixa' },
  people: {
    MP: ['Marina Pereira', 'fern'],
    RS: ['Rafael Santos', 'blue'],
    LC: ['Luísa Costa', 'peach'],
    CA: ['Camila Alves', 'violet'],
    MF: ['Mateus Ferreira', 'sand'],
    JA: ['Júlia Andrade', 'fern'],
    PF: ['Pedro Freitas', 'blue'],
    BA: ['Bianca Azevedo', 'peach'],
  },
  projects: [
    { id: 'site', title: 'Site institucional', short: 'Site', area: 'Design e conteúdo', icon: 'window', color: 'fern', status: 'active', priority: 'high', baseline: 38, team: ['MP', 'RS', 'LC'] },
    { id: 'app', title: 'App do cliente', short: 'App', area: 'Produto digital', icon: 'phone', color: 'violet', status: 'active', priority: 'high', baseline: 50, team: ['RS', 'CA', 'MF'] },
    { id: 'campaign', title: 'Campanha de lançamento', short: 'Campanha', area: 'Marketing', icon: 'megaphone', color: 'peach', status: 'active', priority: 'medium', baseline: 24, team: ['LC', 'PF', 'BA'] },
    { id: 'integration', title: 'Integrações', short: 'Integrações', area: 'Engenharia', icon: 'layers', color: 'blue', status: 'active', priority: 'medium', baseline: 66, team: ['CA', 'MF', 'JA'] },
    { id: 'portal', title: 'Portal de parceiros', short: 'Portal', area: 'Operações', icon: 'folder', color: 'sand', status: 'planned', priority: 'low', baseline: 10, team: ['MP', 'JA', 'BA'] },
  ],
  taskSeeds: {
    site: [
      ['Revisar textos da página inicial', 'active', 'high', 2],
      ['Testar navegação em dispositivos móveis', 'pending', 'high', 5],
      ['Entrevistar as áreas de negócio', 'done', 'medium', -24],
      ['Mapear o conteúdo do site atual', 'done', 'medium', -21],
      ['Aprovar arquitetura de informação', 'done', 'high', -17],
      ['Definir componentes da página inicial', 'done', 'medium', -10],
    ],
    app: [
      ['Validar o fluxo de cadastro', 'active', 'high', 1],
      ['Publicar versão para testes internos', 'pending', 'medium', 9],
      ['Documentar estados do aplicativo', 'done', 'medium', -22],
      ['Implementar a tela de boas-vindas', 'done', 'high', -17],
      ['Integrar recuperação de senha', 'done', 'high', -13],
      ['Revisar navegação entre telas', 'done', 'medium', -9],
      ['Configurar mensagens de validação', 'done', 'low', -6],
    ],
    campaign: [
      ['Aprovar calendário de publicação', 'active', 'medium', 0],
      ['Revisar variações de criativos', 'active', 'high', 4],
      ['Agendar primeira rodada de publicações', 'pending', 'medium', 11],
      ['Definir público da campanha', 'done', 'high', -18],
      ['Alinhar mensagens com a marca', 'done', 'medium', -12],
      ['Criar rascunho das peças principais', 'done', 'medium', -5],
    ],
    integration: [
      ['Homologar sincronização de contatos', 'active', 'high', -1],
      ['Documentar endpoints do CRM', 'done', 'medium', -23],
      ['Mapear campos de integração', 'done', 'medium', -18],
      ['Validar credenciais de homologação', 'done', 'high', -14],
      ['Configurar rotina de sincronização', 'done', 'high', -10],
      ['Revisar logs de monitoramento', 'done', 'low', -4],
    ],
    portal: [
      ['Priorizar requisitos para o piloto', 'active', 'medium', 8],
      ['Agendar entrevistas com parceiros', 'pending', 'low', 10],
      ['Estimar esforço para o piloto', 'pending', 'medium', 14],
      ['Levantar as necessidades das equipes', 'done', 'medium', -9],
      ['Identificar parceiros para o piloto', 'done', 'low', -3],
    ],
  },
  notifications: [
    { id: 'site-1', icon: 'calendar', title: 'Revisão do site', label: 'Confira o prazo da revisão de textos.' },
    { id: 'app-1', icon: 'tasks', title: 'Validação do cadastro', label: 'Consulte os detalhes da próxima entrega do app.' },
    { id: 'campaign-1', icon: 'megaphone', title: 'Calendário da campanha', label: 'A aprovação do calendário está em andamento.' },
  ],
};
