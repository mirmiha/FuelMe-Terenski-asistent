-- Uporabi samo v loceni testni bazi *_picklist_catalog.
-- Starih zakljucenih popisov ne knjizi in ne spreminja zaloge.
ALTER TABLE `fuelme_popisi_serij` ADD COLUMN IF NOT EXISTS `knjizeno_ob` DATETIME(3) NULL;
