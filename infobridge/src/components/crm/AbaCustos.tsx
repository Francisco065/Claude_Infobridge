"use client";

// Custo da API do WhatsApp: quanto o CRM enviou no mês, quanto da franquia grátis
// de respostas já foi usado, o custo estimado em R$ e o limite mensal.
// Os preços por categoria vêm da tabela oficial da Meta (em reais), digitados aqui.
import { useCallback, useEffect, useState } from "react";
import { apiFetch, apiPut } from "@/lib/api";
import { type CustosWhatsapp, type CategoriaPreco, CATEGORIAS_PRECO, reais, hojeIso } from "@/lib/crm";
import { painel, TituloSecao, inputBase, labelBase, botaoPrimario, Aviso, MONO, VINHO, VERDE, AMARELO, VERMELHO } from "./ui";

function nomeMes(m: string) {
  const [a, mm] = m.split("-").map(Number);
  const t = new Date(Date.UTC(a, mm - 1, 15)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function mesesAte(atual: string, n = 12) {
  const [a, m] = atual.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}
const num = (v: string) => { const t = v.replace(/\s/g, "").replace(",", "."); return t === "" ? null : Number(t); };
const paraCampo = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

export default function AbaCustos({ token }: { token: string }) {
  const mesAtual = hojeIso().slice(0, 7);
  const [mes, setMes] = useState(mesAtual);
  const [dados, setDados] = useState<CustosWhatsapp | null>(null);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [precos, setPrecos] = useState<Record<CategoriaPreco, string>>({ service: "", utility: "", marketing: "", authentication: "" });
  const [franquia, setFranquia] = useState("1000");
  const [limite, setLimite] = useState("");
  const [acao, setAcao] = useState<"avisar" | "pausar">("avisar");
  const [salvando, setSalvando] = useState(false);

  const preencher = useCallback((d: CustosWhatsapp) => {
    setPrecos({
      service: paraCampo(d.categorias.find((c) => c.categoria === "service")?.preco),
      utility: paraCampo(d.categorias.find((c) => c.categoria === "utility")?.preco),
      marketing: paraCampo(d.categorias.find((c) => c.categoria === "marketing")?.preco),
      authentication: paraCampo(d.categorias.find((c) => c.categoria === "authentication")?.preco),
    });
    setFranquia(String(d.franquiaServico));
    setLimite(paraCampo(d.limiteMensal));
    setAcao(d.acaoLimite);
  }, []);

  const carregar = useCallback(async (m: string, primeira = false) => {
    try {
      const d = await apiFetch<CustosWhatsapp>(`/crm/whatsapp/custos?mes=${m}`, token);
      setDados(d);
      if (primeira) preencher(d);
    } catch (e) { setErro((e as Error).message); }
  }, [token, preencher]);
  useEffect(() => { carregar(mesAtual, true); }, [carregar, mesAtual]);

  async function salvar() {
    const p: Record<string, number | null> = {};
    for (const c of CATEGORIAS_PRECO) {
      const v = num(precos[c.id]);
      if (v != null && (!Number.isFinite(v) || v < 0)) { setErro(`Preço inválido em ${c.label}.`); return; }
      p[c.id] = v;
    }
    const f = Number(franquia);
    const l = num(limite);
    if (!Number.isInteger(f) || f < 0) { setErro("A franquia precisa ser um número inteiro."); return; }
    if (l != null && (!Number.isFinite(l) || l < 0)) { setErro("Limite mensal inválido."); return; }
    setSalvando(true);
    try {
      await apiPut<CustosWhatsapp>("/crm/whatsapp/custos/config", token, { precos: p, franquiaServico: f, limiteMensal: l, acaoLimite: acao });
      await carregar(mes);
      setOk("Configuração de custo salva."); setErro("");
    } catch (e) { setErro((e as Error).message); }
    setSalvando(false);
  }

  const d = dados;
  const enviadas = d ? d.categorias.reduce((s, c) => s + c.enviadas, 0) : 0;
  const cobradas = d ? d.categorias.reduce((s, c) => s + c.cobradas, 0) : 0;
  const usoFranquia = d && d.franquiaServico > 0 ? Math.min(d.servicoUsado / d.franquiaServico, 1) : 0;
  const pct = d?.percentualLimite ?? null;
  const corLimite = pct == null ? "var(--c22)" : pct >= 100 ? VERMELHO : pct >= 80 ? AMARELO : VERDE;
  const maxDia = d ? Math.max(1, ...d.porDia.map((x) => x.enviadas)) : 1;

  const cartao = (titulo: string, valor: React.ReactNode, sub?: React.ReactNode) => (
    <div style={{ ...painel, padding: 14, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 12, color: "var(--c10)" }}>{titulo}</span>
      <span style={{ fontSize: 22, fontWeight: 700, color: "var(--c24)", fontFamily: MONO }}>{valor}</span>
      {sub && <span style={{ fontSize: 12, color: "var(--c22)" }}>{sub}</span>}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
      {ok && <Aviso tipo="ok" onFechar={() => setOk("")}>{ok}</Aviso>}
      {d?.pausadoPorLimite && <Aviso tipo="erro">O gasto estimado do mês chegou ao limite. O envio pelo CRM está pausado até você aumentar o limite ou virar o mês. Pelo app do celular continua normal.</Aviso>}
      {d && !d.pausadoPorLimite && pct != null && pct >= 80 && <Aviso tipo="info">{`O gasto estimado já está em ${pct.toLocaleString("pt-BR")}% do limite do mês.`}</Aviso>}
      {d && !d.configurado && (
        <Aviso tipo="info">
          Preencha os preços por categoria com os valores em reais da tabela oficial da Meta para o Brasil (WhatsApp Manager, ou a tabela de preços da Meta para desenvolvedores). Sem eles, a tela conta as mensagens e a franquia, mas não calcula o valor.
        </Aviso>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <label style={{ fontSize: 13, color: "var(--c24)" }}>Mês</label>
        <select value={mes} onChange={(e) => { setMes(e.target.value); carregar(e.target.value); }} style={{ ...inputBase, width: "auto" }}>
          {mesesAte(mesAtual).map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}
        </select>
        <span style={{ fontSize: 12, color: "var(--c22)" }}>Conta só o que sai pelo CRM. Mensagens que o cliente manda e as que você manda pelo app do celular não são cobradas.</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
        {cartao("Enviadas pelo CRM", d ? enviadas : "…", d ? `${cobradas} cobrada${cobradas === 1 ? "" : "s"}` : undefined)}
        <div style={{ ...painel, padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: 12, color: "var(--c10)" }}>Respostas grátis do mês</span>
          <span style={{ fontSize: 22, fontWeight: 700, color: "var(--c24)", fontFamily: MONO }}>{d ? `${d.servicoUsado.toLocaleString("pt-BR")} / ${d.franquiaServico.toLocaleString("pt-BR")}` : "…"}</span>
          <div style={{ height: 6, borderRadius: 99, background: "var(--c35)", overflow: "hidden" }}>
            <div style={{ width: `${usoFranquia * 100}%`, height: "100%", background: usoFranquia >= 1 ? AMARELO : VERDE }} />
          </div>
          {d && <span style={{ fontSize: 12, color: "var(--c22)" }}>{d.servicoRestante > 0 ? `Faltam ${d.servicoRestante.toLocaleString("pt-BR")} antes de começar a cobrar` : "Franquia usada: respostas agora são cobradas"}</span>}
        </div>
        {cartao("Custo estimado", d ? reais(d.total) : "…", d?.precosFaltando.length ? "falta preço em alguma categoria" : "pelos preços cadastrados")}
        <div style={{ ...painel, padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: 12, color: "var(--c10)" }}>Limite do mês</span>
          <span style={{ fontSize: 22, fontWeight: 700, color: corLimite, fontFamily: MONO }}>{d?.limiteMensal != null ? `${(pct ?? 0).toLocaleString("pt-BR")}%` : "sem limite"}</span>
          {d?.limiteMensal != null && (
            <div style={{ height: 6, borderRadius: 99, background: "var(--c35)", overflow: "hidden" }}>
              <div style={{ width: `${Math.min(pct ?? 0, 100)}%`, height: "100%", background: corLimite }} />
            </div>
          )}
          {d?.limiteMensal != null && <span style={{ fontSize: 12, color: "var(--c22)" }}>{`${reais(d.total)} de ${reais(d.limiteMensal)} · ${d.acaoLimite === "pausar" ? "pausa ao chegar" : "só avisa"}`}</span>}
        </div>
      </div>

      <div style={painel}>
        <TituloSecao icone="ti-receipt">Por categoria</TituloSecao>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--c10)" }}>
                {["Categoria", "Enviadas", "Grátis", "Cobradas", "Preço (R$)", "Custo"].map((h) => <th key={h} style={{ padding: "6px 8px", fontWeight: 600, borderBottom: "1px solid var(--c35)" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {CATEGORIAS_PRECO.map((c) => {
                const l = d?.categorias.find((x) => x.categoria === c.id);
                const falta = d?.precosFaltando.includes(c.id);
                return (
                  <tr key={c.id} style={{ borderBottom: "1px solid var(--c35)" }}>
                    <td style={{ padding: "8px" }} title={c.ajuda}><div style={{ fontWeight: 600, color: "var(--c24)" }}>{c.label}</div><div style={{ fontSize: 11, color: "var(--c22)", maxWidth: 360 }}>{c.ajuda}</div></td>
                    <td style={{ padding: 8, fontFamily: MONO }}>{l?.enviadas ?? 0}{l?.falhas ? <span style={{ color: "var(--c22)" }}>{` (${l.falhas} falhou)`}</span> : null}</td>
                    <td style={{ padding: 8, fontFamily: MONO }}>{l?.gratis ?? 0}</td>
                    <td style={{ padding: 8, fontFamily: MONO }}>{l?.cobradas ?? 0}</td>
                    <td style={{ padding: 8 }}>
                      <input value={precos[c.id]} inputMode="decimal" placeholder="da tabela da Meta" aria-label={`Preço por mensagem de ${c.label}`}
                        onChange={(e) => setPrecos((p) => ({ ...p, [c.id]: e.target.value }))}
                        style={{ ...inputBase, width: 130, borderColor: falta ? VERMELHO : undefined }} />
                    </td>
                    <td style={{ padding: 8, fontFamily: MONO, fontWeight: 600 }}>{reais(l?.custo ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {d?.instagram && (
          <p style={{ fontSize: 13, color: "var(--c24)", margin: "10px 0 0", display: "flex", alignItems: "center", gap: 6 }}>
            <i className="ti ti-brand-instagram" aria-hidden style={{ fontSize: 16, color: "#C13584" }} />
            {`Instagram: ${d.instagram.enviadas} resposta${d.instagram.enviadas === 1 ? "" : "s"} pelo CRM no mês, ${reais(0)}. A Meta não cobra por mensagem na direct.`}
          </p>
        )}
        {d && d.categorias.some((c) => c.estimadas > 0) && (
          <p style={{ fontSize: 12, color: "var(--c22)", margin: "8px 0 0" }}>Algumas mensagens ainda não tiveram a confirmação de cobrança da Meta; para elas a tela estima pela franquia do mês.</p>
        )}
      </div>

      <div style={painel}>
        <TituloSecao icone="ti-chart-bar">Envios por dia</TituloSecao>
        {!d || d.porDia.length === 0 ? <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Nenhuma mensagem enviada pelo CRM neste mês.</p> : (
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120, overflowX: "auto" }}>
            {d.porDia.map((x) => (
              <div key={x.dia} title={`${x.dia.split("-").reverse().join("/")}: ${x.enviadas} enviada(s), ${x.cobradas} cobrada(s), ${reais(x.custo)}`}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 22 }}>
                <div style={{ width: 16, height: `${(x.enviadas / maxDia) * 90}px`, background: "var(--c35)", borderRadius: 4, display: "flex", flexDirection: "column", justifyContent: "flex-end", overflow: "hidden" }}>
                  <div style={{ height: `${x.enviadas ? (x.cobradas / x.enviadas) * 100 : 0}%`, background: VINHO }} />
                </div>
                <span style={{ fontSize: 10, color: "var(--c22)", fontFamily: MONO }}>{x.dia.slice(8)}</span>
              </div>
            ))}
          </div>
        )}
        <p style={{ fontSize: 12, color: "var(--c22)", margin: "8px 0 0" }}>Cinza: total enviado no dia. Vinho: parte cobrada.</p>
      </div>

      <div style={painel}>
        <TituloSecao icone="ti-adjustments">Limite e franquia</TituloSecao>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <div>
            <label style={labelBase}>Limite de gasto no mês (R$)</label>
            <input value={limite} inputMode="decimal" placeholder="sem limite" onChange={(e) => setLimite(e.target.value)} style={inputBase} />
          </div>
          <div>
            <label style={labelBase}>Ao chegar no limite</label>
            <select value={acao} onChange={(e) => setAcao(e.target.value as "avisar" | "pausar")} style={inputBase}>
              <option value="avisar">Só avisar</option>
              <option value="pausar">Pausar o envio pelo CRM</option>
            </select>
          </div>
          <div>
            <label style={labelBase}>Respostas grátis por mês</label>
            <input value={franquia} inputMode="numeric" onChange={(e) => setFranquia(e.target.value.replace(/\D/g, ""))} style={inputBase} />
          </div>
        </div>
        <p style={{ fontSize: 12, color: "var(--c22)", margin: "10px 0" }}>
          A Meta dá 1.000 respostas grátis por número por mês e cobra a partir da 1.001ª. Os valores aqui são uma estimativa pelos preços que você cadastrou: a fatura oficial fica no WhatsApp Manager. A moeda (real) é escolhida uma vez, quando a conta do WhatsApp é criada.
        </p>
        <button onClick={salvar} disabled={salvando} style={{ ...botaoPrimario, opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : "Salvar preços e limite"}</button>
      </div>
    </div>
  );
}
