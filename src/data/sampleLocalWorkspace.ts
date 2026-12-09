import type { IndexedLocalFile } from '../types/browzira';

const now = Date.now();

export const SAMPLE_OPENSERVER_FILES: IndexedLocalFile[] = [
  {
    id: 'openserver:C:/OSPanel/domains/kava-shop.loc/index.html',
    name: 'index.html',
    relativePath: 'domains/kava-shop.loc/index.html',
    fullPathLabel: 'C:\\OSPanel\\domains\\kava-shop.loc\\index.html',
    folderType: 'openserver',
    siteName: 'kava-shop.loc',
    ext: 'html',
    sizeBytes: 2480,
    lastModified: now,
    isSample: true,
    content: `<!DOCTYPE html>
<html lang="uk">
<head><title>Kava Shop — Локальний магазин OpenServer</title></head>
<body>
  <h1>Kava Shop — Свіжообсмажена кава (OpenServer Dev)</h1>
  <p>Каталог зернової кави Арабіка Ефіопія, Колумбія Супремо та обладнання для еспресо.</p>
  <section>
    <h2>Оплата та доставка по Україні</h2>
    <p>Швидка доставка Новою Поштою, безкоштовно від 1500 грн. Інтеграція LiqPay на тестовому стенді.</p>
  </section>
</body>
</html>`,
  },
  {
    id: 'openserver:C:/OSPanel/domains/kava-shop.loc/catalog.php',
    name: 'catalog.php',
    relativePath: 'domains/kava-shop.loc/catalog.php',
    fullPathLabel: 'C:\\OSPanel\\domains\\kava-shop.loc\\catalog.php',
    folderType: 'openserver',
    siteName: 'kava-shop.loc',
    ext: 'php',
    sizeBytes: 1840,
    lastModified: now,
    isSample: true,
    content: `<?php
// Каталог товарів kava-shop.loc
$products = [
  ['sku' => 'ETH-01', 'title' => 'Ефіопія Іргачіф 250г', 'price' => 340, 'stock' => 18],
  ['sku' => 'COL-02', 'title' => 'Колумбія Супремо 1кг', 'price' => 980, 'stock' => 9],
  ['sku' => 'ESP-03', 'title' => 'Бленд Еспресо Класик', 'price' => 295, 'stock' => 42],
];
// Фільтр за наявністю та швидкий пошук по артикулу або назві
?>`,
  },
  {
    id: 'openserver:C:/OSPanel/domains/crm-client.loc/index.html',
    name: 'index.html',
    relativePath: 'domains/crm-client.loc/index.html',
    fullPathLabel: 'C:\\OSPanel\\domains\\crm-client.loc\\index.html',
    folderType: 'openserver',
    siteName: 'crm-client.loc',
    ext: 'html',
    sizeBytes: 2150,
    lastModified: now,
    isSample: true,
    content: `<!DOCTYPE html>
<html lang="uk">
<head><title>CRM Client — Облік замовлень</title></head>
<body>
  <h1>CRM система для менеджера продажів</h1>
  <p>Активні клієнти, виставлені рахунки, контроль доставки та історія дзвінків.</p>
  <ul>
    <li>Договір №204 — ТОВ "Весна Логістик" (оплата підтверджена)</li>
    <li>Договір №205 — ФОП Коваленко (очікує підпису)</li>
  </ul>
</body>
</html>`,
  },
  {
    id: 'openserver:C:/OSPanel/domains/portal-news.loc/index.html',
    name: 'index.html',
    relativePath: 'domains/portal-news.loc/index.html',
    fullPathLabel: 'C:\\OSPanel\\domains\\portal-news.loc\\index.html',
    folderType: 'openserver',
    siteName: 'portal-news.loc',
    ext: 'html',
    sizeBytes: 1960,
    lastModified: now,
    isSample: true,
    content: `<!DOCTYPE html>
<html lang="uk">
<head><title>Portal News — Тестовий новинний сайт</title></head>
<body>
  <h1>Редакційна панель Portal News</h1>
  <article>
    <h2>Оптимізація завантаження сторінок на слабких ПК</h2>
    <p>Відключення зайвих рекламних скриптів прискорює рендеринг у 4 рази та знижує споживання пам'яті.</p>
  </article>
</body>
</html>`,
  },
  {
    id: 'openserver:C:/OSPanel/domains/api-gateway.loc/routes.php',
    name: 'routes.php',
    relativePath: 'domains/api-gateway.loc/routes.php',
    fullPathLabel: 'C:\\OSPanel\\domains\\api-gateway.loc\\routes.php',
    folderType: 'openserver',
    siteName: 'api-gateway.loc',
    ext: 'php',
    sizeBytes: 1420,
    lastModified: now,
    isSample: true,
    content: `<?php
// Локальний API шлюз OpenServer (PHP 8.3 + MySQL 8.0)
// Ендпоінти:
// GET /api/v1/orders - список замовлень та статус оплати
// POST /api/v1/webhook/liqpay - перевірка підпису платежу
// GET /api/v1/health - перевірка бази даних та кешу Redis
return ['status' => 'ok', 'db_host' => '127.0.0.1', 'charset' => 'utf8mb4'];
?>`,
  },
  {
    id: 'openserver:C:/OSPanel/domains/auto-parts.loc/index.html',
    name: 'index.html',
    relativePath: 'domains/auto-parts.loc/index.html',
    fullPathLabel: 'C:\\OSPanel\\domains\\auto-parts.loc\\index.html',
    folderType: 'openserver',
    siteName: 'auto-parts.loc',
    ext: 'html',
    sizeBytes: 1790,
    lastModified: now,
    isSample: true,
    content: `<!DOCTYPE html>
<html lang="uk">
<head><title>AutoParts — Пошук запчастин по VIN</title></head>
<body>
  <h1>AutoParts — Локальний сайт автозапчастин</h1>
  <p>Підбір гальмівних колодок, фільтрів, акумуляторів та олив. Доставка зі складу у Києві.</p>
</body>
</html>`,
  },
];

