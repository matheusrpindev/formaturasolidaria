import { Hono } from 'hono';
import type { Env, SessUser } from '../auth';
import { type Escola, formatarCerimonia, formatarTelefone, lerConfig, normalizar } from '../db';

/**
 * Consulta rápida dos inscritos por link secreto, sem login (para a equipe na
 * entrada da cerimônia). Cada link é uma chave em config: 'consulta:<token>',
 * com os ids das escolas separados por vírgula. Apagar a chave desativa o link.
 */
export const consultaRoutes = new Hono<{ Bindings: Env; Variables: { usuario: SessUser | null } }>();

type Linha = {
  id: number;
  escola_id: number;
  nome: string;
  turma: string | null;
  telefone: string | null;
  endereco: string | null;
  codigo: string | null;
  qtd_acompanhantes: number;
  qtd_extras: number;
  qtd_espera: number;
};

const CSS = `
:root { --marinho:#01033E; --azul:#0033FF; --lilas:#817EFE; --lilas-claro:#EEEEFF; --cinza:#5B5E8C; --linha:#DCDCF5; --fundo:#F6F6FD; }
* { box-sizing: border-box; }
body { margin:0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background:var(--fundo); color:var(--marinho); }
header { background:var(--marinho); color:#fff; padding:18px 16px 16px; position:sticky; top:0; z-index:2; }
header .wrap { max-width:760px; margin:0 auto; }
header p { margin:0; font-size:12px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--lilas); }
header h1 { margin:4px 0 12px; font-size:20px; line-height:1.2; }
input[type=search] { width:100%; font:inherit; font-size:17px; padding:12px 14px; border-radius:10px; border:0; outline:3px solid transparent; }
input[type=search]:focus { outline-color:var(--lilas); }
.conta { margin:8px 0 0; font-size:13px; color:#fff; opacity:.8; letter-spacing:0; text-transform:none; font-weight:600; }
main { max-width:760px; margin:0 auto; padding:14px 16px 40px; }
.aviso { font-size:12px; color:var(--cinza); margin:0 0 12px; }
.card { background:#fff; border:1px solid var(--linha); border-radius:12px; padding:14px 16px; margin-bottom:10px; }
.card h2 { margin:0; font-size:17px; }
.card .sub { margin:2px 0 10px; font-size:13px; color:var(--cinza); font-weight:600; }
.pessoas { display:inline-block; background:var(--azul); color:#fff; border-radius:999px; padding:2px 10px; font-size:12px; font-weight:800; margin-left:6px; vertical-align:2px; }
dl { display:grid; grid-template-columns:96px 1fr; gap:4px 10px; margin:0; font-size:14px; }
dt { color:var(--cinza); font-weight:700; font-size:12px; text-transform:uppercase; letter-spacing:.04em; padding-top:2px; }
dd { margin:0; overflow-wrap:anywhere; }
dd a { color:var(--azul); font-weight:700; text-decoration:none; }
.codigo { font-family: ui-monospace, Menlo, monospace; font-weight:700; letter-spacing:.06em; }
.acomp { margin:0; padding-left:18px; }
.vazio { text-align:center; color:var(--cinza); padding:30px 0; font-weight:600; }
.espera { color:#9A6B00; font-weight:700; }
.turma { display:flex; justify-content:space-between; align-items:baseline; background:var(--marinho); color:#fff; border-radius:10px; padding:8px 14px; margin:18px 0 10px; font-weight:800; font-size:16px; }
.turma span { font-size:11px; color:var(--lilas); letter-spacing:.06em; text-transform:uppercase; }
.num { display:inline-block; min-width:34px; text-align:center; background:var(--lilas-claro); color:var(--azul); border-radius:8px; padding:2px 6px; font-weight:800; font-variant-numeric:tabular-nums; margin-right:8px; vertical-align:1px; font-size:15px; }
.num.novo { color:#9A6B00; background:#FFF4D6; font-size:11px; letter-spacing:.04em; text-transform:uppercase; }
`;

