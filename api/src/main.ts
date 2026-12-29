import { NestFactory }         from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe }      from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet                  from 'helmet';
import * as compression        from 'compression';
import { AppModule }           from './app.module';
import { DataSource }          from 'typeorm';
import * as bcrypt             from 'bcrypt';

async function seed(app: any) {
  const email    = process.env.SEED_ADMIN_EMAIL;
  const senha    = process.env.SEED_ADMIN_SENHA;
  const nomeTenant = process.env.SEED_TENANT_NOME ?? 'Infobridge Demo';
  const nomeAdmin  = process.env.SEED_ADMIN_NOME  ?? 'Administrador';

  if (!email || !senha) return;

  const db = app.get(DataSource);

  const jaExiste = await db.query(
    `SELECT id FROM usuarios WHERE email = $1 LIMIT 1`, [email]
  );
  if (jaExiste.length > 0) return;

  await db.transaction(async (manager: any) => {
    const [tenant] = await manager.query(
      `INSERT INTO tenants (nome, plano, ativo) VALUES ($1, 'starter', true) RETURNING id`,
      [nomeTenant]
    );
    const senhaHash = await bcrypt.hash(senha, 12);
    await manager.query(
      `INSERT INTO usuarios (tenant_id, nome, email, senha_hash, perfil, ativo)
       VALUES ($1, $2, $3, $4, 'admin', true)`,
      [tenant.id, nomeAdmin, email.toLowerCase(), senhaHash]
    );
    console.log(`✅ Admin criado: ${email} [tenant: ${nomeTenant}]`);
  });
}


/**
 * Cria objetos de banco que o TypeORM (synchronize) não gera:
 * funções SQL usadas pelo worker de ingestão.
 */
async function aplicarFuncoesSql(app: any) {
  const db = app.get(DataSource);
  await db.query(`
    CREATE OR REPLACE FUNCTION fn_motorista_em(
      p_tenant_id  UUID,
      p_veiculo_id UUID,
      p_ts         TIMESTAMPTZ
    )
    RETURNS UUID LANGUAGE sql STABLE AS $func$
      SELECT motorista_id
      FROM   vinculo_motorista_veiculo
      WHERE  tenant_id  = p_tenant_id
        AND  veiculo_id = p_veiculo_id
        AND  inicio    <= p_ts
        AND  (fim IS NULL OR fim > p_ts)
      ORDER BY inicio DESC
      LIMIT 1;
    $func$;
  `);
  console.log('✅ Função fn_motorista_em aplicada');
}


async function bootstrap() {
  // rawBody: o webhook do WhatsApp confere a assinatura da Meta sobre o corpo original.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  // Lotes da importação do CRM passam de 100 KB (padrão do Express).
  app.useBodyParser('json', { limit: '2mb' });

  // ── Segurança ─────────────────────────────────────────────
  app.use(helmet());
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',') ?? '*',
    credentials: true,
  });
  // Avisos em tempo real (SSE) não podem ser comprimidos: a compressão segura os dados até fechar.
  app.use(compression({
    filter: (req: any, res: any) => (String(req.headers?.accept ?? '').includes('text/event-stream') || String(req.url ?? '').includes('/whatsapp/eventos'))
      ? false : compression.filter(req, res),
  }));

  // ── Validação global de DTOs ──────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist:        true,   // remove campos não declarados no DTO
      forbidNonWhitelisted: true,
      transform:        true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Prefixo global da API ─────────────────────────────────
  app.setGlobalPrefix('api/v1');

  // ── Swagger (protegido por chave de API) ─────────────────
  const docsKey = process.env.DOCS_API_KEY;
  if (docsKey) {
    const { Request, Response, NextFunction } = await import('express') as any;
    app.use('/docs', (req: any, res: any, next: any) => {
      if (req.query.key === docsKey || req.headers['x-docs-key'] === docsKey) return next();
      res.status(401).json({ message: 'Chave inválida — use ?key=SUA_CHAVE ou header x-docs-key' });
    });
  }

  // Sem DOCS_API_KEY a documentação não é publicada (antes ficava aberta a
  // qualquer pessoa, com o mapa de todas as rotas da API).
  if (docsKey) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Infobridge API')
      .setDescription('API de telemetria e gamificação de condutores')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);
  }

  await aplicarFuncoesSql(app);
  await seed(app);

  const port = process.env.API_PORT ?? 3000;
  await app.listen(port);
  console.log(`🚀 Infobridge API rodando na porta ${port}`);
}

bootstrap();
