-- =====================================================================
-- CineFlow — script do banco de dados
-- Rode este arquivo inteiro (MySQL Workbench: botão do raio, ou
-- phpMyAdmin: aba Importar). Ele apaga e recria o banco do zero.
--
-- Funciona no MySQL 8 e no MariaDB (XAMPP): usamos a collation
-- utf8mb4_unicode_ci, que existe nos dois.
-- =====================================================================

SET NAMES utf8mb4;   -- garante os acentos quando o script roda pelo terminal
DROP DATABASE IF EXISTS cineflow;
CREATE DATABASE cineflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cineflow;

-- ---------------------------------------------------------------------
-- 1) USUÁRIOS — quem usa o sistema. Guardamos o hash, nunca a senha.
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nome        VARCHAR(100) NOT NULL,
  email       VARCHAR(150) NOT NULL,
  senha_hash  CHAR(60)     NOT NULL,          -- hash bcrypt, NUNCA a senha
  criado_em   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pk_usuarios       PRIMARY KEY (id),
  CONSTRAINT uq_usuarios_email UNIQUE (email)
);

-- ---------------------------------------------------------------------
-- 2) FILMES — o registro principal (o papel da "tarefa" no TaskFlow).
--    Cada filme pertence a um usuário: é a lista pessoal dele.
-- ---------------------------------------------------------------------
CREATE TABLE filmes (
  id             INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  usuario_id     INT UNSIGNED      NOT NULL,
  titulo         VARCHAR(150)      NOT NULL,
  sinopse        TEXT              NULL,
  diretor        VARCHAR(100)      NULL,
  ano            SMALLINT UNSIGNED NULL,
  duracao_min    SMALLINT UNSIGNED NULL,
  -- os dois campos de opções fechadas: union type no TS, ENUM aqui
  interesse      ENUM('baixo', 'medio', 'alto')                 NOT NULL DEFAULT 'medio',
  status         ENUM('quero_ver', 'assistindo', 'assistido')   NOT NULL DEFAULT 'quero_ver',
  nota           TINYINT UNSIGNED  NULL,       -- de 1 a 5 estrelas, só depois de assistir
  assistir_ate   DATE              NULL,       -- ex.: o dia em que o filme sai do streaming
  criado_em      DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em  DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  assistido_em   DATETIME          NULL,
  CONSTRAINT pk_filmes PRIMARY KEY (id),
  CONSTRAINT fk_filmes_usuario FOREIGN KEY (usuario_id)
    REFERENCES usuarios (id) ON DELETE CASCADE,
  -- o mesmo usuário não cadastra o mesmo filme duas vezes.
  -- O ano entra na regra porque existem refilmagens com o mesmo nome (ex.: Duna, 1984 e 2021).
  CONSTRAINT uq_filmes_usuario_titulo_ano UNIQUE (usuario_id, titulo, ano),
  -- existem filmes com título de uma letra só ("M", de Fritz Lang), por isso o mínimo é 1
  CONSTRAINT ck_filmes_titulo  CHECK (CHAR_LENGTH(TRIM(titulo)) >= 1),
  -- 1888 é o ano do filme mais antigo que se conhece
  CONSTRAINT ck_filmes_ano     CHECK (ano IS NULL OR ano BETWEEN 1888 AND 2100),
  CONSTRAINT ck_filmes_duracao CHECK (duracao_min IS NULL OR duracao_min BETWEEN 1 AND 999),
  -- regra de negócio no próprio banco: só tem nota quem já assistiu
  CONSTRAINT ck_filmes_nota    CHECK (nota IS NULL OR (nota BETWEEN 1 AND 5 AND status = 'assistido'))
);

-- ---------------------------------------------------------------------
-- 3) GÊNEROS — a "lista" do tema (o papel das tags no TaskFlow).
--    Decisão de modelagem: o gênero é um catálogo COMUM a todos.
--    "Drama" é o mesmo para qualquer pessoa, então não tem usuario_id.
-- ---------------------------------------------------------------------
CREATE TABLE generos (
  id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nome  VARCHAR(40)  NOT NULL,
  CONSTRAINT pk_generos      PRIMARY KEY (id),
  CONSTRAINT uq_generos_nome UNIQUE (nome)
);

