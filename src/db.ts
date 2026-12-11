export type Escola = {
  id: number;
  nome: string;
  slug: string;
  edicao: number;
  capacidade: number | null;
  prazo_inscricao: string | null;
  link_grupo_whatsapp: string | null;
  kg_arrecadados: number | null;
  status: string;
  data_cerimonia: string | null;
  hora_cerimonia: string | null;
  subtitulo: string | null;
};

const PALAVRAS_VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

/**
 * Condição de busca por nome: cada palavra digitada precisa aparecer no nome,
 * em qualquer ordem ("maria silva" acha "Maria Eduarda da Silva").
 */
export function condicaoBusca(q: string): { sql: string; binds: string[] } | null {
  const palavras = normalizar(q).split(' ').filter((w) => w.length >= 2 && !PALAVRAS_VAZIAS.has(w)).slice(0, 6);
  if (palavras.length === 0) return null;
  return { sql: palavras.map(() => 'nome_busca LIKE ?').join(' AND '), binds: palavras.map((w) => `%${w}%`) };
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** '18:00' -> '18h'; '18:30' -> '18h30' */
export function formatarHora(h: string | null | undefined): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(h ?? '');
  if (!m) return '';
  return `${parseInt(m[1], 10)}h${m[2] === '00' ? '' : m[2]}`;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Partes da data da cerimônia para a folhinha do calendário: { dia: '16', mes: 'dez', semana: 'qua' }. */
export function partesCerimonia(e: Pick<Escola, 'data_cerimonia'>): { dia: string; mes: string; semana: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.data_cerimonia ?? '');
  if (!m) return null;
  const d = new Date(`${e.data_cerimonia}T12:00:00Z`).getUTCDay();
  return { dia: m[3], mes: MESES[parseInt(m[2], 10) - 1], semana: DIAS[d].slice(0, 3) };
}

/** Data da cerimônia por extenso curto: 'terça, 08/12 às 18h'. Vazio se não houver data. */
export function formatarCerimonia(e: Pick<Escola, 'data_cerimonia' | 'hora_cerimonia'>, comAno = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.data_cerimonia ?? '');
  if (!m) return '';
  const dia = DIAS[new Date(`${e.data_cerimonia}T12:00:00Z`).getUTCDay()];
  const hora = formatarHora(e.hora_cerimonia);
  return `${dia}, ${m[3]}/${m[2]}${comAno ? `/${m[1]}` : ''}${hora ? ` às ${hora}` : ''}`;
}

export type Aluno = {
  id: number;
  escola_id: number;
  nome: string;
  turma: string | null;
  inscrito_em: string | null;
  codigo: string | null;
  qtd_acompanhantes: number;
  qtd_extras: number;
  extra_autorizado_por: string | null;
  telefone: string | null;
  endereco: string | null;
  data_nascimento: string | null;
  qtd_espera: number;
  espera_desde: string | null;
  observacoes: string | null;
  incluido_manualmente: number;
};

export type Acompanhante = {
  id: number;
  aluno_id: number;
  ordem: number;
  nome: string;
  endereco: string;
  data_nascimento: string;
  telefone: string;
  situacao: 'confirmado' | 'espera';
};

/** Acompanhantes que todo formando pode levar. */
export const VAGAS_POR_ALUNO = 3;
/** Vagas a mais que uma família pode pedir pelo formulário (a 4ª pessoa). */
export const MAX_EXTRAS_PEDIDO = 1;
/** Lugares que cada aluno da lista reserva até se inscrever: ele e mais 4 acompanhantes. */
export const RESERVA_POR_ALUNO = 5;
/** Limite de pessoas por formatura quando a escola não tem um próprio. */
export const CAPACIDADE_PADRAO = 1000;

/**
 * Lugares sobrando na formatura (SQL, dois parâmetros: escola_id, escola_id).
 * Limite da escola (padrão 1000) menos o que está reservado: cada aluno ainda
 * não inscrito reserva 5 lugares (ele + 4); quem se inscreveu ocupa só o que
 * usou (ele + acompanhantes + extras). Quem leva menos deixa lugar sobrando.
 */
export const SQL_SALDO = `(SELECT COALESCE((SELECT capacidade FROM escolas WHERE id = ?), ${CAPACIDADE_PADRAO})
    - COALESCE(SUM(CASE WHEN inscrito_em IS NOT NULL THEN 1 + qtd_acompanhantes + qtd_extras ELSE ${RESERVA_POR_ALUNO} END), 0)
  FROM alunos WHERE escola_id = ?)`;

