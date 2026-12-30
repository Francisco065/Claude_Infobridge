"use client";

// Documento da proposta comercial (A4), sem busca de dados: recebe a proposta
// pronta. "Baixar PDF" abre a impressão do navegador ("Salvar como PDF").
// Cores fixas (não seguem o tema escuro).

import {
  type Proposta, totalItem, brl, numeroProposta, dataBR, validoAte, fmtCnpj,
  SOLUCOES, SOLUCOES_MULTAS, resumoModalidade, EMPRESA_EMISSORA,
} from "@/lib/propostas";

const VINHO = "#6E1414";
const AMBAR = "#F2A93B";
const FUNDO = "#F5F1F1";
const TEXTO = "#1F2024";
const CINZA = "#5B5F69";
const LINHA = "#E4DCDC";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

export const CSS_PROPOSTA = `
.ti{font-family:'tabler-icons'!important;font-style:normal}
.pc-folha{width:210mm;min-height:297mm;margin:0 auto 24px;background:#fff;box-shadow:0 10px 40px rgba(0,0,0,.18);box-sizing:border-box;padding:0 0 22mm;position:relative}
.pc-rodape{position:absolute;left:16mm;right:16mm;bottom:0;height:14mm;display:flex;align-items:center;justify-content:center;gap:8px;font-size:7.5pt;color:${CINZA};border-top:1px solid ${LINHA};white-space:nowrap}
.pc-secao{margin-bottom:7mm}
.pc-bloco,.pc-secao table tr{break-inside:avoid;page-break-inside:avoid}
.pc-secao h2{break-after:avoid;page-break-after:avoid}
@page{size:A4;margin:12mm 0 16mm;@bottom-center{content:"${EMPRESA_EMISSORA.razaoSocial}  ·  CNPJ ${EMPRESA_EMISSORA.cnpj}  ·  ${EMPRESA_EMISSORA.site}  ·  ${EMPRESA_EMISSORA.email}";font:7.5pt 'IBM Plex Sans',sans-serif;color:${CINZA}}}
@page:first{margin-top:0}
@media print{
  html,body{background:#fff!important}
  .pc-tela,.pc-rodape{display:none!important}
  .pc-fundo{background:#fff!important;padding:0!important;min-height:0!important}
  .pc-folha{box-shadow:none;margin:0;min-height:0;padding-bottom:0}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
`;

