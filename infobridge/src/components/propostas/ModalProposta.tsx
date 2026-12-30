"use client";

import { useState } from "react";
import { type Empresa } from "@/lib/api";
import {
  type Proposta, type ItemProposta, type TipoItem,
  totalItem, totais, brl, numeroProposta, fmtCnpj, MODELOS_ITEM, modelosDaModalidade, type Modalidade, PADROES,
} from "@/lib/propostas";

// ── Paleta / tipografia ───────────────────────────────────────
const VINHO = "var(--c2)";
const VERMELHO = "var(--c6)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", background: "var(--c12)", border: "1px solid var(--c13)",
  borderRadius: 10, padding: "9px 11px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, outline: "none",
};
const labelBase: React.CSSProperties = { fontSize: 12, color: "var(--c24)", display: "block", marginBottom: 5 };
const caixa: React.CSSProperties = { border: "1px solid var(--c57)", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 10 };
const tituloCaixa: React.CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", color: "var(--c10)", margin: 0 };
const botaoPrimario: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 7, background: "var(--c46)", color: "#FFFFFF", border: "none", borderRadius: 9, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: SANS };
const botaoSecundario: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 9, padding: "8px 12px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS, textDecoration: "none" };
const botaoIcone: React.CSSProperties = { background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 8, padding: "7px 9px", color: "var(--c24)", cursor: "pointer", display: "inline-flex", alignItems: "center", textDecoration: "none" };

/** Aceita "1.234,56", "1234,56" e "1234.56". */
function lerNumero(s: string): number {
  const t = (s ?? "").trim();
  if (!t) return 0;
  const n = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) ? n : NaN;
}
const paraTexto = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));

type ItemForm = { descricao: string; tipo: TipoItem; quantidade: string; valorUnitario: string; descontoPerc: string };

const itemParaForm = (i: ItemProposta): ItemForm => ({
  descricao: i.descricao, tipo: i.tipo,
  quantidade: paraTexto(i.quantidade), valorUnitario: paraTexto(i.valorUnitario), descontoPerc: paraTexto(i.descontoPerc),
});
const formParaItem = (i: ItemForm): ItemProposta => ({
  descricao: i.descricao.trim(), tipo: i.tipo,
  quantidade: lerNumero(i.quantidade), valorUnitario: lerNumero(i.valorUnitario), descontoPerc: lerNumero(i.descontoPerc),
});

// ── Modal: nova proposta / edição ─────────────────────────────
/** Dados para abrir uma proposta nova já preenchida (ex.: vindo da ficha do CRM). */
export type PreenchimentoProposta = {
  empresaId?: string | null; nome: string; cnpj?: string | null; contato?: string | null; email?: string | null;
  telefone?: string | null; cidade?: string | null; uf?: string | null; qtd?: number | null;
};

