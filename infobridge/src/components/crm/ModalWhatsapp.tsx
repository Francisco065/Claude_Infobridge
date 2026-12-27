"use client";

// Abre o WhatsApp do Francisco com a mensagem pronta (link wa.me), uma empresa
// por vez. Nada é enviado daqui: depois de mandar, ele marca "Já mandei" e o
// CRM registra na linha do tempo (e tira a empresa da lista fria).
import { useEffect, useState } from "react";
import { apiFetch, apiPost } from "@/lib/api";
import { type ContaCompleta, numerosParaWhatsapp, linkWaMe, fmtTelefone } from "@/lib/crm";
import { Modal, inputBase, labelBase, botaoSecundario, botaoWhats, Aviso, SelosAlerta, SANS } from "./ui";

const MODELO_PADRAO = (nome: string) =>
  `Olá, tudo bem? Sou o Francisco, da Infobridge, aqui de Uberlândia. A gente mostra o custo de cada caminhão e a condução de cada motorista num painel só, com um piloto de 3 caminhões por 30 dias sem custo. Faz sentido conversar uns 15 minutos sobre a frota da ${nome}?`;

export default function ModalWhatsapp({ contaId, token, onFechar, onRegistrado }: {
  contaId: string; token: string; onFechar: () => void; onRegistrado?: (c: ContaCompleta) => void;
}) {
  const [conta, setConta] = useState<ContaCompleta | null>(null);
  const [erro, setErro] = useState("");
  const [numero, setNumero] = useState("");
  const [outro, setOutro] = useState("");
  const [texto, setTexto] = useState("");
  const [abriu, setAbriu] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    apiFetch<ContaCompleta>(`/crm/contas/${contaId}`, token)
      .then((c) => {
        setConta(c);
        const nums = numerosParaWhatsapp(c, c.contatos);
        setNumero(nums[0]?.numero ?? "");
        setTexto(c.mensagemWhatsapp || MODELO_PADRAO(c.nome));
      })
      .catch((e) => setErro((e as Error).message));
  }, [contaId, token]);

  const numeros = conta ? numerosParaWhatsapp(conta, conta.contatos) : [];
  const alvo = numero === "outro" ? outro.replace(/\D/g, "") : numero;
  const alvoWa = alvo && !alvo.startsWith("55") && (alvo.length === 10 || alvo.length === 11) ? `55${alvo}` : alvo;
  const escolhido = numeros.find((n) => n.numero === numero);

  async function registrar() {
    if (!conta) return;
    setSalvando(true); setErro("");
    try {
      const c = await apiPost<ContaCompleta>(`/crm/contas/${conta.id}/whatsapp-manual`, token, { texto, numero: alvoWa ? fmtTelefone(alvoWa) : null });
      onRegistrado?.(c);
      onFechar();
    } catch (e) { setErro((e as Error).message); }
    finally { setSalvando(false); }
  }

  return (
    <Modal titulo={conta ? `WhatsApp para ${conta.nome}` : "WhatsApp"} icone="ti-brand-whatsapp" largura={600} onFechar={onFechar}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, fontFamily: SANS }}>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {!conta && !erro && <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Carregando…</p>}
        {conta && (
          <>
            {(conta.relacaoInsignia || conta.naoAbordar) && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><SelosAlerta insignia={conta.relacaoInsignia} naoAbordar={conta.naoAbordar} /></div>
            )}
            {conta.naoAbordar ? (
              <Aviso tipo="erro">Esta empresa está marcada como &quot;Não abordar&quot;{conta.naoAbordarMotivo ? `: ${conta.naoAbordarMotivo}` : "."} Tire a marca na ficha se quiser falar com ela de novo.</Aviso>
            ) : (
              <>
                {conta.relacaoInsignia && <Aviso tipo="info">Esta empresa é cliente da Insígnia. A decisão de abordar pela Infobridge é sua.</Aviso>}
                <div>
                  <label style={labelBase} htmlFor="wa-numero">Número</label>
                  <select id="wa-numero" value={numero} onChange={(e) => setNumero(e.target.value)} style={inputBase}>
                    {numeros.map((n) => (
                      <option key={n.numero} value={n.numero}>{fmtTelefone(n.numero)} · {n.origem}{n.celular ? "" : " · fixo"}</option>
                    ))}
                    <option value="outro">Outro número…</option>
                  </select>
                  {numero === "outro" && (
                    <input value={outro} onChange={(e) => setOutro(e.target.value)} placeholder="(34) 99999-9999" style={{ ...inputBase, marginTop: 8 }} />
                  )}
                  {escolhido && !escolhido.celular && (
                    <span style={{ fontSize: 12, color: "var(--c61)", display: "block", marginTop: 5 }}>
                      Número fixo: só funciona se a empresa tiver WhatsApp nele. Se não abrir, vale ligar e pedir o celular de quem cuida da frota.
                    </span>
                  )}
                  {numeros.length === 0 && numero !== "outro" && (
                    <span style={{ fontSize: 12, color: "var(--c10)", display: "block", marginTop: 5 }}>Nenhum número no cadastro. Escolha &quot;Outro número&quot;.</span>
                  )}
                </div>
                <div>
                  <label style={labelBase} htmlFor="wa-texto">Mensagem (dá para editar)</label>
                  <textarea id="wa-texto" value={texto} onChange={(e) => setTexto(e.target.value)} rows={7} style={{ ...inputBase, resize: "vertical", lineHeight: 1.5 }} />
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <a
                    href={alvoWa ? linkWaMe(alvoWa, texto) : undefined}
                    target="_blank" rel="noopener noreferrer"
                    onClick={(e) => { if (!alvoWa) { e.preventDefault(); return; } setAbriu(true); }}
                    style={{ ...botaoWhats, opacity: alvoWa ? 1 : 0.5 }}
                  >
                    <i className="ti ti-brand-whatsapp" aria-hidden style={{ fontSize: 16 }} />Abrir no meu WhatsApp
                  </a>
                  <button onClick={registrar} disabled={salvando} style={{ ...botaoSecundario, borderColor: abriu ? "var(--c3)" : undefined, color: abriu ? "var(--c3)" : undefined }}>
                    <i className="ti ti-check" aria-hidden style={{ fontSize: 15 }} />{salvando ? "Registrando…" : "Já mandei: registrar"}
                  </button>
                </div>
                <p style={{ fontSize: 12, color: "var(--c10)", margin: 0, lineHeight: 1.5 }}>
                  O WhatsApp abre com o texto pronto e você aperta enviar lá. Ao registrar, a empresa sai da lista fria para &quot;Primeiro contato&quot; e o CRM agenda a cobrança de retorno para daqui a 3 dias úteis.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
