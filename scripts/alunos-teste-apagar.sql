-- Apaga os alunos fictícios (turma "Teste"), as fichas de acompanhantes e a auditoria ligada a eles.
DELETE FROM acompanhantes WHERE aluno_id IN (SELECT id FROM alunos WHERE turma = 'Teste');
DELETE FROM auditoria WHERE aluno_id IN (SELECT id FROM alunos WHERE turma = 'Teste');
DELETE FROM alunos WHERE turma = 'Teste';
