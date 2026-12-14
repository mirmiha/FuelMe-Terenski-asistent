-- Uporabi samo na prazni, ločeni testni bazi. Skripta ne izbere baze.

CREATE TABLE `dobavitelji` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `naziv` VARCHAR(160) NOT NULL,
  `opomba` TEXT NULL,
  UNIQUE KEY `uq_dobavitelji_naziv` (`naziv`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `izdelki` (
  `id` VARCHAR(16) NOT NULL PRIMARY KEY,
  `naziv` VARCHAR(200) NOT NULL,
  `dobavitelj_id` INT UNSIGNED NOT NULL,
  `kategorija` VARCHAR(80) NOT NULL,
  `opomba` TEXT NULL,
  `min_zaloga` INT UNSIGNED NOT NULL DEFAULT 0,
  `dobavna_cena` DECIMAL(12,4) NULL,
  `cena_v_avtomatu` DECIMAL(12,4) NULL,
  `aktiven` BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT `fk_izdelki_dobavitelj_id` FOREIGN KEY (`dobavitelj_id`) REFERENCES `dobavitelji` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ck_izdelki_1` CHECK (BINARY id REGEXP '^P[0-9]{3,}$'),
  CONSTRAINT `ck_izdelki_2` CHECK (dobavna_cena >= 0),
  CONSTRAINT `ck_izdelki_3` CHECK (cena_v_avtomatu >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `crtne_kode` (
  `koda` VARCHAR(32) NOT NULL PRIMARY KEY,
  `izdelek_id` VARCHAR(16) NOT NULL,
  `kosov_v_pakiranju` INT UNSIGNED NOT NULL,
  CONSTRAINT `fk_crtne_kode_izdelek_id` FOREIGN KEY (`izdelek_id`) REFERENCES `izdelki` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ck_crtne_kode_1` CHECK (kosov_v_pakiranju > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `lokacije` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `naziv` VARCHAR(150) NOT NULL,
  UNIQUE KEY `uq_lokacije_naziv` (`naziv`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `avtomati` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `lokacija_id` INT UNSIGNED NOT NULL,
  `oznaka` VARCHAR(80) NOT NULL,
  UNIQUE KEY `uq_avtomati_oznaka` (`oznaka`),
  CONSTRAINT `fk_avtomati_lokacija_id` FOREIGN KEY (`lokacija_id`) REFERENCES `lokacije` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `spirale` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `avtomat_id` INT UNSIGNED NOT NULL,
  `oznaka` VARCHAR(40) NOT NULL,
  `izdelek_id` VARCHAR(16) NULL,
  UNIQUE KEY `uq_spirale_1` (`avtomat_id`, `oznaka`),
  CONSTRAINT `fk_spirale_avtomat_id` FOREIGN KEY (`avtomat_id`) REFERENCES `avtomati` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_spirale_izdelek_id` FOREIGN KEY (`izdelek_id`) REFERENCES `izdelki` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `mesta_zaloge` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `oznaka` VARCHAR(80) NOT NULL,
  `spirala_id` INT UNSIGNED NULL,
  UNIQUE KEY `uq_mesta_zaloge_oznaka` (`oznaka`),
  UNIQUE KEY `uq_mesta_zaloge_spirala_id` (`spirala_id`),
  CONSTRAINT `fk_mesta_zaloge_spirala_id` FOREIGN KEY (`spirala_id`) REFERENCES `spirale` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ck_mesta_zaloge_1` CHECK ((spirala_id IS NULL AND (oznaka = 'SKLADISCE' OR oznaka REGEXP '^PICK-[0-9]+$')) OR (spirala_id IS NOT NULL AND oznaka <> 'SKLADISCE'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `prevzemi` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `dobavitelj_id` INT UNSIGNED NOT NULL,
  `datum` DATE NOT NULL,
  `stevilka_racuna` VARCHAR(100) NULL,
  `potrjeno_ob` DATETIME(3) NULL,
  KEY `ix_prevzemi_1` (`dobavitelj_id`, `datum`),
  CONSTRAINT `fk_prevzemi_dobavitelj_id` FOREIGN KEY (`dobavitelj_id`) REFERENCES `dobavitelji` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `postavke_prevzema` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `prevzem_id` INT UNSIGNED NOT NULL,
  `izdelek_id` VARCHAR(16) NOT NULL,
  `pakiranj` INT UNSIGNED NOT NULL,
  `kosov_v_pakiranju` INT UNSIGNED NOT NULL,
  `nabavna_vrednost` DECIMAL(12,4) NULL,
  CONSTRAINT `fk_postavke_prevzema_prevzem_id` FOREIGN KEY (`prevzem_id`) REFERENCES `prevzemi` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_postavke_prevzema_izdelek_id` FOREIGN KEY (`izdelek_id`) REFERENCES `izdelki` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ck_postavke_prevzema_1` CHECK (pakiranj > 0),
  CONSTRAINT `ck_postavke_prevzema_2` CHECK (kosov_v_pakiranju > 0),
  CONSTRAINT `ck_postavke_prevzema_3` CHECK (nabavna_vrednost >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `serije_zaloge` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `izdelek_id` VARCHAR(16) NOT NULL,
  `postavka_prevzema_id` INT UNSIGNED NULL,
  `rok_trajanja` DATE NULL,
  `natancnost_roka` VARCHAR(8) NULL,
  `rok_izvorno` VARCHAR(32) NULL,
  UNIQUE KEY `uq_serije_zaloge_postavka_prevzema_id` (`postavka_prevzema_id`),
  KEY `ix_serije_zaloge_1` (`izdelek_id`, `rok_trajanja`),
  CONSTRAINT `fk_serije_zaloge_izdelek_id` FOREIGN KEY (`izdelek_id`) REFERENCES `izdelki` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_serije_zaloge_postavka_prevzema_id` FOREIGN KEY (`postavka_prevzema_id`) REFERENCES `postavke_prevzema` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ck_serije_zaloge_1` CHECK ((rok_trajanja IS NULL AND natancnost_roka IS NULL) OR (rok_trajanja IS NOT NULL AND natancnost_roka IS NOT NULL AND (natancnost_roka = 'DAN' OR (natancnost_roka = 'MESEC' AND DAY(rok_trajanja) = 1))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `polnitve` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `avtomat_id` INT UNSIGNED NOT NULL,
  `datum` DATE NOT NULL,
  `potrjeno_ob` DATETIME(3) NULL,
  CONSTRAINT `fk_polnitve_avtomat_id` FOREIGN KEY (`avtomat_id`) REFERENCES `avtomati` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `postavke_polnitve` (
  `id` INT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `polnitev_id` INT UNSIGNED NOT NULL,
  `spirala_id` INT UNSIGNED NOT NULL,
  `izdelek_id` VARCHAR(16) NOT NULL,
  `planirano` INT UNSIGNED NOT NULL,
  `nalozeno` INT UNSIGNED NULL,
  UNIQUE KEY `uq_postavke_polnitve_1` (`polnitev_id`, `spirala_id`),
  CONSTRAINT `fk_postavke_polnitve_polnitev_id` FOREIGN KEY (`polnitev_id`) REFERENCES `polnitve` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_postavke_polnitve_spirala_id` FOREIGN KEY (`spirala_id`) REFERENCES `spirale` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_postavke_polnitve_izdelek_id` FOREIGN KEY (`izdelek_id`) REFERENCES `izdelki` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `premiki_zaloge` (
  `id` BIGINT UNSIGNED NOT NULL PRIMARY KEY AUTO_INCREMENT,
  `idempotencijski_kljuc` VARCHAR(100) NOT NULL,
  `tip` VARCHAR(16) NOT NULL,
  `serija_id` INT UNSIGNED NOT NULL,
  `kosov` INT UNSIGNED NOT NULL,
  `od_mesta_id` INT UNSIGNED NULL,
  `do_mesta_id` INT UNSIGNED NULL,
  `postavka_prevzema_id` INT UNSIGNED NULL,
  `postavka_polnitve_id` INT UNSIGNED NULL,
  `ob` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `opomba` TEXT NULL,
  UNIQUE KEY `uq_premiki_zaloge_idempotencijski_kljuc` (`idempotencijski_kljuc`),
  UNIQUE KEY `uq_premiki_zaloge_postavka_prevzema_id` (`postavka_prevzema_id`),
  UNIQUE KEY `uq_premiki_zaloge_1` (`postavka_polnitve_id`, `serija_id`),
  KEY `ix_premiki_zaloge_2` (`od_mesta_id`, `serija_id`),
  KEY `ix_premiki_zaloge_3` (`do_mesta_id`, `serija_id`),
  CONSTRAINT `fk_premiki_zaloge_serija_id` FOREIGN KEY (`serija_id`) REFERENCES `serije_zaloge` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_premiki_zaloge_od_mesta_id` FOREIGN KEY (`od_mesta_id`) REFERENCES `mesta_zaloge` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_premiki_zaloge_do_mesta_id` FOREIGN KEY (`do_mesta_id`) REFERENCES `mesta_zaloge` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_premiki_zaloge_postavka_prevzema_id` FOREIGN KEY (`postavka_prevzema_id`) REFERENCES `postavke_prevzema` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_premiki_zaloge_postavka_polnitve_id` FOREIGN KEY (`postavka_polnitve_id`) REFERENCES `postavke_polnitve` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `ck_premiki_zaloge_1` CHECK (kosov > 0),
  CONSTRAINT `ck_premiki_zaloge_2` CHECK (od_mesta_id IS NULL OR do_mesta_id IS NULL OR od_mesta_id <> do_mesta_id),
  CONSTRAINT `ck_premiki_zaloge_3` CHECK ((tip = 'PREVZEM' AND od_mesta_id IS NULL AND do_mesta_id IS NOT NULL AND postavka_prevzema_id IS NOT NULL AND postavka_polnitve_id IS NULL)
 OR (tip = 'POLNITEV' AND od_mesta_id IS NOT NULL AND do_mesta_id IS NOT NULL AND postavka_prevzema_id IS NULL AND postavka_polnitve_id IS NOT NULL)
 OR (tip = 'PRIPRAVA' AND od_mesta_id IS NOT NULL AND do_mesta_id IS NOT NULL AND postavka_prevzema_id IS NULL AND postavka_polnitve_id IS NULL)
 OR (tip = 'VRACILO' AND od_mesta_id IS NOT NULL AND do_mesta_id IS NOT NULL AND postavka_prevzema_id IS NULL AND postavka_polnitve_id IS NULL)
 OR (tip = 'ODPIS' AND od_mesta_id IS NOT NULL AND do_mesta_id IS NULL AND postavka_prevzema_id IS NULL AND postavka_polnitve_id IS NULL AND CHAR_LENGTH(TRIM(COALESCE(opomba,''))) > 0)
 OR (tip = 'ZACETNO' AND od_mesta_id IS NULL AND do_mesta_id IS NOT NULL AND postavka_prevzema_id IS NULL AND postavka_polnitve_id IS NULL)
 OR (tip = 'POPRAVEK' AND ((od_mesta_id IS NULL) <> (do_mesta_id IS NULL)) AND postavka_prevzema_id IS NULL AND postavka_polnitve_id IS NULL AND CHAR_LENGTH(TRIM(COALESCE(opomba,''))) > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `stanje_zaklep` (
  `mesto_id` INT UNSIGNED NOT NULL,
  `serija_id` INT UNSIGNED NOT NULL,
  `kosov` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`mesto_id`, `serija_id`),
  CONSTRAINT `fk_stanje_zaklep_mesto_id` FOREIGN KEY (`mesto_id`) REFERENCES `mesta_zaloge` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_stanje_zaklep_serija_id` FOREIGN KEY (`serija_id`) REFERENCES `serije_zaloge` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE VIEW stanje_zaloge AS
SELECT mesto_id, serija_id, SUM(kolicina) AS kosov
FROM (
  SELECT do_mesta_id AS mesto_id, serija_id, CAST(kosov AS SIGNED) AS kolicina
  FROM premiki_zaloge WHERE do_mesta_id IS NOT NULL
  UNION ALL
  SELECT od_mesta_id AS mesto_id, serija_id, -CAST(kosov AS SIGNED) AS kolicina
  FROM premiki_zaloge WHERE od_mesta_id IS NOT NULL
) tok
GROUP BY mesto_id, serija_id
HAVING SUM(kolicina) <> 0;

-- Dodatki za ločeno testno bazo picklist.
CREATE TABLE pick_zaklep (
  id INT PRIMARY KEY
) ENGINE=InnoDB;
INSERT INTO pick_zaklep VALUES (1);

CREATE TABLE pick_dokumenti (
  polnitev_id INT UNSIGNED PRIMARY KEY,
  kljuc CHAR(36) NOT NULL UNIQUE,
  naziv VARCHAR(80) NOT NULL,
  status ENUM('OSNUTEK','PRIPRAVLJENO','POLNJENJE','VRACILO','ZAKLJUCENO') NOT NULL DEFAULT 'OSNUTEK',
  FOREIGN KEY (polnitev_id) REFERENCES polnitve(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE pick_spirale (
  spirala_id INT UNSIGNED PRIMARY KEY,
  kapaciteta INT UNSIGNED NOT NULL CHECK (kapaciteta > 0),
  FOREIGN KEY (spirala_id) REFERENCES spirale(id)
) ENGINE=InnoDB;

CREATE TABLE pick_postavke (
  postavka_id INT UNSIGNED PRIMARY KEY,
  mesto_id INT UNSIGNED NOT NULL UNIQUE,
  preostanek_pred INT UNSIGNED NULL,
  vrnjeno INT UNSIGNED NULL,
  FOREIGN KEY (postavka_id) REFERENCES postavke_polnitve(id),
  FOREIGN KEY (mesto_id) REFERENCES mesta_zaloge(id)
) ENGINE=InnoDB;
