const base = process.env.FUELME_BASE_PATH ?? '/erp-picklist-test';
if (!/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+$/.test(base)) {
  throw new Error('FUELME_BASE_PATH mora biti absolutna pot brez končne poševnice.');
}
module.exports = base;
