#!/usr/bin/env python3
"""
gerar_demo.py — conta de demonstração do Infobridge com dados FICTÍCIOS.

Cria (uma vez) uma empresa de demonstração isolada dos clientes reais, com
frota, motoristas, vínculos e um login comercial, e gera telemetria fictícia
plausível de caminhões brasileiros. As posições passam pelo MESMO
processar_posicao() da ingestão real, então faixas de RPM, acelerador, embalo
e motor ocioso saem classificadas igual às dos clientes. O recálculo horário
do worker transforma essa telemetria em indicadores, notas, ranking e carbono.

Modos:
  --simular            Não toca em banco. Gera N dias em memória e mostra um
                       resumo por veículo/motorista (km, km/L, % faixa verde…).
  --auto               Para o cron do Railway. Cria a conta se não existir,
                       completa a telemetria até AGORA e apaga o que passou
                       da retenção. Idempotente: pode rodar a cada 15 min.

Variáveis de ambiente (modo --auto):
  DATABASE_URL         banco do Infobridge (referência ${{Postgres.DATABASE_URL}})
  DEMO_EMAIL           login comercial (ex.: demo@infobridge.com.br)
  DEMO_SENHA           senha desse login (nunca vai pro repositório)
  DEMO_NOME            nome da empresa demo (padrão abaixo)
  DEMO_RETENCAO_DIAS   dias de histórico mantidos (padrão 35)
  DEMO_INTERVALO_S     intervalo entre posições em movimento (padrão 60)

Travas de segurança:
  • Toda escrita é filtrada pelo tenant_id da empresa demo.
  • A empresa demo é achada pelo nome exato E precisa estar marcada com o
    plano 'starter', não ter credencial Multiportal e ter só veículos com
    id_multiportal na faixa fictícia (>= 990000000). Se qualquer trava falhar,
    o script para sem gravar nada.

Rodar a partir da pasta worker/ do repositório (usa config e ingestão de lá):
  cd worker && python scripts/gerar_demo.py --simular --dias 7
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import math
import os
import random
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

# Permite rodar de worker/ ou de worker/scripts/
_AQUI = os.path.dirname(os.path.abspath(__file__))
for _p in (os.path.dirname(_AQUI), os.getcwd()):
    if os.path.exists(os.path.join(_p, 'ingestao', 'worker_dados_novos.py')) and _p not in sys.path:
        sys.path.insert(0, _p)

from ingestao.worker_dados_novos import processar_posicao  # noqa: E402

TZ = ZoneInfo('America/Sao_Paulo')
DEMO_NOME_PADRAO = 'Transportadora Horizonte (demonstração)'
ID_MP_BASE = 990_000_000          # faixa de id_multiportal reservada à demo
SEMENTE = 'infobridge-demo-v1'

# ── Rotas (cidades ao longo das rodovias; a posição é interpolada) ────────────
ROTAS: dict[str, list[tuple[str, float, float]]] = {
    'SP-Curitiba (BR-116)': [
        ('São Paulo', -23.5505, -46.6333), ('Taboão da Serra', -23.6019, -46.7526),
        ('Embu das Artes', -23.6437, -46.8521), ('Juquitiba', -23.9317, -47.0717),
        ('Miracatu', -24.2814, -47.4597), ('Registro', -24.4875, -47.8436),
        ('Cajati', -24.7322, -48.1225), ('Barra do Turvo', -24.7567, -48.5047),
        ('Campina Grande do Sul', -25.3044, -49.0553), ('Curitiba', -25.4284, -49.2733),
    ],
    'SP-Rio (Dutra)': [
        ('Guarulhos', -23.4538, -46.5333), ('Arujá', -23.3965, -46.3200),
        ('Jacareí', -23.3053, -45.9658), ('São José dos Campos', -23.1896, -45.8841),
        ('Taubaté', -23.0264, -45.5553), ('Guaratinguetá', -22.8164, -45.1928),
        ('Lorena', -22.7311, -45.1247), ('Resende', -22.4689, -44.4467),
        ('Volta Redonda', -22.5231, -44.1042), ('Piraí', -22.6289, -43.8981),
        ('Seropédica', -22.7442, -43.7078), ('Rio de Janeiro', -22.8650, -43.3200),
    ],
    'SP-Belo Horizonte (Fernão Dias)': [
        ('São Paulo', -23.4700, -46.5800), ('Mairiporã', -23.3189, -46.5869),
        ('Atibaia', -23.1171, -46.5563), ('Bragança Paulista', -22.9527, -46.5419),
        ('Extrema', -22.8547, -46.3178), ('Cambuí', -22.6119, -46.0572),
        ('Pouso Alegre', -22.2266, -45.9389), ('Três Corações', -21.6956, -45.2531),
        ('Lavras', -21.2453, -44.9997), ('Oliveira', -20.6961, -44.8272),
        ('Betim', -19.9678, -44.1983), ('Belo Horizonte', -19.9167, -43.9345),
    ],
    'Campinas-Uberaba (Anhanguera)': [
        ('Campinas', -22.9056, -47.0608), ('Limeira', -22.5647, -47.4017),
        ('Leme', -22.1856, -47.3903), ('Pirassununga', -21.9961, -47.4258),
        ('Porto Ferreira', -21.8536, -47.4792), ('Ribeirão Preto', -21.1775, -47.8103),
        ('Orlândia', -20.7203, -47.8867), ('Igarapava', -20.0383, -47.7469),
        ('Uberaba', -19.7472, -47.9381),
    ],
    'Curitiba-Florianópolis (BR-376/101)': [
        ('Curitiba', -25.4700, -49.2100), ('São José dos Pinhais', -25.5347, -49.2064),
        ('Tijucas do Sul', -25.9311, -49.1953), ('Garuva', -26.0269, -48.8547),
        ('Joinville', -26.3045, -48.8487), ('Araquari', -26.3703, -48.7206),
        ('Itajaí', -26.9078, -48.6619), ('Balneário Camboriú', -26.9906, -48.6347),
        ('Tijucas', -27.2414, -48.6336), ('São José', -27.5950, -48.6100),
    ],
    'SP-Bauru (Castello Branco)': [
        ('Osasco', -23.5329, -46.7917), ('Barueri', -23.5057, -46.8790),
        ('Sorocaba', -23.4700, -47.4500), ('Boituva', -23.2833, -47.6722),
        ('Conchas', -23.0153, -48.0108), ('Botucatu', -22.8858, -48.4450),
        ('Lençóis Paulista', -22.5986, -48.8003), ('Bauru', -22.3147, -49.0606),
    ],
    'Goiânia-Uberlândia (BR-153)': [
        ('Goiânia', -16.6869, -49.2648), ('Hidrolândia', -16.9625, -49.2283),
        ('Morrinhos', -17.7311, -49.1006), ('Itumbiara', -18.4192, -49.2153),
        ('Tupaciguara', -18.5922, -48.7050), ('Uberlândia', -18.9186, -48.2772),
    ],
}

# ── Perfis de condução (controlam o que o motor vai medir) ────────────────────
@dataclass(frozen=True)
class Perfil:
    nome: str
    vel_cruzeiro: float     # km/h médio na rodovia
    fator_kml: float        # multiplica o consumo de referência do veículo
    p_verde_final: float    # chance de um ponto ficar 1900–2099 rpm
    p_acelerando_alto: float  # chance de 2100–2700 rpm com pé no acelerador
    p_acima: float          # chance de > 2800 rpm
    p_acel_critico: float   # chance de acelerador >= 71%
    freadas_100km: float    # freadas muito bruscas a cada 100 km
    ocioso_min: tuple[int, int]  # minutos de motor ligado parado por parada
    usa_piloto: float       # chance de piloto automático na rodovia


PERFIS = {
    'exemplar': Perfil('exemplar', 78, 1.08, 0.03, 0.005, 0.000, 0.01, 0.05, (1, 4), 0.75),
    'bom':      Perfil('bom',      80, 1.03, 0.06, 0.03,  0.001, 0.03, 0.15, (3, 8), 0.55),
    'medio':    Perfil('medio',    83, 0.97, 0.10, 0.08,  0.004, 0.07, 0.40, (8, 18), 0.30),
    'atencao':  Perfil('atencao',  87, 0.91, 0.15, 0.16,  0.010, 0.13, 0.80, (14, 30), 0.15),
    'critico':  Perfil('critico',  89, 0.85, 0.20, 0.26,  0.020, 0.20, 1.50, (22, 45), 0.05),
}

# ── Frota e motoristas (todos fictícios) ──────────────────────────────────────
# placa, marca, modelo, ano, km/L de referência, tanque (L), rota, motorista, perfil
FROTA = [
    ('HZT1A01', 'Scania',         'R 450 6x2',            2022, 2.60, 700, 'SP-Curitiba (BR-116)',            'Antônio Carlos Ribeiro',  'exemplar'),
    ('HZT2B02', 'Volvo',          'FH 540 6x4',           2021, 2.35, 900, 'SP-Belo Horizonte (Fernão Dias)', 'Marcos Vinícius Teixeira', 'bom'),
    ('HZT3C03', 'Volkswagen',     'Constellation 24.280', 2020, 3.10, 400, 'SP-Rio (Dutra)',                  'José Aparecido Lima',     'medio'),
    ('HZT4D04', 'Mercedes-Benz',  'Actros 2651',          2023, 2.45, 820, 'Campinas-Uberaba (Anhanguera)',   'Rogério dos Santos',      'bom'),
    ('HZT5E05', 'DAF',            'XF 530 6x4',           2022, 2.40, 800, 'SP-Bauru (Castello Branco)',      'Luiz Fernando Moraes',    'atencao'),
    ('HZT6F06', 'Scania',         'R 500 6x4',            2019, 2.30, 700, 'SP-Belo Horizonte (Fernão Dias)', 'Cláudio Henrique Alves',  'critico'),
    ('HZT7G07', 'Volvo',          'FH 460 6x2',           2020, 2.55, 690, 'Curitiba-Florianópolis (BR-376/101)', 'Paulo Roberto Nunes', 'exemplar'),
    ('HZT8H08', 'Mercedes-Benz',  'Atego 2430',           2021, 3.30, 300, 'Goiânia-Uberlândia (BR-153)',     'Edson Pereira Costa',     'medio'),
    ('HZT9J09', 'Volkswagen',     'Meteor 29.520',        2023, 2.50, 680, 'SP-Rio (Dutra)',                  'Sandro Luís Martins',     'bom'),
    ('HZT0K10', 'Iveco',          'S-Way 480',            2022, 2.45, 720, 'SP-Curitiba (BR-116)',            'Wagner José Fernandes',   'atencao'),
]


# ── Geometria ─────────────────────────────────────────────────────────────────
def _hav_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0 * math.asin(min(1.0, math.sqrt(h)))


def _proa(a, b) -> int:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    y = math.sin(lo2 - lo1) * math.cos(la2)
    x = math.cos(la1) * math.sin(la2) - math.sin(la1) * math.cos(la2) * math.cos(lo2 - lo1)
    return int((math.degrees(math.atan2(y, x)) + 360) % 360)


class Trajeto:
    """Polilinha com consulta de posição pelo km percorrido."""
    def __init__(self, pontos: list[tuple[str, float, float]]):
        self.nomes = [p[0] for p in pontos]
        self.coords = [(p[1], p[2]) for p in pontos]
        self.acum = [0.0]
        for i in range(1, len(self.coords)):
            self.acum.append(self.acum[-1] + _hav_km(self.coords[i - 1], self.coords[i]))
        self.total = self.acum[-1]

    def em(self, km: float) -> tuple[float, float, int, str]:
        km = max(0.0, min(self.total, km))
        for i in range(1, len(self.acum)):
            if km <= self.acum[i] or i == len(self.acum) - 1:
                seg = self.acum[i] - self.acum[i - 1] or 1e-9
                f = (km - self.acum[i - 1]) / seg
                a, b = self.coords[i - 1], self.coords[i]
                lat = a[0] + (b[0] - a[0]) * f
                lon = a[1] + (b[1] - a[1]) * f
                perto = self.nomes[i - 1] if f < 0.5 else self.nomes[i]
                return lat, lon, _proa(a, b), perto
        a = self.coords[-1]
        return a[0], a[1], 0, self.nomes[-1]


TRAJETOS = {nome: Trajeto(p) for nome, p in ROTAS.items()}


def _rng(*partes) -> random.Random:
    h = hashlib.sha256('|'.join([SEMENTE, *map(str, partes)]).encode()).hexdigest()
    return random.Random(int(h[:16], 16))


# ── Estado contínuo do veículo (odômetro, litros, tanque) ────────────────────
@dataclass
class Estado:
    odometro_km: float
    consumo_total_l: float
    nivel_pct: float
    km_na_rota: float      # onde o caminhão está na rota
    sentido: int           # +1 ida, -1 volta


def estado_inicial(idx: int) -> Estado:
    r = _rng('estado', idx)
    odo = r.uniform(180_000, 640_000)
    return Estado(odometro_km=round(odo, 1), consumo_total_l=round(odo / 2.6, 1),
                  nivel_pct=r.uniform(55, 90), km_na_rota=0.0, sentido=1)


# ── Geração de um dia de um veículo ───────────────────────────────────────────
@dataclass
class DiaGerado:
    posicoes: list[dict] = field(default_factory=list)
    km: float = 0.0
    litros: float = 0.0


def _componentes(vel, rpm, acel, odo, litros_tot, litros_inst, nivel, ign, piloto, freio):
    def c(i, v):
        return {'id': i, 'valor': v}
    return [
        c(9201, '1' if ign else '0'), c(1, '1' if ign else '0'),
        c(9089, str(int(vel))),
        c(9090, str(int(rpm))),
        c(9208, f'{acel:.1f}'),
        c(9088, f'{odo:.1f}'),
        c(9202, f'{litros_tot:.1f}'),
        c(9092, f'{litros_inst:.3f}'),
        c(9206, f'{nivel:.1f}'),
        c(9224, '1' if piloto else '0'),
        c(9225, '1' if freio else '0'),
        c(9226, '0'),
    ]


ANCORA = date(2026, 1, 1)

# Turnos: para o mapa ao vivo ter caminhão rodando a qualquer hora, alguns
# veículos trabalham deslocados no relógio (tarde e noite). A partir de
# INICIO_TURNOS o "dia" desses veículos começa X horas depois da meia-noite.
# Desde essa data a frota também roda mais por dia (rotas em dupla), com mais
# paradas, e os turnos da tarde e da noite folgam menos no domingo.
TURNO_H = {1: 7, 2: 2, 3: 14, 4: 4, 5: 9, 6: 16, 8: 12, 9: 19}
INICIO_TURNOS = date(2026, 12, 17)


def inicio_janela(idx: int, dia: date) -> datetime:
    """Começo do trecho de tempo gerado para o veículo no `dia`. No dia da
    troca a janela começa à meia-noite (emenda com o dia anterior, que ainda
    era no horário normal) e só a saída é deslocada."""
    base = datetime.combine(dia, time(0, 0), TZ)
    if dia > INICIO_TURNOS:
        base += timedelta(hours=TURNO_H.get(idx, 0))
    return base


def inicio_turno(idx: int, dia: date) -> datetime:
    base = datetime.combine(dia, time(0, 0), TZ)
    if dia >= INICIO_TURNOS:
        base += timedelta(hours=TURNO_H.get(idx, 0))
    return base


def dia_da_leitura(idx: int, ts: datetime) -> date:
    """Dia (no sentido da janela do veículo) a que pertence uma leitura."""
    d = ts.astimezone(TZ).date()
    while inicio_janela(idx, d) > ts:
        d -= timedelta(days=1)
    return d


def _plano_dia(r: random.Random, dia: date, idx: int | None = None) -> tuple[bool, bool, float, float, float]:
    """Sorteios do dia, sempre na mesma ordem: folga, meio período, fator de
    km/L, hora de saída e km do dia. Domingo: 85% de chance de folga."""
    novo = dia >= INICIO_TURNOS
    p_folga_dom = 0.35 if novo and TURNO_H.get(idx, 0) else 0.85
    folga = dia.weekday() == 6 and r.random() < p_folga_dom
    if r.random() < 0.04:
        folga = True
    meio = dia.weekday() == 5
    f_kml = r.uniform(0.96, 1.04)
    saida_h = r.uniform(5.2, 7.4)
    km = r.uniform(430, 620) * (0.5 if meio else 1.0) * (1.5 if novo else 1.0)
    return folga, meio, f_kml, saida_h, (0.0 if folga else km)


def km_do_dia(idx: int, dia: date) -> float:
    return _plano_dia(_rng('dia', FROTA[idx][0], dia.isoformat()), dia, idx)[4]


def km_acumulado(idx: int, ate: date) -> float:
    """km rodados da ANCORA até o dia anterior a `ate` (sem gerar posições)."""
    total, d = 0.0, ANCORA
    while d < ate:
        total += km_do_dia(idx, d)
        d += timedelta(days=1)
    return total + _rng('offset', idx).uniform(0, 300)


def posicao_na_rota(idx: int, dia: date) -> tuple[float, int]:
    L = TRAJETOS[FROTA[idx][6]].total
    s = km_acumulado(idx, dia) % (2 * L)
    return (s, 1) if s <= L else (2 * L - s, -1)


def estado_no_dia(idx: int, dia: date) -> Estado:
    """Estado determinístico no começo do dia (usado quando o banco não tem
    leitura anterior). Odômetro e litros crescem com os km acumulados."""
    e = estado_inicial(idx)
    km = km_acumulado(idx, dia)
    kml = FROTA[idx][4] * PERFIS[FROTA[idx][8]].fator_kml
    e.odometro_km += km
    e.consumo_total_l += km / kml * 1.04   # +4% de marcha-lenta
    return e


def gerar_dia(idx: int, dia: date, est: Estado) -> DiaGerado:
    """Gera o dia inteiro (00:00–24:00 local) de um veículo e avança o estado."""
    placa, _marca, _modelo, _ano, kml_ref, tanque, rota, _mot, perfil_nome = FROTA[idx]
    p = PERFIS[perfil_nome]
    tr = TRAJETOS[rota]
    r = _rng('dia', placa, dia.isoformat())
    out = DiaGerado()
    intervalo = int(os.getenv('DEMO_INTERVALO_S', '60'))
    folga, meio_periodo, f_kml, saida_h, km_dia = _plano_dia(r, dia, idx)
    novo = dia >= INICIO_TURNOS
    kml_dia = kml_ref * p.fator_kml * f_kml
    # posição na rota no começo do dia (determinística, não depende do banco)
    est.km_na_rota, est.sentido = posicao_na_rota(idx, dia)

    def pos(t: datetime, vel, rpm, acel, ign, piloto=False, freio=False,
            evento=None, litros_inst=0.0, km=0.0):
        lat, lon, proa, perto = tr.em(est.km_na_rota)
        if est.sentido < 0:
            proa = (proa + 180) % 360
        ms = int(t.timestamp() * 1000)
        out.posicoes.append({
            'dataEquipamento': ms,
            'dataGateway': ms + r.randint(2000, 25000),
            'eventoId': evento,
            'latitude': round(lat + r.uniform(-0.00015, 0.00015), 6),
            'longitude': round(lon + r.uniform(-0.00015, 0.00015), 6),
            'altitude': int(600 + 250 * math.sin(est.km_na_rota / 37.0)),
            'proa': proa, 'hdop': round(r.uniform(0.7, 1.6), 1),
            'satelites': r.randint(9, 16), 'validade': True,
            'endereco': f'Próximo a {perto}',
            'velocidade': int(vel),
            '_km': round(km, 3),
            'componentes': _componentes(vel, rpm, acel, est.odometro_km, est.consumo_total_l,
                                        litros_inst, est.nivel_pct, ign, piloto, freio),
        })

    def parado(ini: datetime, fim: datetime, ocioso_min: int = 0):
        """Parada: primeiro motor ocioso (ignição ligada), depois desligado."""
        t = ini
        fim_ocioso = ini + timedelta(minutes=ocioso_min)
        while t < fim:
            if t < fim_ocioso:
                lit = 2.8 * intervalo / 3600
                est.consumo_total_l += lit
                est.nivel_pct -= lit / tanque * 100
                out.litros += lit
                evento = 13648 if (t - ini).total_seconds() < intervalo else None
                if ocioso_min >= 10 and abs((t - ini).total_seconds() - 600) < intervalo / 2:
                    evento = 13650   # excesso de marcha-lenta
                pos(t, 0, r.randint(620, 720), 0.0, True, evento=evento, litros_inst=lit)
                t += timedelta(seconds=intervalo)
            else:
                pos(t, 0, 0, 0.0, False)
                t += timedelta(minutes=30)

    def dirigir(ini: datetime, km_alvo: float) -> datetime:
        """Dirige km_alvo pela rota a partir de ini; devolve a hora de chegada."""
        t = ini
        feito = 0.0
        vel = 0.0
        while feito < km_alvo:
            # fim/início de rota: trecho urbano
            dist_ponta = min(est.km_na_rota, tr.total - est.km_na_rota)
            urbano = dist_ponta < 12 or feito < 6 or km_alvo - feito < 6
            alvo = r.uniform(35, 58) if urbano else r.gauss(p.vel_cruzeiro, 5.5)
            vel = max(8.0, min(118.0, vel + (alvo - vel) * 0.6))
            sobe = math.sin(est.km_na_rota / 23.0) > 0.55      # serra / aclive
            desce = math.sin(est.km_na_rota / 23.0) < -0.65    # declive
            piloto = (not urbano and not sobe and not desce and r.random() < p.usa_piloto)
            freio = False
            evento = None
            # RPM e acelerador conforme a situação e o perfil
            if desce and r.random() < 0.55:
                rpm = r.randint(2150, 2600)
                acel = 0.0 if r.random() > p.p_acelerando_alto * 4 else r.uniform(10, 35)
            elif sobe:
                rpm = r.randint(1550, 1880)
                acel = r.uniform(55, 80)
            else:
                rpm = int(1050 + max(0.0, vel - 45) * 11 + r.gauss(0, 60))
                acel = max(0.0, min(100.0, r.gauss(32 + (vel - 75) * 0.8, 8)))
            x = r.random()
            if x < p.p_acima:
                rpm = r.randint(2810, 3050); acel = r.uniform(60, 95); evento = 13636
            elif x < p.p_acima + p.p_acelerando_alto:
                rpm = r.randint(2120, 2700); acel = r.uniform(20, 70)
            elif x < p.p_acima + p.p_acelerando_alto + p.p_verde_final:
                rpm = r.randint(1900, 2095)
            if r.random() < p.p_acel_critico:
                acel = r.uniform(71, 96)
            if piloto:
                rpm = int(1250 + (vel - 70) * 9 + r.gauss(0, 25))
            rpm = max(650, rpm)
            # Freada muito brusca (evento da telemetria)
            km_passo = vel * intervalo / 3600
            if r.random() < p.freadas_100km * km_passo / 100:
                evento = 13654; freio = True; acel = 0.0
                vel = max(10.0, vel - r.uniform(25, 45))
            elif r.random() < 0.04:
                freio = True; acel = 0.0
            # Avança
            km_passo = min(vel * intervalo / 3600, km_alvo - feito)
            fator_carga = 1.18 if sobe else (0.55 if desce else 1.0)
            lit = km_passo / kml_dia * fator_carga
            est.km_na_rota += km_passo * est.sentido
            if est.km_na_rota >= tr.total:
                est.km_na_rota = tr.total; est.sentido = -1
            elif est.km_na_rota <= 0:
                est.km_na_rota = 0.0; est.sentido = 1
            est.odometro_km += km_passo
            est.consumo_total_l += lit
            est.nivel_pct -= lit / tanque * 100
            feito += km_passo
            out.km += km_passo
            out.litros += lit
            pos(t, vel, rpm, acel, True, piloto, freio, evento, lit, km_passo)
            t += timedelta(seconds=intervalo)
        return t

    def abastecer_se_preciso(km_prox: float = 0.0):
        # Abastece se está abaixo de 30% ou se o próximo trecho deixaria o
        # tanque abaixo de 20% (o mapa marca risco de pane seca abaixo de 15%).
        gasto = km_prox / kml_dia * 1.15 / tanque * 100
        if est.nivel_pct < 30 or est.nivel_pct - gasto < 20:
            est.nivel_pct = r.uniform(92, 99)

    meia_noite = inicio_janela(idx, dia)
    fim_dia = inicio_janela(idx, dia + timedelta(days=1))
    if folga:
        parado(meia_noite, fim_dia)
        return out

    saida = inicio_turno(idx, dia) + timedelta(hours=saida_h)
    if novo:
        pernas = [0.27, 0.25, 0.25, 0.23] if not meio_periodo else [0.36, 0.34, 0.30]
    else:
        pernas = [0.38, 0.34, 0.28] if not meio_periodo else [0.55, 0.45]
    parado(meia_noite, saida - timedelta(minutes=8))
    if novo:
        abastecer_se_preciso(km_dia * pernas[0])
    parado(saida - timedelta(minutes=8), saida, ocioso_min=8 if perfil_nome in ('atencao', 'critico') else 3)
    t = saida
    for i, frac in enumerate(pernas):
        t = dirigir(t, km_dia * frac)
        if i < len(pernas) - 1:
            if novo:
                dur = (r.randint(25, 45), r.randint(55, 80), r.randint(20, 35))[min(i, 2)]
            else:
                dur = r.randint(25, 45) if i == 0 else r.randint(55, 80)   # café / almoço
            ocioso = r.randint(*p.ocioso_min)
            if novo:
                # antes de seguir viagem: motor ligado alguns minutos (checklist)
                aquece = r.randint(4, 9)
                parado(t, t + timedelta(minutes=dur - aquece), ocioso_min=min(ocioso, dur - aquece))
                parado(t + timedelta(minutes=dur - aquece), t + timedelta(minutes=dur), ocioso_min=aquece)
                abastecer_se_preciso(km_dia * pernas[i + 1])
            else:
                parado(t, t + timedelta(minutes=dur), ocioso_min=min(ocioso, dur))
                abastecer_se_preciso()
            t += timedelta(minutes=dur)
    # chegada: descarga
    ocioso = r.randint(*p.ocioso_min)
    parado(t, min(fim_dia, t + timedelta(minutes=50)), ocioso_min=ocioso)
    abastecer_se_preciso()
    t = min(fim_dia, t + timedelta(minutes=50))
    if t < fim_dia:
        parado(t, fim_dia)
    return out


# ── Modo simulação (sem banco) ────────────────────────────────────────────────
def simular(dias: int) -> None:
    hoje = datetime.now(TZ).date()
    inicio = hoje - timedelta(days=dias)
    vid_fake = '00000000-0000-0000-0000-000000000000'
    total_linhas = 0
    print(f'Simulação de {dias} dias ({inicio} a {hoje - timedelta(days=1)}), sem gravar nada\n')
    print(f'{"Placa":8} {"Motorista":28} {"Perfil":9} {"km":>7} {"km/L":>5} '
          f'{"%verde":>6} {"%>90":>5} {"freadas":>7} {"ocioso h":>8} {"linhas":>7}')
    for idx, v in enumerate(FROTA):
        est = estado_no_dia(idx, inicio)
        km = lit = 0.0
        linhas = []
        for d in range(dias):
            g = gerar_dia(idx, inicio + timedelta(days=d), est)
            km += g.km; lit += g.litros
            for pos in g.posicoes:
                reg = processar_posicao(vid_fake, vid_fake, vid_fake, pos)
                if reg:
                    reg['_evento'] = pos['eventoId']
                    linhas.append(reg)
        mov = [x for x in linhas if (x['velocidade'] or 0) > 0]
        verde = sum(1 for x in mov if x['faixa_rpm'] in ('verde_inicial', 'freio_motor_ok'))
        excesso = sum(1 for x in mov if x['velocidade'] > 90)
        freadas = sum(1 for x in linhas if x['_evento'] == 13654)
        ocioso_h = sum(1 for x in linhas if x['is_motor_ocioso']) * int(os.getenv('DEMO_INTERVALO_S', '60')) / 3600
        total_linhas += len(linhas)
        print(f'{v[0]:8} {v[7][:28]:28} {v[8]:9} {km:7.0f} {km / max(lit, 1):5.2f} '
              f'{verde / max(len(mov), 1) * 100:6.1f} {excesso / max(len(mov), 1) * 100:5.1f} '
              f'{freadas:7d} {ocioso_h:8.1f} {len(linhas):7d}')
    print(f'\nTotal de posições: {total_linhas:,} '
          f'(~{total_linhas * 0.9 / 1024:,.0f} MB estimados no banco, sem o JSON bruto)')


# ── Modo banco (cron no Railway) ──────────────────────────────────────────────
INSERT_SQL = """
INSERT INTO leitura_telemetria (
    tenant_id, veiculo_id, motorista_id, ts, ts_gateway,
    evento_id, latitude, longitude, altitude_m, proa,
    hdop, satelites, gps_valido, endereco, velocidade,
    rpm, perc_acelerador, odometro_km, consumo_total_l,
    consumo_inst_l, ignicao, cruise_ctrl, pedal_freio,
    embreagem, faixa_rpm, faixa_acelerador,
    is_motor_ocioso, is_embalo, fonte_rpm, fonte_acelerador,
    nivel_combustivel_pct, fonte_velocidade, fonte_combustivel, km_rodado
) VALUES (
    $1::uuid, $2::uuid, $3::uuid, to_timestamp($4), to_timestamp($5),
    $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
    $16, $17, $18, $19, $20, $21, $22, $23, $24,
    $25, $26, $27, $28, $29, $30, $31, $32, $33, $34
) ON CONFLICT (tenant_id, veiculo_id, ts) DO NOTHING
"""


class TravaDemo(Exception):
    pass


async def _achar_tenant(db, nome: str) -> str | None:
    rows = await db.fetch('SELECT id::text FROM tenants WHERE nome = $1', nome)
    if len(rows) > 1:
        raise TravaDemo(f'Mais de uma empresa com o nome "{nome}". Parei sem gravar.')
    if not rows:
        return None
    tid = rows[0]['id']
    cred = await db.fetchval('SELECT COUNT(*) FROM credencial_integracao WHERE tenant_id = $1::uuid', tid)
    reais = await db.fetchval(
        'SELECT COUNT(*) FROM veiculos WHERE tenant_id = $1::uuid AND id_multiportal < $2', tid, ID_MP_BASE)
    if cred or reais:
        raise TravaDemo('A empresa com esse nome tem credencial Multiportal ou veículo real. '
                        'Não é a empresa demo; parei sem gravar.')
    return tid


async def _criar_conta(db, nome: str, email: str, senha: str) -> str:
    import bcrypt  # mesmo algoritmo da API (custo 12)
    async with db.transaction():
        tid = await db.fetchval(
            "INSERT INTO tenants (nome, plano, ativo) VALUES ($1, 'pro', true) RETURNING id::text", nome)
        emp = await db.fetchval(
            "INSERT INTO empresas (tenant_id, nome, nome_fantasia, cidade, uf, tipo, ativo) "
            "VALUES ($1::uuid, $2, $3, 'São Paulo', 'SP', 'transportadora', true) RETURNING id::text",
            tid, 'Transportadora Horizonte Ltda (fictícia)', 'Horizonte')
        hash_ = bcrypt.hashpw(senha.encode(), bcrypt.gensalt(12)).decode()
        await db.execute(
            "INSERT INTO usuarios (tenant_id, nome, email, senha_hash, perfil, acesso_total, telas, ativo, precisa_trocar_senha) "
            "VALUES ($1::uuid, 'Demonstração Comercial', $2, $3, 'gestor', true, '[]'::jsonb, true, false)",
            tid, email.lower(), hash_)
        inicio_vinculo = datetime.now(timezone.utc) - timedelta(days=400)
        for i, (placa, marca, modelo, ano, kml, tanque, _rota, mot, _perf) in enumerate(FROTA):
            vid = await db.fetchval(
                "INSERT INTO veiculos (tenant_id, empresa_id, id_multiportal, placa, marca, modelo, "
                "ano_fabricacao, frota, tipo_monitoramento, tipo_dispositivo, consumo_referencia_kml, "
                "capacidade_tanque_l, ativo) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, 'Frota Demo', "
                "'M', 'CAN', $8, $9, true) RETURNING id::text",
                tid, emp, ID_MP_BASE + i + 1, placa, marca, modelo, ano, kml, tanque)
            mid = await db.fetchval(
                "INSERT INTO motoristas (tenant_id, empresa_id, nome, categoria_cnh, ativo) "
                "VALUES ($1::uuid, $2::uuid, $3, 'E', true) RETURNING id::text", tid, emp, mot)
            await db.execute(
                "INSERT INTO vinculo_motorista_veiculo (tenant_id, motorista_id, veiculo_id, inicio, fonte) "
                "VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'manual')", tid, mid, vid, inicio_vinculo)
    return tid


def _tupla(r: dict) -> tuple:
    return (r['tenant_id'], r['veiculo_id'], r['motorista_id'], r['ts'], r['ts_gateway'],
            r['evento_id'], r['latitude'], r['longitude'], r['altitude_m'], r['proa'],
            r['hdop'], r['satelites'], r['gps_valido'], r['endereco'], r['velocidade'],
            r['rpm'], r['perc_acelerador'], r['odometro_km'], r['consumo_total_l'],
            r['consumo_inst_l'], r['ignicao'], r['cruise_ctrl'], r['pedal_freio'],
            r['embreagem'], r['faixa_rpm'], r['faixa_acelerador'],
            r['is_motor_ocioso'], r['is_embalo'], r['fonte_rpm'], r['fonte_acelerador'],
            r['nivel_combustivel_pct'], r['fonte_velocidade'], r['fonte_combustivel'])


def _cpf_ficticio(chave: str, tentativa: int = 0) -> str:
    """CPF com dígitos verificadores válidos (o app exige), gerado da semente.
    É só um número para a demo: não é de ninguém conhecido."""
    h = hashlib.sha256(f'{SEMENTE}|cpf|{chave}|{tentativa}'.encode()).hexdigest()
    base = [int(c, 16) % 10 for c in h[:9]]
    if len(set(base)) == 1:
        base[0] = (base[0] + 1) % 10
    for n in (9, 10):
        soma = sum(d * (n + 1 - i) for i, d in enumerate(base))
        r = 11 - soma % 11
        base.append(0 if r >= 10 else r)
    return ''.join(map(str, base))


async def _garantir_cpfs(db, tid: str) -> int:
    """Dá CPF fictício aos motoristas da demo que ainda não têm, para o
    convite e o login do app do motorista funcionarem. Sem telefone de
    propósito: o convite não gera link de WhatsApp para número de ninguém."""
    mots = await db.fetch(
        "SELECT id::text AS id, nome FROM motoristas WHERE tenant_id = $1::uuid AND cpf IS NULL",
        tid)
    feitos = 0
    for m in mots:
        for t in range(20):
            cpf = _cpf_ficticio(m['nome'], t)
            if not await db.fetchval("SELECT 1 FROM motoristas WHERE cpf = $1", cpf):
                await db.execute(
                    "UPDATE motoristas SET cpf = $1 WHERE id = $2::uuid AND tenant_id = $3::uuid AND cpf IS NULL",
                    cpf, m['id'], tid)
                feitos += 1
                break
    return feitos



# ── Multas fictícias (tela Multas e painel) ───────────────────────────────────
# Infrações comuns do CTB com gravidade, pontos e valor da tabela vigente.
# Órgãos, locais e autos são fictícios e plausíveis para as rotas da frota.
INFRACOES_DEMO = [
    ('7455-0', 'Transitar em velocidade superior à máxima permitida em até 20%', 'Média', 4, 130.16),
    ('7463-0', 'Transitar em velocidade superior à máxima permitida em mais de 20% até 50%', 'Grave', 5, 195.23),
    ('7471-1', 'Transitar em velocidade superior à máxima permitida em mais de 50%', 'Gravíssima', 7, 880.41),
    ('5185-1', 'Deixar o condutor de usar o cinto de segurança', 'Grave', 5, 195.23),
    (None, 'Avançar o sinal vermelho do semáforo', 'Gravíssima', 7, 293.47),
    (None, 'Estacionar em desacordo com a regulamentação', 'Leve', 3, 88.38),
    (None, 'Dirigir veículo segurando ou manuseando telefone celular', 'Gravíssima', 7, 293.47),
]
# Por rota: (órgão autuador, fonte, município, UF, local)
ORGAOS_ROTA = {
    'SP-Curitiba (BR-116)': [('PRF', 'prf_infracoes', 'Registro', 'SP', 'BR-116, km 432'),
                             ('PRF', 'prf_infracoes', 'Campina Grande do Sul', 'PR', 'BR-116, km 52')],
    'SP-Rio (Dutra)': [('PRF', 'prf_infracoes', 'Resende', 'RJ', 'BR-116, km 310'),
                       ('PREFEITURA MUNICIPAL DE SÃO JOSÉ DOS CAMPOS', 'multas_radar', 'São José dos Campos', 'SP', 'Av. Dr. Nelson D\'Ávila')],
    'SP-Belo Horizonte (Fernão Dias)': [('PRF', 'prf_infracoes', 'Pouso Alegre', 'MG', 'BR-381, km 856'),
                                        ('DETRAN-MG', 'multas_radar', 'Betim', 'MG', 'Av. Juiz Marco Túlio Isaac')],
    'Campinas-Uberaba (Anhanguera)': [('DER-SP', 'multas_radar', 'Ribeirão Preto', 'SP', 'SP-330, km 312'),
                                      ('PREFEITURA MUNICIPAL DE CAMPINAS', 'multas_radar', 'Campinas', 'SP', 'Av. John Boyd Dunlop')],
    'Curitiba-Florianópolis (BR-376/101)': [('PRF', 'prf_infracoes', 'Garuva', 'SC', 'BR-101, km 1'),
                                            ('PRF', 'prf_infracoes', 'Itajaí', 'SC', 'BR-101, km 116')],
    'SP-Bauru (Castello Branco)': [('DER-SP', 'multas_radar', 'Boituva', 'SP', 'SP-280, km 112'),
                                   ('DER-SP', 'multas_radar', 'Botucatu', 'SP', 'SP-280, km 221')],
    'Goiânia-Uberlândia (BR-153)': [('PRF', 'prf_infracoes', 'Itumbiara', 'GO', 'BR-153, km 707'),
                                    ('PREFEITURA MUNICIPAL DE UBERLÂNDIA', 'multas_radar', 'Uberlândia', 'MG', 'Av. João Naves de Ávila')],
}
# Chance de multa por semana, conforme o perfil de condução do motorista.
CHANCE_MULTA = {'exemplar': 0.04, 'bom': 0.08, 'medio': 0.14, 'atencao': 0.22, 'critico': 0.32}
MULTAS_JANELA_DIAS = 300


def multas_demo(hoje: date) -> list[dict]:
    """Multas fictícias de cada veículo nas semanas da janela. O sorteio é fixo
    por placa e semana: rodar de novo dá as mesmas multas, e uma semana nova
    pode trazer multa nova (como a consulta automática achando uma infração)."""
    saida = []
    seg = hoje - timedelta(days=hoje.weekday())
    for idx, (placa, _m, _mod, _a, _k, _t, rota, _mot, perfil) in enumerate(FROTA):
        for sem in range(1, MULTAS_JANELA_DIAS // 7 + 1):
            ini = seg - timedelta(weeks=sem)
            r = _rng('multa', placa, ini.isoformat())
            if r.random() >= CHANCE_MULTA.get(perfil, 0.1):
                continue
            dia = ini + timedelta(days=r.randrange(7))
            notificada = dia + timedelta(days=r.randint(12, 25))
            if notificada > hoje:          # ainda não chegou ao órgão
                continue
            codigo, descricao, gravidade, pontos, valor = r.choice(INFRACOES_DEMO)
            if perfil in ('exemplar', 'bom') and gravidade == 'Gravíssima':
                codigo, descricao, gravidade, pontos, valor = INFRACOES_DEMO[0]
            orgao, fonte, municipio, uf, local = r.choice(ORGAOS_ROTA[rota])
            limite_defesa = notificada + timedelta(days=30)
            limite_recurso = limite_defesa + timedelta(days=45)
            sorte = r.random()
            if hoje <= limite_defesa:
                situacao = 'Em aberto - prazo de defesa'
            elif hoje <= limite_recurso:
                situacao = 'Paga' if sorte < 0.5 else 'Notificação de penalidade - prazo de recurso'
            else:
                situacao = 'Paga' if sorte < 0.85 else 'Vencida'
            hora = f'{r.randint(5, 22):02d}:{r.randint(0, 59):02d}'
            saida.append({
                'placa': placa, 'fonte': fonte,
                'numero_auto': f"{'S' if fonte == 'prf_infracoes' else r.choice('ABEGR')}{r.randint(100000000, 999999999)}",
                'orgao': orgao, 'codigo': codigo, 'descricao': descricao,
                'data': f'{dia:%d/%m/%Y} {hora}', 'local': local, 'municipio': municipio, 'uf': uf,
                'pontos': pontos, 'gravidade': gravidade, 'valor': valor, 'situacao': situacao,
                'limite_defesa': f'{limite_defesa:%d/%m/%Y}', 'limite_recurso': f'{limite_recurso:%d/%m/%Y}',
                'primeira_vez': datetime.combine(notificada, time(9, 0), TZ),
            })
    return saida


def renavam_ficticio(placa: str) -> str:
    """RENAVAM fictício de 11 dígitos, fixo por placa (dígito verificador válido)."""
    r = _rng('renavam', placa)
    base = ''.join(str(r.randrange(10)) for _ in range(10))
    soma = sum(int(c) * p for c, p in zip(base[::-1], [2, 3, 4, 5, 6, 7, 8, 9, 2, 3]))
    dv = (soma * 10) % 11
    return base + str(0 if dv == 10 else dv)


async def _atualizar_multas_demo(db, tid: str, hoje: date) -> None:
    """Marca o tenant como demonstração (a API e a rotina de multas nunca
    consultam o fornecedor para ele), dá RENAVAM fictício aos veículos e grava
    as multas fictícias. Só toca nesta empresa demo."""
    await db.execute('ALTER TABLE tenants ADD COLUMN IF NOT EXISTS demonstracao boolean NOT NULL DEFAULT false')
    await db.execute('UPDATE tenants SET demonstracao = true WHERE id = $1::uuid AND demonstracao IS NOT TRUE', tid)
    if not await db.fetchval("SELECT to_regclass('public.multas') IS NOT NULL"):
        print('Tabela de multas ainda não existe; multas da demo ficam para a próxima rodada')
        return
    veics = {r['placa']: r for r in await db.fetch(
        'SELECT id::text AS vid, empresa_id::text AS emp, placa, renavam FROM veiculos '
        'WHERE tenant_id = $1::uuid AND id_multiportal >= $2', tid, ID_MP_BASE)}
    for placa, v in veics.items():
        if not v['renavam']:
            await db.execute('UPDATE veiculos SET renavam = $2 WHERE id = $1::uuid', v['vid'], renavam_ficticio(placa))
    n = 0
    for m in multas_demo(hoje):
        v = veics.get(m['placa'])
        if not v:
            continue
        await db.execute(
            """INSERT INTO multas (
                   tenant_id, empresa_id, veiculo_id, placa, fonte, numero_auto, orgao_autuador,
                   codigo_infracao, descricao, data_infracao, local, municipio, uf, pontos,
                   gravidade, valor, situacao, limite_defesa, limite_recurso, primeira_vez_em, visto_em)
               VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
                       $15, $16::float8, $17, $18, $19, $20, NOW())
               ON CONFLICT (tenant_id, fonte, numero_auto) DO UPDATE SET
                   situacao = EXCLUDED.situacao, visto_em = NOW()""",
            tid, v['emp'], v['vid'], m['placa'], m['fonte'], m['numero_auto'], m['orgao'],
            m['codigo'], m['descricao'], m['data'], m['local'], m['municipio'], m['uf'], m['pontos'],
            m['gravidade'], m['valor'], m['situacao'], m['limite_defesa'], m['limite_recurso'], m['primeira_vez'])
        n += 1
    apagadas = await db.execute(
        "DELETE FROM multas WHERE tenant_id = $1::uuid AND primeira_vez_em < NOW() - make_interval(days => $2)",
        tid, MULTAS_JANELA_DIAS + 30)
    print(f'Multas da demo: {n} conferidas; antigas removidas: {apagadas}')

async def auto() -> None:
    import asyncpg
    dsn = os.getenv('DATABASE_URL')
    nome = os.getenv('DEMO_NOME', DEMO_NOME_PADRAO)
    retencao = int(os.getenv('DEMO_RETENCAO_DIAS', '35'))
    if not dsn:
        raise SystemExit('DATABASE_URL ausente')
    db = await asyncpg.connect(dsn)
    try:
        tid = await _achar_tenant(db, nome)
        if tid is None:
            email, senha = os.getenv('DEMO_EMAIL'), os.getenv('DEMO_SENHA')
            if not email or not senha or len(senha) < 10:
                raise SystemExit('Defina DEMO_EMAIL e DEMO_SENHA (10+ caracteres) para criar a conta')
            tid = await _criar_conta(db, nome, email, senha)
            print(f'Conta demo criada: {nome}')
        n_cpf = await _garantir_cpfs(db, tid)
        if n_cpf:
            print(f'CPF fictício dado a {n_cpf} motoristas da demo')
        veics = await db.fetch(
            """SELECT v.id::text AS vid, v.placa, v.id_multiportal,
                      fn_motorista_em(v.tenant_id, v.id, NOW())::text AS mid
               FROM veiculos v WHERE v.tenant_id = $1::uuid AND v.id_multiportal >= $2""",
            tid, ID_MP_BASE)
        # Alguns bancos têm faixa_rpm como varchar(20), curto para
        # 'freio_motor_acelerando' (22). Nesse caso o ponto vira 'verde_final'
        # (2.090 rpm) para não derrubar o lote inteiro.
        max_faixa = await db.fetchval(
            """SELECT character_maximum_length FROM information_schema.columns
               WHERE table_name = 'leitura_telemetria' AND column_name = 'faixa_rpm'""")
        agora = datetime.now(TZ)
        hoje = agora.date()
        corte = datetime.combine(hoje - timedelta(days=retencao), time(0, 0), TZ)
        total = 0
        for v in veics:
            idx = int(v['id_multiportal']) - ID_MP_BASE - 1
            if not (0 <= idx < len(FROTA)) or FROTA[idx][0] != v['placa']:
                continue
            ult = await db.fetchrow(
                """SELECT ts, odometro_km, consumo_total_l, nivel_combustivel_pct
                   FROM leitura_telemetria WHERE tenant_id = $1::uuid AND veiculo_id = $2::uuid
                   ORDER BY ts DESC LIMIT 1""", tid, v['vid'])
            # Recomeça do início do dia da última leitura (o dia é determinístico,
            # e o ON CONFLICT ignora o que já está gravado), ou do corte da retenção.
            dia0 = dia_da_leitura(idx, ult['ts']) if ult else corte.date()
            est = estado_no_dia(idx, dia0)
            ant = await db.fetchrow(
                """SELECT odometro_km, consumo_total_l, nivel_combustivel_pct
                   FROM leitura_telemetria WHERE tenant_id = $1::uuid AND veiculo_id = $2::uuid
                     AND ts < $3 ORDER BY ts DESC LIMIT 1""",
                tid, v['vid'], inicio_janela(idx, dia0))
            if ant and ant['odometro_km'] is not None:
                est.odometro_km = float(ant['odometro_km'])
                est.consumo_total_l = float(ant['consumo_total_l'] or est.consumo_total_l)
                est.nivel_pct = float(ant['nivel_combustivel_pct'] or est.nivel_pct)
            d = dia0
            while inicio_janela(idx, d) <= agora:
                g = gerar_dia(idx, d, est)
                regs = []
                for pos in g.posicoes:
                    if pos['dataEquipamento'] / 1000 > agora.timestamp():
                        break
                    r = processar_posicao(v['vid'], v['mid'], tid, pos)
                    if r and max_faixa and r['faixa_rpm'] and len(r['faixa_rpm']) > max_faixa:
                        r['faixa_rpm'], r['rpm'] = 'verde_final', 2090
                    if r:
                        regs.append(_tupla(r) + (pos['_km'],))
                if regs:
                    # Antes de gravar, tira o que estiver gravado nesse trecho e
                    # não bate com o dia gerado (ex.: pontos do horário antigo
                    # quando um veículo muda de turno). Só desta empresa demo e
                    # deste veículo; no dia a dia não apaga nada.
                    apag = await db.execute(
                        """DELETE FROM leitura_telemetria l
                           WHERE l.tenant_id = $1::uuid AND l.veiculo_id = $2::uuid
                             AND l.ts >= $3 AND l.ts < $4
                             AND NOT EXISTS (
                                 SELECT 1 FROM unnest($5::float8[], $6::int[], $7::int[]) AS u(ts, vel, rpm)
                                 WHERE to_timestamp(u.ts) = l.ts
                                   AND u.vel IS NOT DISTINCT FROM l.velocidade
                                   AND u.rpm IS NOT DISTINCT FROM l.rpm)""",
                        tid, v['vid'], inicio_janela(idx, d),
                        min(inicio_janela(idx, d + timedelta(days=1)), agora + timedelta(seconds=1)),
                        [x[3] for x in regs], [x[14] for x in regs], [x[15] for x in regs])
                    n_apag = int(apag.split()[-1])
                    if n_apag:
                        print(f'{v["placa"]} {d}: {n_apag} pontos do horário antigo trocados')
                    await db.executemany(INSERT_SQL, regs)
                    total += len(regs)
                d += timedelta(days=1)
        apagadas = await db.execute(
            'DELETE FROM leitura_telemetria WHERE tenant_id = $1::uuid AND ts < $2', tid, corte)
        print(f'Demo atualizada: {total} posições novas ou conferidas; antigas removidas: {apagadas}')
        await _fechar_meses_anteriores(db, tid, corte.date(), hoje)
        await _atualizar_multas_demo(db, tid, hoje)
        # Retrato do que o mapa ao vivo mostra agora (última leitura de cada veículo)
        ult_rows = await db.fetch(
            """SELECT v.placa, lt.ts, lt.velocidade, lt.rpm, lt.ignicao, lt.nivel_combustivel_pct
               FROM veiculos v LEFT JOIN LATERAL (
                   SELECT ts, velocidade, rpm, ignicao, nivel_combustivel_pct FROM leitura_telemetria
                   WHERE veiculo_id = v.id ORDER BY ts DESC LIMIT 1) lt ON true
               WHERE v.tenant_id = $1::uuid ORDER BY v.placa""", tid)
        for u in ult_rows:
            print(f"Mapa agora: {u['placa']} {u['ts'].astimezone(TZ):%d/%m %H:%M} vel={u['velocidade']} "
                  f"rpm={u['rpm']} ign={u['ignicao']} tanque={u['nivel_combustivel_pct']}")
    finally:
        await db.close()


async def _fechar_meses_anteriores(db, tid: str, desde: date, hoje: date) -> None:
    """O worker recalcula sozinho só o mês corrente. Para os meses já
    fechados que a demo cobre, calcula indicadores e notas UMA vez, só dos
    pares da empresa demo (não toca em nenhum outro cliente)."""
    import calendar
    from motor.calculador_indicadores import _calcular_periodo
    from motor.calculador_nota import _calcular_e_salvar as _calcular_nota
    mes = date(desde.year, desde.month, 1)
    atual = date(hoje.year, hoje.month, 1)
    while mes < atual:
        fim = date(mes.year, mes.month, calendar.monthrange(mes.year, mes.month)[1])
        feito = await db.fetchval(
            'SELECT COUNT(*) FROM indicador_periodo WHERE tenant_id = $1::uuid '
            'AND periodo_inicio = $2 AND periodo_fim = $3', tid, mes, fim)
        if not feito:
            pares = await db.fetch(
                """SELECT DISTINCT motorista_id::text AS m, veiculo_id::text AS v
                   FROM leitura_telemetria WHERE tenant_id = $1::uuid
                     AND motorista_id IS NOT NULL AND ts >= $2 AND ts < $3""",
                tid, datetime.combine(mes, time(0, 0), TZ),
                datetime.combine(fim + timedelta(days=1), time(0, 0), TZ))
            for p in pares:
                await _calcular_periodo(tid, p['m'], p['v'], mes, fim)
                await _calcular_nota(tid, p['m'], p['v'], mes, fim)
            print(f'Mês {mes:%Y-%m} calculado para {len(pares)} motoristas da demo')
        mes = fim + timedelta(days=1)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--simular', action='store_true')
    g.add_argument('--auto', action='store_true')
    ap.add_argument('--dias', type=int, default=7)
    a = ap.parse_args()
    if a.simular:
        simular(a.dias)
    else:
        asyncio.run(auto())


if __name__ == '__main__':
    main()
