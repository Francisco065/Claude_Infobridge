"use client";

// Importa a planilha de prospecção (.xlsx) direto do computador. A leitura é
// feita aqui no navegador e as empresas vão para a API em lotes de 100.
// A planilha não fica guardada em lugar nenhum além do próprio CRM.
import { useState } from "react";
import { apiPost } from "@/lib/api";
import { lerXlsx } from "@/lib/xlsx";
import { linhasParaImportacao, melhorAba, type LinhaImportacao } from "@/lib/crm";
import { Modal, inputBase, labelBase, botaoPrimario, botaoSecundario, Aviso, SANS, MONO, VINHO } from "./ui";

type Resultado = { criadas: number; atualizadas: number; iguais: number };

export default function ModalImportar({ token, onFechar, onConcluido }: {
  token: string; onFechar: () => void; onConcluido: () => void;
}) {
  const [abas, setAbas] = useState<{ nome: string; linhas: (string | null)[][] }[]>([]);
  const [abaSel, setAbaSel] = useState("");
  const [linhas, setLinhas] = useState<LinhaImportacao[]>([]);
  const [colunas, setColunas] = useState<string[]>([]);
  const [origem, setOrigem] = useState("");
  const [cidade, setCidade] = useState("");
  const [uf, setUf] = useState("");
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [enviadas, setEnviadas] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  function escolherAba(nome: string, todas = abas) {
    setAbaSel(nome);
    const a = todas.find((x) => x.nome === nome);
    const r = a ? linhasParaImportacao(a.linhas) : { linhas: [], colunasReconhecidas: [] };
    setLinhas(r.linhas); setColunas(r.colunasReconhecidas);
  }

  async function lerArquivo(f: File) {
    setErro(""); setResultado(null); setLendo(true);
    try {
      if (!/\.xlsx$/i.test(f.name)) throw new Error("Use uma planilha .xlsx (Excel ou Google Planilhas → Baixar → .xlsx).");
      const p = await lerXlsx(await f.arrayBuffer());
      setAbas(p.abas);
      const melhor = melhorAba(p.abas);
      if (!melhor) throw new Error("Não achei uma aba com a coluna \"Empresa\" no cabeçalho.");
      escolherAba(melhor.nome, p.abas);
      const base = f.name.replace(/\.xlsx$/i, "").replace(/[-_]+/g, " ").trim();
      setOrigem(`${base.charAt(0).toUpperCase()}${base.slice(1)}`.slice(0, 120));
      if (/uberl[aâ]ndia/i.test(f.name)) { setCidade("Uberlândia"); setUf("MG"); }
    } catch (e) { setErro((e as Error).message); setAbas([]); setLinhas([]); }
    finally { setLendo(false); }
  }

  async function importar() {
    setErro(""); setEnviando(true); setEnviadas(0);
    const tot: Resultado = { criadas: 0, atualizadas: 0, iguais: 0 };
    try {
      for (let i = 0; i < linhas.length; i += 100) {
        const r = await apiPost<Resultado>("/crm/importar", token, {
          origem: origem.trim() || "Planilha importada", cidade: cidade.trim() || null, uf: uf.trim() || null,
          linhas: linhas.slice(i, i + 100),
        });
        tot.criadas += r.criadas; tot.atualizadas += r.atualizadas; tot.iguais += r.iguais;
        setEnviadas(Math.min(i + 100, linhas.length));
      }
      setResultado(tot);
      onConcluido();
    } catch (e) {
      setErro(`Parou no meio: ${(e as Error).message}. O que já entrou fica salvo; importar de novo não duplica.`);
    } finally { setEnviando(false); }
  }

  const porPrioridade = ["A", "B", "C", "D"].map((p) => ({ p, n: linhas.filter((l) => l.prioridade === p).length }));
  const comInsignia = linhas.filter((l) => l.relacaoInsignia).length;

  return (
    <Modal titulo="Importar planilha de prospecção" icone="ti-file-spreadsheet" largura={640} onFechar={enviando ? () => {} : onFechar}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, fontFamily: SANS }}>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {resultado ? (
          <>
            <Aviso tipo="ok">
              Pronto: {resultado.criadas} empresas novas, {resultado.atualizadas} completadas com dados que faltavam e {resultado.iguais} já estavam iguais.
            </Aviso>
            <p style={{ fontSize: 13, color: "var(--c24)", margin: 0 }}>Etapa, notas e histórico de quem já estava no CRM não mudaram.</p>
            <div><button onClick={onFechar} style={botaoPrimario}>Fechar</button></div>
          </>
        ) : (
          <>
            <div>
              <label style={labelBase} htmlFor="imp-arq">Planilha (.xlsx)</label>
              <input id="imp-arq" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) lerArquivo(f); }} style={{ ...inputBase, padding: 8 }} />
              <span style={{ fontSize: 12, color: "var(--c10)", display: "block", marginTop: 5 }}>
                Colunas reconhecidas: Empresa, Prioridade, CNPJ, Telefone(s), WhatsApp, E-mail, Segmento, Alertas, Mensagem WhatsApp e as demais da lista fria.
              </span>
            </div>
            {lendo && <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Lendo a planilha…</p>}
            {abas.length > 0 && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={labelBase} htmlFor="imp-aba">Aba</label>
                    <select id="imp-aba" value={abaSel} onChange={(e) => escolherAba(e.target.value)} style={inputBase}>
                      {abas.map((a) => <option key={a.nome} value={a.nome}>{a.nome} ({Math.max(a.linhas.length - 1, 0)} linhas)</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={labelBase} htmlFor="imp-origem">Origem (aparece na ficha)</label>
                    <input id="imp-origem" value={origem} onChange={(e) => setOrigem(e.target.value)} maxLength={120} style={inputBase} />
                  </div>
                  <div>
                    <label style={labelBase} htmlFor="imp-cidade">Cidade</label>
                    <input id="imp-cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} style={inputBase} />
                  </div>
                  <div>
                    <label style={labelBase} htmlFor="imp-uf">UF</label>
                    <input id="imp-uf" value={uf} onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))} style={inputBase} />
                  </div>
                </div>
                <div style={{ border: "1px solid var(--c57)", borderRadius: 12, padding: 14, fontSize: 13, color: "var(--c18)", display: "flex", flexDirection: "column", gap: 6 }}>
                  <div><b style={{ fontFamily: MONO, color: VINHO }}>{linhas.length}</b> empresas na aba · {colunas.length} colunas reconhecidas</div>
                  <div>{porPrioridade.map((x) => `${x.p}: ${x.n}`).join(" · ")}</div>
                  {comInsignia > 0 && <div style={{ color: "var(--c61)" }}>{comInsignia} marcadas como clientes da Insígnia (ficam com o aviso na ficha).</div>}
                  <div style={{ color: "var(--c10)" }}>Quem já está no CRM (mesmo CNPJ, ou mesmo nome e endereço) não duplica: só ganha o que estava vazio.</div>
                </div>
                {enviando && (
                  <div aria-live="polite">
                    <div style={{ height: 8, background: "var(--c21)", borderRadius: 99, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${linhas.length ? (enviadas / linhas.length) * 100 : 0}%`, background: VINHO, transition: "width .3s" }} />
                    </div>
                    <span style={{ fontSize: 12, color: "var(--c10)" }}>{enviadas} de {linhas.length}</span>
                  </div>
                )}
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={importar} disabled={enviando || linhas.length === 0} style={{ ...botaoPrimario, opacity: enviando || linhas.length === 0 ? 0.6 : 1 }}>
                    <i className="ti ti-upload" aria-hidden style={{ fontSize: 15 }} />{enviando ? "Importando…" : `Importar ${linhas.length} empresas`}
                  </button>
                  <button onClick={onFechar} disabled={enviando} style={botaoSecundario}>Cancelar</button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
