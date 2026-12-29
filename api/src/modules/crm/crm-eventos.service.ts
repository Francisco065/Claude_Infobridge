import { Injectable, MessageEvent } from '@nestjs/common';
import { Observable, Subject, interval, merge, of } from 'rxjs';
import { filter, map } from 'rxjs/operators';

/** O que mudou na caixa de mensagens (só o necessário para a tela buscar de novo). */
export interface EventoCaixa {
  tipo: 'mensagem' | 'status' | 'lidas' | 'conversa' | 'historico';
  canal?: 'whatsapp' | 'instagram';
  telefone?: string;
}

/**
 * Avisos em tempo real da caixa de mensagens do CRM (SSE). Cada aviso diz só
 * que algo mudou numa conversa; a tela busca o conteúdo pela API de sempre, que
 * já confere o login e o tenant. Vive na memória do processo da API.
 */
@Injectable()
export class CrmEventosService {
  private readonly fila = new Subject<{ tenantId: string; evento: EventoCaixa }>();

  emitir(tenantId: string, evento: EventoCaixa) {
    this.fila.next({ tenantId, evento });
  }

  fluxo(tenantId: string): Observable<MessageEvent> {
    return merge(
      of({ type: 'pronto', data: { ok: true } } as MessageEvent),
      this.fila.pipe(filter((x) => x.tenantId === tenantId), map((x) => ({ type: 'caixa', data: x.evento }) as MessageEvent)),
      // Mantém a conexão viva nos proxies (Railway e Next) e deixa a tela saber que está ao vivo.
      interval(20000).pipe(map(() => ({ type: 'ping', data: { t: Date.now() } }) as MessageEvent)),
    );
  }
}
