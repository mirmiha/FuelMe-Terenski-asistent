-- MariaDB. Pred enkratnim uvozom v izbrano bazo po migraciji 007.
-- DDL je ločen od podatkovne transakcije. Ne spreminja zaloge ali pravic.
ALTER TABLE lokacije
  ADD COLUMN IF NOT EXISTS ulica VARCHAR(160) NULL,
  ADD COLUMN IF NOT EXISTS posta VARCHAR(12) NULL,
  ADD COLUMN IF NOT EXISTS kraj VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS vir_naslova VARCHAR(500) NULL,
  ADD COLUMN IF NOT EXISTS preverjeno DATE NULL;

-- BEGIN ARCHIVE
CREATE TABLE IF NOT EXISTS excel_vir (
  id INT PRIMARY KEY CHECK (id = 1),
  sha256 CHAR(64) NOT NULL,
  lokacije_sha256 CHAR(64) NOT NULL,
  uvozeno_utc DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS excel_listi (
  list VARCHAR(31) PRIMARY KEY,
  skrit BOOLEAN NOT NULL,
  vrsta VARCHAR(24) NOT NULL,
  vrstic INT NOT NULL,
  avtomat VARCHAR(80),
  FOREIGN KEY (avtomat) REFERENCES avtomati(oznaka)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Izvorne šifre ukinjenih izdelkov ostanejo v arhivu.
CREATE TABLE IF NOT EXISTS excel_katalog (
  sifra VARCHAR(16) PRIMARY KEY,
  erp_id VARCHAR(16) UNIQUE,
  vrstica INT NOT NULL UNIQUE,
  naziv VARCHAR(200) NOT NULL,
  dobavitelj VARCHAR(160) NOT NULL,
  kategorija VARCHAR(80) NOT NULL,
  opomba TEXT,
  min_zaloga INT,
  dobavna_cena DECIMAL(12,4),
  cena_v_avtomatu DECIMAL(12,4),
  zaloga_excel INT NOT NULL,
  odpisano INT,
  vegan BOOLEAN,
  FOREIGN KEY (erp_id) REFERENCES izdelki(id),
  CHECK (erp_id IS NULL OR erp_id = sifra)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS excel_roki (
  sifra VARCHAR(16) NOT NULL,
  zaporedje INT NOT NULL CHECK (zaporedje BETWEEN 1 AND 3),
  rok DATE NOT NULL,
  natancnost VARCHAR(8) NOT NULL CHECK (natancnost IN ('DAN','MESEC')),
  PRIMARY KEY (sifra,zaporedje),
  FOREIGN KEY (sifra) REFERENCES excel_katalog(sifra)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Predznaki in izvorni ID so del zgodovine. Nepotrjene povezave imajo sifra = NULL.
CREATE TABLE IF NOT EXISTS excel_dogodki (
  list VARCHAR(31) NOT NULL,
  vrstica INT NOT NULL,
  datum DATE NOT NULL,
  tip VARCHAR(16) NOT NULL,
  avtomat VARCHAR(80),
  izvorni_id VARCHAR(32),
  naziv VARCHAR(255),
  sifra VARCHAR(16),
  kosov INT NOT NULL,
  sklic TEXT,
  opomba TEXT,
  rok DATE,
  rvc DECIMAL(16,6),
  srvc DECIMAL(16,6),
  pregled VARCHAR(40),
  PRIMARY KEY (list,vrstica),
  FOREIGN KEY (list) REFERENCES excel_listi(list),
  FOREIGN KEY (avtomat) REFERENCES avtomati(oznaka),
  FOREIGN KEY (sifra) REFERENCES excel_katalog(sifra),
  CHECK ((sifra IS NULL) = (pregled IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS excel_seznami (
  list VARCHAR(31) NOT NULL,
  vrstica INT NOT NULL,
  avtomat VARCHAR(80) NOT NULL,
  tip VARCHAR(10) NOT NULL CHECK (tip IN ('PICKLIST','VRACILO')),
  datum DATETIME NOT NULL,
  skupaj INT NOT NULL,
  PRIMARY KEY (list,vrstica),
  UNIQUE (avtomat,tip,datum),
  FOREIGN KEY (list) REFERENCES excel_listi(list),
  FOREIGN KEY (avtomat) REFERENCES avtomati(oznaka)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS excel_postavke (
  list VARCHAR(31) NOT NULL,
  vrstica INT NOT NULL,
  glava INT NOT NULL,
  sifra VARCHAR(16) NOT NULL,
  kosov INT NOT NULL,
  oznaceno BOOLEAN,
  PRIMARY KEY (list,vrstica),
  FOREIGN KEY (list,glava) REFERENCES excel_seznami(list,vrstica),
  FOREIGN KEY (sifra) REFERENCES excel_katalog(sifra)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Spremljevalni podatki zunaj glavnih tabel brez pripisa količine ali serije.
CREATE TABLE IF NOT EXISTS excel_dodatki (
  list VARCHAR(31) NOT NULL,
  celica VARCHAR(12) NOT NULL,
  vsebina TEXT NOT NULL,
  PRIMARY KEY (list,celica),
  FOREIGN KEY (list) REFERENCES excel_listi(list)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- END ARCHIVE

CREATE INDEX IF NOT EXISTS ix_excel_prodaja ON excel_dogodki(avtomat,datum,sifra);
CREATE INDEX IF NOT EXISTS ix_excel_pregled ON excel_dogodki(pregled);
