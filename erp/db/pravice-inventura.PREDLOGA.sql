-- Zamenjaj imeni za obstoječi testni račun in bazo.
GRANT SELECT, INSERT, UPDATE ON `IME_TESTNE_BAZE`.fuelme_popisi_serij TO 'UPORABNIK_TESTNE_APLIKACIJE'@'localhost';
GRANT SELECT, INSERT, UPDATE ON `IME_TESTNE_BAZE`.fuelme_vnosi_popisa_serij TO 'UPORABNIK_TESTNE_APLIKACIJE'@'localhost';
-- Vezave EAN v katalog se ne berejo ali pišejo iz tega modula.
-- Knjizenje potrebuje SELECT na obstojecih tabelah in INSERT v dnevnik premikov,
-- kar testni ERP ze uporablja. Za novo serijo brez prevzemnice je potreben:
GRANT INSERT ON `IME_TESTNE_BAZE`.serije_zaloge TO 'UPORABNIK_TESTNE_APLIKACIJE'@'localhost';
