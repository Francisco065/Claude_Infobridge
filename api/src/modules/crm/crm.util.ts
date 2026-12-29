// Funções puras do CRM (datas de follow-up, chaves de importação,
// telefones e classificação de mensagens). Sem banco, fáceis de testar.

/** Data de hoje no fuso de Brasília (AAAA-MM-DD). */
export function hojeBrasil(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

/** Soma dias a uma data AAAA-MM-DD. */
export function somarDias(data: string, dias: number): string {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Empurra sábado e domingo para a segunda seguinte. */
export function diaUtil(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  if (dow === 6) return somarDias(data, 2);
  if (dow === 0) return somarDias(data, 1);
  return data;
}

/** 9h da manhã em Brasília (12h UTC) do dia informado. */
export function noveDaManha(data: string): Date {
  return new Date(`${data}T12:00:00.000Z`);
}

/** Data de follow-up: hoje + N dias, caindo em dia útil, às 9h. */
export function followUpEm(dias: number, base = hojeBrasil()): Date {
  return noveDaManha(diaUtil(somarDias(base, dias)));
}

export function semAcento(s: string): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Primeiro CNPJ de 14 dígitos que aparecer no texto (aceita pontuação). */
export function extrairCnpj(texto?: string | null): string | null {
  if (!texto) return null;
  const m = texto.match(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/);
  if (!m) return null;
  const d = m[0].replace(/\D/g, '');
  return d.length === 14 ? d : null;
}

/** Chave para não duplicar a mesma empresa ao reimportar a planilha. */
export function chaveImportacao(nome: string, endereco?: string | null, cnpj?: string | null): string {
  if (cnpj) return `cnpj:${cnpj}`;
  const norm = (s?: string | null) => semAcento(s ?? '').replace(/[^a-z0-9]+/g, ' ').trim();
  return `nome:${norm(nome)}|${norm(endereco)}`.slice(0, 300);
}

/**
 * Números de telefone brasileiros encontrados num texto livre, já no formato
 * do WhatsApp (55 + DDD + número). Ignora 0800 e números sem DDD.
 */
export function telefonesBR(texto?: string | null): string[] {
  if (!texto) return [];
  const achados = new Set<string>();
  const re = /(\+?55\s*)?\(?(\d{2})\)?\s*(9?\s*\d{4})[\s.-]?(\d{4})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const ddd = m[2];
    const numero = (m[3] + m[4]).replace(/\D/g, '');
    if (ddd.startsWith('0') || numero.length < 8) continue;
    achados.add(`55${ddd}${numero}`);
  }
  return Array.from(achados);
}

/** Celular (começa com 9 depois do DDD, 13 dígitos com 55)? */
export const ehCelular = (wa: string) => /^55\d{2}9\d{8}$/.test(wa);

/**
 * Chave para casar números: DDD + últimos 8 dígitos. Resolve o "nono dígito",
 * que o WhatsApp às vezes manda sem (5534 9xxxx-xxxx x 5534 xxxx-xxxx).
 */
export function chaveTelefone(numero: string): string | null {
  let d = (numero ?? '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

/** Número com DDI, só dígitos. 10 ou 11 dígitos sem DDI ganham o 55. */
export function normalizarTelefone(numero: string): string {
  const d = (numero ?? '').replace(/\D/g, '');
  if ((d.length === 10 || d.length === 11) && !d.startsWith('55')) return `55${d}`;
  return d;
}

const RE_PARAR = /\b(parar de (me )?(mandar|enviar|chamar)|pode parar|pare de|para de (me )?(mandar|enviar)|sair da lista|me remov|remova|remover meu|descadastr|nao (me )?(mande|envie|mandem|enviem|chame)|nao quero (mais )?receber|stop)\b/;

/** Pedido claro para não receber mais mensagens (vira "Não abordar"). */
export function pediuParaParar(texto?: string | null): boolean {
  return RE_PARAR.test(semAcento(texto ?? ''));
}

/** Classificação simples por palavras-chave (sem IA, sem custo, previsível). */
export function classificarMensagem(texto?: string | null): 'interesse' | 'reuniao' | 'preco' | 'suporte' | 'sem_interesse' | 'outros' {
  const t = semAcento(texto ?? '');
  if (!t.trim()) return 'outros';
  if (pediuParaParar(t) || /\b(nao tenho interesse|sem interesse|nao temos interesse|nao precisamos|nao preciso|ja temos|ja usamos|nao e o momento)\b/.test(t)) return 'sem_interesse';
  if (/\b(reuniao|agendar|agenda|marcar|marcamos|horario|visita|apresentacao|demonstracao|demo|me liga|pode ligar|ligacao|call|amanha|semana que vem)\b/.test(t)) return 'reuniao';
  if (/\b(preco|precos|valor|valores|quanto custa|quanto fica|custo|orcamento|proposta|mensalidade|tabela)\b/.test(t)) return 'preco';
  if (/\b(problema|erro|nao funciona|nao abre|suporte|senha|acesso|nao aparece|travou|parou)\b/.test(t)) return 'suporte';
  if (/\b(interesse|interessad|quero saber|mais informac|como funciona|me explica|gostaria|tenho interesse|pode mandar|manda|sim|claro|bora|vamos)\b/.test(t)) return 'interesse';
  return 'outros';
}

/** Explicação em português dos erros mais comuns da API do WhatsApp (Cloud API). */
const ERROS_WHATSAPP: Record<number, string> = {
  0: 'A Meta recusou o token de acesso. Se for o token temporário do número de teste, ele vence em 24 horas: gere outro no painel e conecte de novo.',
  190: 'O token de acesso venceu ou foi trocado. Gere outro no painel da Meta e conecte de novo.',
  10: 'O app não tem permissão para esse envio.',
  200: 'O app não tem permissão para esse envio.',
  368: 'A conta foi bloqueada temporariamente por política da Meta.',
  130429: 'Limite de envio da Meta atingido. Tente de novo em alguns minutos.',
  130472: 'O número do cliente faz parte de um teste da Meta e não recebe essa mensagem.',
  130497: 'A conta não pode mandar mensagens para números desse país.',
  131000: 'Erro desconhecido na Meta. Tente de novo.',
  131005: 'O app não tem permissão para esse envio.',
  131008: 'Faltou um campo obrigatório no envio.',
  131009: 'Um valor do envio é inválido.',
  131016: 'O serviço da Meta está fora do ar no momento.',
  131021: 'O número de origem e o de destino são o mesmo.',
  131026: 'A mensagem não pôde ser entregue: o número pode não ter WhatsApp, estar com uma versão antiga do app, não ter aceitado os termos novos do WhatsApp ou ter bloqueado a empresa.',
  131030: 'O número do cliente não está na lista de destinatários do número de teste. Adicione em WhatsApp → Configuração da API, no campo "Para".',
  131031: 'A conta do WhatsApp Business está bloqueada pela Meta.',
  131042: 'Problema de pagamento na conta do WhatsApp Business: falta forma de pagamento válida ou há fatura em aberto no WhatsApp Manager.',
  131045: 'O número de origem não está registrado na Meta.',
  131047: 'Passaram mais de 24 horas da última mensagem do cliente. Só modelo aprovado pode ser enviado agora.',
  131048: 'Limite de spam: muitas mensagens foram bloqueadas ou denunciadas.',
  131049: 'A Meta segurou a mensagem para preservar o engajamento do cliente.',
  131051: 'Tipo de mensagem não suportado.',
  131052: 'Não deu para baixar a mídia enviada pelo cliente.',
  131053: 'Não deu para enviar a mídia.',
  131056: 'Muitas mensagens para o mesmo número em pouco tempo. Espere um pouco.',
  131057: 'A conta está em manutenção na Meta.',
  133010: 'O número de origem não está registrado na Meta. Termine o cadastro do número.',
};

/** Texto curto do erro da Meta: código e explicação (ou o título que a Meta mandou). */
export function explicarErroWhatsapp(e: any): string {
  const codigo = Number(e?.code);
  const detalhe = e?.error_data?.details ?? e?.message ?? e?.title ?? '';
  const pt = Number.isFinite(codigo) ? ERROS_WHATSAPP[codigo] : undefined;
  return `${Number.isFinite(codigo) ? `${codigo}: ` : ''}${pt ?? detalhe ?? 'erro sem descrição'}`.slice(0, 400);
}
