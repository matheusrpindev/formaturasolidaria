import { Hono } from 'hono';
import type { Env, SessUser } from '../auth';
import { FaixaPagina, IconeBusca, JS_OPCOES, Layout, Msg } from '../ui';
import {
  type Aluno,
  type Escola,
  MAX_EXTRAS_PEDIDO,
  RESERVA_POR_ALUNO,
  SQL_SALDO_LIVRE,
  VAGAS_POR_ALUNO,
  acompanhantesDoAluno,
  condicaoBusca,
  promoverFila,
  formatarCerimonia,
  formatarData,
  formatarTelefone,
  partesCerimonia,
  limparTelefone,
  nascimentoValido,
  gerarCodigo,
  lerConfig,
  normalizar,
  formatarPrazo,
  prazoEncerrado,
  registrarAuditoria,
} from '../db';

type Ctx = { Bindings: Env; Variables: { usuario: SessUser | null } };

export const publicRoutes = new Hono<Ctx>();

const IconeWhats = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.17 8.17 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.25-8.24 2.2 0 4.27.86 5.83 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23Zm4.52-6.16c-.25-.13-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.78.97-.15.16-.29.18-.53.06-.25-.13-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.71-.14-.25-.01-.38.11-.5.11-.11.25-.29.37-.44.13-.15.17-.25.25-.41.08-.17.04-.31-.02-.44-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.42h-.47c-.16 0-.43.06-.65.31-.22.24-.86.84-.86 2.05s.88 2.38 1 2.54c.12.17 1.73 2.65 4.2 3.71.59.25 1.04.4 1.4.52.59.19 1.12.16 1.55.1.47-.07 1.47-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.06-.11-.22-.17-.47-.29Z" />
  </svg>
);

/** 'A|B|C' -> 'A, B e C', em ordem de série (9º antes de 12º e de 3º do médio). */
function listaTurmas(t: string): string {
  const ts = t.split('|').filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  return ts.length > 1 ? `${ts.slice(0, -1).join(', ')} e ${ts[ts.length - 1]}` : ts[0] ?? '';
}

