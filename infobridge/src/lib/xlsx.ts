// Leitor mínimo de planilhas .xlsx, sem biblioteca: abre o zip com a
// descompressão nativa do navegador (DecompressionStream "deflate-raw") e lê
// o XML das abas. Serve para importar a lista de prospecção no CRM.
// Só lê valores (texto e números); fórmulas chegam com o último valor salvo.

type EntradaZip = { nome: string; metodo: number; inicio: number; tamanho: number };

function lerEntradas(buf: Uint8Array): EntradaZip[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Fim do diretório central: assinatura 0x06054b50, procurada de trás para frente.
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error("O arquivo não parece ser uma planilha .xlsx.");
  const total = dv.getUint16(fim + 10, true);
  let p = dv.getUint32(fim + 16, true);
  const dec = new TextDecoder();
  const entradas: EntradaZip[] = [];
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(p + 10, true);
    const tamanho = dv.getUint32(p + 20, true);
    const lenNome = dv.getUint16(p + 28, true);
    const lenExtra = dv.getUint16(p + 30, true);
    const lenComent = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nome = dec.decode(buf.subarray(p + 46, p + 46 + lenNome));
    // Cabeçalho local: o início dos dados depende dos tamanhos dele.
    const lNome = dv.getUint16(local + 26, true);
    const lExtra = dv.getUint16(local + 28, true);
    entradas.push({ nome, metodo, inicio: local + 30 + lNome + lExtra, tamanho });
    p += 46 + lenNome + lenExtra + lenComent;
  }
  return entradas;
}

async function descompactar(buf: Uint8Array, e: EntradaZip): Promise<string> {
  const dados = buf.subarray(e.inicio, e.inicio + e.tamanho);
  if (e.metodo === 0) return new TextDecoder().decode(dados);
  if (e.metodo !== 8) throw new Error("Compressão da planilha não suportada.");
  const ds = new DecompressionStream("deflate-raw");
  const fluxo = new Blob([dados as BlobPart]).stream().pipeThrough(ds);
  return new Response(fluxo).text();
}

const ENT: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&apos;": "'" };
function desescapar(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(lt|gt|amp|quot|apos);/g, (m) => ENT[m]);
}

/** Texto de um <si> ou <is>: junta todos os <t> (inclui texto com formatação). */
function textoRico(xml: string): string {
  let s = "";
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) s += m[1];
  return desescapar(s);
}

function colunaParaIndice(ref: string): number {
  const letras = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letras) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export type Planilha = { abas: { nome: string; linhas: (string | null)[][] }[] };

/** Lê todas as abas de um .xlsx em linhas de texto. */
export async function lerXlsx(arquivo: ArrayBuffer): Promise<Planilha> {
  const buf = new Uint8Array(arquivo);
  const entradas = lerEntradas(buf);
  const achar = (nome: string) => entradas.find((e) => e.nome === nome);
  const ler = async (nome: string) => { const e = achar(nome); return e ? descompactar(buf, e) : ""; };

  const compartilhadas: string[] = [];
  const sst = await ler("xl/sharedStrings.xml");
  for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) compartilhadas.push(textoRico(m[1]));

  // Nomes das abas e o arquivo de cada uma.
  const wb = await ler("xl/workbook.xml");
  const rels = await ler("xl/_rels/workbook.xml.rels");
  const alvo = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = m[0].match(/\bId="([^"]+)"/)?.[1];
    const t = m[0].match(/\bTarget="([^"]+)"/)?.[1];
    if (id && t) alvo.set(id, t.replace(/^\/?(xl\/)?/, "xl/"));
  }
  const abas: Planilha["abas"] = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const nome = desescapar(m[0].match(/\bname="([^"]+)"/)?.[1] ?? "");
    const rid = m[0].match(/\br:id="([^"]+)"/)?.[1] ?? "";
    const arq = alvo.get(rid);
    if (!arq) continue;
    const xml = await ler(arq);
    const linhas: (string | null)[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const linha: (string | null)[] = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1];
        const tipo = attrs.match(/\bt="([^"]+)"/)?.[1];
        const corpo = c[2] ?? "";
        let valor: string | null = null;
        if (tipo === "inlineStr") valor = textoRico(corpo);
        else {
          const v = corpo.match(/<v>([\s\S]*?)<\/v>/)?.[1];
          if (v != null) valor = tipo === "s" ? (compartilhadas[Number(v)] ?? "") : desescapar(v);
        }
        const idx = ref ? colunaParaIndice(ref) : linha.length;
        while (linha.length < idx) linha.push(null);
        linha[idx] = valor === "" ? null : valor;
      }
      linhas.push(linha);
    }
    abas.push({ nome, linhas });
  }
  return { abas };
}
