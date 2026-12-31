// Resultado fictício da consulta avulsa na conta de demonstração. Não chama
// fornecedor nenhum e não gasta saldo: os dados saem de um sorteio fixo pela
// placa/CPF (a mesma entrada dá sempre o mesmo resultado) e vêm no mesmo
// formato do retorno real, para as telas e o comprovante mostrarem igual.
import { createHash } from 'crypto';
import { DadosConsulta, chaveDaConsulta } from './directdata.client';

/** Sorteio determinístico (mulberry32) a partir de um texto. */
function sorteio(semente: string) {
  let a = createHash('sha256').update(semente).digest().readUInt32LE(0);
  const prox = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { n: prox, int: (min: number, max: number) => min + Math.floor(prox() * (max - min + 1)), um: <T>(l: T[]) => l[Math.floor(prox() * l.length)] };
}

const br = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const diasAtras = (n: number) => new Date(Date.now() - n * 86400000);
const diasFrente = (n: number) => new Date(Date.now() + n * 86400000);

/** Infrações comuns do CTB, com gravidade, pontos e valor da tabela vigente. */
const INFRACOES = [
  { codigo: '7455-0', descricao: 'Transitar em velocidade superior à máxima permitida em até 20%', gravidade: 'Média', pontos: 4, valor: 130.16 },
  { codigo: '7463-0', descricao: 'Transitar em velocidade superior à máxima permitida em mais de 20% até 50%', gravidade: 'Grave', pontos: 5, valor: 195.23 },
  { codigo: '5185-1', descricao: 'Deixar o condutor de usar o cinto de segurança', gravidade: 'Grave', pontos: 5, valor: 195.23 },
  { codigo: null, descricao: 'Avançar o sinal vermelho do semáforo', gravidade: 'Gravíssima', pontos: 7, valor: 293.47 },
  { codigo: null, descricao: 'Estacionar em desacordo com a regulamentação', gravidade: 'Leve', pontos: 3, valor: 88.38 },
];
const ORGAOS = [
  { orgao: 'DER-SP', municipio: 'Registro', uf: 'SP', local: 'BR-116, km 432' },
  { orgao: 'DETRAN-MG', municipio: 'Pouso Alegre', uf: 'MG', local: 'BR-381, km 856' },
  { orgao: 'PREFEITURA MUNICIPAL DE CAMPINAS', municipio: 'Campinas', uf: 'SP', local: 'Av. John Boyd Dunlop' },
  { orgao: 'DNIT', municipio: 'Resende', uf: 'RJ', local: 'BR-116, km 310' },
];
const SITUACOES = ['Em aberto - prazo de defesa', 'Notificação de penalidade', 'Paga'];

function infracoes(r: ReturnType<typeof sorteio>, prf: boolean) {
  const n = r.int(0, 3);
  return Array.from({ length: n }, () => {
    const inf = r.um(INFRACOES), loc = prf ? { orgao: 'PRF', municipio: 'Barra do Turvo', uf: 'SP', local: 'BR-116, km 551' } : r.um(ORGAOS);
    const dias = r.int(8, 150);
    return { inf, loc, data: diasAtras(dias), defesa: diasAtras(dias - 45), situacao: dias < 45 ? SITUACOES[0] : r.um(SITUACOES.slice(1)), auto: `${r.um(['S', 'R', 'A', 'E'])}${r.int(100000000, 999999999)}` };
  });
}

