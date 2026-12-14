-- Samo za ločeno testno bazo *_picklist_catalog.
-- Prejšnje tabele inventure, katalog in knjižena zaloga ostanejo nedotaknjeni.
CREATE TABLE IF NOT EXISTS `fuelme_popisi_serij` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `avtomat_id` INT UNSIGNED NULL,
  `odprto_ob` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `zakljuceno_ob` DATETIME(3) NULL,
  `odprto_mesto` INT UNSIGNED AS
    (IF(zakljuceno_ob IS NULL, COALESCE(avtomat_id,0), NULL)) PERSISTENT,
  UNIQUE KEY `uq_fuelme_popisi_serij_odprto_mesto` (`odprto_mesto`),
  CONSTRAINT `fk_fuelme_popisi_serij_avtomat` FOREIGN KEY (`avtomat_id`) REFERENCES `avtomati` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `fuelme_vnosi_popisa_serij` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `inventura_id` INT UNSIGNED NOT NULL,
  `kljuc_vnosa` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `izdelek_id` VARCHAR(16) NOT NULL,
  `ean` VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `rok_trajanja` DATE NOT NULL,
  `kosov` INT UNSIGNED NOT NULL,
  UNIQUE KEY `uq_fuelme_vnosi_popisa_kljuc` (`inventura_id`,`kljuc_vnosa`),
  CONSTRAINT `ck_fuelme_vnosi_popisa_kosov` CHECK (`kosov` BETWEEN 1 AND 1000000),
  CONSTRAINT `fk_fuelme_vnosi_popisa_popis` FOREIGN KEY (`inventura_id`) REFERENCES `fuelme_popisi_serij` (`id`),
  CONSTRAINT `fk_fuelme_vnosi_popisa_izdelek` FOREIGN KEY (`izdelek_id`) REFERENCES `izdelki` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nadgradnja za že ustvarjene tabele: odstranitev ohrani vnos v zgodovini.
ALTER TABLE `fuelme_vnosi_popisa_serij` ADD COLUMN IF NOT EXISTS `odstranjen_ob` DATETIME(3) NULL;
