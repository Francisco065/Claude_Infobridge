"use client";

// Comprovante da consulta avulsa (A4), montado na hora a partir do resultado
// na tela: o resultado não fica guardado no sistema. "Baixar PDF" abre a
// impressão do navegador ("Salvar como PDF"). Cores fixas (não seguem o tema).
// Sem o nome do fornecedor dos dados (termos da Direct Data, 7.5.9).

import {
  type Comprovante, type ResultadoAvulsa, RESULTADO_TEXTO, TITULO_COMPROVANTE, brl, infracoesDoRetorno,
} from "@/lib/multas";
import { EMPRESA_EMISSORA, fmtCnpj } from "@/lib/propostas";

const VINHO = "#6E1414";
const TEXTO = "#2B2424";
const CINZA = "#6B6262";
const LINHA = "#E6DEDE";
const FUNDO = "#F8F4F4";
const VERDE = "#1F7A4D";
const AMBAR = "#9A6700";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

const CSS = `
.cp-fundo{min-height:100vh;background:#EEE8E8;padding:20px 0;font-family:${SANS}}
.cp-folha{width:210mm;min-height:297mm;margin:0 auto;background:#fff;box-shadow:0 10px 40px rgba(0,0,0,.18);box-sizing:border-box;padding:12mm 16mm 18mm;color:${TEXTO}}
.cp-secao{margin-top:5mm;break-inside:avoid;page-break-inside:avoid}
.cp-secao h2{font-size:10.5pt;color:${VINHO};margin:0 0 2mm;font-weight:700}
.cp-campos{width:100%;border-collapse:collapse;font-size:9pt}
.cp-campos td{border-bottom:1px solid ${LINHA};padding:4px 6px;vertical-align:top}
.cp-campos td:first-child{color:${CINZA};width:42mm;font-size:8.5pt}
.cp-tab{width:100%;border-collapse:collapse;font-size:8.3pt}
.cp-tab th{background:${FUNDO};color:${CINZA};font-size:7.4pt;letter-spacing:.5px;text-transform:uppercase;text-align:left;padding:4px 5px;border-bottom:1px solid ${LINHA}}
.cp-tab td{border-bottom:1px solid ${LINHA};padding:4px 5px;vertical-align:top}
.cp-num{font-family:${MONO};white-space:nowrap}
.cp-tela{max-width:210mm;margin:0 auto 12px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
@page{size:A4;margin:0}
@media print{
  html,body{background:#fff!important}
  .cp-tela{display:none!important}
  .cp-fundo{background:#fff!important;padding:0!important}
  .cp-folha{box-shadow:none;margin:0}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`;

/** Mesmas tabelas do comprovante, com as cores do tema, para a tela de resultado. */
export const CSS_RESULTADO_TELA = `
.cp-campos{width:100%;border-collapse:collapse;font-size:13px}
.cp-campos td{border-bottom:1px solid var(--c35);padding:6px 6px;vertical-align:top;color:var(--c14)}
.cp-campos td:first-child{color:var(--c10);width:170px;font-size:12.5px}
.cp-tab{width:100%;border-collapse:collapse;font-size:12.5px}
.cp-tab th{background:var(--c21);color:var(--c10);font-size:10.5px;letter-spacing:.5px;text-transform:uppercase;text-align:left;padding:6px;border-bottom:1px solid var(--c35)}
.cp-tab td{border-bottom:1px solid var(--c35);padding:6px;vertical-align:top;color:var(--c14)}
.cp-num{font-family:${MONO};white-space:nowrap}
`;

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).replace(",", " às");

const vazio = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
const s = (v: unknown) => (vazio(v) ? "—" : String(v));

function Campos({ linhas }: { linhas: [string, unknown][] }) {
  const visiveis = linhas.filter(([, v]) => !vazio(v));
  if (!visiveis.length) return <p style={{ fontSize: "9pt", color: CINZA, margin: 0 }}>Sem dados retornados.</p>;
  return (
    <table className="cp-campos"><tbody>
      {visiveis.map(([k, v]) => <tr key={k}><td>{k}</td><td>{typeof v === "object" ? (v as React.ReactNode) : String(v)}</td></tr>)}
    </tbody></table>
  );
}

