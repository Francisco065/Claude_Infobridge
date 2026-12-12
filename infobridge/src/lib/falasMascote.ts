// ============================================================
// Falas do Dado, o mascote (gestor parceiro). Todas num lugar só para ajustar o tom.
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
    return { humor: "feliz", texto: `${nome}, sua nota tá boa. Separei uma dica pra você chegar ainda mais longe.` };
  if (delta != null && delta < 0)
    return { humor: "pensando", texto: `${nome}, esse mês ficou um pouco abaixo. Tem duas coisas simples que já ajudam, bora ver juntos?` };
  return { humor: "piscando", texto: `Oi, ${nome}! Separei o que mais pesa na sua nota. Pequenos ajustes já fazem diferença.` };
}

export function falaMelhorar(r: ResumoMotorista): Fala {
  const ganho = r.dicas.slice(0, 2).reduce((s, d) => s + d.ganhoPontos, 0);
  if (ganho <= 0) return { humor: "comemorando", texto: "Não achei nada importante pra corrigir. Continue assim!" };
  return {
    humor: "analisando",
    texto: `Se você caprichar nessas duas, sua nota pode subir uns ${n1(ganho)} pontos. Uma de cada vez já vale.`,
  };
}

export function falaEventos(eventos: Evento[]): Fala {
  const pendentes = eventos.filter((e) => !e.justificativa).length;
  if (pendentes === 0) return { humor: "feliz", texto: "Tudo explicado por aqui. Obrigado por me contar o que aconteceu." };
  return {
    humor: "localizando",
    texto: `Aconteceu algo que o sistema não entende? Me conta quando estiver parado, eu levo pra frente. ${pendentes === 1 ? "Tem 1 evento" : `Tem ${pendentes} eventos`} sem explicação.`,
  };
}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const km0 = (v: number) => Math.ceil(v).toLocaleString("pt-BR");

export function falaMetas(r: ResumoMotorista): Fala {
  const b = r.bonus;
  if (b) {
    if (b.fechado) {
      return b.valorEstimado > 0
        ? { humor: "comemorando", texto: `Fechou! Seu bônus desse mês ficou em ${reais(b.valorEstimado)}. Mandou bem.` }
        : { humor: "feliz", texto: "Esse mês o bônus não veio, mas o próximo começa do zero. Bora junto?" };
    }
    if (b.nota === null) return { humor: "neutro", texto: "Assim que chegarem os dados do mês, eu te mostro como tá o seu bônus." };
    if (b.percentual >= 100 && b.faltaKm <= 0)
      return { humor: "comemorando", texto: "Bônus cheio até agora! É só manter esse jeito de dirigir." };
    if (b.faltaKm > 0 && b.faltaPontos <= 0)
      return { humor: "feliz", texto: `Sua nota já garante o bônus cheio. Faltam ${km0(b.faltaKm)} km pra completar o mínimo do mês, no ritmo normal.` };
    if (b.faltaPontos > 0)
      return { humor: "feliz", texto: `Faltam ${n1(b.faltaPontos)} pontos pro bônus cheio. Separei as dicas na aba Melhorar.` };
  }
  if (!r.meta) return { humor: "neutro", texto: "Ainda não tem meta pra esse mês. Quando tiver, eu te aviso." };
  const falta = r.meta.alvo - r.meta.atual;
  if (falta <= 0) return { humor: "comemorando", texto: "Meta batida! Isso é trabalho bem feito." };
  return { humor: "feliz", texto: `Faltam ${n1(falta)} pontos pra meta. Dá pra chegar lá ainda esse mês.` };
}

export function falaRanking(r: ResumoMotorista): Fala {
  const { minhaPosicao, totalMotoristas } = r.ranking;
  if (minhaPosicao <= 3) return { humor: "comemorando", texto: `Você tá no pódio, ${minhaPosicao}º de ${totalMotoristas}! Que orgulho.` };
  const delta = r.notaMesAnterior == null ? null : r.nota - r.notaMesAnterior;
  if (delta != null && delta > 0)
    return { humor: "feliz", texto: `O mais importante é você contra você: subiu ${n1(delta)} pontos. O ranking vem junto.` };
  return { humor: "neutro", texto: "O ranking é só por nota, então rota curta ou longa não atrapalha. Foco na sua evolução." };
}

export function falaAgradecimento(): Fala {
  return { humor: "piscando", texto: "Valeu por explicar! Recebi e vou analisar. A resposta aparece aqui no evento." };
}
