-- NULL ohrani neznano vrednost pri obstoječih izdelkih.
ALTER TABLE izdelki ADD COLUMN vegan BOOLEAN NULL DEFAULT NULL,
  ADD CONSTRAINT ck_izdelki_vegan CHECK (vegan IN (0,1));

-- Po 008 in morebitnem enkratnem uvozu. Arhiv ostane nespremenjen.
UPDATE izdelki i JOIN excel_katalog k ON k.erp_id=i.id
SET i.vegan=k.vegan
WHERE i.vegan IS NULL AND k.vegan IN (0,1);
