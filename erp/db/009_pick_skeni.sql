-- Osnutek lahko nastane pred razporeditvijo spiral in povezavo EAN.
CREATE TABLE IF NOT EXISTS pick_skeni (
  polnitev_id INT UNSIGNED NOT NULL,
  koda VARCHAR(32) NOT NULL,
  kosov INT UNSIGNED NOT NULL,
  PRIMARY KEY (polnitev_id,koda),
  FOREIGN KEY (polnitev_id) REFERENCES pick_dokumenti(polnitev_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Te povezave ne določajo pakiranja pri inventuri.
CREATE TABLE IF NOT EXISTS pick_ean (
  koda VARCHAR(32) PRIMARY KEY,
  izdelek_id VARCHAR(16) NOT NULL,
  FOREIGN KEY (izdelek_id) REFERENCES izdelki(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
