"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, apiPost, ehAdminInterno, ehGestorOuAdmin, permissoesDaSessao } from "@/lib/api";
import {
  type ServicoAvulso, type ResultadoAvulsa, CATALOGO_AVULSO, RESULTADO_TEXTO, brl, placaValida, soDigitos, soAlfanumerico,
} from "@/lib/multas";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import {
  VINHO, VERDE, AMARELO, VERMELHO, TINT, MONO, SANS, inputBase, labelBase, botaoPrimario, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao,
} from "@/components/margem/ui";
import { useSessao, Aviso } from "@/components/multas/ui";
import ComprovanteDocumento from "@/components/multas/ComprovanteDocumento";

type EmpresaLista = { id: string; nome: string; nomeFantasia?: string; ativo: boolean };

/** "dataPrimeiraCNH" -> "Data primeira CNH" */
function rotulo(chave: string) {
  const t = chave.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1).replace(/\bcnh\b/g, "CNH").replace(/\buf\b/g, "UF").replace(/\brg\b/g, "RG").replace(/\bcpf\b/g, "CPF");
}

/** Mostra o retorno da Direct Data como lista simples de campos, sem montar tela por serviço. */
function Dados({ dados, nivel = 0 }: { dados: unknown; nivel?: number }) {
  if (dados == null || dados === "") return <span style={{ color: "var(--c10)" }}>—</span>;
  if (typeof dados !== "object") return <span>{String(dados)}</span>;
  if (Array.isArray(dados)) {
    if (!dados.length) return <span style={{ color: "var(--c10)" }}>Nenhum</span>;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {dados.slice(0, 50).map((d, i) => (
          <div key={i} style={{ border: "1px solid var(--c35)", borderRadius: 10, padding: 10 }}><Dados dados={d} nivel={nivel + 1} /></div>
        ))}
        {dados.length > 50 && <span style={{ fontSize: 12, color: "var(--c10)" }}>E mais {dados.length - 50}.</span>}
      </div>
    );
  }
  const campos = Object.entries(dados as Record<string, unknown>).filter(([, v]) => v !== null && v !== "" && !(Array.isArray(v) && v.length === 0));
  if (!campos.length) return <span style={{ color: "var(--c10)" }}>Sem dados</span>;
  return (
    <dl style={{ display: "grid", gridTemplateColumns: "minmax(120px, 190px) 1fr", gap: "6px 12px", margin: 0, fontSize: 13 }}>
      {campos.map(([k, v]) => (
        <div key={k} style={{ display: "contents" }}>
          <dt style={{ color: "var(--c10)" }}>{rotulo(k)}</dt>
          <dd style={{ margin: 0, color: "var(--c14)", minWidth: 0, overflowWrap: "anywhere" }}><Dados dados={v} nivel={nivel + 1} /></dd>
        </div>
      ))}
    </dl>
  );
}

const GRUPOS: { id: "veiculo" | "motorista" | "transportador"; titulo: string; icone: string }[] = [
  { id: "veiculo", titulo: "Veículo", icone: "ti-truck" },
  { id: "motorista", titulo: "Motorista", icone: "ti-id" },
  { id: "transportador", titulo: "Transportador", icone: "ti-building-warehouse" },
];