// ---------- Página inicial ----------
publicRoutes.get('/', async (c) => {
  const escolas = await c.env.DB.prepare(
    `SELECT e.*, (SELECT GROUP_CONCAT(turma, '|') FROM (SELECT DISTINCT turma FROM alunos WHERE escola_id = e.id AND turma IS NOT NULL ORDER BY turma)) AS turmas
     FROM escolas e WHERE e.status = 'ativa' ORDER BY e.data_cerimonia IS NULL, e.data_cerimonia, e.nome`
  ).all<Escola & { turmas: string | null }>();
  const total = escolas.results.length;

  return c.html(
    <Layout titulo="Início" usuario={c.get('usuario')} topoSobre>
      <section class="hero-video">
        {/* Vídeo em loop, sem som. Para trocar, substitua public/video/hero.mp4 e hero.jpg. */}
        <video
          class="hero-bg"
          autoplay
          muted
          loop
          playsinline
          preload="auto"
          poster="/video/hero.jpg"
          aria-hidden="true"
        >
          <source src="/video/hero.mp4" type="video/mp4" />
        </video>
        <div class="hero-veu" />
        <div class="hero-conteudo">
          <p class="hero-sobre">
            Projeto social · Alto Tietê
            <br />
            {total > 0 ? `${total} escola${total === 1 ? '' : 's'}` : 'Próxima edição em breve'}
          </p>
          <h1 class="hero-logo">
            <img src="/marca/horizontal-branco.svg" alt="Formatura Solidária" width="620" height="264" />
          </h1>
          <div class="hero-linhas">
            <p>A formatura é gratuita.</p>
            <p>O ingresso é 1 litro de leite.</p>
            <p>Todo o leite arrecadado vira doação.</p>
          </div>
          <div class="hero-acoes">
            <a class="botao botao-branco" href="#escolas">
              Encontrar minha escola
            </a>
          </div>
        </div>
      </section>
      <script
        dangerouslySetInnerHTML={{
          __html:
            "if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches){var v=document.querySelector('.hero-bg');if(v){v.removeAttribute('autoplay');v.pause();}}",
        }}
      />

      <section class="secao" id="como">
        <div class="secao-cabeca">
          <p class="kicker">Como funciona</p>
          <h2>Três passos até a cerimônia</h2>
        </div>
        <div class="grade grade-3">
          <div class="passo">
            <span class="n">01</span>
            <h3>Ache a sua escola</h3>
            <p>Escolha a escola na lista abaixo e busque o seu nome entre os formandos.</p>
          </div>
          <div class="passo">
            <span class="n">02</span>
            <h3>Diga quem vai com você</h3>
            <p>Ache o seu nome, preencha os seus dados e os de quem vai com você — até 3 acompanhantes.</p>
          </div>
          <div class="passo">
            <span class="n">03</span>
            <h3>Leve 1 litro de leite por pessoa</h3>
            <p>No dia da formatura, cada pessoa leva 1 litro de leite e deposita na caixa da escola. Esse é o ingresso.</p>
          </div>
        </div>
      </section>

      <section class="secao" id="escolas">
        <div class="secao-cabeca">
          <p class="kicker">{total === 0 ? 'Em breve' : 'Escolas e datas'}</p>
          <h2>Escolas participantes</h2>
          {total > 0 && <p>Clique na sua escola para buscar o seu nome na lista de formandos.</p>}
        </div>
        {total === 0 ? (
          <p class="ajuda">
            As escolas desta edição serão publicadas aqui em breve. Acompanhe pela direção da sua
            escola.
          </p>
        ) : (
          <div class="escolas-lista">
            {escolas.results.map((e) => (
              <a class="escola-card" href={`/e/${e.slug}`}>
                {(() => {
                  const d = partesCerimonia(e);
                  return d ? (
                    <div class="folhinha" aria-label={`Formatura ${formatarCerimonia(e)}`}>
                      <b>{d.dia}</b>
                      <span>{d.mes}</span>
                      <small>{d.semana}</small>
                    </div>
                  ) : null;
                })()}
                <div class="escola-info">
                  <h3>
                    {e.nome}
                    {e.subtitulo && <span class="segmento">{e.subtitulo}</span>}
                  </h3>
                  {e.turmas && (
                    <div class="turmas-dia">Turmas: {listaTurmas(e.turmas)}</div>
                  )}
                  <div class="meta">
                    {e.data_cerimonia && (
                      <span class="data-cerimonia">
                        Formatura {formatarCerimonia(e)}
                      </span>
                    )}
                    {e.prazo_inscricao ? ` · inscrições até ${formatarPrazo(e.prazo_inscricao)}` : ''}
                  </div>
                </div>
                <div class="seta">
                  <b>Buscar meu nome</b> <span>→</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>

      <section class="secao secao-final">
        <div class="faixa-verde">
          <div class="num">
            1 L
            <small>de leite por pessoa</small>
          </div>
          <div>
            <p class="kicker">Para onde vai o leite</p>
            <h2>O ingresso vira doação</h2>
            <p>
              Todo o leite recolhido na entrada da cerimônia vira doação: uma parte fica com a
              comunidade escolar da própria escola, e o restante vai para famílias em situação de
              vulnerabilidade social.
            </p>
          </div>
        </div>
      </section>
    </Layout>
  );
});

// ---------- Página da escola: busca do nome ----------
publicRoutes.get('/e/:slug', async (c) => {
  const escola = await c.env.DB.prepare('SELECT * FROM escolas WHERE slug = ?')
    .bind(c.req.param('slug'))
    .first<Escola>();
  if (!escola || escola.status !== 'ativa') return c.notFound();

  const q = (c.req.query('q') ?? '').trim();
  let resultados: Aluno[] = [];
  // Se não achar aqui, procura nas outras formaturas da mesma escola (ex.: o outro dia do Homero).
  let outroDia: { nome: string; turma: string | null; slug: string; data_cerimonia: string | null; subtitulo: string | null }[] = [];
  const cond = q.length >= 3 ? condicaoBusca(q) : null;
  if (cond) {
    const r = await c.env.DB.prepare(
      `SELECT * FROM alunos WHERE escola_id = ? AND ${cond.sql} ORDER BY nome LIMIT 25`
    )
      .bind(escola.id, ...cond.binds)
      .all<Aluno>();
    resultados = r.results;
    if (resultados.length === 0) {
      outroDia = (
        await c.env.DB.prepare(
          `SELECT a.nome, a.turma, e.slug, e.data_cerimonia, e.subtitulo FROM alunos a JOIN escolas e ON e.id = a.escola_id
           WHERE e.status = 'ativa' AND e.id != ? AND e.nome = ? AND ${cond.sql.replace(/nome_busca/g, 'a.nome_busca')}
           ORDER BY a.nome LIMIT 10`
        ).bind(escola.id, escola.nome, ...cond.binds).all<any>()
      ).results;
    }
  }
  const encerrado = prazoEncerrado(escola);
  const temLista = !!(await c.env.DB.prepare('SELECT 1 FROM alunos WHERE escola_id = ? LIMIT 1').bind(escola.id).first());

  return c.html(
    <Layout
      titulo={escola.nome}
      usuario={c.get('usuario')}
      descricao={`Inscrição na Formatura Solidária da ${escola.nome}. O ingresso é 1 litro de leite por pessoa, entregue no dia da cerimônia.`}
    >
      <FaixaPagina
        estreito
        voltar={{ href: '/', texto: 'Todas as escolas' }}
        kicker={
          escola.data_cerimonia
            ? `Formatura de ${formatarData(escola.data_cerimonia).slice(0, 5)} · ${escola.subtitulo ?? `Edição ${escola.edicao}`}`
            : `Formatura Solidária · Edição ${escola.edicao}`
        }
        titulo={escola.nome}
        lead={[
          escola.data_cerimonia ? `Formatura ${formatarCerimonia(escola, true)}.` : '',
          escola.prazo_inscricao && !encerrado
            ? `Inscrições até ${formatarPrazo(escola.prazo_inscricao)} · busque o seu nome na lista de formandos.`
            : 'Busque o seu nome na lista de formandos para confirmar a sua inscrição.',
        ].filter(Boolean).join(' ')}
      />
      <main class="wrap wrap-estreito">
        <div class="cartao cartao-destaque puxa-cima">
          {!temLista ? (
            <Msg tipo="aviso">
              A lista de formandos desta escola ainda não foi publicada. Volte em breve para fazer a sua
              inscrição.
            </Msg>
          ) : encerrado ? (
            <Msg tipo="aviso">
              As inscrições desta escola foram encerradas em {formatarPrazo(escola.prazo_inscricao)}. Fale com a
              comissão de formatura da sua escola.
            </Msg>
          ) : (
            <>
              <label for="q" style="margin-top:0">
                Seu nome completo
              </label>
              <form class="busca-form busca-grande" method="get" action={`/e/${escola.slug}`}>
                <div class="busca-caixa">
                  <IconeBusca />
                  <input
                    id="q"
                    type="text"
                    name="q"
                    value={q}
                    placeholder="Ex.: Maria Silva"
                    minlength={3}
                    required
                    autocomplete="name"
                  />
                </div>
                <button class="botao" type="submit">
                  Buscar
                </button>
              </form>
              <p class="ajuda">
                Digite pelo menos 3 letras. Não precisa de acento nem do nome inteiro.
              </p>
            </>
          )}
        </div>

        {q.length >= 3 && !encerrado && temLista && (
          <div class="cartao">
            <h2>
              {resultados.length === 0 && outroDia.length > 0
                ? 'Seu nome está em outro dia'
                : resultados.length === 0
                ? 'Nenhum nome encontrado'
                : `${resultados.length} resultado${resultados.length === 1 ? '' : 's'} para "${q}"`}
            </h2>
            {resultados.length === 0 && outroDia.length > 0 ? (
              <div class="outro-dia">
                <Msg tipo="aviso">
                  Este nome não está na formatura deste dia, mas encontramos na formatura de{' '}
                  <b>
                    {formatarData(outroDia[0].data_cerimonia).slice(0, 5)}
                    {outroDia[0].subtitulo ? ` (${outroDia[0].subtitulo})` : ''}
                  </b>
                  :
                </Msg>
                <div class="lista">
                  {outroDia.map((a) => (
                    <div class="resultado">
                      <div>
                        <div class="nome">{a.nome}</div>
                        <div class="turma">
                          {a.turma ?? 'Turma não informada'} · formatura de {formatarData(a.data_cerimonia).slice(0, 5)}
                        </div>
                      </div>
                      <a class="botao botao-verde botao-min" href={`/e/${a.slug}?q=${encodeURIComponent(q)}`}>
                        Ir para o dia certo
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            ) : resultados.length === 0 ? (
              <Msg tipo="aviso">
                Não achamos "{q}" na lista desta escola. Tente outra parte do nome. Se você é
                formando e não aparece, procure a comissão de formatura da escola.
              </Msg>
            ) : (
              <div class="lista">
                {resultados.map((a) => (
                  <div class="resultado">
                    <div>
                      <div class="nome">{a.nome}</div>
                      <div class="turma">{a.turma ?? 'Turma não informada'}</div>
                    </div>
                    {a.inscrito_em ? (
                      <span class="etiqueta etiqueta-verde">Inscrito ✓</span>
                    ) : (
                      <a class="botao botao-verde botao-min" href={`/e/${escola.slug}/inscrever/${a.id}`}>
                        Sou eu
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </Layout>
  );
});

// ---------- Formulário de inscrição ----------
async function carregarAlunoDaEscola(c: any): Promise<{ escola: Escola; aluno: Aluno } | null> {
  const escola = await c.env.DB.prepare('SELECT * FROM escolas WHERE slug = ?')
    .bind(c.req.param('slug'))
    .first<Escola>();
  if (!escola || escola.status !== 'ativa') return null;
  const aluno = await c.env.DB.prepare('SELECT * FROM alunos WHERE id = ? AND escola_id = ?')
    .bind(parseInt(c.req.param('id'), 10), escola.id)
    .first<Aluno>();
  if (!aluno) return null;
  return { escola, aluno };
}

const OPCOES_ACOMP = [
  { valor: '0', titulo: '0', rotulo: 'só eu' },
  { valor: '1', titulo: '1', rotulo: 'pessoa' },
  { valor: '2', titulo: '2', rotulo: 'pessoas' },
  { valor: '3', titulo: '3', rotulo: 'pessoas' },
  { valor: 'mais', titulo: '4', rotulo: 'se houver vaga' },
];
const MAX_FICHAS = VAGAS_POR_ALUNO + MAX_EXTRAS_PEDIDO;

type Valores = Record<string, string>;

// Mostra só as fichas dos acompanhantes escolhidos. Fichas escondidas ficam
// desativadas, então o navegador não as valida nem as envia.
const JS_FICHAS = `
(function () {
  function atualizar() {
    var r = document.querySelector('input[name="qtd_acompanhantes"]:checked');
    var mais = !!r && r.value === 'mais';
    var pedido = document.querySelector('[data-pedido-extra]');
    if (pedido) { pedido.hidden = !mais; pedido.disabled = !mais; }
    var sel = document.querySelector('[name="qtd_extras_pedido"]');
    var n = !r ? 0 : mais ? 3 + (sel ? parseInt(sel.value, 10) || 0 : 0) : parseInt(r.value, 10);
    var fichas = document.querySelectorAll('fieldset[data-acomp]');
    for (var i = 0; i < fichas.length; i++) {
      var ligada = parseInt(fichas[i].getAttribute('data-acomp'), 10) <= n;
      fichas[i].hidden = !ligada;
      fichas[i].disabled = !ligada;
    }
    var mesmos = document.querySelectorAll('input[data-mesmo]');
    for (var j = 0; j < mesmos.length; j++) {
      var campo = document.getElementById(mesmos[j].getAttribute('data-mesmo'));
      if (!campo) continue;
      var caixa = campo.closest('.campo-endereco');
      if (caixa) caixa.hidden = mesmos[j].checked;
      campo.disabled = mesmos[j].checked;
    }
  }
  document.addEventListener('change', atualizar);
  atualizar();
})();
`;

const hoje = () => new Date().toISOString().slice(0, 10);

/** Lê e valida os dados de uma pessoa do formulário (formando ou acompanhante). */
function lerPessoa(v: Valores, erros: string[], prefixo: string, rotulo: string, comNome: boolean, enderecoFormando?: string) {
  const nome = (v[`${prefixo}_nome`] ?? '').replace(/\s+/g, ' ').slice(0, 120);
  const nascimento = v[`${prefixo}_nascimento`] ?? '';
  const telefone = limparTelefone(v[`${prefixo}_telefone`] ?? '');
  const mesmo = v[`${prefixo}_mesmo`] === '1' && enderecoFormando !== undefined;
  const endereco = mesmo ? enderecoFormando! : (v[`${prefixo}_endereco`] ?? '').replace(/\s+/g, ' ').slice(0, 200);
  if (comNome && nome.length < 3) erros.push(`${rotulo}: informe o nome completo.`);
  if (!nascimentoValido(nascimento)) erros.push(`${rotulo}: informe uma data de nascimento válida.`);
  if (!telefone) erros.push(`${rotulo}: informe o telefone com DDD, por exemplo (11) 91234-5678.`);
  if (endereco.length < 5) erros.push(`${rotulo}: informe o endereço (rua, número e bairro).`);
  return { nome, nascimento, telefone: telefone ?? '', endereco };
}

const CamposPessoa = (p: { prefixo: string; v: Valores; comNome?: boolean; mesmoEndereco?: boolean }) => {
  const id = (c: string) => `${p.prefixo}_${c}`;
  return (
    <>
      {p.comNome && (
        <>
          <label for={id('nome')}>Nome completo</label>
          <input id={id('nome')} type="text" name={id('nome')} value={p.v[id('nome')] ?? ''} required minlength={3} maxlength={120} autocomplete="off" />
        </>
      )}
      <div class="duas-col">
        <div>
          <label for={id('nascimento')}>Data de nascimento</label>
          <input id={id('nascimento')} type="date" name={id('nascimento')} value={p.v[id('nascimento')] ?? ''} min="1900-01-01" max={hoje()} required />
        </div>
        <div>
          <label for={id('telefone')}>Telefone / WhatsApp</label>
          <input id={id('telefone')} type="tel" inputmode="tel" name={id('telefone')} value={p.v[id('telefone')] ?? ''} placeholder="(11) 9XXXX-XXXX" required maxlength={20} />
        </div>
      </div>
      {p.mesmoEndereco && (
        <label class="check-linha">
          <input type="checkbox" name={id('mesmo')} value="1" data-mesmo={id('endereco')} checked={p.v[id('mesmo')] === '1'} />
          <span>Mora no mesmo endereço que o formando</span>
        </label>
      )}
      <div class="campo-endereco">
        <label for={id('endereco')}>Endereço</label>
        <input id={id('endereco')} type="text" name={id('endereco')} value={p.v[id('endereco')] ?? ''} placeholder="Rua, número, bairro e cidade" required minlength={5} maxlength={200} autocomplete={p.comNome ? 'off' : 'street-address'} />
      </div>
    </>
  );
};

const FormInscricao = (p: { escola: Escola; aluno: Aluno; erros?: string[]; valores?: Valores; usuario: SessUser | null }) => {
  const v = p.valores ?? {};
  const escolha = v['qtd_acompanhantes'] ?? '';
  const mais = escolha === 'mais';
  const pedido = Math.min(MAX_EXTRAS_PEDIDO, Math.max(1, parseInt(v['qtd_extras_pedido'] ?? '1', 10) || 1));
  const qtd = mais ? VAGAS_POR_ALUNO + pedido : parseInt(escolha, 10);
  return (
    <Layout titulo="Inscrição" usuario={p.usuario}>
      <FaixaPagina
        estreito
        voltar={{ href: `/e/${p.escola.slug}`, texto: 'Não sou eu, voltar' }}
        kicker={p.escola.data_cerimonia ? `${p.escola.nome} · ${formatarData(p.escola.data_cerimonia).slice(0, 5)}${p.escola.subtitulo ? ` · ${p.escola.subtitulo}` : ''}` : p.escola.nome}
        titulo={p.aluno.nome}
        lead={`${p.aluno.turma ?? 'Turma não informada'} · falta pouco para confirmar a sua vaga.`}
      />
      <main class="wrap wrap-estreito">
        <div class="cartao cartao-destaque puxa-cima">
          {p.erros && p.erros.length > 0 && (
            <Msg tipo="erro">
              {p.erros.length === 1 ? (
                p.erros[0]
              ) : (
                <>
                  Confira estes campos:
                  <ul class="lista-erros">
                    {p.erros.map((e) => (
                      <li>{e}</li>
                    ))}
                  </ul>
                </>
              )}
            </Msg>
          )}
          <form method="post" action={`/e/${p.escola.slug}/inscrever/${p.aluno.id}`}>
            <fieldset class="ficha">
              <legend>Seus dados</legend>
              <p class="ajuda ficha-nome">
                Nome: <b>{p.aluno.nome}</b> <span>(como veio da lista da escola)</span>
              </p>
              <CamposPessoa prefixo="aluno" v={v} />
            </fieldset>

            <label style="margin-top:28px">Quantos acompanhantes você vai levar?</label>
            <div class="opcoes">
              {OPCOES_ACOMP.map((o) => (
                <label class={escolha === o.valor ? 'opcao marcada' : 'opcao'}>
                  <input type="radio" name="qtd_acompanhantes" value={o.valor} required checked={escolha === o.valor} />
                  <b>{o.titulo}</b>
                  <span>{o.rotulo}</span>
                </label>
              ))}
            </div>
            <p class="ajuda">
              Todo formando tem direito a até 3 acompanhantes. Precisa de um 4º? Escolha “4”.
            </p>

            <fieldset class="pedido-extra" data-pedido-extra hidden={!mais} disabled={!mais}>
              <input type="hidden" name="qtd_extras_pedido" value="1" />
              <p class="ajuda" style="margin:0">
                O 4º acompanhante depende de vaga: cada formatura tem limite de pessoas, e a vaga a mais vem
                de quem leva menos acompanhantes. Se houver vaga, ela já fica com você. Se não houver agora,
                o pedido fica na fila e, se alguém levar menos acompanhantes, a vaga é liberada para você
                automaticamente, por ordem de pedido.
              </p>
            </fieldset>

            {Array.from({ length: MAX_FICHAS }, (_, k) => k + 1).map((i) => {
              const ligada = !isNaN(qtd) && i <= qtd;
              return (
                <fieldset class="ficha" data-acomp={String(i)} hidden={!ligada} disabled={!ligada}>
                  <legend>
                    Acompanhante {i}
                    {i > VAGAS_POR_ALUNO ? ' · vaga a mais' : ''}
                  </legend>
                  <CamposPessoa prefixo={`acomp${i}`} v={v} comNome mesmoEndereco />
                </fieldset>
              );
            })}

            <label class="concordo">
              <input type="checkbox" name="confirmo" value="1" required />
              <span>
                Confirmo que sou {p.aluno.nome} (ou responsável), que os dados acima estão corretos
                e que cada pessoa leva 1 litro de leite no dia da formatura.
              </span>
            </label>

            <div class="linha-acoes">
              <button class="botao botao-verde botao-largo" type="submit">
                Confirmar minha inscrição
              </button>
            </div>
          </form>
        </div>
      </main>
      <script dangerouslySetInnerHTML={{ __html: JS_OPCOES + JS_FICHAS }} />
    </Layout>
  );
};

publicRoutes.get('/e/:slug/inscrever/:id', async (c) => {
  const dados = await carregarAlunoDaEscola(c);
  if (!dados) return c.notFound();
  if (prazoEncerrado(dados.escola)) return c.redirect(`/e/${dados.escola.slug}`);
  if (dados.aluno.inscrito_em) {
    return c.html(
      <Layout titulo="Já inscrito" usuario={c.get('usuario')}>
        <main class="wrap wrap-estreito">
          <div class="cartao cartao-azul">
            <h1>Este nome já está inscrito</h1>
            <p>
              {dados.aluno.nome} já tem inscrição confirmada. Se foi você, está tudo certo! Se você
              não fez essa inscrição, procure a comissão de formatura da escola.
            </p>
            <div class="linha-acoes">
              <a class="botao botao-borda" href={`/e/${dados.escola.slug}`}>
                Voltar para a busca
              </a>
            </div>
          </div>
        </main>
      </Layout>
    );
  }
  return c.html(<FormInscricao escola={dados.escola} aluno={dados.aluno} usuario={c.get('usuario')} />);
});

publicRoutes.post('/e/:slug/inscrever/:id', async (c) => {
  const dados = await carregarAlunoDaEscola(c);
  if (!dados) return c.notFound();
  const { escola, aluno } = dados;
  if (prazoEncerrado(escola)) return c.redirect(`/e/${escola.slug}`);
  if (aluno.inscrito_em) return c.redirect(`/e/${escola.slug}/inscrever/${aluno.id}`);

  const corpo = await c.req.parseBody();
  const v: Valores = {};
  for (const [k, val] of Object.entries(corpo)) if (typeof val === 'string') v[k] = val.trim();

  const erros: string[] = [];
  const pessoa = (prefixo: string, rotulo: string, comNome: boolean, enderecoFormando?: string) =>
    lerPessoa(v, erros, prefixo, rotulo, comNome, enderecoFormando);

  const formando = pessoa('aluno', 'Seus dados', false);
  const escolha = v['qtd_acompanhantes'] ?? '';
  let qtd = parseInt(escolha, 10); // acompanhantes dentro do direito (0 a 3)
  let pedido = 0; // vagas a mais pedidas
  if (escolha === 'mais') {
    qtd = VAGAS_POR_ALUNO;
    pedido = parseInt(v['qtd_extras_pedido'] ?? '', 10);
    if (isNaN(pedido) || pedido < 1 || pedido > MAX_EXTRAS_PEDIDO) {
      erros.push('Pedido de vaga a mais inválido. Escolha de novo quantos acompanhantes vai levar.');
      pedido = 0;
    }
  }
  const acomps: ReturnType<typeof pessoa>[] = [];
  if (isNaN(qtd) || qtd < 0 || qtd > VAGAS_POR_ALUNO) {
    erros.push('Escolha quantos acompanhantes vai levar.');
  } else {
    for (let i = 1; i <= qtd + pedido; i++) acomps.push(pessoa(`acomp${i}`, `Acompanhante ${i}`, true, formando.endereco));
  }
  if (erros.length > 0) {
    return c.html(
      <FormInscricao escola={escola} aluno={aluno} usuario={c.get('usuario')} erros={erros} valores={v} />
    );
  }

  // Tudo numa transação: a inscrição só vale se este pedido marcou o aluno,
  // e as fichas só entram se o código gravado for o deste pedido.
  const codigo = gerarCodigo();
  const db = c.env.DB;
  const devolve = RESERVA_POR_ALUNO - (1 + qtd); // lugares da reserva que este aluno não vai usar
  const resultados = await db.batch([
    // Vaga a mais: o aluno ainda conta com a reserva cheia (ele + 4) no saldo; ao se
    // inscrever com ele + qtd, devolve a diferença. Concede o que couber nas vagas
    // livres da formatura (já descontada a fila de espera), no mesmo comando.
    db.prepare(
      `UPDATE alunos SET inscrito_em = datetime('now'), qtd_acompanhantes = ?, telefone = ?, endereco = ?,
         data_nascimento = ?, codigo = ?,
         qtd_extras = MAX(0, MIN(?, ${SQL_SALDO_LIVRE} + ?)),
         qtd_espera = ? - MAX(0, MIN(?, ${SQL_SALDO_LIVRE} + ?)),
         espera_desde = CASE WHEN ? > MAX(0, MIN(?, ${SQL_SALDO_LIVRE} + ?)) THEN datetime('now') END,
         extra_autorizado_por = CASE WHEN MAX(0, MIN(?, ${SQL_SALDO_LIVRE} + ?)) > 0 THEN 'Vaga disponível (automático)' END
       WHERE id = ? AND inscrito_em IS NULL`
    ).bind(
      qtd, formando.telefone, formando.endereco, formando.nascimento, codigo,
      pedido, escola.id, escola.id, devolve,
      pedido, pedido, escola.id, escola.id, devolve,
      pedido, pedido, escola.id, escola.id, devolve,
      pedido, escola.id, escola.id, devolve,
      aluno.id
    ),
    db.prepare(
      'DELETE FROM acompanhantes WHERE aluno_id = ? AND EXISTS (SELECT 1 FROM alunos WHERE id = ? AND codigo = ?)'
    ).bind(aluno.id, aluno.id, codigo),
    ...acomps.map((a, i) =>
      db.prepare(
        `INSERT INTO acompanhantes (aluno_id, ordem, nome, endereco, data_nascimento, telefone, situacao)
         SELECT ?, ?, ?, ?, ?, ?,
           CASE WHEN ? <= qtd_acompanhantes + qtd_extras THEN 'confirmado' ELSE 'espera' END
         FROM alunos WHERE id = ? AND codigo = ?`
      ).bind(aluno.id, i + 1, a.nome, a.endereco, a.nascimento, a.telefone, i + 1, aluno.id, codigo)
    ),
  ]);
  if (!resultados[0].meta.changes) return c.redirect(`/e/${escola.slug}/inscrever/${aluno.id}`);

  await registrarAuditoria(db, {
    acao: 'inscricao_publica',
    aluno_id: aluno.id,
    escola_id: escola.id,
    detalhe: pedido > 0 ? `${qtd} acompanhante(s) + pediu ${pedido} vaga(s) a mais` : `${qtd} acompanhante(s)`,
  });
  // Quem levou menos libera lugar: a fila de espera é atendida na hora.
  await promoverFila(db, escola.id);
  return c.redirect(`/c/${codigo}`);
});

// ---------- Confirmação ----------
publicRoutes.get('/c/:codigo', async (c) => {
  const aluno = await c.env.DB.prepare('SELECT * FROM alunos WHERE codigo = ?')
    .bind(c.req.param('codigo'))
    .first<Aluno>();
  if (!aluno || !aluno.inscrito_em) return c.notFound();
  const escola = await c.env.DB.prepare('SELECT * FROM escolas WHERE id = ?')
    .bind(aluno.escola_id)
    .first<Escola>();
  if (!escola) return c.notFound();

  const acompanhantes = aluno.qtd_acompanhantes + aluno.qtd_extras;
  const pessoas = 1 + acompanhantes;
  const todas = await acompanhantesDoAluno(c.env.DB, aluno.id);
  const fichas = todas.filter((f) => f.situacao === 'confirmado');
  const emEspera = todas.filter((f) => f.situacao === 'espera');
  const semFicha = Math.max(0, acompanhantes - fichas.length);
  const whatsappOficial = await lerConfig(c.env.DB, 'whatsapp_oficial');
  const localEvento = await lerConfig(c.env.DB, 'local_evento');
  const dataEvento = escola.data_cerimonia
    ? formatarCerimonia(escola, true).replace(/^./, (l) => l.toUpperCase())
    : await lerConfig(c.env.DB, 'data_evento');

  return c.html(
    <Layout titulo="Inscrição confirmada" usuario={c.get('usuario')}>
      <main class="wrap wrap-estreito">
        <div class="ticket">
          <div class="ticket-topo">
            <p class="kicker">Inscrição confirmada</p>
            <h1>{aluno.nome}</h1>
            <p class="sub">
              {aluno.turma ? `${aluno.turma} · ` : ''}
              {escola.nome}
            </p>
          </div>
          <div class="ticket-corte">
            <i></i>
          </div>
          <div class="ticket-corpo">
            <div class="ticket-kg">
              <b>
                {pessoas} {pessoas === 1 ? 'litro' : 'litros'}
              </b>
              <span>de leite — 1 litro por pessoa, depositado na caixa da escola na entrada da cerimônia</span>
            </div>

            {aluno.qtd_espera > 0 && (
              <div class="msg msg-aviso espera-aviso">
                <b>
                  Pedido de {aluno.qtd_espera} vaga{aluno.qtd_espera === 1 ? '' : 's'} a mais em espera
                </b>
                {emEspera.length > 0 && <span> ({emEspera.map((f) => f.nome).join(', ')})</span>}. No momento
                ainda estamos fechando as turmas. Se abrir vaga, ela é liberada automaticamente aqui no ingresso e a comissão avisa você
                {aluno.telefone ? ` pelo ${formatarTelefone(aluno.telefone)}` : ''}.
              </div>
            )}

            <dl class="dados">
              <dt>Pessoas</dt>
              <dd>
                {pessoas} ({acompanhantes} acompanhante{acompanhantes === 1 ? '' : 's'} + você)
                {(fichas.length > 0 || semFicha > 0) && (
                  <span class="nomes">
                    {fichas.map((f) => (
                      <span>{f.nome}</span>
                    ))}
                    {semFicha > 0 && (
                      <span>
                        + {semFicha} convidado{semFicha === 1 ? '' : 's'} sem ficha
                      </span>
                    )}
                  </span>
                )}
              </dd>
              <dt>Local</dt>
              <dd>{localEvento}</dd>
              <dt>Quando</dt>
              <dd>{dataEvento}</dd>
              <dt>Código</dt>
              <dd class="codigo">{aluno.codigo}</dd>
            </dl>

            {semFicha > 0 && (
              <div class="msg msg-aviso nao-imprime">
                <b>
                  Falta{semFicha === 1 ? '' : 'm'} a{semFicha === 1 ? '' : 's'} ficha{semFicha === 1 ? '' : 's'} de {semFicha} convidado{semFicha === 1 ? '' : 's'}.
                </b>{' '}
                Preencha nome, nascimento, telefone e endereço de cada um.
                <div class="linha-acoes" style="margin-top:12px">
                  <a class="botao botao-verde botao-largo-mobile" href={`/c/${aluno.codigo}/fichas`}>
                    Preencher ficha{semFicha === 1 ? '' : 's'}
                  </a>
                </div>
              </div>
            )}

            {podeAcrescentar(aluno, escola, semFicha) > 0 && (
              <div class="msg msg-ok nao-imprime">
                <b>Esqueceu de colocar algum acompanhante?</b> Você ainda pode acrescentar até{' '}
                {podeAcrescentar(aluno, escola, semFicha)} ao seu ingresso, enquanto houver lugar na formatura.
                <div class="linha-acoes" style="margin-top:12px">
                  <a class="botao botao-borda botao-largo-mobile" href={`/c/${aluno.codigo}/acrescentar`}>
                    Acrescentar acompanhante
                  </a>
                </div>
              </div>
            )}

            <div class="linha-acoes nao-imprime">
              {escola.link_grupo_whatsapp && (
                <a class="botao botao-verde botao-largo-mobile" href={escola.link_grupo_whatsapp}>
                  <IconeWhats /> Grupo da formatura
                </a>
              )}
              {whatsappOficial && (
                <a class="botao botao-borda botao-largo-mobile" href={whatsappOficial}>
                  <IconeWhats /> WhatsApp do projeto
                </a>
              )}
              <button class="botao botao-borda botao-largo-mobile" type="button" onclick="window.print()">
                Salvar / imprimir
              </button>
            </div>

            <p class="ajuda" style="margin-top:18px">
              Guarde este link — ele é o seu comprovante. Qualquer dúvida, fale com a comissão de
              formatura da sua escola.
            </p>
          </div>
        </div>
      </main>
    </Layout>
  );
});

// ---------- Fichas que faltam (convidados liberados depois da inscrição) ----------
/** Posições de acompanhante confirmadas que ainda não têm ficha. */
async function fichasFaltando(db: D1Database, aluno: Aluno): Promise<number[]> {
  const total = aluno.qtd_acompanhantes + aluno.qtd_extras;
  const tem = new Set((await acompanhantesDoAluno(db, aluno.id)).map((f) => f.ordem));
  return Array.from({ length: total }, (_, k) => k + 1).filter((o) => !tem.has(o));
}

const FormFichas = (p: { aluno: Aluno; escola: Escola; faltam: number[]; erros?: string[]; valores?: Valores; usuario: SessUser | null }) => {
  const v = p.valores ?? {};
  const n = p.faltam.length;
  return (
    <Layout titulo="Fichas dos convidados" usuario={p.usuario}>
      <FaixaPagina
        estreito
        voltar={{ href: `/c/${p.aluno.codigo}`, texto: 'Voltar para o ingresso' }}
        kicker={p.escola.nome}
        titulo={p.aluno.nome}
        lead={`Preencha ${n === 1 ? 'a ficha do convidado que falta' : `as fichas dos ${n} convidados que faltam`}.`}
      />
      <main class="wrap wrap-estreito">
        <div class="cartao cartao-destaque puxa-cima">
          {p.erros && p.erros.length > 0 && (
            <Msg tipo="erro">
              Confira estes campos:
              <ul class="lista-erros">
                {p.erros.map((e) => (
                  <li>{e}</li>
                ))}
              </ul>
            </Msg>
          )}
          <form method="post" action={`/c/${p.aluno.codigo}/fichas`}>
            {p.faltam.map((o) => (
              <fieldset class="ficha">
                <legend>Acompanhante {o}</legend>
                <CamposPessoa prefixo={`acomp${o}`} v={v} comNome mesmoEndereco={!!p.aluno.endereco} />
              </fieldset>
            ))}
            <label class="concordo">
              <input type="checkbox" name="confirmo" value="1" required />
              <span>
                Confirmo que os dados acima estão corretos e que cada pessoa leva 1 litro de leite no dia da formatura.
              </span>
            </label>
            <div class="linha-acoes">
              <button class="botao botao-verde botao-largo" type="submit">
                Salvar ficha{n === 1 ? '' : 's'}
              </button>
            </div>
          </form>
        </div>
      </main>
      <script dangerouslySetInnerHTML={{ __html: JS_FICHAS }} />
    </Layout>
  );
};

async function carregarPorCodigo(c: any): Promise<{ aluno: Aluno; escola: Escola } | null> {
  const aluno = await c.env.DB.prepare('SELECT * FROM alunos WHERE codigo = ?').bind(c.req.param('codigo')).first<Aluno>();
  if (!aluno || !aluno.inscrito_em) return null;
  const escola = await c.env.DB.prepare('SELECT * FROM escolas WHERE id = ?').bind(aluno.escola_id).first<Escola>();
  if (!escola) return null;
  return { aluno, escola };
}

publicRoutes.get('/c/:codigo/fichas', async (c) => {
  const dados = await carregarPorCodigo(c);
  if (!dados) return c.notFound();
  const faltam = await fichasFaltando(c.env.DB, dados.aluno);
  if (faltam.length === 0) return c.redirect(`/c/${dados.aluno.codigo}`);
  return c.html(<FormFichas {...dados} faltam={faltam} usuario={c.get('usuario')} />);
});

publicRoutes.post('/c/:codigo/fichas', async (c) => {
  const dados = await carregarPorCodigo(c);
  if (!dados) return c.notFound();
  const { aluno, escola } = dados;
  const faltam = await fichasFaltando(c.env.DB, aluno);
  if (faltam.length === 0) return c.redirect(`/c/${aluno.codigo}`);

  const corpo = await c.req.parseBody();
  const v: Valores = {};
  for (const [k, val] of Object.entries(corpo)) if (typeof val === 'string') v[k] = val.trim();
  const erros: string[] = [];
  const fichas = faltam.map((o) => ({ ordem: o, ...lerPessoa(v, erros, `acomp${o}`, `Acompanhante ${o}`, true, aluno.endereco ?? undefined) }));
  if (erros.length > 0) {
    return c.html(<FormFichas aluno={aluno} escola={escola} faltam={faltam} erros={erros} valores={v} usuario={c.get('usuario')} />);
  }
  const db = c.env.DB;
  // Só grava em posição ainda vazia e dentro do que está liberado para o aluno.
  await db.batch(
    fichas.map((f) =>
      db.prepare(
        `INSERT INTO acompanhantes (aluno_id, ordem, nome, endereco, data_nascimento, telefone, situacao)
         SELECT id, ?, ?, ?, ?, ?, 'confirmado' FROM alunos
         WHERE id = ? AND codigo = ? AND ? <= qtd_acompanhantes + qtd_extras
           AND NOT EXISTS (SELECT 1 FROM acompanhantes WHERE aluno_id = ? AND ordem = ?)`
      ).bind(f.ordem, f.nome, f.endereco, f.nascimento, f.telefone, aluno.id, aluno.codigo, f.ordem, aluno.id, f.ordem)
    )
  );
  await registrarAuditoria(db, {
    acao: 'fichas_completadas',
    aluno_id: aluno.id,
    escola_id: escola.id,
    detalhe: `${fichas.length} ficha(s) preenchida(s) pelo ingresso`,
  });
  return c.redirect(`/c/${aluno.codigo}`);
});

// ---------- Acompanhantes esquecidos (dentro do direito de 3, se houver lugar) ----------
/** Quantos acompanhantes o aluno ainda pode acrescentar pelo ingresso (0 se não puder). */
function podeAcrescentar(aluno: Aluno, escola: Escola, semFicha: number): number {
  if (prazoEncerrado(escola) || aluno.qtd_espera > 0 || semFicha > 0) return 0;
  return Math.max(0, VAGAS_POR_ALUNO - aluno.qtd_acompanhantes);
}

async function semFichaDoAluno(db: D1Database, aluno: Aluno): Promise<number> {
  return (await fichasFaltando(db, aluno)).length;
}

const FormAcrescentar = (p: { aluno: Aluno; escola: Escola; max: number; erros?: string[]; valores?: Valores; usuario: SessUser | null }) => {
  const v = p.valores ?? {};
  const escolha = v['qtd_acompanhantes'] ?? '';
  const qtd = parseInt(escolha, 10);
  const jaTem = p.aluno.qtd_acompanhantes + p.aluno.qtd_extras;
  return (
    <Layout titulo="Acrescentar acompanhantes" usuario={p.usuario}>
      <FaixaPagina
        estreito
        voltar={{ href: `/c/${p.aluno.codigo}`, texto: 'Voltar para o ingresso' }}
        kicker={p.escola.nome}
        titulo={p.aluno.nome}
        lead={`Hoje: ${jaTem} acompanhante${jaTem === 1 ? '' : 's'}. Você ainda pode acrescentar até ${p.max}.`}
      />
      <main class="wrap wrap-estreito">
        <div class="cartao cartao-destaque puxa-cima">
          {p.erros && p.erros.length > 0 && (
            <Msg tipo="erro">
              {p.erros.length === 1 ? (
                p.erros[0]
              ) : (
                <>
                  Confira estes campos:
                  <ul class="lista-erros">
                    {p.erros.map((e) => (
                      <li>{e}</li>
                    ))}
                  </ul>
                </>
              )}
            </Msg>
          )}
          <form method="post" action={`/c/${p.aluno.codigo}/acrescentar`}>
            <label>Quantos acompanhantes quer acrescentar?</label>
            <div class="opcoes">
              {Array.from({ length: p.max }, (_, k) => String(k + 1)).map((o) => (
                <label class={escolha === o ? 'opcao marcada' : 'opcao'}>
                  <input type="radio" name="qtd_acompanhantes" value={o} required checked={escolha === o} />
                  <b>{o}</b>
                  <span>{o === '1' ? 'pessoa' : 'pessoas'}</span>
                </label>
              ))}
            </div>
            {Array.from({ length: p.max }, (_, k) => k + 1).map((i) => {
              const ligada = !isNaN(qtd) && i <= qtd;
              return (
                <fieldset class="ficha" data-acomp={String(i)} hidden={!ligada} disabled={!ligada}>
                  <legend>Acompanhante {jaTem + i}</legend>
                  <CamposPessoa prefixo={`acomp${i}`} v={v} comNome mesmoEndereco={!!p.aluno.endereco} />
                </fieldset>
              );
            })}
            <label class="concordo">
              <input type="checkbox" name="confirmo" value="1" required />
              <span>
                Confirmo que os dados acima estão corretos e que cada pessoa leva 1 litro de leite no dia da formatura.
              </span>
            </label>
            <div class="linha-acoes">
              <button class="botao botao-verde botao-largo" type="submit">
                Acrescentar ao ingresso
              </button>
            </div>
          </form>
        </div>
      </main>
      <script dangerouslySetInnerHTML={{ __html: JS_OPCOES + JS_FICHAS }} />
    </Layout>
  );
};

publicRoutes.get('/c/:codigo/acrescentar', async (c) => {
  const dados = await carregarPorCodigo(c);
  if (!dados) return c.notFound();
  const max = podeAcrescentar(dados.aluno, dados.escola, await semFichaDoAluno(c.env.DB, dados.aluno));
  if (max === 0) return c.redirect(`/c/${dados.aluno.codigo}`);
  return c.html(<FormAcrescentar {...dados} max={max} usuario={c.get('usuario')} />);
});

publicRoutes.post('/c/:codigo/acrescentar', async (c) => {
  const dados = await carregarPorCodigo(c);
  if (!dados) return c.notFound();
  const { aluno, escola } = dados;
  const db = c.env.DB;
  const max = podeAcrescentar(aluno, escola, await semFichaDoAluno(db, aluno));
  if (max === 0) return c.redirect(`/c/${aluno.codigo}`);

  const corpo = await c.req.parseBody();
  const v: Valores = {};
  for (const [k, val] of Object.entries(corpo)) if (typeof val === 'string') v[k] = val.trim();
  const erros: string[] = [];
  const qtd = parseInt(v['qtd_acompanhantes'] ?? '', 10);
  const jaTem = aluno.qtd_acompanhantes + aluno.qtd_extras;
  const fichas: (ReturnType<typeof lerPessoa> & { ordem: number })[] = [];
  if (isNaN(qtd) || qtd < 1 || qtd > max) {
    erros.push('Escolha quantos acompanhantes quer acrescentar.');
  } else {
    for (let i = 1; i <= qtd; i++)
      fichas.push({ ordem: jaTem + i, ...lerPessoa(v, erros, `acomp${i}`, `Acompanhante ${jaTem + i}`, true, aluno.endereco ?? undefined) });
  }
  if (erros.length > 0) {
    return c.html(<FormAcrescentar aluno={aluno} escola={escola} max={max} erros={erros} valores={v} usuario={c.get('usuario')} />);
  }

  // Só acrescenta se o ingresso não mudou desde que a página foi lida e se ainda
  // há lugar livre na formatura (descontada a fila de espera), tudo no mesmo comando.
  const resultados = await db.batch([
    db.prepare(
      `UPDATE alunos SET qtd_acompanhantes = qtd_acompanhantes + ?
       WHERE id = ? AND codigo = ? AND qtd_acompanhantes = ? AND qtd_extras = ? AND qtd_espera = 0
         AND qtd_acompanhantes + ? <= ${VAGAS_POR_ALUNO}
         AND ${SQL_SALDO_LIVRE} >= ?`
    ).bind(qtd, aluno.id, aluno.codigo, aluno.qtd_acompanhantes, aluno.qtd_extras, qtd, escola.id, escola.id, qtd),
    ...fichas.map((f) =>
      db.prepare(
        `INSERT INTO acompanhantes (aluno_id, ordem, nome, endereco, data_nascimento, telefone, situacao)
         SELECT id, ?, ?, ?, ?, ?, 'confirmado' FROM alunos
         WHERE id = ? AND codigo = ? AND ? <= qtd_acompanhantes + qtd_extras
           AND NOT EXISTS (SELECT 1 FROM acompanhantes WHERE aluno_id = ? AND ordem = ?)`
      ).bind(f.ordem, f.nome, f.endereco, f.nascimento, f.telefone, aluno.id, aluno.codigo, f.ordem, aluno.id, f.ordem)
    ),
  ]);
  if (!resultados[0].meta.changes) {
    return c.html(
      <FormAcrescentar
        aluno={aluno}
        escola={escola}
        max={max}
        valores={v}
        usuario={c.get('usuario')}
        erros={['Não há lugares sobrando na formatura para acrescentar essa quantidade agora. Tente com menos acompanhantes ou fale com a comissão da escola.']}
      />
    );
  }
  await registrarAuditoria(db, {
    acao: 'acompanhantes_acrescentados',
    aluno_id: aluno.id,
    escola_id: escola.id,
    detalhe: `+${qtd} acompanhante(s) pelo ingresso (${aluno.qtd_acompanhantes} -> ${aluno.qtd_acompanhantes + qtd})`,
  });
  return c.redirect(`/c/${aluno.codigo}`);
});
