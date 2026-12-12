import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHmac } from 'crypto';

/**
 * Token do app do motorista.
 *
 * É assinado com um segredo PRÓPRIO (MOTORISTA_JWT_SECRET, ou um derivado
 * do JWT_SECRET). Assim o token do motorista nunca é aceito pelas rotas do
 * gestor (o JwtStrategy e o TenantMiddleware usam o segredo principal), e o
 * token do gestor nunca é aceito pelas rotas do motorista.
 */
export type PayloadMotorista = {
  sub: string;          // motorista_id
  tenantId: string;
  empresaId: string | null;
  perfil: 'motorista';
  typ: 'app-motorista';
  v: number;            // versao_token em acesso_motorista
};

@Injectable()
export class MotoristaTokenService {
  private readonly segredo: string;
  private readonly validade: string;

  constructor(private readonly jwt: JwtService, config: ConfigService) {
    const proprio = config.get<string>('MOTORISTA_JWT_SECRET');
    const base = config.getOrThrow<string>('JWT_SECRET');
    this.segredo = proprio || createHmac('sha256', base).update('infobridge:app-motorista').digest('hex');
    this.validade = config.get<string>('MOTORISTA_JWT_EXPIRATION', '30d');
  }

  assinar(p: Omit<PayloadMotorista, 'perfil' | 'typ'>): string {
    const payload: PayloadMotorista = { ...p, perfil: 'motorista', typ: 'app-motorista' };
    return this.jwt.sign(payload, { secret: this.segredo, expiresIn: this.validade as any });
  }

  async verificar(token: string): Promise<PayloadMotorista | null> {
    try {
      const p = await this.jwt.verifyAsync<PayloadMotorista>(token, { secret: this.segredo });
      return p?.perfil === 'motorista' && p?.typ === 'app-motorista' ? p : null;
    } catch {
      return null;
    }
  }
}