/**
 * Lugares sobrando que um pedido NOVO pode pegar (SQL, dois parâmetros: escola_id, escola_id):
 * o saldo menos o que a fila de espera já aguarda, para ninguém passar na frente
 * de quem pediu antes.
 */
export const SQL_SALDO_LIVRE = `(SELECT COALESCE((SELECT capacidade FROM escolas WHERE id = ?), ${CAPACIDADE_PADRAO})
    - COALESCE(SUM(CASE WHEN inscrito_em IS NOT NULL THEN 1 + qtd_acompanhantes + qtd_extras + qtd_espera ELSE ${RESERVA_POR_ALUNO} END), 0)
  FROM alunos WHERE escola_id = ?)`;

/**
 * Atende a fila de espera da formatura, por ordem de pedido, enquanto houver lugar
 * sobrando. Chamado sempre que alguém libera lugar (inscrição com menos
 * acompanhantes, cancelamento, ajuste da comissão, aumento do limite).
 * Cada passo lê e usa o saldo no mesmo comando, então dois pedidos simultâneos
 * não pegam o mesmo lugar. Devolve quantas vagas foram liberadas.
 */
export async function promoverFila(db: D1Database, escolaId: number): Promise<number> {
  const fila = (
    await db
      .prepare(
        'SELECT id, nome, qtd_espera FROM alunos WHERE escola_id = ? AND inscrito_em IS NOT NULL AND qtd_espera > 0 ORDER BY espera_desde, id'
      )
      .bind(escolaId)
      .all<{ id: number; nome: string; qtd_espera: number }>()
  ).results;
  let total = 0;
  for (const a of fila) {
    const antes = await db.prepare('SELECT qtd_espera FROM alunos WHERE id = ?').bind(a.id).first<{ qtd_espera: number }>();
    await db.batch([
      db.prepare(
        `UPDATE alunos SET
           extra_autorizado_por = COALESCE(extra_autorizado_por, 'Fila de espera (automático)'),
           qtd_extras = qtd_extras + MAX(0, MIN(qtd_espera, ${SQL_SALDO})),
           qtd_espera = qtd_espera - MAX(0, MIN(qtd_espera, ${SQL_SALDO}))
         WHERE id = ? AND inscrito_em IS NOT NULL`
      ).bind(escolaId, escolaId, escolaId, escolaId, a.id),
      db.prepare(
        `UPDATE acompanhantes SET situacao = 'confirmado'
         WHERE aluno_id = ? AND ordem <= (SELECT qtd_acompanhantes + qtd_extras FROM alunos WHERE id = ?)`
      ).bind(a.id, a.id),
      db.prepare('UPDATE alunos SET espera_desde = NULL WHERE id = ? AND qtd_espera = 0').bind(a.id),
    ]);
    const depois = await db.prepare('SELECT qtd_espera FROM alunos WHERE id = ?').bind(a.id).first<{ qtd_espera: number }>();
    const liberadas = (antes?.qtd_espera ?? 0) - (depois?.qtd_espera ?? 0);
    if (liberadas <= 0) break; // acabou o lugar sobrando
    total += liberadas;
    await registrarAuditoria(db, {
      acao: 'vaga_liberada_fila',
      aluno_id: a.id,
      escola_id: escolaId,
      detalhe: `${liberadas} vaga(s) liberada(s) automaticamente da fila de espera`,
    });
  }
  return total;
}

export async function acompanhantesDoAluno(db: D1Database, alunoId: number): Promise<Acompanhante[]> {
  const r = await db
    .prepare('SELECT * FROM acompanhantes WHERE aluno_id = ? ORDER BY ordem')
    .bind(alunoId)
    .all<Acompanhante>();
  return r.results;
}