export default function ConsultaAvulsaPage() {
  const [empresas, setEmpresas] = useState<EmpresaLista[]>([]);
  const [empresaId, setEmpresaId] = useState("");
  const [marcados, setMarcados] = useState<Set<ServicoAvulso>>(new Set(["multas_radar", "estadual", "cnh_completa"]));
  const [placa, setPlaca] = useState("");
  const [renavam, setRenavam] = useState("");
  const [cpf, setCpf] = useState("");
  const [docAntt, setDocAntt] = useState("");
  const [finalidade, setFinalidade] = useState("");
  const [ciente, setCiente] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<ResultadoAvulsa | null>(null);
  const [emitindo, setEmitindo] = useState(false);

  const interno = typeof window !== "undefined" && ehAdminInterno();

  const carregar = useCallback(async (tk: string) => {
    if (!ehAdminInterno()) return; // cliente consulta sempre na própria empresa
    try { setEmpresas((await apiFetch<EmpresaLista[]>("/empresas", tk) ?? []).filter((e) => e.ativo)); }
    catch (e: unknown) { setErro((e as Error).message ?? "Erro ao carregar os clientes"); }
  }, []);
  const s = useSessao(carregar);

  useEffect(() => { if (resultado) window.scrollTo({ top: 0, behavior: "smooth" }); }, [resultado]);

  const escolhidos = useMemo(() => CATALOGO_AVULSO.filter((c) => marcados.has(c.servico)), [marcados]);
  const precisa = (p: string) => escolhidos.some((c) => c.precisa === p || (p === "placa" && c.precisa === "placa_renavam"));
  const custo = escolhidos.reduce((a, c) => a + c.preco, 0);

  if (!s.conferida) return <TelaCarregando />;
  if (!s.token) return <LoginForm onLogin={s.entrar} />;
  if (!ehAdminInterno() && !ehGestorOuAdmin()) return <SemAcessoInterno texto="A consulta avulsa fica disponível para gestores e administradores." />;

  function alternar(sv: ServicoAvulso) {
    setMarcados((m) => { const n = new Set(m); if (n.has(sv)) n.delete(sv); else n.add(sv); return n; });
  }

  function validar(): string | null {
    if (!escolhidos.length) return "Escolha pelo menos uma consulta.";
    if (interno && !empresaId) return "Escolha de qual cliente é a consulta.";
    if (precisa("placa") && !placaValida(placa)) return "Confira a placa.";
    if (precisa("placa_renavam") && soDigitos(renavam).length !== 11) return "A consulta da PRF precisa do RENAVAM com 11 dígitos.";
    if (precisa("cpf") && soDigitos(cpf).length !== 11) return "Confira o CPF do motorista.";
    if (precisa("doc_antt") && ![9, 11, 14].includes(soDigitos(docAntt).length)) return "Informe CPF, CNPJ ou RNTRC do transportador.";
    if (finalidade.trim().length < 3) return "Conte para que é a consulta (ex.: contratação de agregado).";
    if (!ciente) return "Marque o ciente para consultar.";
    return null;
  }

  async function consultar(e: React.FormEvent) {
    e.preventDefault();
    const falta = validar();
    if (falta) { setErro(falta); return; }
    if (!s.token) return;
    setEnviando(true); setErro(""); setResultado(null);
    const d = soDigitos(docAntt);
    try {
      const r = await apiPost<ResultadoAvulsa>("/consultas/avulsa", s.token, {
        servicos: escolhidos.map((c) => c.servico),
        ...(precisa("placa") ? { placa: soAlfanumerico(placa) } : {}),
        ...(renavam && precisa("placa_renavam") ? { renavam: soDigitos(renavam) } : {}),
        ...(precisa("cpf") ? { cpf: soDigitos(cpf) } : {}),
        ...(precisa("doc_antt") ? (d.length === 9 ? { rntrc: d } : d.length === 14 ? { cnpj: d } : { cpf: d }) : {}),
        finalidade: finalidade.trim(), ciente: true,
        ...(interno ? { empresaId } : {}),
      });
      setResultado(r);
    } catch (err: unknown) {
      setErro((err as Error).message ?? "Erro na consulta");
    } finally { setEnviando(false); }
  }

  const nomeEmpresa = permissoesDaSessao().empresaId ? null : empresas.find((x) => x.id === empresaId);

  if (emitindo && resultado?.comprovante) {
    return <ComprovanteDocumento comprovante={resultado.comprovante} resultados={resultado.resultados} onVoltar={() => setEmitindo(false)} />;
  }

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .ca-grid { display: grid; grid-template-columns: minmax(320px, 1fr) minmax(320px, 1fr); gap: 16px; align-items: start; }
        .ca-campos { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        @media (max-width: 980px) { .ca-grid, .ca-campos { grid-template-columns: 1fr; } }
      `}</style>
      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        <Cabecalho titulo="Consulta avulsa" nomeUsuario={s.nome} token={s.token} onSair={s.sair} atual="multas" />

        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "var(--c24)" }}>Para um motorista ou veículo de fora da frota, como um agregado. O resultado aparece aqui e não fica guardado.</span>
          <a href="/multas" style={{ ...botaoSecundario, textDecoration: "none" }}><i className="ti ti-arrow-left" aria-hidden /> Multas da frota</a>
        </div>

        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          <Aviso tipo="erro" texto={erro} onFechar={() => setErro("")} />

          {resultado && (
            <div style={painel}>
              <TituloSecao icone="ti-file-search" direita={
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {resultado.comprovante && <button style={botaoPrimario} onClick={() => setEmitindo(true)}><i className="ti ti-file-certificate" aria-hidden /> Emitir comprovante</button>}
                  <button style={botaoSecundario} onClick={() => { setResultado(null); setEmitindo(false); }}><i className="ti ti-plus" aria-hidden /> Nova consulta</button>
                </div>
              }>
                Resultado
              </TituloSecao>
              {resultado.comprovante && (
                <p style={{ fontSize: 12.5, color: "var(--c10)", margin: "0 0 6px" }}>
                  Consulta nº <b style={{ fontFamily: MONO, color: "var(--c18)" }}>{resultado.comprovante.numero}</b>. O comprovante só pode ser emitido agora, porque o resultado não fica guardado.
                </p>
              )}
              <p style={{ fontSize: 12.5, color: resultado.franquia.excedeu ? AMARELO : "var(--c10)", margin: "0 0 12px" }}>
                {resultado.franquia.usadasNoMes} de {resultado.franquia.incluidas} consultas avulsas do mês usadas
                {resultado.franquia.excedeu
                  ? `. Esta passou da franquia e entra como consulta extra${resultado.franquia.precoExtra != null ? `, de ${brl(resultado.franquia.precoExtra)}` : ""}.`
                  : "."}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {resultado.resultados.map((r) => {
                  const ok = r.resultado === "ok";
                  const cor = ok ? VERDE : r.resultado === "nao_encontrado" ? "var(--c24)" : VERMELHO;
                  return (
                    <div key={r.servico} style={{ border: "1px solid var(--c15)", borderRadius: 12, padding: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: ok ? 10 : 0 }}>
                        <b style={{ fontSize: 14, color: "var(--c14)" }}>{r.nome}</b>
                        <span style={{ fontSize: 12.5, color: cor, fontWeight: 600 }}>{RESULTADO_TEXTO[r.resultado] ?? r.resultado}</span>
                      </div>
                      {ok && <Dados dados={r.dados} />}
                      {!ok && r.mensagem && <p style={{ fontSize: 12.5, color: "var(--c10)", margin: "6px 0 0" }}>{r.mensagem}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!resultado && (
            <form onSubmit={consultar} className="ca-grid">
              <div style={painel}>
                <TituloSecao icone="ti-list-check">O que consultar</TituloSecao>
                {GRUPOS.map((g) => (
                  <fieldset key={g.id} style={{ border: "none", padding: 0, margin: "0 0 12px" }}>
                    <legend style={{ fontSize: 12, fontWeight: 600, color: "var(--c18)", marginBottom: 6, display: "flex", gap: 6, alignItems: "center" }}>
                      <i className={`ti ${g.icone}`} aria-hidden style={{ color: VINHO }} />{g.titulo}
                    </legend>
                    {CATALOGO_AVULSO.filter((c) => c.grupo === g.id).map((c) => (
                      <label key={c.servico} style={{ display: "flex", gap: 9, alignItems: "flex-start", padding: "6px 4px", fontSize: 13, color: "var(--c24)", cursor: "pointer" }}>
                        <input type="checkbox" checked={marcados.has(c.servico)} onChange={() => alternar(c.servico)} style={{ marginTop: 2 }} />
                        <span style={{ flex: 1 }}>
                          {c.nome}
                          {c.dica && <span style={{ display: "block", fontSize: 11.5, color: "var(--c10)" }}>{c.dica}</span>}
                        </span>
                        {interno && <span style={{ fontFamily: MONO, fontSize: 12, color: "var(--c17)" }}>{brl(c.preco)}</span>}
                      </label>
                    ))}
                  </fieldset>
                ))}
                <p style={{ fontSize: 11.5, color: "var(--c17)", margin: 0 }}>
                  Foto e digitais da CNH entram quando a consulta pelo Serpro for liberada.
                  {interno && <> Custo desta consulta na Direct Data: <b style={{ fontFamily: MONO }}>{brl(custo)}</b> (cobrado também quando não encontra).</>}
                </p>
              </div>

              <div style={{ ...painel, display: "flex", flexDirection: "column", gap: 12 }}>
                <TituloSecao icone="ti-forms">Dados</TituloSecao>
                {interno && (
                  <div>
                    <label htmlFor="ca-empresa" style={labelBase}>Cliente <span style={{ color: VINHO }}>*</span></label>
                    <select id="ca-empresa" style={inputBase} value={empresaId} onChange={(e) => setEmpresaId(e.target.value)}>
                      <option value="">Escolha o cliente</option>
                      {empresas.map((e) => <option key={e.id} value={e.id}>{e.nomeFantasia || e.nome}</option>)}
                    </select>
                  </div>
                )}
                <div className="ca-campos">
                  {precisa("placa") && (
                    <div>
                      <label htmlFor="ca-placa" style={labelBase}>Placa <span style={{ color: VINHO }}>*</span></label>
                      <input id="ca-placa" style={{ ...inputBase, fontFamily: MONO, textTransform: "uppercase" }} maxLength={8} placeholder="ABC1D23" value={placa} onChange={(e) => setPlaca(e.target.value)} />
                    </div>
                  )}
                  {precisa("placa") && (
                    <div>
                      <label htmlFor="ca-renavam" style={labelBase}>RENAVAM {precisa("placa_renavam") && <span style={{ color: VINHO }}>*</span>}</label>
                      <input id="ca-renavam" style={{ ...inputBase, fontFamily: MONO }} inputMode="numeric" maxLength={11} placeholder="11 dígitos" value={renavam} onChange={(e) => setRenavam(soDigitos(e.target.value))} />
                    </div>
                  )}
                  {precisa("cpf") && (
                    <div>
                      <label htmlFor="ca-cpf" style={labelBase}>CPF do motorista <span style={{ color: VINHO }}>*</span></label>
                      <input id="ca-cpf" style={{ ...inputBase, fontFamily: MONO }} inputMode="numeric" maxLength={14} value={cpf} onChange={(e) => setCpf(e.target.value)} />
                    </div>
                  )}
                  {precisa("doc_antt") && (
                    <div>
                      <label htmlFor="ca-antt" style={labelBase}>CPF, CNPJ ou RNTRC <span style={{ color: VINHO }}>*</span></label>
                      <input id="ca-antt" style={{ ...inputBase, fontFamily: MONO }} inputMode="numeric" maxLength={18} value={docAntt} onChange={(e) => setDocAntt(e.target.value)} />
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="ca-finalidade" style={labelBase}>Para que é a consulta <span style={{ color: VINHO }}>*</span></label>
                  <input id="ca-finalidade" style={inputBase} maxLength={300} placeholder="Ex.: contratação de agregado para viagem" value={finalidade} onChange={(e) => setFinalidade(e.target.value)} />
                </div>
                <label style={{ display: "flex", gap: 9, alignItems: "flex-start", background: TINT.vinho, borderRadius: 10, padding: 12, fontSize: 13, color: "var(--c18)", cursor: "pointer" }}>
                  <input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} style={{ marginTop: 2 }} />
                  <span>
                    Estou ciente de que a Infobridge apenas opera esta consulta e de que os dados foram cedidos pelo motorista, com a autorização prévia dele.
                  </span>
                </label>
                {nomeEmpresa && <span style={{ fontSize: 12, color: "var(--c10)" }}>A consulta conta na franquia de {nomeEmpresa.nomeFantasia || nomeEmpresa.nome}.</span>}
                <button type="submit" style={{ ...botaoPrimario, justifyContent: "center", opacity: enviando ? 0.7 : 1 }} disabled={enviando}>
                  <i className={`ti ${enviando ? "ti-loader-2" : "ti-search"}`} aria-hidden /> {enviando ? "Consultando..." : "Consultar"}
                </button>
              </div>
            </form>
          )}
        </div>

        <Rodape texto="Cada consulta fica registrada com a finalidade, a data e quem pediu." />
      </div>
    </div>
  );
}
