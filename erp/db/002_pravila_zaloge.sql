-- Izvedi takoj po 001, pred prvim premikom. Obe skripti sta za prazno testno bazo.
-- stanje_zaklep je interni števec za atomsko preprečevanje negativne zaloge.
DELIMITER //
CREATE TRIGGER premik_pred_vnosom BEFORE INSERT ON premiki_zaloge FOR EACH ROW
BEGIN
  IF NEW.tip = 'PREVZEM' AND NOT EXISTS (
    SELECT 1 FROM serije_zaloge s
    JOIN postavke_prevzema p ON p.id = s.postavka_prevzema_id
    JOIN mesta_zaloge m ON m.id = NEW.do_mesta_id
    WHERE s.id = NEW.serija_id AND p.id = NEW.postavka_prevzema_id
      AND s.izdelek_id = p.izdelek_id AND m.oznaka = 'SKLADISCE'
      AND NEW.kosov = p.pakiranj * p.kosov_v_pakiranju
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neujemanje prevzema in serije'; END IF;

  IF NEW.tip = 'POLNITEV' AND NOT EXISTS (
    SELECT 1 FROM postavke_polnitve p
    JOIN polnitve h ON h.id = p.polnitev_id
    JOIN spirale sp ON sp.id = p.spirala_id AND sp.avtomat_id = h.avtomat_id
    JOIN serije_zaloge s ON s.id = NEW.serija_id AND s.izdelek_id = p.izdelek_id
    JOIN pick_postavke pp ON pp.postavka_id = p.id AND pp.mesto_id = NEW.od_mesta_id
    JOIN mesta_zaloge v ON v.id = NEW.do_mesta_id AND v.spirala_id = p.spirala_id
    WHERE p.id = NEW.postavka_polnitve_id AND sp.izdelek_id = p.izdelek_id
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Neujemanje polnitve, spirale ali serije'; END IF;

  IF NEW.tip = 'PRIPRAVA' AND NOT EXISTS (
    SELECT 1 FROM pick_postavke pp
    JOIN postavke_polnitve p ON p.id=pp.postavka_id
    JOIN serije_zaloge s ON s.id=NEW.serija_id AND s.izdelek_id=p.izdelek_id
    JOIN mesta_zaloge m ON m.id=NEW.od_mesta_id AND m.oznaka='SKLADISCE'
    WHERE pp.mesto_id=NEW.do_mesta_id
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pripravi iz skladisca na picklisto'; END IF;

  IF NEW.tip = 'VRACILO' AND NOT EXISTS (
    SELECT 1 FROM pick_postavke pp
    JOIN postavke_polnitve p ON p.id=pp.postavka_id AND p.nalozeno IS NOT NULL
    JOIN serije_zaloge s ON s.id=NEW.serija_id AND s.izdelek_id=p.izdelek_id
    JOIN mesta_zaloge m ON m.id=NEW.do_mesta_id AND m.oznaka='SKLADISCE'
    WHERE pp.mesto_id=NEW.od_mesta_id
  ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Vrni s pickliste v skladisce'; END IF;

  IF NEW.od_mesta_id IS NOT NULL THEN
    UPDATE stanje_zaklep SET kosov = kosov - NEW.kosov
    WHERE mesto_id = NEW.od_mesta_id AND serija_id = NEW.serija_id AND kosov >= NEW.kosov;
    IF ROW_COUNT() <> 1 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Premalo zaloge za ta premik';
    END IF;
  END IF;

  IF NEW.do_mesta_id IS NOT NULL THEN
    INSERT INTO stanje_zaklep(mesto_id, serija_id, kosov)
    VALUES (NEW.do_mesta_id, NEW.serija_id, NEW.kosov)
    ON DUPLICATE KEY UPDATE kosov = kosov + VALUES(kosov);
  END IF;
END//
CREATE TRIGGER premik_brez_urejanja BEFORE UPDATE ON premiki_zaloge FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Premikov ne urejaj; zapisi nov popravek';
END//
CREATE TRIGGER premik_brez_brisanja BEFORE DELETE ON premiki_zaloge FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Premikov ne brisi; zapisi nov popravek';
END//
DELIMITER ;
