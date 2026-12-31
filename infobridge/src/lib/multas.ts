// Multas e consultas externas (Direct Data). Tipos e contas das telas de
// Multas, Consulta avulsa e Serviços por cliente.
// O catálogo e os preços espelham api/src/modules/consultas/directdata.client.ts.

export type ServicoRotina = "multas_radar" | "prf_infracoes" | "renainf" | "estadual";
export type ServicoAvulso = ServicoRotina | "cnh_completa" | "cnh_plus" | "antt_regularidade" | "gravame" | "renajud" | "roubo_furto";

export type Multa = {
  id: string; placa: string; fonte: string; numeroAuto: string;
  orgaoAutuador: string | null; codigoInfracao: string | null; descricao: string | null;
  dataInfracao: string | null; local: string | null; municipio: string | null; uf: string | null;
  pontos: number | null; gravidade: string | null; valor: number | null; situacao: string | null;
  limiteDefesa: string | null; limiteRecurso: string | null;
  primeiraVezEm: string; vistoEm: string;
};

export type ServicoCliente = {
  servico: ServicoRotina; ativo: boolean; intervaloDias: number; margemPerc?: number; nome: string; preco: number;
};
export type ConfigServicosCliente = {
  empresaId: string; franquiaAvulsasMes: number; servicos: ServicoCliente[];
  /** Consulta avulsa extra (acima da franquia): margem sobre o custo do pacote padrão, ou preço fixo. */
  margemAvulsaPerc: number; precoAvulsaExtraFixo: number | null;
  custoPacoteAvulso: number; pacoteAvulso: string[]; precoAvulsaExtra: number;
};

/** Preço da avulsa extra com os valores da tela (mesma conta da API). */
export const precoExtraAvulsa = (c: Pick<ConfigServicosCliente, "custoPacoteAvulso" | "margemAvulsaPerc" | "precoAvulsaExtraFixo">) =>
  c.precoAvulsaExtraFixo != null ? c.precoAvulsaExtraFixo : Math.round(c.custoPacoteAvulso * (1 + (c.margemAvulsaPerc ?? 100) / 100) * 100) / 100;

export type Comprovante = {
  /** Conta de demonstração: resultado fictício, sem consulta real. */
  demonstracao?: boolean;
  numero: string; codigoVerificacao: string; consultadoEm: string;
  empresa: { nome: string; razaoSocial: string; cnpj: string | null };
  solicitante: string | null; finalidade: string;
  dados: { placa: string | null; renavam: string | null; cpf: string | null; documentoAntt: string | null };
};

export type ResultadoAvulsa = {
  comprovante?: Comprovante;
  resultados: { servico: ServicoAvulso; nome: string; resultado: string; mensagem: string | null; dados: unknown }[];
  franquia: { incluidas: number; usadasNoMes: number; excedeu: boolean; precoExtra?: number };
};

/** Catálogo da consulta avulsa: o que cada serviço precisa. O custo não fica aqui
 *  (o código da página chega a todo usuário); a equipe interna busca em /consultas/precos. */
export const CATALOGO_AVULSO: { servico: ServicoAvulso; nome: string; precisa: "placa" | "placa_renavam" | "cpf" | "doc_antt"; grupo: "veiculo" | "motorista" | "transportador"; dica?: string }[] = [
  { servico: "multas_radar", nome: "Multas pela placa (base nacional de infrações)", precisa: "placa", grupo: "veiculo" },
  { servico: "prf_infracoes", nome: "Infrações da PRF", precisa: "placa_renavam", grupo: "veiculo", dica: "Precisa do RENAVAM" },
  { servico: "estadual", nome: "Situação no Detran do estado", precisa: "placa", grupo: "veiculo", dica: "Licenciamento, débitos e restrições" },
  { servico: "renainf", nome: "RENAINF", precisa: "placa", grupo: "veiculo" },
  { servico: "roubo_furto", nome: "Roubo e furto", precisa: "placa", grupo: "veiculo" },
  { servico: "gravame", nome: "Gravame (financiamento)", precisa: "placa", grupo: "veiculo" },
  { servico: "renajud", nome: "Renajud (bloqueio judicial)", precisa: "placa", grupo: "veiculo" },
  { servico: "cnh_completa", nome: "CNH completa", precisa: "cpf", grupo: "motorista", dica: "Validade, categoria, bloqueios e exame toxicológico" },
  { servico: "cnh_plus", nome: "CNH plus", precisa: "cpf", grupo: "motorista", dica: "Validade e categoria" },
  { servico: "antt_regularidade", nome: "Regularidade na ANTT", precisa: "doc_antt", grupo: "transportador", dica: "CPF, CNPJ ou RNTRC do transportador" },
];