export default function ModalProposta({
  editando, empresas, empresaInicialId, preenchimento, nomeUsuario, salvando, onSalvar, onFechar,
}: {
  editando: Proposta | null;
  empresas: Empresa[];
  /** Nova proposta já com o cliente escolhido (vindo do cadastro de Empresas). */
  empresaInicialId?: string;
  /** Nova proposta já com os dados de um prospect do CRM. */
  preenchimento?: PreenchimentoProposta;
  /** Quem está logado: padrão de "Emitida por" numa proposta nova. */
  nomeUsuario?: string;
  salvando: boolean;
  onSalvar: (dados: Record<string, unknown>) => void;
  onFechar: () => void;
}) {
  const [ini] = useState(() => {
    if (editando) return {
      empresaId: editando.empresaId ?? "", nome: editando.clienteNome, cnpj: fmtCnpj(editando.clienteCnpj),
      contato: editando.clienteContato ?? "", email: editando.clienteEmail ?? "", telefone: editando.clienteTelefone ?? "",
      cidade: editando.clienteCidade ?? "", uf: editando.clienteUf ?? "", qtd: String(editando.quantidadeVeiculos),
    };
    if (preenchimento) {
      const pe = preenchimento;
      return {
        empresaId: pe.empresaId ?? "", nome: pe.nome, cnpj: fmtCnpj(pe.cnpj), contato: pe.contato ?? "", email: pe.email ?? "",
        telefone: pe.telefone ?? "", cidade: pe.cidade ?? "", uf: pe.uf ?? "", qtd: String(pe.qtd || 10),
      };
    }
    const e = empresaInicialId ? empresas.find((x) => x.id === empresaInicialId) : undefined;
    const r = e?.responsaveis?.[0];
    return {
      empresaId: e?.id ?? "", nome: e?.nome ?? "", cnpj: fmtCnpj(e?.cnpj), contato: r?.nome ?? "", email: r?.email ?? "",
      telefone: r?.telefone ?? "", cidade: e?.cidade ?? "", uf: e?.uf ?? "", qtd: String(e?.totalVeiculos || 10),
    };
  });
  const [empresaId, setEmpresaId] = useState(ini.empresaId);
  const [clienteNome, setClienteNome] = useState(ini.nome);
  const [clienteCnpj, setClienteCnpj] = useState(ini.cnpj);
  const [clienteContato, setClienteContato] = useState(ini.contato);
  const [clienteEmail, setClienteEmail] = useState(ini.email);
  const [clienteTelefone, setClienteTelefone] = useState(ini.telefone);
  const [clienteCidade, setClienteCidade] = useState(ini.cidade);
  const [clienteUf, setClienteUf] = useState(ini.uf);
  const [qtdVeiculos, setQtdVeiculos] = useState(ini.qtd);
  const [itens, setItens] = useState<ItemForm[]>(() => (editando?.itens ?? []).map(itemParaForm));
  const [modalidade, setModalidade] = useState<Modalidade>(editando?.modalidade ?? "completa");
  const [validade, setValidade] = useState(String(editando?.validadeDias ?? PADROES.validadeDias));
  const [formaPagamento, setFormaPagamento] = useState(editando ? (editando.formaPagamento ?? "") : PADROES.formaPagamento);
  const [prazoImplantacao, setPrazoImplantacao] = useState(editando ? (editando.prazoImplantacao ?? "") : PADROES.prazoImplantacao);
  const [observacoes, setObservacoes] = useState(editando?.observacoes ?? "");
  const [emitidoPor, setEmitidoPor] = useState(editando ? (editando.emitidoPor ?? "") : (nomeUsuario ?? ""));
  const [assinaInfNome, setAssinaInfNome] = useState(editando?.assinaInfobridgeNome ?? "");
  const [assinaInfCargo, setAssinaInfCargo] = useState(editando?.assinaInfobridgeCargo ?? "");
  const [assinaCliNome, setAssinaCliNome] = useState(editando?.assinaClienteNome ?? "");
  const [assinaCliCargo, setAssinaCliCargo] = useState(editando?.assinaClienteCargo ?? "");
  const [erro, setErro] = useState("");

  function escolherEmpresa(id: string) {
    setEmpresaId(id);
    const e = empresas.find((x) => x.id === id);
    if (!e) return;
    setClienteNome(e.nome ?? "");
    setClienteCnpj(fmtCnpj(e.cnpj));
    const r = e.responsaveis?.[0];
    setClienteContato(r?.nome ?? "");
    setClienteEmail(r?.email ?? "");
    setClienteTelefone(r?.telefone ?? "");
    setClienteCidade(e.cidade ?? "");
    setClienteUf(e.uf ?? "");
    if (e.totalVeiculos) setQtdVeiculos(String(e.totalVeiculos));
    if (!editando) setModalidade(e.telemetria === false ? "multas" : "completa");
  }

  const qtd = Math.max(1, parseInt(qtdVeiculos, 10) || 1);
  const itensCalc = itens.map(formParaItem);
  const t = totais(itensCalc.map((i) => ({ ...i, quantidade: i.quantidade || 0, valorUnitario: i.valorUnitario || 0, descontoPerc: i.descontoPerc || 0 })));

  function adicionar(modelo?: (typeof MODELOS_ITEM)[number]) {
    const porVeiculo = !modelo || /por ve[ií]culo/i.test(modelo.item.descricao);
    setItens((xs) => [...xs, {
      descricao: modelo?.item.descricao ?? "", tipo: modelo?.item.tipo ?? "mensal",
      quantidade: String(porVeiculo ? qtd : 1), valorUnitario: "", descontoPerc: "0",
    }]);
  }
  const mudar = (idx: number, k: keyof ItemForm, v: string) =>
    setItens((xs) => xs.map((x, i) => (i === idx ? { ...x, [k]: v } : x)));

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!clienteNome.trim()) return setErro("Informe o nome do cliente.");
    const cnpj = clienteCnpj.replace(/\D/g, "");
    if (cnpj && cnpj.length !== 14) return setErro("O CNPJ precisa ter 14 dígitos, ou fique em branco.");
    if (clienteUf.trim() && !/^[A-Za-z]{2}$/.test(clienteUf.trim())) return setErro("A UF tem 2 letras.");
    if (itens.length === 0) return setErro("Inclua pelo menos um item.");
    for (const [n, i] of itensCalc.entries()) {
      if (!i.descricao) return setErro(`Descreva o item ${n + 1}.`);
      if (!Number.isFinite(i.quantidade) || !Number.isFinite(i.valorUnitario) || !Number.isFinite(i.descontoPerc))
        return setErro(`Confira os números do item ${n + 1}.`);
      if (i.descontoPerc < 0 || i.descontoPerc > 100) return setErro(`O desconto do item ${n + 1} vai de 0 a 100%.`);
    }
    const val = parseInt(validade, 10);
    if (!(val >= 1 && val <= 365)) return setErro("A validade vai de 1 a 365 dias.");
    setErro("");
    onSalvar({
      empresaId: empresaId || null,
      clienteNome: clienteNome.trim(), clienteCnpj: cnpj || null,
      clienteContato, clienteEmail, clienteTelefone, clienteCidade, clienteUf: clienteUf.trim().toUpperCase(),
      quantidadeVeiculos: qtd,
      modalidade,
      itens: itensCalc.map((i) => ({ ...i, valorUnitario: Math.round(i.valorUnitario * 100) / 100, quantidade: Math.round(i.quantidade * 100) / 100 })),
      validadeDias: val,
      formaPagamento, prazoImplantacao, observacoes,
      emitidoPor: emitidoPor.trim(),
      assinaInfobridgeNome: assinaInfNome.trim(), assinaInfobridgeCargo: assinaInfCargo.trim(),
      assinaClienteNome: assinaCliNome.trim(), assinaClienteCargo: assinaCliCargo.trim(),
    });
  }

  const grade = (cols: string): React.CSSProperties => ({ display: "grid", gridTemplateColumns: cols, gap: 10 });

  return (
    <div style={{ position: "fixed", inset: 0, background: "var(--c88)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", overflowY: "auto", padding: "24px 12px" }}>
      <form onSubmit={salvar} style={{ background: "var(--c12)", borderRadius: 16, width: "100%", maxWidth: 860, boxShadow: "0 20px 60px var(--c34)", fontFamily: SANS }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 22px", borderBottom: "1px solid var(--c35)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <i className="ti ti-file-invoice" aria-hidden="true" style={{ fontSize: 20, color: VINHO }} />
            <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--c14)", margin: 0 }}>
              {editando ? `Proposta ${numeroProposta(editando)}` : "Nova proposta"}
            </h2>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" style={{ ...botaoIcone, border: "none" }}>
            <i className="ti ti-x" aria-hidden="true" style={{ fontSize: 18 }} />
          </button>
        </div>

        <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Cliente */}
          <div style={caixa}>
            <h3 style={tituloCaixa}>Cliente</h3>
            <div>
              <label style={labelBase}>Empresa cadastrada (opcional)</label>
              <select value={empresaId} onChange={(e) => escolherEmpresa(e.target.value)} style={inputBase}>
                <option value="">Cliente novo (preencher abaixo)</option>
                {empresas.map((e) => <option key={e.id} value={e.id}>{e.nomeFantasia ? `${e.nomeFantasia} (${e.nome})` : e.nome}</option>)}
              </select>
            </div>
            <div style={grade("2fr 1fr")}>
              <div><label style={labelBase}>Razão social ou nome *</label><input value={clienteNome} onChange={(e) => setClienteNome(e.target.value)} style={inputBase} maxLength={200} /></div>
              <div><label style={labelBase}>CNPJ</label><input value={clienteCnpj} onChange={(e) => setClienteCnpj(e.target.value)} style={{ ...inputBase, fontFamily: MONO }} placeholder="00.000.000/0000-00" /></div>
            </div>
            <div style={grade("1.4fr 1.4fr 1fr")}>
              <div><label style={labelBase}>Contato (A/C)</label><input value={clienteContato} onChange={(e) => setClienteContato(e.target.value)} style={inputBase} maxLength={200} /></div>
              <div><label style={labelBase}>E-mail</label><input type="email" value={clienteEmail} onChange={(e) => setClienteEmail(e.target.value)} style={inputBase} maxLength={200} /></div>
              <div><label style={labelBase}>Telefone</label><input value={clienteTelefone} onChange={(e) => setClienteTelefone(e.target.value)} style={inputBase} maxLength={30} /></div>
            </div>
            <div style={grade("2fr 70px 1fr")}>
              <div><label style={labelBase}>Cidade</label><input value={clienteCidade} onChange={(e) => setClienteCidade(e.target.value)} style={inputBase} maxLength={120} /></div>
              <div><label style={labelBase}>UF</label><input value={clienteUf} onChange={(e) => setClienteUf(e.target.value.slice(0, 2))} style={{ ...inputBase, textTransform: "uppercase" }} /></div>
              <div><label style={labelBase}>Veículos da frota *</label><input inputMode="numeric" value={qtdVeiculos} onChange={(e) => setQtdVeiculos(e.target.value.replace(/\D/g, ""))} style={inputBase} /></div>
            </div>
          </div>

          {/* Modalidade */}
          <div style={caixa}>
            <h3 style={tituloCaixa}>O que está sendo proposto</h3>
            <div role="radiogroup" aria-label="Modalidade da proposta" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {([["completa", "Plataforma completa (com rastreador)"], ["multas", "Só consulta de multas"]] as [Modalidade, string][]).map(([v, t]) => (
                <button key={v} type="button" role="radio" aria-checked={modalidade === v} onClick={() => setModalidade(v)}
                  style={{ ...botaoSecundario, padding: "7px 12px", fontSize: 12.5, borderColor: modalidade === v ? "var(--c2)" : undefined, color: modalidade === v ? "var(--c2)" : undefined, fontWeight: modalidade === v ? 700 : 500 }}>
                  {t}
                </button>
              ))}
            </div>
            <p style={{ fontSize: 12, color: "var(--c10)", margin: "6px 0 0" }}>Muda o texto de abertura, o quadro do que a Infobridge entrega e os itens sugeridos abaixo.</p>
          </div>

          {/* Itens */}
          <div style={caixa}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <h3 style={tituloCaixa}>Valores negociados</h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {modelosDaModalidade(modalidade).map((m) => (
                  <button key={`${m.label}-${m.modalidade ?? ""}`} type="button" onClick={() => adicionar(m)} style={{ ...botaoSecundario, padding: "5px 9px", fontSize: 12 }}>
                    <i className="ti ti-plus" aria-hidden="true" style={{ fontSize: 13 }} />{m.label}
                  </button>
                ))}
                <button type="button" onClick={() => adicionar()} style={{ ...botaoSecundario, padding: "5px 9px", fontSize: 12 }}>
                  <i className="ti ti-plus" aria-hidden="true" style={{ fontSize: 13 }} />Outro item
                </button>
              </div>
            </div>
            {itens.length === 0 && <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Adicione os itens com os botões acima. Os valores ficam em branco pra você preencher com o que foi negociado.</p>}
            {itens.map((i, idx) => {
              const calc = itensCalc[idx];
              const tot = Number.isFinite(calc.quantidade) && Number.isFinite(calc.valorUnitario) && Number.isFinite(calc.descontoPerc) ? totalItem(calc) : 0;
              return (
                <div key={idx} style={{ border: "1px solid var(--c15)", borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input aria-label={`Descrição do item ${idx + 1}`} value={i.descricao} onChange={(e) => mudar(idx, "descricao", e.target.value)} placeholder="Descrição do item" style={inputBase} maxLength={300} />
                    <button type="button" onClick={() => setItens((xs) => xs.filter((_, k) => k !== idx))} title="Remover item" style={{ ...botaoIcone, color: VERMELHO }}>
                      <i className="ti ti-trash" aria-hidden="true" style={{ fontSize: 14 }} />
                    </button>
                  </div>
                  <div style={grade("1.1fr 0.8fr 1fr 0.8fr 1fr")}>
                    <div><label style={labelBase}>Cobrança</label>
                      <select value={i.tipo} onChange={(e) => mudar(idx, "tipo", e.target.value)} style={inputBase}>
                        <option value="mensal">Mensal</option><option value="unico">Valor único</option>
                      </select></div>
                    <div><label style={labelBase}>Qtd.</label><input inputMode="decimal" value={i.quantidade} onChange={(e) => mudar(idx, "quantidade", e.target.value)} style={inputBase} /></div>
                    <div><label style={labelBase}>Valor unitário (R$)</label><input inputMode="decimal" value={i.valorUnitario} onChange={(e) => mudar(idx, "valorUnitario", e.target.value)} placeholder="0,00" style={inputBase} /></div>
                    <div><label style={labelBase}>Desconto (%)</label><input inputMode="decimal" value={i.descontoPerc} onChange={(e) => mudar(idx, "descontoPerc", e.target.value)} style={inputBase} /></div>
                    <div><label style={labelBase}>Total</label><div style={{ ...inputBase, background: "var(--c21)", fontWeight: 600, fontFamily: MONO }}>{brl(tot)}</div></div>
                  </div>
                </div>
              );
            })}
            {itens.length > 0 && (
              <div style={{ display: "flex", gap: 18, flexWrap: "wrap", justifyContent: "flex-end", fontSize: 13, color: "var(--c18)" }}>
                <span>Mensal: <b style={{ fontFamily: MONO }}>{brl(t.totalMensal)}</b></span>
                <span>Valor único: <b style={{ fontFamily: MONO }}>{brl(t.totalUnico)}</b></span>
              </div>
            )}
          </div>

          {/* Condições */}
          <div style={caixa}>
            <h3 style={tituloCaixa}>Condições</h3>
            <div><label style={labelBase}>Validade da proposta (dias)</label><input inputMode="numeric" value={validade} onChange={(e) => setValidade(e.target.value.replace(/\D/g, ""))} style={inputBase} /></div>
            <div><label style={labelBase}>Forma de pagamento</label><textarea value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)} rows={2} style={{ ...inputBase, resize: "vertical" }} maxLength={1000} /></div>
            <div><label style={labelBase}>Prazo de implantação</label><textarea value={prazoImplantacao} onChange={(e) => setPrazoImplantacao(e.target.value)} rows={2} style={{ ...inputBase, resize: "vertical" }} maxLength={1000} /></div>
            <div><label style={labelBase}>Observações (aparecem na proposta)</label><textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={3} style={{ ...inputBase, resize: "vertical" }} maxLength={4000} /></div>
          </div>

          {/* Quem emite e quem assina */}
          <div style={caixa}>
            <h3 style={tituloCaixa}>Quem emite e quem assina</h3>
            <p style={{ fontSize: 12, color: "var(--c10)", margin: 0 }}>Podem ser pessoas diferentes do contato. Deixe a assinatura em branco para usar quem emitiu (Infobridge) ou uma linha para o cliente preencher.</p>
            <div><label style={labelBase}>Emitida por</label><input value={emitidoPor} onChange={(e) => setEmitidoPor(e.target.value)} style={inputBase} maxLength={200} /></div>
            <div style={grade("1.4fr 1fr")}>
              <div><label style={labelBase}>Assina pela Infobridge</label><input value={assinaInfNome} onChange={(e) => setAssinaInfNome(e.target.value)} placeholder={emitidoPor || "Nome"} style={inputBase} maxLength={200} /></div>
              <div><label style={labelBase}>Cargo</label><input value={assinaInfCargo} onChange={(e) => setAssinaInfCargo(e.target.value)} style={inputBase} maxLength={120} /></div>
            </div>
            <div style={grade("1.4fr 1fr")}>
              <div><label style={labelBase}>Assina pelo cliente</label><input value={assinaCliNome} onChange={(e) => setAssinaCliNome(e.target.value)} placeholder="Em branco: linha para preencher" style={inputBase} maxLength={200} /></div>
              <div><label style={labelBase}>Cargo</label><input value={assinaCliCargo} onChange={(e) => setAssinaCliCargo(e.target.value)} style={inputBase} maxLength={120} /></div>
            </div>
          </div>

          {erro && <div role="alert" style={{ background: "var(--c28)", border: "1px solid var(--c36)", borderRadius: 10, padding: 12, color: VERMELHO, fontSize: 13 }}>{erro}</div>}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "14px 22px", borderTop: "1px solid var(--c35)" }}>
          <button type="button" onClick={onFechar} style={botaoSecundario}>Cancelar</button>
          <button type="submit" disabled={salvando} style={{ ...botaoPrimario, opacity: salvando ? 0.7 : 1 }}>
            <i className="ti ti-device-floppy" aria-hidden="true" style={{ fontSize: 16 }} />
            {salvando ? "Salvando…" : editando ? "Salvar alterações" : "Emitir proposta"}
          </button>
        </div>
      </form>
    </div>
  );
}

