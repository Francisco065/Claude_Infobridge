"use client";

// Análise de cobrança dupla (só a equipe Infobridge). Mostra as consultas
// cobradas que repetem uma anterior do mesmo serviço e da mesma placa/CPF,
// diz o motivo e como evitar, e deixa marcar "não cobrar do cliente" e
// "contestar com o fornecedor" (com lista para enviar ao fornecedor).

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, apiPatch, ehAdminInterno } from "@/lib/api";
import { brl } from "@/lib/multas";
import { baixarCsv } from "@/lib/multas-csv";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import {
  VINHO, AZUL, VERDE, AMARELO, VERMELHO, TINT, MONO, SANS, inputBase, labelBase, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, Cartao,
} from "@/components/margem/ui";
import { useSessao, Aviso } from "@/components/multas/ui";

type Item = {
  id: string; criadoEm: string; empresa: string | null; servicoNome: string; chave: string;
  origem: string; resultado: string; custo: number; consultaUid: string | null; motivo: string;
  naoCobrarCliente: boolean; contestada: boolean; ajusteMotivo: string | null;
  anterior: { id: string; criadoEm: string; origem: string; resultado: string; consultaUid: string | null };
};
type Analise = { periodo: { de: string; ate: string | null }; cobradas: { total: number; valor: number }; duplicadas: { total: number; valor: number }; itens: Item[] };