export const NOME_FONTE: Record<string, string> = {
  multas_radar: "Base nacional", prf_infracoes: "PRF", renainf: "RENAINF", estadual: "Detran",
};

export const RESULTADO_TEXTO: Record<string, string> = {
  ok: "Consultado", nao_encontrado: "Nada encontrado",
  em_processamento: "Consulta em processamento. Tente de novo em alguns minutos",
  sem_saldo: "Consulta indisponível no momento", nao_autenticado: "Consulta indisponível no momento",
  manutencao: "Consulta em manutenção no momento", erro: "Não foi possível consultar agora",
};

export const brl = (v: number | null | undefined, casas = 2) =>
  v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });

export const soAlfanumerico = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const soDigitos = (v: string) => v.replace(/\D/g, "");
export const placaValida = (v: string) => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(soAlfanumerico(v));

/** Consultas por veículo num mês de 30 dias, dado o intervalo em dias. */
export const consultasPorMes = (intervaloDias: number) => 30 / Math.max(1, intervaloDias);

/** Custo e preço ao cliente de um serviço, por veículo e por mês. */
export function contaServico(s: { preco: number; intervaloDias: number; margemPerc?: number }) {
  const custoVeiculo = s.preco * consultasPorMes(s.intervaloDias);
  const precoVeiculo = custoVeiculo * (1 + (s.margemPerc ?? 100) / 100);
  return { custoVeiculo, precoVeiculo, margemVeiculo: precoVeiculo - custoVeiculo };
}

/** Totais da configuração de um cliente para uma frota de N veículos. */
export function resumoCliente(servicos: ServicoCliente[], veiculos: number) {
  const ativos = servicos.filter((s) => s.ativo);
  const porVeiculo = ativos.reduce((acc, s) => {
    const c = contaServico(s);
    acc.custo += c.custoVeiculo; acc.preco += c.precoVeiculo;
    acc.consultas += consultasPorMes(s.intervaloDias);
    return acc;
  }, { custo: 0, preco: 0, consultas: 0 });
  return {
    custoVeiculo: porVeiculo.custo, precoVeiculo: porVeiculo.preco,
    consultasMes: porVeiculo.consultas * veiculos,
    custoMes: porVeiculo.custo * veiculos, precoMes: porVeiculo.preco * veiculos,
    margemMes: (porVeiculo.preco - porVeiculo.custo) * veiculos,
  };
}

/** Texto da linha da proposta comercial, com o preço por veículo arredondado para cima. */
export function linhaProposta(servicos: ServicoCliente[], avulsa?: { franquia: number; precoExtra: number }) {
  const ativos = servicos.filter((s) => s.ativo);
  const extra = !avulsa ? ""
    : avulsa.franquia > 0
      ? ` Inclui ${avulsa.franquia} consultas avulsas por mês; a consulta avulsa extra custa ${brl(avulsa.precoExtra)}.`
      : ` Consulta avulsa sem franquia: ${brl(avulsa.precoExtra)} por consulta.`;
  if (!ativos.length) return avulsa ? `Consulta avulsa de veículo e motorista.${extra}` : "";
  const { precoVeiculo } = resumoCliente(servicos, 1);
  const preco = Math.ceil(precoVeiculo * 10) / 10;
  const nomes = ativos.map((s) => `${s.nome} (${s.intervaloDias === 7 ? "semanal" : `a cada ${s.intervaloDias} dias`})`).join(", ");
  return `Consulta automática de multas: ${nomes}. ${brl(preco)} por veículo/mês.${extra}`;
}