function corSituacao(t: string) {
  if (/pag|quitad|cancel|baixad/i.test(t)) return VERDE;
  if (t) return AMBAR;
  return TEXTO;
}

function Infracoes({ servico, dados }: { servico: string; dados: unknown }) {
  const linhas = infracoesDoRetorno(servico, dados);
  const abertas = linhas.filter((l) => !/pag|quitad|cancel|baixad/i.test(l.situacao));
  const valorAberto = abertas.reduce((a, l) => a + (l.valor ?? 0), 0);
  const pontos = abertas.reduce((a, l) => a + (Number(l.pontos) || 0), 0);
  if (!linhas.length) return <p style={{ fontSize: "9pt", margin: 0 }}><b>Nenhuma infração encontrada.</b></p>;
  return (
    <>
      <p style={{ fontSize: "9pt", margin: "0 0 2mm" }}>
        <b>{linhas.length} {linhas.length === 1 ? "infração encontrada" : "infrações encontradas"}</b>, <b>{abertas.length} em aberto</b>
        {valorAberto > 0 && <>, {brl(valorAberto)} em aberto</>}{pontos > 0 && <>, {pontos} pontos</>}.
      </p>
      <table className="cp-tab">
        <thead><tr><th>Data</th><th>Infração</th><th>Órgão / local</th><th>Pontos</th><th>Valor</th><th>Situação</th></tr></thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={`${l.auto}-${i}`}>
              <td className="cp-num" style={{ fontSize: "7.8pt" }}>{s(l.data)}</td>
              <td>{s(l.infracao)}{l.auto && <span style={{ color: CINZA }}> · auto {l.auto}</span>}</td>
              <td>{[l.orgao, l.local].filter(Boolean).join(" · ") || "—"}</td>
              <td className="cp-num">{s(l.pontos)}</td>
              <td className="cp-num">{brl(l.valor)}</td>
              <td style={{ color: corSituacao(l.situacao) }}>{s(l.situacao)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const juntar = (pares: [string, unknown][]) => pares.filter(([, v]) => !vazio(v)).map(([k, v]) => `${k}: ${v}`).join(" · ");

function Estadual({ d }: { d: Obj }) {
  const deb = o(d.debitos), res = o(d.restricoes), vei = o(d.veiculo);
  return <Campos linhas={[
    ["Licenciamento", [d.licenciamentoData && `Último: ${d.licenciamentoData}`, d.situacao].filter(Boolean).join(" · ")],
    ["Débitos", juntar([["IPVA", deb.situacaoIpva], ["Licenciamento", deb.situacaoLicenciamento], ["Multas", deb.situacaoMulta ?? deb.valorMulta]])],
    ["Restrições", juntar([["Financeira", res.financeira], ["Furto", res.furto], ["Judicial", res.judicial], ["Administrativa", res.administrativa], ["Renajud", res.renajud]])],
    ["Veículo", [vei.marcaModelo, [vei.anoFabricacao, vei.anoModelo].filter(Boolean).join("/"), vei.cor, vei.combustivel].filter(Boolean).join(" · ")],
    ["Município", [d.municipio, d.uf].filter(Boolean).join("/")],
  ]} />;
}

function Cnh({ d }: { d: Obj }) {
  const tox = o(d.exameToxicologico);
  const bloqueios = Array.isArray(d.bloqueios) ? (d.bloqueios as Obj[]) : null;
  return <Campos linhas={[
    ["Nome", d.nome],
    ["CNH", [d.categoria && `Categoria ${d.categoria}`, d.dataValidade && `validade ${d.dataValidade}`, d.dataPrimeiraCNH && `1ª habilitação ${d.dataPrimeiraCNH}`].filter(Boolean).join(" · ")],
    ["Exame toxicológico", juntar([["Coleta", tox.dataColeta], ["Vence", tox.dataVencimento], ["Situação", tox.situacao]])],
    ["Bloqueios", bloqueios == null ? null : bloqueios.length === 0 ? "Nenhum bloqueio ou suspensão" : bloqueios.map((b) => [b.descricao, b.uf, b.data].filter(Boolean).join(" · ")).join("; ")],
    ["Observação", d.observacao],
    ["Foto e digitais", "Não incluídas nesta consulta"],
  ]} />;
}

function Antt({ d }: { d: Obj }) {
  const loc = o(d.localizacao);
  return <Campos linhas={[
    ["Transportador", d.transportador],
    ["RNTRC", d.rntrc],
    ["Situação", [d.situacao, d.apto === true ? "apto" : d.apto === false ? "não apto" : null].filter(Boolean).join(" · ")],
    ["Categoria", d.categoria],
    ["Local", [loc.municipio, loc.uf].filter(Boolean).join("/")],
    ["Observação", d.observacao],
  ]} />;
}

/** Demais consultas: campos simples do retorno, sem listas longas. */
function Generico({ d }: { d: Obj }) {
  const rot = (k: string) => { const t = k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
  return <Campos linhas={Object.entries(d)
    .filter(([, v]) => v == null || typeof v !== "object")
    .map(([k, v]) => [rot(k), typeof v === "boolean" ? (v ? "Sim" : "Não") : (v as React.ReactNode)])} />;
}

export function parteResultado(r: ResultadoAvulsa["resultados"][number]): { titulo: string; fonte?: string; corpo: React.ReactNode } {
  const t = TITULO_COMPROVANTE[r.servico] ?? { titulo: r.nome };
  const d = o(r.dados);
  let corpo: React.ReactNode;
  if (r.resultado === "nao_encontrado") corpo = <p style={{ fontSize: "9pt", margin: 0 }}>Nada encontrado na consulta.</p>;
  else if (r.resultado !== "ok") corpo = <p style={{ fontSize: "9pt", margin: 0, color: AMBAR }}>{RESULTADO_TEXTO[r.resultado] ?? r.resultado}. Esta parte não tem resultado.</p>;
  else if (["multas_radar", "prf_infracoes", "renainf"].includes(r.servico)) corpo = <Infracoes servico={r.servico} dados={r.dados} />;
  else if (r.servico === "estadual") corpo = <Estadual d={d} />;
  else if (r.servico === "cnh_completa" || r.servico === "cnh_plus") corpo = <Cnh d={d} />;
  else if (r.servico === "antt_regularidade") corpo = <Antt d={d} />;
  else corpo = <Generico d={d} />;
  return { titulo: t.titulo, fonte: t.fonte, corpo };
}

export default function ComprovanteDocumento({ comprovante: c, resultados, onVoltar }: {
  comprovante: Comprovante; resultados: ResultadoAvulsa["resultados"]; onVoltar: () => void;
}) {
  const emitidoEm = new Date().toISOString();
  const urlVerificar = typeof window !== "undefined" ? `${window.location.origin}/verificar` : "/verificar";
  const dados: [string, unknown][] = [
    ["Veículo", [c.dados.placa && `Placa ${c.dados.placa}`, c.dados.renavam && `RENAVAM ${c.dados.renavam}`].filter(Boolean).join(" · ")],
    ["Motorista", c.dados.cpf ? `CPF ${c.dados.cpf}` : null],
    ["Transportador", c.dados.documentoAntt ? `Documento ${c.dados.documentoAntt}` : null],
  ];

  return (
    <div className="cp-fundo">
      <style>{CSS}</style>
      <div className="cp-tela">
        <button onClick={onVoltar} style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#fff", color: TEXTO, border: `1px solid ${LINHA}`, borderRadius: 9, padding: "9px 14px", fontSize: 13, cursor: "pointer", fontFamily: SANS }}>
          <i className="ti ti-arrow-left" aria-hidden /> Voltar ao resultado
        </button>
        <button onClick={() => window.print()} style={{ display: "inline-flex", alignItems: "center", gap: 7, background: VINHO, color: "#fff", border: "none", borderRadius: 9, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: SANS }}>
          <i className="ti ti-download" aria-hidden /> Baixar PDF
        </button>
      </div>

      <div className="cp-folha">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1.5px solid ${VINHO}`, paddingBottom: "3mm" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-full.png" alt="Infobridge" style={{ height: "13mm", width: "auto" }} />
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "12.5pt", fontWeight: 700, color: VINHO }}>COMPROVANTE DE CONSULTA</div>
            <div style={{ fontFamily: MONO, fontSize: "9pt" }}>Nº {c.numero}</div>
            <div style={{ fontSize: "8.5pt" }}>Consulta feita em <b>{dataHora(c.consultadoEm)}</b> (horário de Brasília)</div>
          </div>
        </div>

        {c.demonstracao && (
          <div style={{ margin: "3mm 0 0", padding: "2mm 3mm", border: `1px dashed ${AMBAR}`, borderRadius: 4, fontSize: "8.5pt", color: AMBAR, fontWeight: 600, textAlign: "center" }}>
            DEMONSTRAÇÃO · dados fictícios, gerados para apresentação. Este documento não tem valor de consulta.
          </div>
        )}

        <div className="cp-secao">
          <h2>Quem pediu</h2>
          <Campos linhas={[
            ["Cliente", [c.empresa.razaoSocial || c.empresa.nome, c.empresa.cnpj ? `CNPJ ${fmtCnpj(c.empresa.cnpj)}` : null].filter(Boolean).join(" · ")],
            ["Pedida por", c.solicitante],
            ["Finalidade", c.finalidade],
            ["Ciente do cliente", `Marcado em ${dataHora(c.consultadoEm)}: "Estou ciente de que a Infobridge apenas opera esta consulta e de que os dados foram cedidos pelo motorista, com a autorização prévia dele."`],
          ]} />
        </div>

        <div className="cp-secao">
          <h2>Dados informados</h2>
          <Campos linhas={dados} />
        </div>

        {resultados.map((r, i) => {
          const x = parteResultado(r);
          return (
            <div key={r.servico} className="cp-secao">
              <h2>{i + 1}. {x.titulo}</h2>
              {x.fonte && <p style={{ fontSize: "8pt", color: CINZA, margin: "-1.5mm 0 2mm" }}>{x.fonte}</p>}
              {x.corpo}
            </div>
          );
        })}

        <div className="cp-secao">
          <h2>Como conferir este comprovante</h2>
          <div style={{ display: "flex", border: `1px solid ${LINHA}`, borderRadius: 6 }}>
            <div style={{ background: FUNDO, padding: "3mm 4mm", minWidth: "56mm" }}>
              <div style={{ fontSize: "8pt", color: CINZA }}>Código de verificação</div>
              <div style={{ fontFamily: MONO, fontSize: "14pt", color: VINHO }}>{c.codigoVerificacao}</div>
            </div>
            <div style={{ padding: "3mm 4mm", fontSize: "8.3pt" }}>
              Em <b>{urlVerificar}</b>, o código confirma o número, a data e a hora da consulta e quem pediu.
              Os dados do motorista e do veículo não aparecem na verificação.
            </div>
          </div>
        </div>

        <div className="cp-secao">
          <h2>Avisos</h2>
          <ul style={{ margin: 0, paddingLeft: "4mm", fontSize: "7.8pt", color: CINZA, lineHeight: 1.45 }}>
            <li>As informações refletem a situação das bases públicas consultadas no momento da consulta (data e hora acima) e podem mudar depois, por exemplo com um pagamento, um recurso ou uma nova autuação.</li>
            <li>Este comprovante registra o resultado de uma consulta e não substitui certidão ou documento emitido pelo próprio órgão.</li>
            <li>A Infobridge atua como operadora desta consulta, feita a pedido do cliente acima e com dados informados por ele, que declarou tê-los recebido do motorista com autorização prévia (LGPD).</li>
          </ul>
        </div>

        <div style={{ marginTop: "6mm", borderTop: `1px solid ${LINHA}`, paddingTop: "2mm", fontSize: "7.2pt", color: CINZA, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <span>Comprovante {c.numero} · código {c.codigoVerificacao} · emitido em {dataHora(emitidoEm)}</span>
          <span>{EMPRESA_EMISSORA.razaoSocial} · CNPJ {EMPRESA_EMISSORA.cnpj} · {EMPRESA_EMISSORA.site}</span>
        </div>
      </div>
    </div>
  );
}
