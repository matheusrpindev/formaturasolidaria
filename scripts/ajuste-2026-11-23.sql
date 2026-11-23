-- Lacy passa de 08/12 para 09/12; limite de 1000 pessoas por formatura.
UPDATE escolas SET data_cerimonia = '2026-12-09' WHERE slug = 'ee-lacy';
UPDATE escolas SET capacidade = 1000 WHERE status = 'ativa' AND capacidade IS NULL;