/** Motivo, explicação e como evitar. */
const MOTIVOS: Record<string, { titulo: string; explica: string; evitar: string }> = {
  mesmo_pedido: {
    titulo: "Repetida no mesmo pedido",
    explica: "O mesmo serviço saiu duas vezes numa única consulta avulsa.",
    evitar: "Indica falha do sistema ou clique duplo. Conteste com o fornecedor e não cobre do cliente.",
  },
  avulsa_repetida: {
    titulo: "Avulsa repetida em menos de 24 h",
    explica: "O cliente consultou a mesma placa ou CPF de novo no mesmo dia.",
    evitar: "Combine com o cliente reaproveitar o comprovante do dia. Cobre normalmente se foi pedido dele.",
  },
  avulsa_apos_rotina: {
    titulo: "Avulsa logo depois da rotina",
    explica: "Uma consulta avulsa repetiu o que a rotina semanal tinha consultado há menos de 24 h.",
    evitar: "Oriente o cliente a olhar a tela de Multas antes de pedir a avulsa de um veículo da frota.",
  },
  rotina_antes_do_prazo: {
    titulo: "Rotina repetiu antes do prazo",
    explica: "A rotina consultou o mesmo veículo duas vezes em menos de 6 dias.",
    evitar: "Confira a frequência configurada para o cliente; se estiver semanal, é falha do sistema.",
  },
  tentativa_com_erro: {
    titulo: "Tentativa anterior com erro",
    explica: "A consulta anterior deu erro ou ficou em processamento e também foi cobrada.",
    evitar: "Conteste a tentativa com erro com o fornecedor. A rotina já para depois de 3 tentativas na semana.",
  },
};

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const diasAtras = (n: number) => new Date(Date.now() - n * 86400000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export default function CobrancasPage() {
  const [de, setDe] = useState(diasAtras(30));
  const [ate, setAte] = useState(hoje());
  const [dados, setDados] = useState<Analise | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState<string | null>(null);
  const [tk, setTk] = useState<string | null>(null);

  const carregar = useCallback(async (token: string, d: string, a: string) => {
    if (!ehAdminInterno()) return;
    setCarregando(true); setErro("");
    try { setDados(await apiFetch<Analise>(`/consultas/duplicadas?de=${d}&ate=${a}`, token)); }
    catch (e: unknown) { setErro((e as Error).message ?? "Erro ao carregar a análise"); }
    finally { setCarregando(false); }
  }, []);
  const s = useSessao(useCallback((token: string) => setTk(token), []));

  useEffect(() => { if (tk) carregar(tk, de, ate); }, [tk, de, ate, carregar]);

  const porMotivo = useMemo(() => {
    const m = new Map<string, { qtd: number; valor: number }>();
    for (const i of dados?.itens ?? []) {
      const x = m.get(i.motivo) ?? { qtd: 0, valor: 0 };
      x.qtd += 1; x.valor += i.custo; m.set(i.motivo, x);
    }
    return Array.from(m.entries()).sort((a, b) => b[1].valor - a[1].valor);
  }, [dados]);

  if (!s.conferida) return <TelaCarregando />;
  if (!s.token) return <LoginForm onLogin={s.entrar} />;
  if (!ehAdminInterno()) return <SemAcessoInterno texto="A análise de cobrança é da administração interna da Infobridge." />;

  async function ajustar(i: Item, campo: Partial<Pick<Item, "naoCobrarCliente" | "contestada">>) {
    if (!s.token) return;
    setSalvando(i.id); setErro("");
    try {
      const r = await apiPatch<Partial<Item>>(`/consultas/registro/${i.id}/ajuste`, s.token, { ...campo, motivo: MOTIVOS[i.motivo]?.titulo });
      setDados((d) => d && { ...d, itens: d.itens.map((x) => (x.id === i.id ? { ...x, ...r } : x)) });
    } catch (e: unknown) { setErro((e as Error).message ?? "Erro ao salvar o ajuste"); }
    finally { setSalvando(null); }
  }

  function exportar() {
    const linhas = (dados?.itens ?? []).filter((i) => i.contestada);
    baixarCsv(`contestar-consultas-${de}-a-${ate}.csv`, [
      ["Data", "Cliente", "Serviço", "Placa/CPF", "Origem", "Resultado", "Valor", "ID da consulta", "ID da consulta anterior", "Motivo"],
      ...linhas.map((i) => [dataHora(i.criadoEm), i.empresa ?? "", i.servicoNome, i.chave, i.origem, i.resultado, i.custo.toFixed(2).replace(".", ","), i.consultaUid ?? "", i.anterior.consultaUid ?? "", MOTIVOS[i.motivo]?.titulo ?? i.motivo]),
    ]);
  }

  const contestadas = (dados?.itens ?? []).filter((i) => i.contestada);
  const naoCobrar = (dados?.itens ?? []).filter((i) => i.naoCobrarCliente);

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .cb-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .cb-linha { display: grid; grid-template-columns: 96px minmax(160px, 1.3fr) minmax(170px, 1.4fr) 80px 128px 128px; gap: 10px; align-items: center; }
        .cb-cab { font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: var(--c17); }
        .cb-num { font-family: ${MONO}; font-size: 12.5px; color: var(--c18); }
        @media (max-width: 1100px) { .cb-kpis { grid-template-columns: repeat(2, 1fr); } .cb-linha { grid-template-columns: 1fr 1fr; } .cb-extra { display: none; } }
      `}</style>
      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        <Cabecalho titulo="Cobranças duplicadas" nomeUsuario={s.nome} token={s.token} onSair={s.sair} atual="multas" />

        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div><label htmlFor="cb-de" style={labelBase}>De</label><input id="cb-de" type="date" style={inputBase} value={de} max={ate} onChange={(e) => setDe(e.target.value)} /></div>
            <div><label htmlFor="cb-ate" style={labelBase}>Até</label><input id="cb-ate" type="date" style={inputBase} value={ate} min={de} onChange={(e) => setAte(e.target.value)} /></div>
          </div>
          <button style={botaoSecundario} disabled={!contestadas.length} onClick={exportar} title="Lista com os IDs das consultas marcadas para contestar">
            <i className="ti ti-file-spreadsheet" aria-hidden /> Baixar lista para contestar ({contestadas.length})
          </button>
        </div>

        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          <Aviso tipo="erro" texto={erro} onFechar={() => setErro("")} />
          {carregando && !dados && <div style={{ textAlign: "center", padding: 40, color: "var(--c10)" }}>Analisando o registro de consultas...</div>}

          {dados && (
            <>
              <div className="cb-kpis">
                <Cartao icone="ti-receipt" cor={AZUL} tint={TINT.azul} valor={brl(dados.cobradas.valor)} rotulo="Cobrado no período" detalhe={<>{dados.cobradas.total} consultas cobradas</>} />
                <Cartao icone="ti-copy" cor={dados.duplicadas.total ? VERMELHO : VERDE} tint={dados.duplicadas.total ? TINT.vermelho : TINT.verde} valor={brl(dados.duplicadas.valor)} rotulo="Em possíveis duplicadas" detalhe={<>{dados.duplicadas.total} consultas</>} />
                <Cartao icone="ti-user-off" cor={AMARELO} tint={TINT.amarelo} valor={String(naoCobrar.length)} rotulo="Marcadas para não cobrar do cliente" detalhe={brl(naoCobrar.reduce((a, i) => a + i.custo, 0))} />
                <Cartao icone="ti-message-report" cor={VINHO} tint={TINT.vinho} valor={String(contestadas.length)} rotulo="Marcadas para contestar" detalhe={brl(contestadas.reduce((a, i) => a + i.custo, 0))} />
              </div>

              {porMotivo.length > 0 && (
                <div style={painel}>
                  <TituloSecao icone="ti-bulb">Por que aconteceu e como evitar</TituloSecao>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {porMotivo.map(([m, x]) => (
                      <div key={m} style={{ display: "grid", gridTemplateColumns: "minmax(200px, 260px) 1fr", gap: 12, borderBottom: "1px solid var(--c35)", paddingBottom: 10 }}>
                        <div>
                          <b style={{ fontSize: 13.5, color: "var(--c14)" }}>{MOTIVOS[m]?.titulo ?? m}</b>
                          <span style={{ display: "block", fontSize: 12, color: "var(--c10)" }}>{x.qtd} {x.qtd === 1 ? "consulta" : "consultas"} · {brl(x.valor)}</span>
                        </div>
                        <div style={{ fontSize: 12.5, color: "var(--c24)" }}>
                          {MOTIVOS[m]?.explica}
                          <span style={{ display: "block", marginTop: 3, color: "var(--c18)" }}><b>Como evitar:</b> {MOTIVOS[m]?.evitar}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={painel}>
                <TituloSecao icone="ti-list-details">Consultas</TituloSecao>
                {dados.itens.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "24px 8px", color: "var(--c10)" }}>
                    <i className="ti ti-circle-check" aria-hidden style={{ fontSize: 26, color: VERDE }} />
                    <p style={{ margin: "6px 0 0", fontSize: 14 }}>Nenhuma cobrança duplicada nesse período.</p>
                  </div>
                ) : (
                  <div role="table" aria-label="Cobranças duplicadas">
                    <div role="row" className="cb-linha cb-cab" style={{ padding: "0 6px 8px", borderBottom: "1px solid var(--c35)" }}>
                      <span>Quando</span><span>Consulta</span><span className="cb-extra">Motivo</span><span style={{ textAlign: "right" }}>Valor</span><span>Cliente</span><span>Fornecedor</span>
                    </div>
                    {dados.itens.map((i) => (
                      <div key={i.id} role="row" className="cb-linha" style={{ padding: "10px 6px", borderBottom: "1px solid var(--c35)", opacity: salvando === i.id ? 0.6 : 1 }}>
                        <span className="cb-num">{dataHora(i.criadoEm)}</span>
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: "block", fontSize: 13, color: "var(--c14)" }}>{i.servicoNome}</span>
                          <span style={{ display: "block", fontSize: 11.5, color: "var(--c10)" }}>
                            <span style={{ fontFamily: MONO }}>{i.chave}</span> · {i.empresa ?? "—"} · {i.origem}
                          </span>
                        </span>
                        <span className="cb-extra" style={{ fontSize: 12, color: "var(--c24)" }}>
                          {MOTIVOS[i.motivo]?.titulo ?? i.motivo}
                          <span style={{ display: "block", fontSize: 11, color: "var(--c10)" }}>anterior: {dataHora(i.anterior.criadoEm)} · {i.anterior.origem} · {i.anterior.resultado}</span>
                        </span>
                        <span className="cb-num" style={{ textAlign: "right", fontWeight: 600 }}>{brl(i.custo)}</span>
                        <label style={{ fontSize: 12.5, color: "var(--c24)", display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                          <input type="checkbox" checked={i.naoCobrarCliente} disabled={salvando === i.id} onChange={(e) => ajustar(i, { naoCobrarCliente: e.target.checked })} /> Não cobrar
                        </label>
                        <label style={{ fontSize: 12.5, color: "var(--c24)", display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                          <input type="checkbox" checked={i.contestada} disabled={salvando === i.id} onChange={(e) => ajustar(i, { contestada: e.target.checked })} /> Contestar
                        </label>
                      </div>
                    ))}
                    <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "10px 2px 0" }}>
                      Compara cada consulta cobrada com a anterior do mesmo serviço, da mesma placa ou CPF, no mesmo cliente. &ldquo;Não cobrar&rdquo; tira a consulta do repasse ao cliente; &ldquo;Contestar&rdquo; coloca a consulta na lista para pedir estorno ao fornecedor.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
        <Rodape texto={dados ? `Período de ${dados.periodo.de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")}` : "Análise de cobrança"} />
      </div>
    </div>
  );
}
