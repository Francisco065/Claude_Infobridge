// ============================================================
// Falas do mascote (gestor parceiro). Todas num lugar só para ajustar o tom.
// Regras: curtas, reconhecer antes de sugerir, sem bronca, sem ameaça,
// sem falar de desconto ou punição, nada com o veículo andando.
// ============================================================
import type { Humor } from "@/components/motorista/Mascote";
import type { ResumoMotorista, Evento } from "@/lib/motoristaApp";
import { CORTE } from "@/lib/motoristaApp";

export type Fala = { humor: Humor; texto: string };

const n1 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function falaInicio(r: ResumoMotorista): Fala {
  const nome = r.motorista.primeiroNome;
  const delta = r.notaMesAnterior == null ? null : r.nota - r.notaMesAnterior;
  if (delta != null && delta >= 3)
    return { humor: "comemorando", texto: `Boa, ${nome}! Você subiu ${n1(delta)} pontos desde o mês passado. Tá dando resultado.` };
  if (r.nota >= CORTE.bom)
    return { humor: "comemorando", texto: `${nome}, sua nota tá boa. Separei uma dica pra você chegar ainda mais longe.` };
  if (delta != null && delta < 0)
    return { humor: "incentivando", texto: `${nome}, esse mês ficou um pouco abaixo. Tem duas coisas simples que já ajudam, bora ver juntos?` };
  return { humor: "incentivando", texto: `Oi, ${nome}! Separei o que mais pesa na sua nota. Pequenos ajustes já fazem diferença.` };
}

export function falaMelhorar(r: ResumoMotorista): Fala {
  const ganho = r.dicas.slice(0, 2).reduce((s, d) => s + d.ganhoPontos, 0);
  if (ganho <= 0) return { humor: "comemorando", texto: "Não achei nada importante pra corrigir. Continue assim!" };
  return {
    humor: "explicando",
    texto: `Se você caprichar nessas duas, sua nota pode subir uns ${n1(ganho)} pontos. Uma de cada vez já vale.`,
  };
}

export function falaEventos(eventos: Evento[]): Fala {
  const pendentes = eventos.filter((e) => !e.justificativa).length;
  if (pendentes === 0) return { humor: "comemorando", texto: "Tudo explicado por aqui. Obrigado por me contar o que aconteceu." };
  return {
    humor: "explicando",
    texto: `Aconteceu algo que o sistema não entende? Me conta quando estiver parado, eu levo pra frente. ${pendentes === 1 ? "Tem 1 evento" : `Tem ${pendentes} eventos`} sem explicação.`,
  };
}

export function falaMetas(r: ResumoMotorista): Fala {
  if (!r.meta) return { humor: "neutro", texto: "Ainda não tem meta pra esse mês. Quando tiver, eu te aviso." };
  const falta = r.meta.alvo - r.meta.atual;
  if (falta <= 0) return { humor: "comemorando", texto: "Meta batida! Isso é trabalho bem feito." };
  return { humor: "incentivando", texto: `Faltam ${n1(falta)} pontos pra meta. Dá pra chegar lá ainda esse mês.` };
}

export function falaRanking(r: ResumoMotorista): Fala {
  const { minhaPosicao, totalMotoristas } = r.ranking;
  if (minhaPosicao <= 3) return { humor: "comemorando", texto: `Você tá no pódio, ${minhaPosicao}º de ${totalMotoristas}! Que orgulho.` };
  const delta = r.notaMesAnterior == null ? null : r.nota - r.notaMesAnterior;
  if (delta != null && delta > 0)
    return { humor: "incentivando", texto: `O mais importante é você contra você: subiu ${n1(delta)} pontos. O ranking vem junto.` };
  return { humor: "neutro", texto: "O ranking é só por nota, então rota curta ou longa não atrapalha. Foco na sua evolução." };
}

export function falaAgradecimento(): Fala {
  return { humor: "comemorando", texto: "Valeu por explicar! Recebi e vou analisar. A resposta aparece aqui no evento." };
}