export const SAMPLE_DOCUMENT_FILES: IndexedLocalFile[] = [
  {
    id: 'documents:C:/Users/User/Documents/Договір_оренди_2026.txt',
    name: 'Договір_оренди_2026.txt',
    relativePath: 'Documents/Юридичні/Договір_оренди_2026.txt',
    fullPathLabel: 'C:\\Users\\User\\Documents\\Юридичні\\Договір_оренди_2026.txt',
    folderType: 'documents',
    ext: 'txt',
    sizeBytes: 1650,
    lastModified: now - 86400_000 * 3,
    isSample: true,
    content: `ДОГОВІР ОРЕНДИ ОФІСНОГО ПРИМІЩЕННЯ № 14/2026
м. Київ, 12 березня 2026 року

1. ПРЕДМЕТ ДОГОВОРУ
Орендодавець передає, а Орендар приймає у тимчасове платне користування приміщення площею 48 кв.м за адресою вул. Хрещатик, 22 для розміщення робочого офісу та серверної стійки.

2. ОРЕНДНА ПЛАТА ТА ПОРЯДОК РОЗРАХУНКІВ
Щомісячна орендна плата становить 24 000 грн без урахування комунальних платежів. Оплата здійснюється до 5 числа кожного поточного місяця на розрахунковий рахунок.

3. ВІДПОВІДАЛЬНІСТЬ СТОРІН
За несвоєчасну оплату нараховується пеня 0.1% за кожен день прострочення. Орендар зобов'язується підтримувати протипожежну безпеку та справність електромережі.`,
  },
  {
    id: 'documents:C:/Users/User/Documents/Нотатки_OpenServer_і_PHP.md',
    name: 'Нотатки_OpenServer_і_PHP.md',
    relativePath: 'Documents/Розробка/Нотатки_OpenServer_і_PHP.md',
    fullPathLabel: 'C:\\Users\\User\\Documents\\Розробка\\Нотатки_OpenServer_і_PHP.md',
    folderType: 'documents',
    ext: 'md',
    sizeBytes: 1410,
    lastModified: now - 86400_000 * 1,
    isSample: true,
    content: `# Шпаргалка по OpenServer 6 та локальним сайтам

## Структура проєктів
Усі локальні сайти лежать у папці C:\\OSPanel\\domains\\.
Зараз у розробці 5 сайтів:
- kava-shop.loc (інтернет-магазин кави на PHP + HTML)
- crm-client.loc (внутрішня CRM для контролю оплат і договорів)
- portal-news.loc (новинний портал)
- api-gateway.loc (локальний API шлюз)
- auto-parts.loc (каталог автозапчастин)

## Оптимізація швидкості на старому ПК
- Вимкнути важкі фонові служби, залишити лише PHP 8.3 та MySQL 8.0.
- Використовувати легкий браузер Browzira без зайвих розширень і телеметрії Chrome.`,
  },
  {
    id: 'documents:C:/Users/User/Documents/Звіт_витрати_Q4.csv',
    name: 'Звіт_витрати_Q4.csv',
    relativePath: 'Documents/Фінанси/Звіт_витрати_Q4.csv',
    fullPathLabel: 'C:\\Users\\User\\Documents\\Фінанси\\Звіт_витрати_Q4.csv',
    folderType: 'documents',
    ext: 'csv',
    sizeBytes: 720,
    lastModified: now - 86400_000 * 7,
    isSample: true,
    content: `Дата;Категорія;Опис;Сума_грн;Статус
2026-10-03;Хостинг;Оренда VPS сервера на місяць;950;Оплачено
2026-10-15;Обладнання;SSD накопичувач 512GB для старого ноутбука;1890;Оплачено
2026-11-02;Оренда;Оплата офісу за листопад по договору 14/2026;24000;Оплачено
2026-11-20;Зв'язок;Гігабітний інтернет та статичний IP;420;Оплачено
2026-12-01;Домени;Продовження домену portall.com.ua;580;Очікує`,
  },
  {
    id: 'documents:C:/Users/User/Documents/План_релізу_Browzira.txt',
    name: 'План_релізу_Browzira.txt',
    relativePath: 'Documents/Проєкти/План_релізу_Browzira.txt',
    fullPathLabel: 'C:\\Users\\User\\Documents\\Проєкти\\План_релізу_Browzira.txt',
    folderType: 'documents',
    ext: 'txt',
    sizeBytes: 1120,
    lastModified: now - 3600_000 * 5,
    isSample: true,
    content: `ТЕХНІЧНЕ ЗАВДАННЯ: БРАУЗЕР BROWZIRA

Головна вимога: миттєвий запуск і швидке відкриття сторінок одним кліком навіть на старенькому комп'ютері зі слабенькою відеокартою.
Ніяких перевантажених меню налаштувань як у Chrome, ніякої фонової телеметрії.

Три режими пошуку:
1. Інтернет (Google-стиль пошуку прямо всередині Browzira без відкриття Chrome).
2. Локальний сервер (пошук по сайтах у OpenServer з можливістю обирати конкретні сайти).
3. Пошук по документах на комп'ютері (перелік файлів, виділене шукане слово, фрагмент тексту навколо нього, точний шлях до файлу та відкриття документа по кліку).`,
  },
];
