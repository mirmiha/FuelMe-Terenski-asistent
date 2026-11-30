<?php
declare(strict_types=1);

require __DIR__ . '/lib/shelf-layout.php';
header('X-Robots-Tag: noindex, nofollow');
?>
<!doctype html>
<html lang="sl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <meta name="description" content="Sestavite razpored izdelkov na fitnes polici. Izberite izdelke ter preverite njihove slike in cene.">
  <title>Fitnes polica | FuelMe</title>
  <link rel="stylesheet" href="/fitnes-polica/polica.css">
  <script defer src="/fitnes-polica/polica.js?v=2"></script>
</head>
<body>
  <main class="fitness-shelf">
    <header class="shelf-header">
      <a class="shelf-home" href="/" aria-label="FuelMe – domača stran">FUELME</a>
      <a class="shelf-back" href="/">Nazaj na domačo stran</a>
    </header>
    <div class="shelf-intro">
      <h1>Fitnes polica</h1>
      <p>Za vsako mesto izberi izdelek iz spustnega seznama — ime, slika in cena se posodobijo takoj.</p>
      <p>Na polici 1 lahko izbereš čips, oreščke, sadje in proteinske ploščice. Pločevinke so na voljo na policah 4 in 5.</p>
    </div>
    <noscript><p class="shelf-notice">Za izbiro izdelkov in shranjevanje razporeda omogoči JavaScript v brskalniku.</p></noscript>
    <div class="shelf-rows">
      <?php foreach (SHELF_SIZES as $row => $count): ?>
        <section class="shelf-row" data-shelf="<?= $row ?>" aria-labelledby="shelf-row-<?= $row ?>">
          <h2 id="shelf-row-<?= $row ?>">Polica <?= $row ?></h2>
          <div class="shelf-slots<?= $row === 1 ? ' is-compact' : '' ?>">
            <?php for ($position = 1; $position <= $count; $position++):
                $slotId = 'row' . $row . '-' . $position;
            ?>
              <article class="shelf-slot is-empty" data-slot="<?= $slotId ?>">
                <div class="shelf-media">
                  <span class="shelf-new" hidden>Novo</span>
                  <span class="shelf-empty">Prazno mesto</span>
                </div>
                <div class="shelf-details">
                  <p class="shelf-name">Ni izbranega izdelka</p>
                  <p class="shelf-price" hidden></p>
                </div>
                <label class="shelf-sr-only" for="<?= $slotId ?>">Polica <?= $row ?>, mesto <?= $position ?>: izberi izdelek</label>
                <select id="<?= $slotId ?>" class="shelf-select" disabled>
                  <option value="">— prazno —</option>
                </select>
              </article>
            <?php endfor; ?>
          </div>
        </section>
      <?php endforeach; ?>
    </div>
    <footer class="shelf-footer">
      <form id="shelf-mail-form" class="shelf-mail-form" method="post" action="/fitnes-polica/poslji.php">
        <p>Pošlji razpored ekipi FuelMe. Excel datoteka bo priložena e-pošti.</p>
        <div class="shelf-mail-fields">
          <label for="shelf-gym">Ime fitnesa<input id="shelf-gym" name="gym" autocomplete="organization" maxlength="120" required /></label>
          <label for="shelf-email">Kontaktni e-naslov<input id="shelf-email" name="email" type="email" autocomplete="email" maxlength="200" required /></label>
        </div>
        <div class="shelf-export">
          <p id="shelf-progress" aria-live="polite">Izbranih 0 od <?= array_sum(SHELF_SIZES) ?> mest. Za pošiljanje izpolni vsa mesta.</p>
          <button id="shelf-export" type="submit" disabled aria-describedby="shelf-progress">Pošlji Excel po e-pošti</button>
          <button id="shelf-reset" type="button" disabled>Počisti polico</button>
        </div>
      </form>
      <p id="shelf-status" role="status" aria-live="polite">Nalaganje izdelkov …</p>
      <button id="shelf-retry" type="button" hidden>Ponovno naloži seznam</button>
    </footer>
    <script id="shelf-restrictions" type="application/json"><?= json_encode(SHELF_RESTRICTIONS, JSON_HEX_TAG | JSON_THROW_ON_ERROR) ?></script>
  </main>
</body>
</html>
