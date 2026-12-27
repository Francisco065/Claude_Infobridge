"use client";

import { type Painel, brl, diaDoPiloto, SAUDES } from "@/lib/crm";
import { painel, TituloSecao, Cartao, VINHO, VERDE, AZUL, AMARELO, VERMELHO, TINT, MONO, botaoSecundario } from "./ui";

/** Painel do CRM: o funil em números, o que vence hoje e como estão os clientes. */
export default function AbaPainel({ dados, irPara }: { dados: Painel | null; irPara: (aba: string) => void }) {
  if (!dados) return <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p>;
  const q = (e: string) => dados.etapas.find((x) => x.etapa === e)?.quantidade ?? 0;
  const negociando = dados.etapas.filter((e) => ["primeiro_contato", "conversa", "reuniao", "proposta"].includes(e.etapa));
  const valorNegociando = dados.etapas.filter((e) => ["reuniao", "proposta", "piloto"].includes(e.etapa)).reduce((s, e) => s + e.valor, 0);
  const funil = dados.etapas.filter((e) => e.etapa !== "perdido");
  const maxFunil = Math.max(...funil.map((e) => e.quantidade), 1);
  const totalClientes = dados.saudeClientes.reduce((s, x) => s + x.quantidade, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
        <Cartao icone="ti-snowflake" cor={AZUL} tint={TINT.azul} valor={String(q("lista_fria"))} rotulo="Na lista fria"
          detalhe={`${dados.listaFriaPorPrioridade.filter((p) => p.prioridade === "A" || p.prioridade === "B").reduce((s, p) => s + p.quantidade, 0)} de prioridade A ou B`} />
        <Cartao icone="ti-messages" cor={VINHO} tint={TINT.vinho} valor={String(negociando.reduce((s, e) => s + e.quantidade, 0))} rotulo="Em negociação"
          detalhe={valorNegociando > 0 ? `${brl(valorNegociando)}/mês estimado em reunião, proposta e piloto` : `${dados.totais.contatadas7d} contatadas nos últimos 7 dias`} />
        <Cartao icone="ti-truck" cor={AMARELO} tint={TINT.amarelo} valor={String(q("piloto"))} rotulo="Pilotos de 30 dias" />
        <Cartao icone="ti-circle-check" cor={VERDE} tint={TINT.verde} valor={String(q("cliente"))} rotulo="Clientes"
          detalhe={dados.totais.taxaGanho != null ? `${dados.totais.taxaGanho.toLocaleString("pt-BR")}% das negociações encerradas viraram cliente` : undefined} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
        <div style={painel}>
          <TituloSecao icone="ti-filter" direita={<button onClick={() => irPara("funil")} style={{ ...botaoSecundario, padding: "5px 10px", fontSize: 12 }}>Abrir o funil</button>}>Funil de vendas</TituloSecao>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {funil.map((e) => (
              <div key={e.etapa} style={{ display: "grid", gridTemplateColumns: "130px 1fr 54px", gap: 10, alignItems: "center", fontSize: 13 }}>
                <span style={{ color: "var(--c18)" }}>{e.nome.replace(" / demonstração", "")}</span>
                <div style={{ height: 18, background: "var(--c21)", borderRadius: 6, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${e.quantidade ? Math.max((e.quantidade / maxFunil) * 100, 2) : 0}%`, background: e.etapa === "cliente" ? VERDE : VINHO, opacity: e.etapa === "lista_fria" ? 0.35 : 0.85, borderRadius: 6 }} />
                </div>
                <span style={{ fontFamily: MONO, textAlign: "right", color: "var(--c14)", fontWeight: 600 }}>{e.quantidade}</span>
              </div>
            ))}
            <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 4 }}>{q("perdido")} perdidas · {dados.totais.insignia} clientes da Insígnia marcadas na lista</div>
          </div>
        </div>

        <div style={painel}>
          <TituloSecao icone="ti-calendar-event" direita={<button onClick={() => irPara("agenda")} style={{ ...botaoSecundario, padding: "5px 10px", fontSize: 12 }}>Ver agenda</button>}>Follow-ups</TituloSecao>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
            {[
              { n: dados.followUps.atrasados, r: "atrasados", cor: dados.followUps.atrasados ? VERMELHO : "var(--c14)" },
              { n: Math.max(dados.followUps.ate_hoje - dados.followUps.atrasados, 0), r: "para hoje", cor: VINHO },
              { n: dados.followUps.abertos, r: "em aberto", cor: "var(--c14)" },
            ].map((x) => (
              <div key={x.r} style={{ border: "1px solid var(--c57)", borderRadius: 12, padding: 12, textAlign: "center" }}>
                <div style={{ fontFamily: MONO, fontSize: 22, fontWeight: 700, color: x.cor }}>{x.n}</div>
                <div style={{ fontSize: 12, color: "var(--c24)" }}>{x.r}</div>
              </div>
            ))}
          </div>
          <button onClick={() => irPara("whatsapp")} style={{ ...botaoSecundario, marginTop: 12, width: "100%", justifyContent: "center" }}>
            <i className="ti ti-brand-whatsapp" aria-hidden style={{ fontSize: 16, color: "#1FA855" }} />
            {dados.whatsappNaoLidas > 0 ? `${dados.whatsappNaoLidas} mensagens não lidas no WhatsApp` : "Caixa de WhatsApp em dia"}
          </button>
        </div>

        <div style={painel}>
          <TituloSecao icone="ti-list-search" direita={<button onClick={() => irPara("empresas")} style={{ ...botaoSecundario, padding: "5px 10px", fontSize: 12 }}>Prospectar</button>}>Lista fria por prioridade</TituloSecao>
          {dados.listaFriaPorPrioridade.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Lista vazia. Importe a planilha na aba Prospecção.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
              {dados.listaFriaPorPrioridade.map((p) => (
                <div key={p.prioridade} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid var(--c35)", padding: "5px 0" }}>
                  <span style={{ color: "var(--c18)" }}>
                    {p.prioridade === "A" ? "A · começar por aqui" : p.prioridade === "B" ? "B · boas apostas" : p.prioridade === "C" ? "C · pequenas ou sem sinal de porte" : p.prioridade === "D" ? "D · provável fora do perfil" : "Sem prioridade"}
                  </span>
                  <b style={{ fontFamily: MONO }}>{p.quantidade}</b>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={painel}>
          <TituloSecao icone="ti-heart-handshake" direita={<button onClick={() => irPara("pos-venda")} style={{ ...botaoSecundario, padding: "5px 10px", fontSize: 12 }}>Pós-venda</button>}>Pilotos e clientes</TituloSecao>
          {dados.pilotos.length === 0 && totalClientes === 0 && <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Nenhum piloto ou cliente ainda.</p>}
          {dados.pilotos.map((p) => {
            const d = diaDoPiloto(p.piloto_inicio, p.piloto_fim);
            return (
              <a key={p.id} href={`/crm/conta?id=${p.id}`} style={{ display: "block", textDecoration: "none", color: "inherit", padding: "6px 0", borderBottom: "1px solid var(--c35)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span style={{ color: "var(--c14)", fontWeight: 600 }}>{p.nome}</span>
                  <span style={{ color: "var(--c24)", fontFamily: MONO }}>{d ? `dia ${Math.min(d.dia, d.total)}/${d.total}` : ""}</span>
                </div>
                {d && <div style={{ height: 5, background: "var(--c21)", borderRadius: 9, marginTop: 5 }}><div style={{ height: "100%", width: `${Math.min((d.dia / d.total) * 100, 100)}%`, background: AMARELO, borderRadius: 9 }} /></div>}
              </a>
            );
          })}
          {totalClientes > 0 && (
            <div style={{ display: "flex", gap: 12, marginTop: 10, fontSize: 13, flexWrap: "wrap" }}>
              {SAUDES.map((s) => (
                <span key={s.v} style={{ color: s.cor }}><b style={{ fontFamily: MONO }}>{dados.saudeClientes.find((x) => x.saude === s.v)?.quantidade ?? 0}</b> {s.label.toLowerCase()}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
