"use client";

// Avisos em tempo real da caixa de mensagens (SSE pela API). Usa fetch com o
// token no cabeçalho (o EventSource do navegador não manda cabeçalho) e
// reconecta sozinho com espera crescente se a conexão cair.
import { useEffect, useRef, useState } from "react";

export type EventoCaixa = {
  tipo: "mensagem" | "status" | "lidas" | "conversa" | "historico";
  canal?: "whatsapp" | "instagram";
  telefone?: string;
};

export function useEventosCaixa(token: string | null, aoEvento: (e: EventoCaixa) => void) {
  const [aoVivo, setAoVivo] = useState(false);
  const cb = useRef(aoEvento);
  useEffect(() => { cb.current = aoEvento; }, [aoEvento]);

  useEffect(() => {
    if (!token) return;
    let parado = false;
    let espera = 2000;
    let controle: AbortController | null = null;
    let relogio: ReturnType<typeof setTimeout> | null = null;

    const conectar = async () => {
      controle = new AbortController();
      try {
        const res = await fetch("/api/backend/crm/whatsapp/eventos", {
          headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
          signal: controle.signal, cache: "no-store",
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const leitor = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let resto = "";
        for (;;) {
          const { value, done } = await leitor.read();
          if (done) break;
          resto += value;
          let fim: number;
          while ((fim = resto.indexOf("\n\n")) >= 0) {
            const bloco = resto.slice(0, fim); resto = resto.slice(fim + 2);
            let tipo = "message"; const dados: string[] = [];
            for (const linha of bloco.split("\n")) {
              if (linha.startsWith("event:")) tipo = linha.slice(6).trim();
              else if (linha.startsWith("data:")) dados.push(linha.slice(5).trim());
            }
            if (tipo === "pronto" || tipo === "ping") { setAoVivo(true); espera = 2000; continue; }
            if (tipo === "caixa" && dados.length) {
              try { cb.current(JSON.parse(dados.join("\n")) as EventoCaixa); } catch { /* aviso inválido */ }
            }
          }
        }
      } catch { /* cai e reconecta */ }
      setAoVivo(false);
      if (parado) return;
      relogio = setTimeout(conectar, espera);
      espera = Math.min(espera * 2, 30000);
    };
    conectar();
    return () => { parado = true; controle?.abort(); if (relogio) clearTimeout(relogio); setAoVivo(false); };
  }, [token]);

  return aoVivo;
}