/** Valida uma data de nascimento no formato do <input type=date> (AAAA-MM-DD). */
export function nascimentoValido(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const d = new Date(`${iso}T12:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return false;
  const ano = parseInt(m[1], 10);
  return ano >= 1900 && iso <= new Date().toISOString().slice(0, 10);
}

/** Aceita telefone brasileiro com DDD (10 ou 11 dígitos); devolve só os dígitos. */
export function limparTelefone(t: string): string | null {
  let d = t.replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}

/** 11987654321 -> (11) 98765-4321 */
export function formatarTelefone(t: string | null | undefined): string {
  if (!t) return '';
  const d = t.replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t;
}

export type Kpis = {
  total_lista: number;
  inscritos: number;
  ingressos: number;
  saldo: number;
  espera: number;
  familias_espera: number;
  capacidade: number;
  reservado: number;
};

export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(texto: string): string {
  return normalizar(texto)
    .replace(/[^a-z0-9 ]/g, '')
    .trim()
    .replace(/ /g, '-')
    .slice(0, 40);
}

const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function gerarCodigo(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let s = '';
  for (const b of bytes) s += ALFABETO_CODIGO[b % ALFABETO_CODIGO.length];
  return s;
}

export async function kpisEscola(db: D1Database, escolaId: number): Promise<Kpis> {
  const r = await db.prepare(
    `SELECT
       COUNT(*) AS total_lista,
       COALESCE(SUM(CASE WHEN inscrito_em IS NOT NULL THEN 1 ELSE 0 END), 0) AS inscritos,
       COALESCE(SUM(CASE WHEN inscrito_em IS NOT NULL THEN 1 + qtd_acompanhantes + qtd_extras ELSE 0 END), 0) AS ingressos,
       COALESCE(SUM(CASE WHEN inscrito_em IS NOT NULL THEN 1 + qtd_acompanhantes + qtd_extras ELSE ${RESERVA_POR_ALUNO} END), 0) AS reservado,
       COALESCE((SELECT capacidade FROM escolas WHERE id = ?), ${CAPACIDADE_PADRAO}) AS capacidade,
       COALESCE(SUM(CASE WHEN inscrito_em IS NOT NULL THEN qtd_espera ELSE 0 END), 0) AS espera,
       COALESCE(SUM(CASE WHEN inscrito_em IS NOT NULL AND qtd_espera > 0 THEN 1 ELSE 0 END), 0) AS familias_espera
     FROM alunos WHERE escola_id = ?`
  ).bind(escolaId, escolaId).first<Omit<Kpis, 'saldo'>>();
  const k = r ?? { total_lista: 0, inscritos: 0, ingressos: 0, reservado: 0, capacidade: CAPACIDADE_PADRAO, espera: 0, familias_espera: 0 };
  return { ...k, saldo: k.capacidade - k.reservado };
}

export async function registrarAuditoria(
  db: D1Database,
  dados: { usuario_id?: number | null; acao: string; aluno_id?: number | null; escola_id?: number | null; detalhe?: string | null }
): Promise<void> {
  await db.prepare(
    'INSERT INTO auditoria (usuario_id, acao, aluno_id, escola_id, detalhe) VALUES (?, ?, ?, ?, ?)'
  ).bind(dados.usuario_id ?? null, dados.acao, dados.aluno_id ?? null, dados.escola_id ?? null, dados.detalhe ?? null).run();
}

export async function lerConfig(db: D1Database, chave: string): Promise<string> {
  const r = await db.prepare('SELECT valor FROM config WHERE chave = ?').bind(chave).first<{ valor: string }>();
  return r?.valor ?? '';
}

export async function gravarConfig(db: D1Database, chave: string, valor: string): Promise<void> {
  await db.prepare(
    'INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor'
  ).bind(chave, valor).run();
}

/** 2026-12-18 -> 18/12/2026 (deixa passar qualquer outro formato). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** '2026-08-30 04:36:27' (UTC, como o SQLite grava) -> '30/08/2026 01:36' no horário de Brasília. */
export function dataHoraBrasilia(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T') + 'Z');
  if (isNaN(d.getTime())) return iso;
  const b = new Date(d.getTime() - 3 * 60 * 60 * 1000); // UTC-3, sem horário de verão
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(b.getUTCDate())}/${p(b.getUTCMonth() + 1)}/${b.getUTCFullYear()} ${p(b.getUTCHours())}:${p(b.getUTCMinutes())}`;
}

/** Agora no horário de Brasília (UTC-3, sem horário de verão), no formato 'AAAA-MM-DDTHH:MM'. */
export function agoraBrasilia(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

/**
 * Prazo de inscrição, em horário de Brasília. Aceita só a data ('2026-12-09': vale o
 * dia inteiro) ou data e hora ('2026-12-09T14:00': fecha nesse horário).
 */
export function prazoEncerrado(escola: Escola): boolean {
  const p = (escola.prazo_inscricao ?? '').trim().replace(' ', 'T');
  if (!p) return false;
  const agora = agoraBrasilia();
  if (p.length > 10) return agora >= p.slice(0, 16);
  return agora.slice(0, 10) > p;
}

/** '2026-12-09T14:00' -> '09/12/2026 às 14h'; '2026-12-09' -> '09/12/2026'. */
export function formatarPrazo(p: string | null | undefined): string {
  if (!p) return '';
  const data = formatarData(p);
  const hora = /T(\d{2}:\d{2})/.exec(p.replace(' ', 'T'));
  return hora ? `${data} às ${formatarHora(hora[1])}` : data;
}