/** Contagem por chave, do maior para o menor. */
export function agrupar<T>(itens: T[], chave: (x: T) => string | null | undefined, valor?: (x: T) => number) {
  const m = new Map<string, { chave: string; qtd: number; valor: number }>();
  for (const it of itens) {
    const k = (chave(it) || "Não informado").trim();
    const e = m.get(k) ?? { chave: k, qtd: 0, valor: 0 };
    e.qtd += 1; e.valor += valor ? valor(it) || 0 : 0;
    m.set(k, e);
  }
  return Array.from(m.values()).sort((a, b) => b.qtd - a.qtd || b.valor - a.valor);
}

/** Converte "dd/mm/aaaa" (com ou sem hora) em Date; null se não der. */
export function dataBr(v: string | null): Date | null {
  const m = (v ?? "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Situação "aberta" pelos textos das fontes (pago/quitado/cancelado = fechada). */
export const multaAberta = (m: Multa) => !/pag|quitad|cancel|baixad/i.test(m.situacao ?? "");

/** Linha de infração no comprovante, igual para Radar, PRF e RENAINF. */
export type LinhaInfracao = {
  data: string; infracao: string; auto: string; orgao: string; local: string;
  pontos: string; valor: number | null; situacao: string;
};

const txt = (v: unknown) => (v == null ? "" : String(v).trim());
export const valorReais = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v;
  let s = String(v).replace(/[^\d,.-]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

/** Infrações do retorno da consulta (mesma leitura do worker, em consultas/directdata.py). */
export function infracoesDoRetorno(servico: string, retorno: unknown): LinhaInfracao[] {
  const r = (retorno ?? {}) as Record<string, unknown>;
  const lista = (k: string) => (Array.isArray(r[k]) ? (r[k] as Record<string, unknown>[]) : []);
  if (servico === "multas_radar") {
    return lista("infracoes").map((i) => {
      const d = (i.detalhes ?? {}) as Record<string, unknown>;
      return {
        data: txt(d.dataHora || i.dataInfracao), infracao: txt(d.descricao || i.descricaoInfracao),
        auto: txt(d.numeroAutoInfracao || d.codigoRenainf), orgao: txt(d.orgaoAutuador),
        local: [txt(d.local), [txt(d.municipio), txt(d.ufCometimento || d.uf)].filter(Boolean).join("/")].filter(Boolean).join(", "),
        pontos: txt(d.pontos), valor: valorReais(d.valor), situacao: txt(i.situacao),
      };
    });
  }
  if (servico === "prf_infracoes") {
    return lista("infracoes").map((i) => ({
      data: txt(i.dataInfracao), infracao: txt(i.descricaoInfracao), auto: txt(i.autoInfracao), orgao: "PRF",
      local: txt(i.localInfracao), pontos: txt(i.pontos),
      valor: valorReais(i.valorFinal ?? i.valorDevido ?? i.valorMulta), situacao: txt(i.statusInfracao || i.faseAutuacao),
    }));
  }
  if (servico === "renainf") {
    return lista("registros").map((i) => {
      const d = (i.detalhes ?? {}) as Record<string, unknown>;
      return {
        data: [txt(d.dataInfracao || i.dataInfracao), txt(d.horaInfracao)].filter(Boolean).join(" "),
        infracao: txt(i.infracao), auto: txt(i.autoInfracao || d.numeroAutoInfracao),
        orgao: txt(i.orgaoAutuador || d.orgaoAutuador), local: txt(d.localInfracao),
        pontos: "", valor: valorReais(d.valorInfracao), situacao: txt(i.exigibilidade),
      };
    });
  }
  return [];
}

/** Título e fonte de cada consulta no comprovante (sem nome de fornecedor). */
export const TITULO_COMPROVANTE: Record<string, { titulo: string; fonte?: string }> = {
  multas_radar: { titulo: "Multas pela placa", fonte: "Base nacional de infrações" },
  prf_infracoes: { titulo: "Infrações da PRF", fonte: "Polícia Rodoviária Federal" },
  renainf: { titulo: "RENAINF", fonte: "Registro nacional de infrações de trânsito" },
  estadual: { titulo: "Situação do veículo no Detran" },
  cnh_completa: { titulo: "CNH do motorista" },
  cnh_plus: { titulo: "CNH do motorista" },
  antt_regularidade: { titulo: "Regularidade na ANTT" },
  roubo_furto: { titulo: "Roubo e furto" },
  gravame: { titulo: "Gravame (financiamento)" },
  renajud: { titulo: "Renajud (bloqueio judicial)" },
};