-- ---------------------------------------------------------------------
-- 4) FILME_GENERO — a ligação N:N.
--    Um filme tem vários gêneros e um gênero aparece em vários filmes;
--    uma coluna só guarda um valor, por isso a tabela do meio.
-- ---------------------------------------------------------------------
CREATE TABLE filme_genero (
  filme_id   INT UNSIGNED NOT NULL,
  genero_id  INT UNSIGNED NOT NULL,
  CONSTRAINT pk_filme_genero PRIMARY KEY (filme_id, genero_id),
  CONSTRAINT fk_filme_genero_filme FOREIGN KEY (filme_id)
    REFERENCES filmes (id) ON DELETE CASCADE,
  CONSTRAINT fk_filme_genero_genero FOREIGN KEY (genero_id)
    REFERENCES generos (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 5) VIEW — relatório pronto: quantos filmes de cada gênero cada
--    usuário tem. A API usa para o gráfico "Seus gêneros".
-- ---------------------------------------------------------------------
CREATE VIEW vw_generos_por_usuario AS
  SELECT f.usuario_id,
         g.nome,
         COUNT(*) AS quantidade
    FROM filme_genero fg
    JOIN filmes  f ON f.id = fg.filme_id
    JOIN generos g ON g.id = fg.genero_id
   GROUP BY f.usuario_id, g.id, g.nome;

-- =====================================================================
-- DADOS DE EXEMPLO
-- Os três usuários têm a senha: senha123
-- (o hash abaixo é o mesmo do material da Aula 5)
-- =====================================================================

INSERT INTO usuarios (id, nome, email, senha_hash, criado_em) VALUES
(1, 'Marcelo Macrino', 'marcelo@email.com', '$2b$10$mDxl2ubcI7O/KrG/h4H0n.Pok4jKJZfmh4ROQPSiWszf340mDT9e.', '2026-10-01 19:00:00'),
(2, 'João Silva',      'joao@email.com',    '$2b$10$mDxl2ubcI7O/KrG/h4H0n.Pok4jKJZfmh4ROQPSiWszf340mDT9e.', '2026-10-02 20:10:00'),
(3, 'Maria Souza',     'maria@email.com',   '$2b$10$mDxl2ubcI7O/KrG/h4H0n.Pok4jKJZfmh4ROQPSiWszf340mDT9e.', '2026-10-03 21:30:00');

INSERT INTO generos (id, nome) VALUES
(1, 'Ação'),
(2, 'Animação'),
(3, 'Aventura'),
(4, 'Comédia'),
(5, 'Crime'),
(6, 'Drama'),
(7, 'Fantasia'),
(8, 'Ficção científica'),
(9, 'Histórico'),
(10, 'Musical'),
(11, 'Romance'),
(12, 'Suspense'),
(13, 'Terror'),
(14, 'Faroeste');

-- Filmes reais, de vários países e décadas.
-- Colunas: id, dono, título, sinopse, direção, ano, duração (min), interesse, status, nota, assistir até, criado em, assistido em
INSERT INTO filmes (id, usuario_id, titulo, sinopse, diretor, ano, duracao_min, interesse, status, nota, assistir_ate, criado_em, assistido_em) VALUES
-- ---------- Marcelo (usuário de demonstração) ----------
(1, 1, 'Cidade de Deus',
   'Buscapé cresce numa comunidade do Rio de Janeiro e, pela lente da fotografia, acompanha a escalada do tráfico entre os anos 60 e 80.',
   'Fernando Meirelles e Kátia Lund', 2002, 130, 'alto', 'assistido', 5, NULL, '2026-10-01 19:20:00', '2026-10-04 22:10:00'),
(2, 1, 'Parasita',
   'Uma família pobre de Seul arruma emprego, um por um, na casa de uma família rica — até que um segredo no porão muda tudo.',
   'Bong Joon-ho', 2019, 132, 'alto', 'assistido', 5, NULL, '2026-10-01 19:25:00', '2026-10-11 23:05:00'),
(3, 1, 'A Viagem de Chihiro',
   'Presa num mundo de espíritos, uma menina trabalha numa casa de banhos para salvar os pais, transformados em porcos.',
   'Hayao Miyazaki', 2001, 125, 'alto', 'assistido', 4, NULL, '2026-10-02 18:40:00', '2026-10-19 16:30:00'),
(4, 1, 'Ainda Estou Aqui',
   'Eunice Paiva reconstrói a vida da família depois que o marido, o ex-deputado Rubens Paiva, é levado por agentes da ditadura em 1971.',
   'Walter Salles', 2024, 137, 'alto', 'assistindo', NULL, NULL, '2026-10-05 20:00:00', NULL),
(5, 1, 'Mad Max: Estrada da Fúria',
   'Num deserto pós-apocalíptico, Max e a Imperatriz Furiosa fogem do tirano Immortan Joe numa perseguição quase sem pausa.',
   'George Miller', 2015, 120, 'medio', 'quero_ver', NULL, '2026-12-20', '2026-10-08 21:15:00', NULL),
(6, 1, 'O Labirinto do Fauno',
   'Na Espanha de 1944, a pequena Ofelia foge da crueldade do padrasto, um capitão franquista, entrando num mundo de criaturas mágicas.',
   'Guillermo del Toro', 2006, 118, 'medio', 'quero_ver', NULL, NULL, '2026-10-09 19:50:00', NULL),
(7, 1, 'Os Sete Samurais',
   'Camponeses do Japão feudal contratam sete samurais sem senhor para defender a aldeia de um bando de saqueadores.',
   'Akira Kurosawa', 1954, 207, 'baixo', 'quero_ver', NULL, NULL, '2026-10-12 17:05:00', NULL),
(8, 1, 'Corra!',
   'Chris vai passar o fim de semana na casa da família da namorada e percebe que a hospitalidade esconde algo muito estranho.',
   'Jordan Peele', 2017, 104, 'alto', 'quero_ver', NULL, '2026-11-20', '2026-10-15 22:30:00', NULL),
(9, 1, 'O Auto da Compadecida',
   'No sertão da Paraíba, os amigos João Grilo e Chicó vivem de pequenos golpes até que todos vão parar diante do julgamento final.',
   'Guel Arraes', 2000, 104, 'medio', 'assistido', 5, NULL, '2026-10-16 20:45:00', '2026-10-18 21:40:00'),
(10, 1, 'Tudo em Todo o Lugar ao Mesmo Tempo',
   'Dona de uma lavanderia em plena auditoria da Receita, Evelyn descobre que precisa saltar entre universos paralelos para salvar todos eles.',
   'Daniel Kwan e Daniel Scheinert', 2022, 139, 'medio', 'assistindo', NULL, NULL, '2026-10-20 19:10:00', NULL),
(11, 1, 'O Fabuloso Destino de Amélie Poulain',
   'Uma garçonete tímida de Montmartre decide mudar, em segredo, a vida das pessoas ao redor — e esquece de cuidar da própria.',
   'Jean-Pierre Jeunet', 2001, 122, 'baixo', 'quero_ver', NULL, NULL, '2026-10-22 18:00:00', NULL),
(12, 1, 'RRR: Revolta, Rebelião, Revolução',
   'Na Índia de 1920, sob domínio britânico, dois revolucionários com missões opostas se tornam amigos sem saber quem o outro é.',
   'S. S. Rajamouli', 2022, 187, 'baixo', 'quero_ver', NULL, '2026-12-31', '2026-10-25 20:20:00', NULL),
(13, 1, 'O Iluminado',
   'Jack aceita cuidar de um hotel isolado nas montanhas durante o inverno e, aos poucos, o lugar toma conta da mente dele.',
   'Stanley Kubrick', 1980, 146, 'medio', 'assistido', 4, NULL, '2026-10-27 23:00:00', '2026-10-31 23:55:00'),
(14, 1, 'Whiplash: Em Busca da Perfeição',
   'Um jovem baterista de um conservatório de Nova York entra na banda de um professor que não conhece limites para cobrar.',
   'Damien Chazelle', 2014, 106, 'alto', 'quero_ver', NULL, NULL, '2026-11-02 19:35:00', NULL),
(15, 1, 'Relatos Selvagens',
   'Seis histórias independentes sobre pessoas comuns que, num momento de raiva, perdem completamente o controle.',
   'Damián Szifron', 2014, 122, 'medio', 'quero_ver', NULL, NULL, '2026-11-05 21:00:00', NULL),
(16, 1, 'Toy Story',
   'O caubói de brinquedo Woody sente o ciúme bater quando o patrulheiro espacial Buzz Lightyear vira o favorito do quarto.',
   'John Lasseter', 1995, 81, 'baixo', 'assistido', 4, NULL, '2026-11-08 15:00:00', '2026-11-08 17:00:00'),

-- ---------- João ----------
(17, 2, 'Bacurau',
   'Pouco depois da morte da matriarca, um povoado do sertão pernambucano some dos mapas e passa a ser alvo de forasteiros armados.',
   'Kleber Mendonça Filho e Juliano Dornelles', 2019, 131, 'alto', 'assistido', 5, NULL, '2026-10-03 20:00:00', '2026-10-06 22:20:00'),
(18, 2, 'Oldboy',
   'Depois de passar quinze anos preso num quarto sem saber por quê, um homem é solto e tem cinco dias para descobrir quem fez isso.',
   'Park Chan-wook', 2003, 120, 'alto', 'quero_ver', NULL, '2026-12-10', '2026-10-07 21:00:00', NULL),
(19, 2, 'O Segredo dos Seus Olhos',
   'Um oficial de justiça aposentado decide escrever um romance sobre um assassinato de 1974 que nunca deixou de assombrá-lo.',
   'Juan José Campanella', 2009, 129, 'medio', 'assistindo', NULL, NULL, '2026-10-10 19:30:00', NULL),
(20, 2, 'Interestelar',
   'Com a Terra à beira do colapso, um ex-piloto atravessa um buraco de minhoca em busca de um planeta onde a humanidade possa viver.',
   'Christopher Nolan', 2014, 169, 'alto', 'assistido', 5, NULL, '2026-10-12 18:00:00', '2026-10-14 23:10:00'),
(21, 2, 'Meu Amigo Totoro',
   'Duas irmãs se mudam para o interior do Japão e encontram os espíritos da floresta que vivem perto da casa nova.',
   'Hayao Miyazaki', 1988, 86, 'baixo', 'quero_ver', NULL, NULL, '2026-10-20 16:00:00', NULL),
(22, 2, 'Trainspotting: Sem Limites',
   'Em Edimburgo, Renton tenta largar a heroína enquanto os amigos o puxam de volta para o mesmo buraco.',
   'Danny Boyle', 1996, 94, 'medio', 'quero_ver', NULL, NULL, '2026-10-28 22:15:00', NULL),

-- ---------- Maria ----------
(23, 3, 'Que Horas Ela Volta?',
   'Val trabalha há anos numa casa rica de São Paulo, e a chegada da filha, vinda de Pernambuco, mexe com as regras que ninguém dizia em voz alta.',
   'Anna Muylaert', 2015, 112, 'alto', 'assistido', 5, NULL, '2026-10-04 19:00:00', '2026-10-05 21:30:00'),
(24, 3, 'Roma',
   'O dia a dia de Cleo, empregada de uma família de classe média na Cidade do México no começo dos anos 70.',
   'Alfonso Cuarón', 2018, 135, 'medio', 'quero_ver', NULL, NULL, '2026-10-06 20:40:00', NULL),
(25, 3, 'A Separação',
   'Em Teerã, um casal em processo de divórcio contrata uma cuidadora para o pai com Alzheimer, e um incidente leva todos ao tribunal.',
   'Asghar Farhadi', 2011, 123, 'alto', 'quero_ver', NULL, '2026-11-25', '2026-10-09 21:10:00', NULL),
(26, 3, 'A Vida dos Outros',
   'Em Berlim Oriental, 1984, um agente da Stasi passa a vigiar um dramaturgo e se envolve com a vida que escuta pelos fones.',
   'Florian Henckel von Donnersmarck', 2006, 137, 'medio', 'assistindo', NULL, NULL, '2026-10-13 19:45:00', NULL),
(27, 3, 'La La Land: Cantando Estações',
   'Um pianista de jazz e uma aspirante a atriz se apaixonam em Los Angeles enquanto tentam não desistir dos próprios sonhos.',
   'Damien Chazelle', 2016, 128, 'baixo', 'assistido', 3, NULL, '2026-10-18 20:00:00', '2026-10-19 22:15:00'),
(28, 3, 'Hereditário',
   'Depois da morte da avó, uma família começa a descobrir segredos cada vez mais perturbadores sobre a própria herança.',
   'Ari Aster', 2018, 127, 'medio', 'quero_ver', NULL, NULL, '2026-11-01 23:30:00', NULL);

-- Gêneros de cada filme
-- 1 Ação · 2 Animação · 3 Aventura · 4 Comédia · 5 Crime · 6 Drama · 7 Fantasia
-- 8 Ficção científica · 9 Histórico · 10 Musical · 11 Romance · 12 Suspense · 13 Terror · 14 Faroeste
INSERT INTO filme_genero (filme_id, genero_id) VALUES
(1, 5), (1, 6),            -- Cidade de Deus: Crime, Drama
(2, 6), (2, 12),           -- Parasita: Drama, Suspense
(3, 2), (3, 7),            -- A Viagem de Chihiro: Animação, Fantasia
(4, 6), (4, 9),            -- Ainda Estou Aqui: Drama, Histórico
(5, 1), (5, 3), (5, 8),    -- Mad Max: Ação, Aventura, Ficção científica
(6, 6), (6, 7),            -- O Labirinto do Fauno: Drama, Fantasia
(7, 1), (7, 6),            -- Os Sete Samurais: Ação, Drama
(8, 12), (8, 13),          -- Corra!: Suspense, Terror
(9, 4),                    -- O Auto da Compadecida: Comédia
(10, 1), (10, 4), (10, 8), -- Tudo em Todo o Lugar...: Ação, Comédia, Ficção científica
(11, 4), (11, 11),         -- Amélie Poulain: Comédia, Romance
(12, 1), (12, 9),          -- RRR: Ação, Histórico
(13, 12), (13, 13),        -- O Iluminado: Suspense, Terror
(14, 6), (14, 10),         -- Whiplash: Drama, Musical
(15, 4), (15, 12),         -- Relatos Selvagens: Comédia, Suspense
(16, 2), (16, 3), (16, 4), -- Toy Story: Animação, Aventura, Comédia
(17, 12), (17, 14),        -- Bacurau: Suspense, Faroeste
(18, 1), (18, 12),         -- Oldboy: Ação, Suspense
(19, 5), (19, 12),         -- O Segredo dos Seus Olhos: Crime, Suspense
(20, 3), (20, 6), (20, 8), -- Interestelar: Aventura, Drama, Ficção científica
(21, 2), (21, 7),          -- Meu Amigo Totoro: Animação, Fantasia
(22, 4), (22, 6),          -- Trainspotting: Comédia, Drama
(23, 4), (23, 6),          -- Que Horas Ela Volta?: Comédia, Drama
(24, 6),                   -- Roma: Drama
(25, 6),                   -- A Separação: Drama
(26, 6), (26, 12),         -- A Vida dos Outros: Drama, Suspense
(27, 10), (27, 11),        -- La La Land: Musical, Romance
(28, 13);                  -- Hereditário: Terror

-- =====================================================================
-- CONFERÊNCIA — rode uma de cada vez depois do script
-- =====================================================================
-- Painel do Marcelo: quero_ver 8, assistindo 2, assistido 6
--   SELECT status, COUNT(*) AS quantidade FROM filmes WHERE usuario_id = 1 GROUP BY status;
--
-- Filmes com os gêneros numa linha só (JOIN + GROUP_CONCAT):
--   SELECT f.titulo, GROUP_CONCAT(g.nome ORDER BY g.nome SEPARATOR ', ') AS generos
--     FROM filmes f
--     LEFT JOIN filme_genero fg ON fg.filme_id = f.id
--     LEFT JOIN generos g       ON g.id = fg.genero_id
--    WHERE f.usuario_id = 1
--    GROUP BY f.id, f.titulo;
--
-- A VIEW:
--   SELECT * FROM vw_generos_por_usuario WHERE usuario_id = 1 ORDER BY quantidade DESC;
--
-- =====================================================================
-- EXPERIMENTE — cada um destes deve DAR ERRO (são as proteções do banco)
-- =====================================================================
-- Valor fora do ENUM:
--   INSERT INTO filmes (usuario_id, titulo, status) VALUES (1, 'Teste', 'visto');
-- CHECK da nota (nota sem ter assistido):
--   INSERT INTO filmes (usuario_id, titulo, nota) VALUES (1, 'Teste', 5);
-- CHECK do ano:
--   INSERT INTO filmes (usuario_id, titulo, ano) VALUES (1, 'Teste', 1500);
-- Chave estrangeira (usuário que não existe):
--   INSERT INTO filmes (usuario_id, titulo) VALUES (99, 'Filme sem dono');
-- UNIQUE (o mesmo filme duas vezes na lista do Marcelo):
--   INSERT INTO filmes (usuario_id, titulo, ano) VALUES (1, 'Parasita', 2019);