const JS = `
(function () {
  var campo = document.getElementById('q');
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
  var conta = document.getElementById('conta');
  var vazio = document.getElementById('vazio');
  function norm(s) { return s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase(); }
  function filtrar() {
    var termos = norm(campo.value).split(/\\s+/).filter(Boolean);
    var n = 0;
    cards.forEach(function (c) {
      var t = c.getAttribute('data-busca');
      var ok = termos.every(function (p) { return t.indexOf(p) >= 0; });
      c.hidden = !ok; if (ok) n++;
    });
    document.querySelectorAll('section[data-turma]').forEach(function (g) {
      g.hidden = !g.querySelector('.card:not([hidden])');
    });
    conta.textContent = termos.length ? n + ' de ' + cards.length + ' inscritos' : cards.length + ' inscritos';
    vazio.hidden = n > 0;
  }
  campo.addEventListener('input', filtrar);
  filtrar();
})();
`;

consultaRoutes.get('/consulta/:token', async (c) => {
  const token = c.req.param('token');
  if (!/^[a-z0-9]{16,64}$/.test(token)) return c.notFound();
  const ids = (await lerConfig(c.env.DB, `consulta:${token}`))
    .split(',')
    .map((s) => parseInt(s, 10))
    .filter((n) => !isNaN(n));
  if (ids.length === 0) return c.notFound();
  const marcas = ids.map(() => '?').join(',');
  const db = c.env.DB;
  const escolas = (await db.prepare(`SELECT * FROM escolas WHERE id IN (${marcas})`).bind(...ids).all<Escola>()).results;
  const alunos = (
    await db
      .prepare(
        `SELECT id, escola_id, nome, turma, telefone, endereco, codigo, qtd_acompanhantes, qtd_extras, qtd_espera
         FROM alunos WHERE escola_id IN (${marcas}) AND inscrito_em IS NOT NULL ORDER BY nome_busca`
      )
      .bind(...ids)
      .all<Linha>()
  ).results;
  const acomps = (
    await db
      .prepare(
        `SELECT c.aluno_id, c.nome, c.situacao FROM acompanhantes c JOIN alunos a ON a.id = c.aluno_id
         WHERE a.escola_id IN (${marcas}) ORDER BY c.aluno_id, c.ordem`
      )
      .bind(...ids)
      .all<{ aluno_id: number; nome: string; situacao: string }>()
  ).results;
  const porAluno = new Map<number, { nome: string; situacao: string }[]>();
  for (const a of acomps) {
    if (!porAluno.has(a.aluno_id)) porAluno.set(a.aluno_id, []);
    porAluno.get(a.aluno_id)!.push(a);
  }
  // Numeração de referência congelada (a mesma do PDF impresso): 'consulta_ref:<escola_id>' -> {aluno_id: '01'}.
  const refs = new Map<number, string>();
  for (const id of ids) {
    try {
      const m = JSON.parse((await lerConfig(db, `consulta_ref:${id}`)) || '{}') as Record<string, string>;
      for (const [k, v] of Object.entries(m)) refs.set(Number(k), v);
    } catch {
      /* sem numeração para esta escola */
    }
  }
  const ordemTurma = (t: string | null) => t ?? 'zzz';
  const grupos = new Map<string, Linha[]>();
  for (const a of [...alunos].sort((x, y) => ordemTurma(x.turma).localeCompare(ordemTurma(y.turma), 'pt-BR', { numeric: true }))) {
    const chave = `${a.escola_id}|${a.turma ?? 'Turma não informada'}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(a);
  }
  for (const lista of grupos.values()) {
    lista.sort((x, y) => {
      const rx = refs.get(x.id), ry = refs.get(y.id);
      if (rx && ry) return rx.localeCompare(ry, 'pt-BR', { numeric: true });
      if (rx) return -1;
      if (ry) return 1;
      return normalizar(x.nome).localeCompare(normalizar(y.nome), 'pt-BR');
    });
  }
  const temRefs = refs.size > 0;
  const titulo = escolas.length === 1 ? escolas[0].nome : 'Formandos inscritos';
  const quando = escolas
    .filter((e) => e.data_cerimonia)
    .map((e) => formatarCerimonia(e))
    .join(' · ');

  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
  return c.html(
    '<!doctype html>' +
      (
        <html lang="pt-BR">
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            <meta name="robots" content="noindex, nofollow" />
            <title>Consulta de inscritos</title>
            <style dangerouslySetInnerHTML={{ __html: CSS }} />
          </head>
          <body>
            <header>
              <div class="wrap">
                <p>Formatura Solidária · consulta de inscritos</p>
                <h1>
                  {titulo}
                  {quando ? ` · ${quando}` : ''}
                </h1>
                <input id="q" type="search" placeholder="Buscar por nome, acompanhante, código ou telefone" autocomplete="off" autofocus />
                <p class="conta" id="conta"></p>
              </div>
            </header>
            <main>
              <p class="aviso">Dados pessoais de alunos, inclusive menores de idade. Uso exclusivo da organização: não compartilhe este link.</p>
              {[...grupos.entries()].map(([chave, doGrupo]) => (
                <section data-turma={chave}>
                  <div class="turma">
                    {chave.split('|')[1]}
                    <span>
                      {doGrupo.length} inscrito{doGrupo.length === 1 ? '' : 's'}
                    </span>
                  </div>
              {doGrupo.map((a) => {
                const lista = porAluno.get(a.id) ?? [];
                const ref = refs.get(a.id);
                const pessoas = 1 + a.qtd_acompanhantes + a.qtd_extras;
                const busca = normalizar(
                  [a.nome, a.turma ?? '', a.codigo ?? '', (a.telefone ?? '').replace(/\D/g, ''), ...lista.map((x) => x.nome)].join(' ')
                ).toLowerCase();
                return (
                  <article class="card" data-busca={busca}>
                    <h2>
                      {ref ? <span class="num">{ref}</span> : temRefs ? <span class="num novo">fora do PDF</span> : null}
                      {a.nome}
                      <span class="pessoas">
                        {pessoas} {pessoas === 1 ? 'pessoa' : 'pessoas'}
                      </span>
                    </h2>
                    <p class="sub">
                      {a.turma ?? 'Turma não informada'}
                      {escolas.length > 1 ? ` · ${escolas.find((e) => e.id === a.escola_id)?.nome ?? ''}` : ''}
                    </p>
                    <dl>
                      <dt>Telefone</dt>
                      <dd>{a.telefone ? <a href={`tel:+55${a.telefone.replace(/\D/g, '')}`}>{formatarTelefone(a.telefone)}</a> : '—'}</dd>
                      <dt>Endereço</dt>
                      <dd>{a.endereco || '—'}</dd>
                      <dt>Acompanh.</dt>
                      <dd>
                        {lista.filter((x) => x.situacao === 'confirmado').length === 0 ? (
                          pessoas > 1 ? `${pessoas - 1} sem ficha` : 'nenhum'
                        ) : (
                          <ol class="acomp">
                            {lista
                              .filter((x) => x.situacao === 'confirmado')
                              .map((x) => (
                                <li>{x.nome}</li>
                              ))}
                          </ol>
                        )}
                        {(() => {
                          const n = lista.filter((x) => x.situacao === 'confirmado').length;
                          return n > 0 && pessoas - 1 > n ? <div>+{pessoas - 1 - n} sem ficha</div> : null;
                        })()}
                        {a.qtd_espera > 0 && <div class="espera">+{a.qtd_espera} na fila de espera (ainda sem ingresso)</div>}
                      </dd>
                      <dt>Código</dt>
                      <dd class="codigo">{a.codigo}</dd>
                    </dl>
                  </article>
                );
              })}
                </section>
              ))}
              <p class="vazio" id="vazio" hidden>
                Nenhum inscrito com esse nome.
              </p>
            </main>
            <script dangerouslySetInnerHTML={{ __html: JS }} />
          </body>
        </html>
      )
  );
});
