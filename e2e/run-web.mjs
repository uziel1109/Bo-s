// Prueba E2E de la versión web (PWA) emulando un iPad.
// Uso: npm run test:web       (BROWSER=webkit para usar el motor de Safari)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pw = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist-web');
const shots = path.join(root, 'e2e', 'screens');
fs.mkdirSync(shots, { recursive: true });
const browserName = process.env.BROWSER ?? 'chromium';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/^\/Bo-s/, ''));
  let f = path.join(dist, p === '/' ? 'index.html' : p);
  if (!f.startsWith(dist) || !fs.existsSync(f)) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://localhost:${server.address().port}/Bo-s/`;

let failures = 0;
const check = (c, m) => {
  console.log(`  ${c ? '✔' : '✘'} ${m}`);
  if (!c) failures++;
};

const browser = await pw[browserName].launch(browserName === 'chromium' ? { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : {});
const device = pw.devices['iPad Pro 11 landscape'];
const context = await browser.newContext({ ...device, acceptDownloads: true, serviceWorkers: 'allow' });
if (browserName === 'chromium') await context.grantPermissions(['camera']);
const page = await context.newPage();
// En iPad la barra lateral está comprimida: primero se expande y luego se elige la sección.
const nav = async (k) => {
  // Las secciones secundarias viven en «Más» cuando la barra es angosta (iPad).
  if (!(await page.locator(`[data-testid=nav-${k}]`).isVisible())) {
    await page.click('[data-testid=nav-more]');
    await page.click(`[data-testid=more-${k}]`);
    await page.waitForSelector('[data-testid=more-sheet]', { state: 'detached' });
    return;
  }
  await page.click(`[data-testid=nav-${k}]`);
};
// Los hitos nuevos muestran una celebración a pantalla completa: se cierra sola en la prueba y se cuenta.
const celebrations = [];
const promos = [];
await page.addLocatorHandler(page.getByTestId('rank-promo'), async () => {
  promos.push((await page.locator('[data-testid=rank-promo] .rank-name').textContent()).trim());
  await page.click('[data-testid=rank-promo-ok]');
});
await page.addLocatorHandler(page.getByTestId('milestone-celebration'), async () => {
  celebrations.push((await page.getByTestId('milestone-celebration').textContent()).slice(0, 80));
  await page.click('[data-testid=milestone-ok]');
});
// Cada pantalla muestra lo principal y una lista corta; «sec» abre una sección (o regresa a lo principal).
const sec = async (k) => {
  if (await page.locator('[data-testid=hub-back]').isVisible()) await page.click('[data-testid=hub-back]');
  if (k !== 'main') await page.click(`[data-testid=hub-${k}]`);
};
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => d.accept());
try {
  console.log(`▶ Versión web en ${browserName} (${device.viewport.width}×${device.viewport.height})`);
  await page.goto(base);
  await page.waitForSelector('text=Configuración inicial', { timeout: 30000 });
  await page.fill('[data-testid=pf-age]', '31');
  await page.fill('[data-testid=pf-weight]', '92');
  await page.click('[data-testid=onb-next]');
  await page.fill('[data-testid=pf-waist]', '99');
  await page.fill('[data-testid=pf-neck]', '39');
  for (let i = 0; i < 4; i++) await page.click('[data-testid=onb-next]');
  await page.click('[data-testid=onb-finish]');
  await page.waitForSelector('[data-testid=dash-weight]', { timeout: 15000 });
  check((await page.textContent('[data-testid=dash-weight]')).includes('92'), 'Perfil creado y panel visible');
  const noHScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check(noHScroll, 'Sin desplazamiento horizontal en iPad');
  check((await page.locator('[data-testid=sidebar] .nav-item:visible').count()) === 5, 'Barra con 4 secciones y «Más»');
  check(await page.locator('[data-testid=nav-entrenamiento] .nav-label').isVisible(), 'Cada sección muestra su nombre');
  await page.click('[data-testid=nav-more]');
  await page.waitForSelector('[data-testid=more-sheet]');
  check((await page.locator('[data-testid=more-sheet] .more-item').count()) === 7, '«Más» muestra las demás secciones');
  await page.screenshot({ path: path.join(shots, `web-ipad-menu-${browserName}.png`) });
  await page.click('[data-testid=more-cuerpo]');
  await page.waitForSelector('[data-testid=more-sheet]', { state: 'detached' });
  check(await page.locator('[data-testid=nav-more].active').count() === 1, 'Al elegir una sección de «Más» el panel se cierra y «Más» queda marcado');
  await nav('dashboard');

  await nav('nutricion');
  await page.click('[data-testid=add-food-desayuno]');
  await page.fill('[data-testid=food-search]', 'pechuga de pollo sin piel, asada');
  await page.click('[data-testid=food-option-pollo_pechuga_cocida]');
  await page.fill('[data-testid=food-grams]', '200');
  await page.click('[data-testid=food-add-confirm]');
  await page.keyboard.press('Escape');
  await nav('dashboard');
  check((await page.textContent('[data-testid=dash-kcal]')).replace(/\D/g, '') === '330', 'Comida registrada: 330 kcal');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(shots, `web-ipad-dashboard-${browserName}.png`) });

  console.log('▶ Lista del súper');
  await nav('nutricion');
  await sec('plan');
  await page.click('[data-testid=gen-mealplan]');
  console.log('▶ Quitar alimentos del plan deslizando');
  const swipe = async (frac) => {
    const row = page.locator('[data-testid=plan-swipe] .swipe-content').first();
    const b = await row.boundingBox();
    const y = b.y + b.height / 2;
    await page.mouse.move(b.x + b.width - 20, y);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width - 20 - b.width * frac, y, { steps: 12 });
    await page.mouse.up();
  };
  await page.waitForSelector('[data-testid=plan-swipe]');
  const rows0 = await page.locator('[data-testid=plan-swipe]').count();
  await swipe(0.2);
  await page.waitForTimeout(300);
  check(await page.locator('[data-testid=plan-swipe] .swipe-action').first().isVisible(), 'Deslizar un poco muestra el botón "Quitar"');
  await page.locator('[data-testid=plan-swipe] .swipe-action').first().click();
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=plan-swipe]').length === n - 1, rows0);
  check(true, 'Tocar "Quitar" elimina el alimento del plan');
  await page.click('[data-testid=undo-bar] button');
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=plan-swipe]').length === n, rows0);
  check(true, '"Deshacer" lo regresa');
  await swipe(0.8);
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=plan-swipe]').length === n - 1, rows0);
  check(true, 'Deslizar hasta el fondo lo elimina directo');
  await page.click('[data-testid=undo-bar] button');
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid=plan-swipe]').length === n, rows0);
  // Regenerar una comida completa (con deshacer).
  const mealTitle = () => page.locator('.meal-card .meal-title').first().textContent();
  const mealFoods = () => page.locator('.meal-card').first().locator('.food-name').allTextContents();
  const t0 = await mealTitle();
  const f0 = (await mealFoods()).join('|');
  await page.locator('[data-testid=meal-regenerate]').first().click();
  await page.waitForFunction((f) => [...document.querySelector('.meal-card').querySelectorAll('.food-name')].map((e) => e.textContent).join('|') !== f, f0);
  check((await mealTitle()) !== t0, `"Otra" regenera la comida completa (${t0} → ${await mealTitle()})`);
  check((await page.locator('.meal-card').count()) > 2, 'Las demás comidas siguen en el plan');
  await page.click('[data-testid=undo-bar] button');
  await page.waitForFunction((f) => [...document.querySelector('.meal-card').querySelectorAll('.food-name')].map((e) => e.textContent).join('|') === f, f0);
  check(true, '"Deshacer" regresa la comida original');
  await page.click('[data-testid=go-shopping]');
  await page.click('[data-testid=shopping-create]');
  await page.waitForSelector('.shop-item');
  const nItems = await page.locator('.shop-item').count();
  check(nItems > 8, `Lista creada con ${nItems} artículos`);
  check(!(await page.locator('.shop-name', { hasText: /cocid/i }).count()), 'Los artículos aparecen en crudo/seco (sin "cocido")');
  await page.locator('.shop-item').first().click();
  await page.waitForTimeout(400);
  check((await page.textContent('[data-testid=shopping-progress]')).trim().startsWith('1'), 'Marcar un artículo actualiza el progreso');
  await page.screenshot({ path: path.join(shots, `web-ipad-super-${browserName}.png`) });
  await page.reload();
  await page.waitForSelector('[data-testid=dash-weight]', { timeout: 20000 });
  await nav('nutricion');
  await sec('super');
  await page.waitForSelector('.shop-item');
  check((await page.locator('.shop-item.done').count()) === 1, 'La lista y lo marcado persisten tras recargar');

  console.log('▶ Plan sencillo (días de trabajo)');
  await sec('plan');
  await page.click('.seg button:has-text("Sencillo")');
  await page.waitForSelector('[data-testid=meal-prep]');
  const cards = await page.locator('.meal-card').count();
  check((await page.locator('[data-testid=meal-prep]').count()) === cards, `Cada comida dice cómo se prepara (${(await page.locator('[data-testid=meal-prep]').allTextContents()).join(' / ')})`);
  check(await page.locator('.alert', { hasText: 'Plan sencillo' }).isVisible(), 'Explica que se cocina una vez el fin de semana');
  const dayFoods = async (i) => {
    await page.click(`.seg button:has-text("Día ${i}")`);
    return (await page.locator('.meal-card .food-name').allTextContents()).join('|');
  };
  const d1 = await dayFoods(1);
  check(d1 === (await dayFoods(3)) && d1 === (await dayFoods(5)), 'Los días se repiten (día 1 = día 3 = día 5)');
  await page.click('.seg button:has-text("Día 1")');
  await page.locator('[data-testid=meal-regenerate]').first().click();
  await page.waitForSelector('[data-testid=undo-bar]');
  check(/en \d+ días/.test(await page.textContent('[data-testid=undo-bar]')), `"Otra" cambia esa comida en todos los días donde se repite (${(await page.textContent('[data-testid=undo-bar] span')).trim()})`);
  await page.screenshot({ path: path.join(shots, `web-ipad-plan-sencillo-${browserName}.png`), fullPage: true });
  await page.click('.seg button:has-text("Variado")');
  await page.waitForFunction(() => !document.querySelector('[data-testid=meal-prep]'));
  check(true, 'Se puede volver al plan variado');
  await nav('dashboard');

  console.log('▶ Foto del plato (IA simulada)');
  // La IA real requiere la clave del usuario: aquí se simula su respuesta para probar el flujo completo.
  await page.evaluate(() => {
    const orig = window.bodyos.invoke;
    window.bodyos.invoke = (ch, ...a) => {
      if (ch === 'ai:config') return Promise.resolve({ enabled: true, hasKey: true, model: 'x', secureStorage: true });
      if (ch === 'ai:analyzeFood')
        return Promise.resolve(JSON.stringify({ dish: 'Pechuga con arroz', items: [{ name: 'Pechuga asada', grams: 150, foodId: 'pollo_pechuga_cocida', confidence: 'alta' }, { name: 'Arroz', grams: 120, foodId: 'arroz_blanco_cocido', confidence: 'media' }], note: '' }));
      return orig(ch, ...a);
    };
  });
  await nav('nutricion');
  await page.click('[data-testid=photo-desayuno]');
  await page.setInputFiles('[data-testid=photo-library-input]', path.join(root, 'src/renderer/public/icons/icon-192.png'));
  await page.click('[data-testid=photo-analyze]');
  await page.waitForSelector('[data-testid=photo-dish]');
  check((await page.textContent('[data-testid=photo-dish]')) === 'Pechuga con arroz', 'La IA identifica el platillo');
  check((await page.textContent('[data-testid=photo-kcal]')).replace(/\D/g, '') === '404', 'Calorías calculadas con alimentos verificados (248 + 156 = 404)');
  check(await page.isChecked('[data-testid=photo-replace]'), 'Ofrece reemplazar lo ya registrado en esa comida');
  await page.screenshot({ path: path.join(shots, `web-ipad-foto-${browserName}.png`) });
  await page.click('[data-testid=photo-save]');
  await page.waitForSelector('[data-testid=photo-save]', { state: 'detached' });
  await nav('dashboard');
  check((await page.textContent('[data-testid=dash-kcal]')).replace(/\D/g, '') === '404', 'El registro del día se reemplazó por lo detectado');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=dash-kcal]', { timeout: 20000 });

  console.log('▶ Ritmo real, recordatorios y calentamiento');
  await page.evaluate(async () => {
    const rows = [];
    for (let i = 28; i >= 1; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      rows.push({ id: 'sim' + i, date, weight: Math.round((95 - (28 - i) * 0.1) * 10) / 10 });
    }
    await window.bodyos.invoke('db:bulkUpsert', 'body_logs', rows);
  });
  await page.reload();
  await page.waitForSelector('[data-testid=dash-real-eta]', { timeout: 20000 });
  check(/semanas?|sem/.test(await page.textContent('[data-testid=dash-real-eta]')), `Fecha a tu ritmo real: ${(await page.textContent('[data-testid=dash-real-eta]')).trim()}`);
  await page.screenshot({ path: path.join(shots, `web-ipad-ritmo-${browserName}.png`) });
  await nav('calendario');
  const [ics] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('[data-testid=ics-export]')]);
  const icsPath = path.join(shots, 'recordatorios.ics');
  await ics.saveAs(icsPath);
  const icsText = fs.readFileSync(icsPath, 'utf8');
  check(icsText.startsWith('BEGIN:VCALENDAR') && (icsText.match(/BEGIN:VEVENT/g) ?? []).length >= 5, `Archivo .ics con ${(icsText.match(/BEGIN:VEVENT/g) ?? []).length} recordatorios`);
  await nav('entrenamiento');
  await page.click('[data-testid=session-start]');
  await page.waitForSelector('[data-testid=ex-0]');
  await page.fill('[data-testid=w-0-0]', '60');
  await page.waitForTimeout(300);
  check(await page.locator('.warmup').first().isVisible(), 'Series de calentamiento sugeridas');
  await page.screenshot({ path: path.join(shots, `web-ipad-calentamiento-${browserName}.png`) });
  await page.click('button:has-text("Descartar")');

  console.log('▶ Entreno en otro lado, movilidad y modo gimnasio');
  await page.click('[data-testid=session-options] summary');
  await page.click('.seg button:has-text("Casa con mancuernas")');
  await page.waitForSelector('[data-testid=travel-changes]');
  check((await page.locator('[data-testid=travel-changes] > div').count()) > 0, `Sesión adaptada al equipo de casa (${await page.locator('[data-testid=travel-changes] > div').count()} cambios)`);
  const drills = await page.locator('[data-testid=mobility-list] > div').count();
  check(drills >= 3, `Movilidad del día con ${drills} ejercicios animados`);
  await page.click('[data-testid=mobility-start]');
  await page.waitForSelector('[data-testid=mobility-guide] .ex-anim');
  await page.click('[data-testid=mobility-next]');
  check((await page.textContent('.modal')).includes('2 de'), 'Movilidad guiada avanza al siguiente ejercicio');
  await page.click('.modal button:has-text("Cerrar")');
  await page.click('[data-testid=session-start]');
  await page.click('[data-testid=gym-open]');
  await page.waitForSelector('[data-testid=gym-mode]');
  await page.fill('[data-testid=gym-weight]', '12');
  await page.click('[data-testid=gym-done]');
  await page.waitForSelector('[data-testid=gym-rest]');
  check(true, 'Modo gimnasio: serie registrada y descanso en pantalla completa');
  await page.screenshot({ path: path.join(shots, `web-ipad-gimnasio-${browserName}.png`) });
  await page.click('[data-testid=gym-skip]');
  await page.waitForSelector('[data-testid=gym-done]');
  await page.click('[data-testid=gym-exit]');
  check((await page.inputValue('[data-testid=w-0-0]')) === '12', 'Lo registrado en modo gimnasio aparece en la sesión');
  await page.click('button:has-text("Descartar")');

  console.log('▶ Fases, recetas, preparación y saciedad');
  await nav('nutricion');
  await sec('fases');
  await page.fill('[data-testid=event-name]', 'Boda');
  await page.click('[data-testid=event-add]');
  await page.waitForSelector('[data-testid=event-row]');
  check((await page.textContent('[data-testid=event-row]')).includes('Boda'), 'Evento agregado con su objetivo de calorías');
  await page.screenshot({ path: path.join(shots, `web-ipad-fases-${browserName}.png`) });
  await sec('plan');
  await page.locator('[data-testid=meal-recipe]').first().click();
  await page.waitForSelector('[data-testid=recipe-option]');
  const nRecipes = await page.locator('[data-testid=recipe-option]').count();
  check(nRecipes >= 20, `Recetas mexicanas disponibles para el plan (${nRecipes})`);
  await page.locator('[data-testid=recipe-option] button').first().click();
  await page.waitForTimeout(300);
  check((await page.locator('.card-head', { hasText: /porci/ }).count()) > 0, 'La comida del plan se cambió por una receta con porciones ajustadas');
  await sec('prep');
  await page.waitForSelector('[data-testid=prep-batches]');
  check((await page.locator('[data-testid=prep-container]').count()) > 0, `Preparación en lote: ${await page.locator('[data-testid=prep-container]').count()} recipientes`);
  await page.screenshot({ path: path.join(shots, `web-ipad-preparacion-${browserName}.png`) });
  await sec('main');
  await page.click('[data-testid=sat-desayuno-4]');
  await page.waitForSelector('text=comidas calificadas');
  check(true, 'Saciedad calificada y análisis visible');

  console.log('▶ Resumen mensual y retos');
  await page.evaluate(() => {
    const orig = window.bodyos.invoke;
    window.__saved = null;
    window.bodyos.invoke = (ch, ...a) => {
      if (ch === 'file:save') {
        window.__saved = { name: a[0], size: a[1].length, png: a[1][0] === 0x89 && a[1][1] === 0x50 };
        return Promise.resolve(a[0]);
      }
      return orig(ch, ...a);
    };
  });
  await nav('progreso');
  await sec('mensual');
  await page.waitForSelector('[data-testid=monthly-card]');
  await page.click('[data-testid=monthly-save]');
  await page.waitForFunction(() => window.__saved, null, { timeout: 10000 });
  const saved = await page.evaluate(() => window.__saved);
  check(saved.png && saved.size > 20000 && /bodyos-resumen-\d{4}-\d{2}\.png/.test(saved.name), `Imagen del resumen generada (${Math.round(saved.size / 1024)} KB)`);
  await page.screenshot({ path: path.join(shots, `web-ipad-mensual-${browserName}.png`) });
  await nav('dashboard');
  await page.waitForSelector('[data-testid=challenges]');
  check((await page.locator('[data-testid=challenges] .challenge').count()) > 0, `Retos de la semana: ${await page.locator('[data-testid=challenges] .challenge').count()}`);

  console.log('▶ Hitos y fotos con guía');
  check(celebrations.length > 0, `Celebración de hitos mostrada (${celebrations[0] ?? 'ninguna'})`);
  await nav('dashboard');
  await page.waitForSelector('[data-testid=rank-tile]');
  check(/(Hule|Bronce|Plata|Oro)/.test(await page.textContent('[data-testid=rank-name]')), `Rango visible en Hoy: ${await page.textContent('[data-testid=rank-name]')}`);
  await page.click('[data-testid=rank-tile]');
  await page.waitForSelector('[data-testid=league-list]');
  check((await page.locator('[data-testid=league-list] .league').count()) === 8, 'Pantalla de rango con las 8 ligas');
  await page.screenshot({ path: path.join(shots, `web-ipad-rango-${browserName}.png`) });
  await page.keyboard.press('Escape');
  check(promos.length > 0, `Ascenso de división celebrado (${promos[0] ?? 'ninguno'})`);
  await nav('progreso');
  await sec('hitos');
  await page.waitForSelector('[data-testid=milestone-list] .milestone-row');
  check((await page.locator('[data-testid=milestone-list] .milestone-row').count()) > 0, `Línea de tiempo con ${await page.locator('[data-testid=milestone-list] .milestone-row').count()} hitos`);
  if (browserName === 'chromium') {
    await sec('fotos');
    const before = await page.locator('.photo').count();
    await page.click('[data-testid=ghost-open]');
    await page.waitForSelector('[data-testid=ghost-silhouette]');
    check(true, 'Primera foto: se muestra la silueta de guía');
    await page.click('.ghost-cam .seg button:has-text("Ya")');
    await page.waitForFunction(() => document.querySelector('.ghost-cam video')?.videoWidth > 0, null, { timeout: 10000 });
    await page.click('[data-testid=ghost-shutter]');
    await page.click('[data-testid=ghost-save]');
    await page.waitForFunction((n) => document.querySelectorAll('.photo').length > n, before, { timeout: 10000 });
    check(true, 'Foto tomada con la cámara y guardada cifrada');
    await page.click('[data-testid=ghost-open]');
    await page.waitForSelector('[data-testid=ghost-overlay]');
    check(true, 'Siguiente foto: tu foto anterior aparece como guía');
    await page.screenshot({ path: path.join(shots, `web-ipad-camara-${browserName}.png`) });
    await page.click('[aria-label="Cerrar cámara"]');
  }
  await nav('dashboard');

  console.log('▶ Registrar un día anterior');
  await nav('dashboard');
  await page.click('[data-testid=past-day-open]');
  await page.waitForSelector('[data-testid=past-day]');
  const ayer = await page.inputValue('[data-testid=past-day-date]');
  await page.fill('[data-testid=past-water]', '750');
  await page.click('[data-testid=past-water-add]');
  await page.waitForFunction(() => /750 ml registrados/.test(document.querySelector('[data-testid=past-day]')?.textContent ?? ''));
  check(true, `Agua registrada en el día anterior (${ayer})`);
  await page.click('[data-testid=past-food]');
  await page.waitForSelector('[data-testid=log-yesterday], .hub');
  check((await page.inputValue('.page input[type=date]')) === ayer, 'Registro de comida abierto en el día anterior');
  await nav('entrenamiento');
  await page.click('[data-testid=session-options] summary');
  await page.click('.seg button:has-text("Ayer")');
  check((await page.inputValue('[data-testid=session-date]')) === ayer, 'Sesión de entrenamiento con fecha de ayer');
  await page.click('.seg button:has-text("Hoy")');

  console.log('▶ IA gratis: copiar instrucciones y pegar la respuesta de la app de Claude');
  await nav('nutricion');
  await sec('main');
  await page.click('[data-testid=photo-comida]');
  await page.waitForSelector('[data-testid=manual-ai]');
  await page.fill('[data-testid=manual-desc]', 'arroz con pollo');
  await page.click('[data-testid=manual-copy]');
  await page.waitForFunction(() => /Copiado|copiar/.test(document.querySelector('[data-testid=manual-ai]')?.textContent ?? ''));
  check(true, 'Instrucciones listas para pegar en la app de Claude');
  const tabla = ['Cantidad aprox.\tkcal\tProteína\tCarbos\tGrasa', 'Arroz blanco cocido\t~250 g (1½ taza)\t325\t7 g\t70 g\t1 g', 'Pollo + aceite\t~130 g cocido\t260\t32 g\t0 g\t13 g', 'Papa y zanahoria\t~110 g\t70\t2 g\t16 g\t0 g', 'Salsa de V8 + verduras\t~150 ml\t40\t1 g\t8 g\t0 g', 'Sriracha\t~2 cdas\t30\t1 g\t6 g\t0 g', 'Total\t\t~725\t~43 g\t~100 g\t~14 g'].join('\n');
  await page.setInputFiles('[data-testid=photo-library-input]', path.join(root, 'src/renderer/public/icons/icon-512.png'));
  await page.waitForSelector('[data-testid=manual-photo-preview]');
  check(true, 'En el modo gratis también se puede adjuntar la foto del plato');
  await page.fill('[data-testid=paste-answer]', tabla);
  await page.click('[data-testid=paste-read]');
  await page.waitForSelector('[data-testid=photo-kcal]');
  const kcalPasted = Number((await page.textContent('[data-testid=photo-kcal]')).replace(/\D/g, ''));
  check(Math.abs(kcalPasted - 725) <= 3, `Tabla pegada leída: ${kcalPasted} kcal (≈ 725)`);
  await page.click('[data-testid=photo-save]');
  await page.waitForSelector('[data-testid=photo-save]', { state: 'detached' });
  check(true, 'Comida registrada desde la respuesta pegada');
  // Se guarda en la base de datos: platillo con foto, alimentos de IA y registro ligado.
  const dsh = await page.evaluate(async () => {
    const inv = window.bodyos.invoke;
    const dishes = await inv('db:list', 'dishes');
    const foods = await inv('db:list', 'foods');
    const logs = await inv('db:list', 'food_logs');
    const photos = await inv('db:list', 'photos');
    const d = dishes.find((x) => x.source === 'claude_app');
    return { n: dishes.length, hasPhoto: !!d?.photo_file && photos.some((p) => p.id === d.photo_id && p.pose === 'comida'), raw: !!d?.raw?.includes('Sriracha'), ia: foods.filter((f) => f.id.startsWith('ia_')).length, linked: logs.filter((l) => l.dish_id === d?.id).length, items: d?.items.length };
  });
  check(dsh.n === 2, `Platillos guardados en la base de datos: ${dsh.n} (foto con IA directa y respuesta pegada)`);
  check(dsh.hasPhoto, 'La foto del plato se guardó con el platillo (cifrada, separada de las fotos de progreso)');
  check(dsh.raw, 'La respuesta pegada queda guardada con el platillo');
  check(dsh.ia >= 2, `Lo que no estaba en la base quedó como alimento propio (${dsh.ia} alimentos estimados por IA)`);
  check(dsh.linked === dsh.items && dsh.items >= 4, `El registro del día queda ligado al platillo (${dsh.linked} alimentos)`);
  await page.waitForSelector('[data-testid=meal-dish] img');
  check(true, 'El registro diario muestra la foto del platillo');
  await sec('platillos');
  await page.waitForSelector('[data-testid=dish-card]');
  check((await page.locator('[data-testid=dish-card]').count()) === 2, 'Mis platillos muestra los 2 platillos');
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=dish-card] img')].some((i) => i.complete && i.naturalWidth > 0));
  check(true, 'La foto se ve en Mis platillos');
  await page.screenshot({ path: path.join(shots, `web-ipad-platillos-${browserName}.png`) });
  await page.fill('[data-testid=dish-search]', 'v8');
  check((await page.locator('[data-testid=dish-card]').count()) === 1, 'Buscar por ingrediente encuentra el platillo');
  const kBefore = await page.evaluate(async () => (await window.bodyos.invoke('db:list', 'food_logs')).length);
  await page.click('[data-testid=dish-log]');
  await page.selectOption('[data-testid=dish-log-meal]', 'cena');
  await page.click('.modal .seg button:has-text("½")');
  await page.click('[data-testid=dish-log-save]');
  await page.waitForFunction((n) => window.bodyos.invoke('db:list', 'food_logs').then((l) => l.length > n), kBefore);
  const cena = await page.evaluate(async () => (await window.bodyos.invoke('db:list', 'food_logs')).filter((l) => l.meal === 'cena' && l.dish_id));
  check(cena.length === dsh.items && Math.abs(cena.reduce((a, l) => a + l.kcal, 0) - 362) < 8, `Registrar de nuevo con ½ porción en la cena (${Math.round(cena.reduce((a, l) => a + l.kcal, 0))} kcal)`);
  for (const l of cena) await page.evaluate((id) => window.bodyos.invoke('db:remove', 'food_logs', id), l.id);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid=dash-kcal]', { timeout: 20000 });
  await nav('progreso');
  await sec('fotos');
  await page.waitForTimeout(300);
  const progressPhotos = await page.evaluate(async () => (await window.bodyos.invoke('db:list', 'photos')).filter((p) => p.pose !== 'comida').length);
  check((await page.locator('.photo-grid .photo').count()) === progressPhotos, `Las fotos de comida no se mezclan con las de progreso (${progressPhotos} de progreso)`);
  await nav('ia');
  await page.waitForSelector('[data-testid=claude-copy-btn]');
  check(true, 'Botón para copiar tus datos a la app de Claude');
  await nav('dashboard');

  console.log('▶ Hipertrofia: mesociclo, retroalimentación y RIR');
  await nav('entrenamiento');
  await sec('meso');
  await page.click('.seg button:has-text("Esta semana")');
  await page.click('[data-testid=meso-start]');
  await page.waitForSelector('[data-testid=meso-volume]');
  await page.screenshot({ path: path.join(shots, `web-ipad-mesociclo-${browserName}.png`), fullPage: true });
  check((await page.textContent('[data-testid=meso-weeks]')).includes('Descarga'), 'Mesociclo iniciado con semanas de RIR progresivo y descarga');
  await sec('main');
  check((await page.textContent('.page')).includes('Semana 1 de'), 'La sesión muestra la semana y el RIR del mesociclo');
  await page.click('[data-testid=session-start]');
  await page.waitForSelector('[data-testid=ex-0]');
  let fbShown = false;
  for (let ei = 0; ei < 8 && !fbShown; ei++) {
    const n = await page.locator(`[data-testid^="done-${ei}-"]`).count();
    if (!n) break;
    for (let si = 0; si < n; si++) {
      await page.fill(`[data-testid=w-${ei}-${si}]`, '20');
      await page.fill(`[data-testid=r-${ei}-${si}]`, '10');
      await page.click(`[data-testid=done-${ei}-${si}]`);
    }
    fbShown = (await page.locator('.fb-card').count()) > 0;
  }
  check(fbShown, 'Al terminar un músculo aparece la calificación (bombeo, dolor, articulaciones)');
  if (fbShown) {
    const card = page.locator('.fb-card').first();
    await card.locator('button:has-text("Poco")').click();
    await card.locator('button:has-text("Nada")').first().click();
    await page.waitForSelector('.fb-card.done');
    check(true, 'Calificación del músculo guardada');
  }
  await page.screenshot({ path: path.join(shots, `web-ipad-hipertrofia-${browserName}.png`) });
  await page.click('button:has-text("Descartar")');
  await sec('meso');
  await page.click('[data-testid=rir-test-open]');
  await page.fill('.modal input[type=number]', '25');
  await page.click('.modal button:has-text("Listo")');
  await page.fill('[data-testid=rir-at-guess]', '10');
  await page.click('.modal button:has-text("Siguiente")');
  await page.fill('[data-testid=rir-total]', '15');
  await page.click('[data-testid=rir-save]');
  await page.waitForSelector('[data-testid=rir-bias]');
  check((await page.textContent('[data-testid=rir-bias]')).includes('lejos del fallo'), 'Calibración de RIR: detecta que te quedas lejos del fallo');
  await sec('musculos');
  await page.waitForSelector('text=Fuerza por músculo');
  check(true, 'Panel de progreso por músculo visible');
  await nav('dashboard');

  console.log('▶ Modo sin entrenamiento');
  const kcalBefore = Number((await page.textContent('[data-testid=dash-kcal-target]')).replace(/\D/g, ''));
  await nav('entrenamiento');
  await page.click('[data-testid=no-training-open]');
  await page.waitForSelector('[data-testid=no-training-preview]');
  await page.click('[data-testid=no-training-confirm]');
  await page.waitForSelector('[data-testid=no-training-banner]');
  check((await page.textContent('.page')).includes('está en pausa'), 'Rutina en pausa en modo sin entrenamiento');
  await nav('dashboard');
  await page.waitForSelector('[data-testid=no-training-banner]');
  const kcalAfter = Number((await page.textContent('[data-testid=dash-kcal-target]')).replace(/\D/g, ''));
  check(kcalAfter > 0 && kcalAfter < kcalBefore, `Calorías del día bajan sin entrenar (${kcalBefore} → ${kcalAfter})`);
  await page.click('[data-testid=no-training-off]');
  await page.waitForFunction(() => !document.querySelector('[data-testid=no-training-banner]'));
  check(true, 'Volver a entrenar reactiva la rutina');

  console.log('▶ Persistencia al recargar');
  const kcalToday = (await page.textContent('[data-testid=dash-kcal]')).replace(/\D/g, '');
  await page.reload();
  await page.waitForSelector('[data-testid=dash-kcal]', { timeout: 20000 });
  check((await page.textContent('[data-testid=dash-kcal]')).replace(/\D/g, '') === kcalToday, `Los datos persisten tras recargar (IndexedDB): ${kcalToday} kcal`);

  console.log('▶ Respaldo y restauración');
  await nav('config');
  await sec('datos');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('button:has-text("Crear respaldo")')]);
  const backupPath = path.join(shots, 'web-respaldo.bodyos');
  await dl.saveAs(backupPath);
  check(fs.statSync(backupPath).size > 1000, `Respaldo descargado (${fs.statSync(backupPath).size} bytes)`);
  // Borrar todo y restaurar
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'ELIMINAR' : undefined));
  await page.click('button:has-text("Eliminar todo")');
  await page.waitForSelector('text=Configuración inicial', { timeout: 15000 });
  check(true, 'Datos eliminados (vuelve el asistente inicial)');
  // En un dispositivo nuevo se restaura desde el propio asistente inicial.
  await page.click('[data-testid=onb-restore-open]');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-testid=onb-restore]')]);
  await chooser.setFiles(backupPath);
  await page.waitForSelector('[data-testid=dash-kcal]', { timeout: 20000 });
  check((await page.textContent('[data-testid=dash-kcal]')).replace(/\D/g, '') === kcalToday, 'Respaldo restaurado correctamente');

  console.log('▶ Plan hacia la meta de físico');
  await nav('dashboard');
  await page.waitForSelector('[data-testid=goal-tile]');
  await page.click('[data-testid=goal-plan-open]');
  await page.waitForSelector('[data-testid=goal-plan-sheet]');
  await page.fill('[data-testid=gp-weight]', '92');
  await page.fill('[data-testid=gp-waist]', '99');
  await page.fill('[data-testid=gp-neck]', '39');
  await page.click('[data-testid=gp-bf-12]');
  await page.waitForSelector('[data-testid=gp-preview]');
  check(/meses|semanas/.test(await page.textContent('[data-testid=gp-preview]')), `Vista previa con fecha estimada (${(await page.textContent('[data-testid=gp-preview]')).replace(/\s+/g, ' ').slice(0, 120)})`);
  await page.screenshot({ path: path.join(shots, `web-ipad-plan-meta-${browserName}.png`) });
  await page.click('[data-testid=gp-save]');
  await page.waitForSelector('[data-testid=goal-plan-sheet]', { state: 'detached' });
  check((await page.textContent('[data-testid=goal-tile]')).includes('Etapa 1 de'), `Casilla del plan: ${(await page.textContent('[data-testid=goal-tile]')).replace(/\s+/g, ' ').slice(0, 90)}`);
  await page.screenshot({ path: path.join(shots, `web-ipad-plan-etapa-${browserName}.png`) });
  await nav('entrenamiento');
  await sec('rutina');
  check((await page.textContent('.page')).includes('prioritarios'), 'La rutina da prioridad a pecho y hombros');

  const portrait = await browser.newContext({ ...pw.devices['iPad Pro 11'] });
  const pp = await portrait.newPage();
  await pp.goto(base);
  await pp.waitForSelector('text=Paso 1 de');
  check(await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Vertical: sin desplazamiento horizontal');
  await pp.screenshot({ path: path.join(shots, `web-ipad-vertical-${browserName}.png`) });
  await portrait.close();

  console.log('▶ Sin conexión');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto(base);
  await page.waitForSelector('[data-testid=dash-kcal]');
  // Corte real: se apaga el servidor (no se usa la simulación de red de Playwright, que en WebKit
  // bloquea también lo que responde el service worker). La app debe abrir desde la caché.
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  const off = await context.newPage();
  let offlineErr = '';
  const offlineOk = await off
    .goto(base)
    .then(() => off.waitForSelector('[data-testid=dash-kcal]', { timeout: 15000 }))
    .then(() => true)
    .catch((e) => ((offlineErr = e.message.split('\n')[0]), false));
  check(offlineOk, `La app abre sin conexión (service worker)${offlineErr ? ': ' + offlineErr : ''}`);
  await off.close();

  check(errors.length === 0, `Sin errores de página (${errors.slice(0, 3).join(' | ')})`);
} catch (e) {
  console.error(e);
  failures++;
  await page.screenshot({ path: path.join(shots, 'web-failure.png') }).catch(() => {});
} finally {
  await browser.close();
  if (server.listening) server.close();
}
console.log(failures ? `\n✘ ${failures} verificaciones fallaron` : '\n✔ Todas las verificaciones web pasaron');
process.exit(failures ? 1 : 0);