export default function PropostaDocumento({ p }: { p: Proposta }) {
  const mensais = p.itens.filter((i) => i.tipo === "mensal");
  const unicos = p.itens.filter((i) => i.tipo === "unico");
  const vence = validoAte(p.dataEmissao, p.validadeDias);
  const temDesconto = p.itens.some((i) => Number(i.descontoPerc) > 0);
  const local = [p.clienteCidade, p.clienteUf].filter(Boolean).join("/");

  const th: React.CSSProperties = { textAlign: "left", fontSize: "8.5pt", fontWeight: 600, letterSpacing: 0.6, textTransform: "uppercase", color: CINZA, padding: "6px 8px", borderBottom: `1.5px solid ${VINHO}` };
  const td: React.CSSProperties = { fontSize: "9.5pt", color: TEXTO, padding: "7px 8px", borderBottom: `1px solid ${LINHA}`, verticalAlign: "top" };
  const num: React.CSSProperties = { ...td, textAlign: "right", fontFamily: MONO, whiteSpace: "nowrap" };
  const secao = (titulo: string) => (
    <h2 style={{ fontSize: "11pt", fontWeight: 700, color: VINHO, margin: "0 0 8px", display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ width: 4, height: 14, background: AMBAR, borderRadius: 2, display: "inline-block" }} />{titulo}
    </h2>
  );

  const tabela = (itens: typeof p.itens, rotuloTotal: string, total: number) => (
    <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 10 }}>
      <thead>
        <tr>
          <th style={th}>Item</th>
          <th style={{ ...th, textAlign: "right" }}>Qtd.</th>
          <th style={{ ...th, textAlign: "right" }}>Valor unit.</th>
          {temDesconto && <th style={{ ...th, textAlign: "right" }}>Desc.</th>}
          <th style={{ ...th, textAlign: "right" }}>Total</th>
        </tr>
      </thead>
      <tbody>
        {itens.map((i, k) => (
          <tr key={k}>
            <td style={td}>{i.descricao}</td>
            <td style={num}>{Number(i.quantidade).toLocaleString("pt-BR")}</td>
            <td style={num}>{brl(i.valorUnitario)}</td>
            {temDesconto && <td style={num}>{Number(i.descontoPerc) > 0 ? `${Number(i.descontoPerc).toLocaleString("pt-BR")}%` : "—"}</td>}
            <td style={{ ...num, fontWeight: 600 }}>{brl(totalItem(i))}</td>
          </tr>
        ))}
        <tr>
          <td colSpan={temDesconto ? 4 : 3} style={{ ...td, textAlign: "right", fontWeight: 600, borderBottom: "none" }}>{rotuloTotal}</td>
          <td style={{ ...num, fontWeight: 700, color: VINHO, borderBottom: "none" }}>{brl(total)}</td>
        </tr>
      </tbody>
    </table>
  );

  const condicoes: [string, string][] = [
    ["Validade da proposta", `${p.validadeDias} dias, até ${dataBR(vence)}`],
  ];
  if (p.formaPagamento) condicoes.push(["Pagamento", p.formaPagamento]);
  if (p.prazoImplantacao) condicoes.push(["Implantação", p.prazoImplantacao]);

  return (
    <div className="pc-fundo" style={{ minHeight: "100vh", background: "#E9E4E4", padding: "20px 12px", fontFamily: SANS }}>
      <style>{CSS_PROPOSTA}</style>

      {/* Barra da tela (não sai no PDF) */}
      <div className="pc-tela" style={{ maxWidth: "210mm", margin: "0 auto 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <a href="/propostas" style={{ color: VINHO, fontSize: 13, fontWeight: 600, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <i className="ti ti-arrow-left" aria-hidden="true" />Propostas
        </a>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12, color: CINZA }}>Na janela de impressão, escolha “Salvar como PDF”.</span>
          <button onClick={() => window.print()} style={{ display: "inline-flex", alignItems: "center", gap: 7, background: VINHO, color: "#fff", border: "none", borderRadius: 9, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: SANS }}>
            <i className="ti ti-download" aria-hidden="true" style={{ fontSize: 16 }} />Baixar PDF
          </button>
        </div>
      </div>

      <div className="pc-folha" style={{ fontFamily: SANS, color: TEXTO }}>
        {/* Capa / cabeçalho */}
        <div style={{ background: VINHO, color: "#fff", padding: "14mm 16mm 10mm", position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", right: -30, top: -30, width: 160, height: 160, borderRadius: "50%", background: "rgba(242,169,59,.16)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 20, position: "relative" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-mark-branco.png" alt="" style={{ height: 40, width: "auto", display: "block" }} />
              <div>
                <div style={{ fontSize: "17pt", fontWeight: 700, letterSpacing: 0.3, lineHeight: 1 }}>Infobridge</div>
                <div style={{ fontSize: "7.5pt", opacity: 0.8, marginTop: 3, whiteSpace: "nowrap" }}>Transformando dados em economia.</div>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "8pt", letterSpacing: 2.4, textTransform: "uppercase", color: AMBAR, fontWeight: 700 }}>Proposta comercial</div>
              <div style={{ fontSize: "18pt", fontWeight: 700, fontFamily: MONO, marginTop: 2 }}>Nº {numeroProposta(p)}</div>
              <div style={{ fontSize: "9pt", opacity: 0.85, marginTop: 2 }}>Emitida em {dataBR(p.dataEmissao)} · válida até {dataBR(vence)}</div>
              {p.emitidoPor && <div style={{ fontSize: "9pt", opacity: 0.85 }}>Emitida por {p.emitidoPor}</div>}
            </div>
          </div>
          <div style={{ marginTop: "9mm", position: "relative" }}>
            <div style={{ fontSize: "9pt", opacity: 0.8 }}>Preparada para</div>
            <div style={{ fontSize: "17pt", fontWeight: 700, lineHeight: 1.2 }}>{p.clienteNome}</div>
            <div style={{ fontSize: "9pt", opacity: 0.85, marginTop: 3 }}>
              {[p.clienteCnpj ? `CNPJ ${fmtCnpj(p.clienteCnpj)}` : "", local, p.clienteContato ? `A/C ${p.clienteContato}` : ""].filter(Boolean).join(" · ")}
            </div>
            {(p.clienteEmail || p.clienteTelefone) && (
              <div style={{ fontSize: "9pt", opacity: 0.85 }}>{[p.clienteEmail, p.clienteTelefone].filter(Boolean).join(" · ")}</div>
            )}
          </div>
        </div>

        <div style={{ padding: "8mm 16mm 0" }}>
          {/* Resumo executivo */}
          <div className="pc-bloco pc-secao" style={{ display: "grid", gridTemplateColumns: Number(p.totalUnico) > 0 ? "2fr 1fr 1fr" : "2fr 1fr", gap: 8 }}>
            <div style={{ fontSize: "10pt", lineHeight: 1.5, color: TEXTO, paddingRight: 6 }}>
              Gestão da frota de <b>{p.quantidadeVeiculos} {p.quantidadeVeiculos === 1 ? "veículo" : "veículos"}</b> {resumoModalidade(p.modalidade)}
            </div>
            {[
              ["Mensal", brl(p.totalMensal)],
              ...(Number(p.totalUnico) > 0 ? [["Valor único", brl(p.totalUnico)]] : []),
            ].map(([r, v]) => (
              <div key={r} style={{ background: FUNDO, borderRadius: 8, padding: "8px 10px", borderTop: `3px solid ${r === "Mensal" ? VINHO : AMBAR}` }}>
                <div style={{ fontSize: "7.5pt", textTransform: "uppercase", letterSpacing: 0.8, color: CINZA, fontWeight: 600 }}>{r}</div>
                <div style={{ fontSize: "12.5pt", fontWeight: 700, fontFamily: MONO, color: r === "Mensal" ? VINHO : TEXTO, marginTop: 2 }}>{v}</div>
              </div>
            ))}
          </div>

          {/* O que entregamos */}
          <div className="pc-bloco pc-secao">
            {secao("O que a Infobridge entrega")}
            <div style={{ display: "grid", gridTemplateColumns: p.modalidade === "multas" ? "1fr 1fr" : "1fr 1fr 1fr", gap: 8 }}>
              {(p.modalidade === "multas" ? SOLUCOES_MULTAS : SOLUCOES).map((s) => (
                <div key={s.titulo} style={{ border: `1px solid ${LINHA}`, borderRadius: 8, padding: "8px 10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "9.5pt", fontWeight: 700, color: VINHO }}>
                    <i className={`ti ${s.icone}`} aria-hidden="true" style={{ fontSize: 14, color: AMBAR }} />{s.titulo}
                  </div>
                  <div style={{ fontSize: "8.5pt", color: CINZA, lineHeight: 1.45, marginTop: 3 }}>{s.texto}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Investimento */}
          <div className="pc-secao">
            {secao("Investimento")}
            {mensais.length > 0 && tabela(mensais, "Total mensal", Number(p.totalMensal))}
            {unicos.length > 0 && tabela(unicos, "Total de valores únicos", Number(p.totalUnico))}
          </div>

          {/* Condições */}
          <div className="pc-secao">
            {secao("Condições")}
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                {condicoes.map(([k, v]) => (
                  <tr key={k}>
                    <td style={{ ...td, width: "32%", fontWeight: 600, color: CINZA }}>{k}</td>
                    <td style={{ ...td, whiteSpace: "pre-wrap" }}>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {p.observacoes && (
              <div style={{ marginTop: 8, background: FUNDO, borderRadius: 8, padding: "8px 10px", fontSize: "9pt", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{p.observacoes}</div>
            )}
            <p style={{ fontSize: "8.5pt", color: CINZA, margin: "8px 0 0" }}>
              Esta proposta resume as condições negociadas. A contratação é formalizada em contrato assinado pelas partes.
            </p>
          </div>

          {/* Aceite */}
          <div className="pc-bloco" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12mm", paddingTop: "12mm", paddingBottom: "4mm" }}>
            <div>
              <div style={{ borderTop: `1px solid ${TEXTO}`, paddingTop: 5, fontSize: "9pt", lineHeight: 1.5 }}>
                <b>{p.assinaInfobridgeNome || p.emitidoPor || "Infobridge"}</b>
                {p.assinaInfobridgeCargo && <><br /><span>{p.assinaInfobridgeCargo}</span></>}
                <br /><span style={{ color: CINZA }}>{EMPRESA_EMISSORA.razaoSocial}</span>
              </div>
            </div>
            <div>
              <div style={{ borderTop: `1px solid ${TEXTO}`, paddingTop: 5, fontSize: "9pt", lineHeight: 1.5 }}>
                {p.assinaClienteNome ? (
                  <>
                    <b>{p.assinaClienteNome}</b>
                    {p.assinaClienteCargo && <><br /><span>{p.assinaClienteCargo}</span></>}
                    <br /><span style={{ color: CINZA }}>{p.clienteNome}</span>
                  </>
                ) : (
                  <>
                    <b>De acordo</b>: {p.clienteNome}<br />
                    <span style={{ color: CINZA }}>Nome e cargo</span>
                  </>
                )}
                <br /><span style={{ color: CINZA }}>Data: ____/____/______</span>
              </div>
            </div>
          </div>
        </div>

        <div className="pc-rodape">
          <span>{EMPRESA_EMISSORA.razaoSocial}</span><span>·</span><span>CNPJ {EMPRESA_EMISSORA.cnpj}</span><span>·</span><span>{EMPRESA_EMISSORA.site}</span><span>·</span><span>{EMPRESA_EMISSORA.email}</span>
        </div>
      </div>
    </div>
  );
}
