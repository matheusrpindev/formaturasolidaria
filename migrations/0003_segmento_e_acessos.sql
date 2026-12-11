-- Descrição curta de cada formatura (ex.: "Ensino Fundamental"), mostrada ao lado da data.
ALTER TABLE escolas ADD COLUMN subtitulo TEXT;

-- Formaturas extras que um login de direção acompanha (além da escola_id principal),
-- para quando a mesma escola tem mais de uma formatura (ex.: Homero 16/12 e 17/12).
CREATE TABLE usuario_escolas (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  escola_id INTEGER NOT NULL REFERENCES escolas(id),
  PRIMARY KEY (usuario_id, escola_id)
);
