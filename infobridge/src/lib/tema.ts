// Paleta do tema escuro do painel Infobridge — fonte única das cores.
// As telas usam estes valores (ou os equivalentes já aplicados no código).
// Marca: vinho #6E1414 e azul #27508F; o rosa vem do mascote Dado.
export const TEMA = {
  fundo: "#0D0A0B",
  cartao: "#1E1719",
  cartaoSuave: "rgba(9,6,7,.5)",
  trilho: "#2C2326",
  linha: "rgba(255,255,255,.07)",
  linhaForte: "rgba(255,255,255,.16)",
  texto: "#F5F1F1",
  texto2: "#BDB2B4",
  texto3: "#857A7C",
  vinhoMarca: "#6E1414",
  vinhoEscuro: "#4A0D0D",
  vinho: "#D9646A", // vinho legível sobre fundo escuro
  rosa: "#E8A0A0",
  azulMarca: "#27508F",
  azul: "#6F9BE0",
  bom: "#3FCB7E",
  atencao: "#F2A93B",
  critico: "#F06262",
  botaoPrimario: "linear-gradient(135deg, #8E2429, #6E1414)",
} as const;

/** Endereço da arte do Dado para fundo escuro/vinho (pasta sobre-vinho). */
export function dadoSobreVinho(humor: "neutro" | "feliz" | "piscando" | "analisando" | "pensando" | "localizando" | "comemorando" | "alerta" | "preocupado") {
  return `/mascote/sobre-vinho/dado-${humor}.svg`;
}
