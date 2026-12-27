"use client";

import { useState } from "react";
import { apiPost } from "@/lib/api";
import { ETAPAS, type ContaCompleta, type EtapaCrm } from "@/lib/crm";
import { Modal, inputBase, labelBase, botaoPrimario, botaoSecundario, Aviso, SANS } from "./ui";

export default function ModalNovaConta({ token, nomeUsuario, onFechar, onCriada }: {
  token: string; nomeUsuario: string; onFechar: () => void; onCriada: (c: ContaCompleta) => void;
}) {
  const [f, setF] = useState({
    nome: "", cnpj: "", segmento: "", telefones: "", whatsapp: "", email: "", cidade: "Uberlândia", uf: "MG",
    prioridade: "B", etapa: "lista_fria" as EtapaCrm, frotaEstimada: "", responsavel: nomeUsuario, notas: "",
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  async function salvar() {
    if (!f.nome.trim()) { setErro("Informe o nome da empresa."); return; }
    setSalvando(true); setErro("");
    try {
      const c = await apiPost<ContaCompleta>("/crm/contas", token, {
        ...f, frotaEstimada: f.frotaEstimada ? Number(f.frotaEstimada) : null, origem: "Cadastro manual",
      });
      onCriada(c);
    } catch (e) { setErro((e as Error).message); }
    finally { setSalvando(false); }
  }

  const campo = (k: keyof typeof f, rotulo: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label style={labelBase} htmlFor={`nc-${k}`}>{rotulo}</label>
      <input id={`nc-${k}`} value={f[k]} onChange={(e) => set(k, e.target.value)} style={inputBase} {...props} />
    </div>
  );

  return (
    <Modal titulo="Nova empresa no CRM" icone="ti-building-plus" largura={640} onFechar={onFechar}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, fontFamily: SANS }}>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          {campo("nome", "Empresa *", { autoFocus: true })}
          {campo("cnpj", "CNPJ", { inputMode: "numeric" })}
          {campo("segmento", "Segmento / tipo de carga")}
          {campo("telefones", "Telefone(s)")}
          {campo("whatsapp", "WhatsApp comercial")}
          {campo("email", "E-mail")}
          {campo("cidade", "Cidade")}
          {campo("uf", "UF", { maxLength: 2 })}
          {campo("frotaEstimada", "Frota estimada (veículos)", { inputMode: "numeric" })}
          {campo("responsavel", "Responsável")}
          <div>
            <label style={labelBase} htmlFor="nc-prio">Prioridade</label>
            <select id="nc-prio" value={f.prioridade} onChange={(e) => set("prioridade", e.target.value)} style={inputBase}>
              {["A", "B", "C", "D"].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label style={labelBase} htmlFor="nc-etapa">Etapa</label>
            <select id="nc-etapa" value={f.etapa} onChange={(e) => set("etapa", e.target.value)} style={inputBase}>
              {ETAPAS.map((e) => <option key={e.v} value={e.v}>{e.label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label style={labelBase} htmlFor="nc-notas">Anotações</label>
          <textarea id="nc-notas" value={f.notas} onChange={(e) => set("notas", e.target.value)} rows={3} style={{ ...inputBase, resize: "vertical" }} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={salvar} disabled={salvando} style={botaoPrimario}><i className="ti ti-check" aria-hidden style={{ fontSize: 15 }} />{salvando ? "Salvando…" : "Cadastrar"}</button>
          <button onClick={onFechar} style={botaoSecundario}>Cancelar</button>
        </div>
      </div>
    </Modal>
  );
}