export function resultadoDemo(servico: string, dados: DadosConsulta): { resultado: string; retorno: unknown } {
  const r = sorteio(`infobridge-demo|${servico}|${chaveDaConsulta(servico, dados)}`);
  switch (servico) {
    case 'multas_radar':
      return { resultado: 'ok', retorno: { infracoes: infracoes(r, false).map((x) => ({
        situacao: x.situacao, dataInfracao: br(x.data), descricaoInfracao: x.inf.descricao,
        detalhes: { numeroAutoInfracao: x.auto, orgaoAutuador: x.loc.orgao, infracao: x.inf.codigo, descricao: x.inf.descricao,
          dataHora: `${br(x.data)} ${String(r.int(6, 22)).padStart(2, '0')}:${String(r.int(0, 59)).padStart(2, '0')}`,
          local: x.loc.local, municipio: x.loc.municipio, ufCometimento: x.loc.uf, pontos: String(x.inf.pontos), gravidade: x.inf.gravidade, valor: x.inf.valor },
      })) } };
    case 'prf_infracoes':
      return { resultado: 'ok', retorno: { infracoes: infracoes(r, true).map((x) => ({
        autoInfracao: x.auto, codigoInfracao: x.inf.codigo, descricaoInfracao: x.inf.descricao, dataInfracao: br(x.data),
        localInfracao: `${x.loc.local}, ${x.loc.municipio}/${x.loc.uf}`, pontos: String(x.inf.pontos), valorFinal: x.inf.valor,
        statusInfracao: x.situacao, dataLimiteDefesaAutuacao: br(x.defesa),
      })) } };
    case 'renainf':
      return { resultado: 'ok', retorno: { registros: infracoes(r, false).map((x) => ({
        autoInfracao: x.auto, orgaoAutuador: x.loc.orgao, infracao: x.inf.descricao, exigibilidade: x.situacao.startsWith('Paga') ? 'Paga' : 'Exigível',
        detalhes: { dataInfracao: br(x.data), localInfracao: `${x.loc.local}, ${x.loc.municipio}`, valorInfracao: x.inf.valor, ufOrgaoAutuador: x.loc.uf },
      })) } };
    case 'estadual': {
      const multa = r.n() < 0.35;
      return { resultado: 'ok', retorno: {
        licenciamentoData: String(new Date().getFullYear()), situacao: 'Em circulação',
        debitos: { situacaoIpva: 'Sem débitos', situacaoLicenciamento: 'Em dia', situacaoMulta: multa ? `R$ ${r.um(['130,16', '195,23', '293,47'])} em aberto` : 'Sem multas em aberto' },
        restricoes: { financeira: r.n() < 0.4 ? 'Alienação fiduciária' : 'Nada consta', furto: 'Nada consta', judicial: 'Nada consta', administrativa: 'Nada consta', renajud: 'Nada consta' },
        veiculo: { marcaModelo: r.um(['SCANIA/R 450 A6X2', 'VOLVO/FH 540 6X4T', 'M.BENZ/ACTROS 2651S', 'VW/24.280 CRM 6X2']), anoFabricacao: r.int(2018, 2023), cor: r.um(['Branca', 'Prata', 'Vermelha']), combustivel: 'Diesel' },
        municipio: r.um(['São Paulo', 'Campinas', 'Uberlândia', 'Curitiba']), uf: r.um(['SP', 'MG', 'PR']),
      } };
    }
    case 'cnh_completa':
    case 'cnh_plus':
      return { resultado: 'ok', retorno: {
        nome: 'MOTORISTA DE DEMONSTRAÇÃO', categoria: r.um(['E', 'D', 'AE']),
        dataValidade: br(diasFrente(r.int(120, 1500))), dataPrimeiraCNH: br(diasAtras(r.int(3000, 9000))),
        ...(servico === 'cnh_completa' ? {
          exameToxicologico: { dataColeta: br(diasAtras(r.int(60, 600))), dataVencimento: br(diasFrente(r.int(200, 900))), situacao: 'Dentro do prazo' },
          bloqueios: [],
        } : {}),
      } };
    case 'antt_regularidade':
      return { resultado: 'ok', retorno: {
        transportador: 'TRANSPORTADOR DE DEMONSTRAÇÃO', rntrc: String(r.int(10000000, 59999999)), situacao: 'Ativo', apto: true,
        categoria: r.um(['TAC - Transportador Autônomo de Cargas', 'ETC - Empresa de Transporte de Cargas']),
        localizacao: { municipio: r.um(['Uberlândia', 'Ribeirão Preto', 'Goiânia']), uf: r.um(['MG', 'SP', 'GO']) },
      } };
    default:
      return { resultado: 'nao_encontrado', retorno: {} };
  }
}
